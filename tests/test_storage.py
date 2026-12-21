from io import BytesIO
from pathlib import Path

from fastapi.testclient import TestClient
import pytest
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from backend import storage
from backend.database import Base, get_db
from backend.main import app


class FakeR2Client:
    """In-memory S3/R2-compatible mock client for testing streaming & key ops."""

    def __init__(self):
        self.objects: dict[tuple[str, str], bytes] = {}
        self.deleted_keys: list[tuple[str, str]] = []
        self.head_calls: list[tuple[str, str]] = []

    def upload_fileobj(self, fileobj, bucket: str, key: str, ExtraArgs=None):
        self.objects[(bucket, key)] = fileobj.read()

    def upload_file(self, filename: str, bucket: str, key: str, ExtraArgs=None):
        self.objects[(bucket, key)] = Path(filename).read_bytes()

    def download_file(self, bucket: str, key: str, filename: str):
        if (bucket, key) not in self.objects:
            raise storage.StorageNotFoundError("Dataset object not found in Cloudflare R2.")
        Path(filename).write_bytes(self.objects[(bucket, key)])

    def head_object(self, Bucket: str, Key: str):
        self.head_calls.append((Bucket, Key))
        if (Bucket, Key) not in self.objects:
            raise storage.StorageNotFoundError("Dataset object not found in Cloudflare R2.")
        return {"ContentLength": len(self.objects[(Bucket, Key)])}

    def delete_object(self, Bucket: str, Key: str):
        self.deleted_keys.append((Bucket, Key))
        self.objects.pop((Bucket, Key), None)


@pytest.fixture
def client():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )

    @event.listens_for(engine, "connect")
    def enable_fk(dbapi_connection, _record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    Base.metadata.create_all(bind=engine)
    TestingSession = sessionmaker(bind=engine, autoflush=False, autocommit=False)

    def override_get_db():
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=engine)
    engine.dispose()


def _register(client: TestClient, email: str, business_name: str):
    resp = client.post(
        "/auth/register",
        json={
            "email": email,
            "password": "StrongPassword123!",
            "business_name": business_name,
        },
    )
    assert resp.status_code == 201
    return resp.json()


def test_local_storage_round_trip(monkeypatch, tmp_path):
    monkeypatch.delenv("STORAGE_BACKEND", raising=False)
    upload_dir = tmp_path / "uploads"
    processed_dir = tmp_path / "processed"

    raw_ref = storage.save_upload_fileobj(
        business_id=7,
        extension=".csv",
        fileobj=BytesIO(b"InvoiceDate,StockCode,Quantity\n2025-01-06,SKU-1,5\n"),
        local_upload_dir=upload_dir,
    )
    assert not storage.is_r2_reference(raw_ref)
    assert Path(raw_ref).is_file()
    assert storage.exists(raw_ref) is True

    with storage.open_local_copy(raw_ref) as local_path:
        assert local_path == Path(raw_ref)
        assert b"SKU-1" in local_path.read_bytes()

    src_csv = tmp_path / "weekly.csv"
    src_csv.write_text("InvoiceDate,StockCode,UnitsSold\n2025-01-06,SKU-1,5\n", encoding="utf-8")
    proc_ref = storage.save_processed_file(
        business_id=7,
        dataset_id=3,
        local_source_path=src_csv,
        local_processed_dir=processed_dir,
    )
    assert Path(proc_ref).is_file()

    storage.delete_object(raw_ref)
    storage.delete_object(proc_ref)
    assert storage.exists(raw_ref) is False
    assert storage.exists(proc_ref) is False


def test_legacy_local_path_preserved_when_r2_enabled(monkeypatch, tmp_path):
    fake_r2 = FakeR2Client()
    monkeypatch.setenv("STORAGE_BACKEND", "r2")
    monkeypatch.setattr(storage, "_create_r2_client", lambda: (fake_r2, "test-bucket"))

    legacy_file = tmp_path / "legacy_sales.csv"
    legacy_file.write_text("a,b\n1,2\n", encoding="utf-8")
    legacy_ref = str(legacy_file)

    # Legacy path must never be interpreted as an R2 key
    assert storage.is_r2_reference(legacy_ref) is False
    assert storage.exists(legacy_ref) is True
    assert fake_r2.head_calls == []

    with storage.open_local_copy(legacy_ref) as path:
        assert path == legacy_file
        assert path.read_text(encoding="utf-8") == "a,b\n1,2\n"

    storage.delete_object(legacy_ref)
    assert not legacy_file.exists()
    assert fake_r2.deleted_keys == []


def test_r2_temp_file_cleanup_on_exception(monkeypatch):
    fake_r2 = FakeR2Client()
    key = "uploads/business_1/sample.csv"
    fake_r2.objects[("test-bucket", key)] = b"col1,col2\n1,2\n"

    monkeypatch.setenv("STORAGE_BACKEND", "r2")
    monkeypatch.setattr(storage, "_create_r2_client", lambda: (fake_r2, "test-bucket"))

    captured_temp_path: Path | None = None
    with pytest.raises(RuntimeError, match="boom"):
        with storage.open_local_copy(f"r2://{key}") as tmp_path:
            captured_temp_path = tmp_path
            assert tmp_path.is_file()
            raise RuntimeError("boom")

    assert captured_temp_path is not None
    assert not captured_temp_path.exists()


def test_r2_missing_config_raises_configuration_error(monkeypatch):
    monkeypatch.setenv("STORAGE_BACKEND", "r2")
    for var in ("R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET_NAME"):
        monkeypatch.delenv(var, raising=False)

    with pytest.raises(storage.StorageConfigurationError):
        storage.save_upload_fileobj(
            business_id=1,
            extension=".csv",
            fileobj=BytesIO(b"a,b\n1,2\n"),
            local_upload_dir=Path("/tmp/unused"),
        )


def test_end_to_end_r2_workflow_reprocess_delete_and_tenant_isolation(client, monkeypatch, tmp_path):
    fake_r2 = FakeR2Client()
    monkeypatch.setenv("STORAGE_BACKEND", "r2")
    monkeypatch.setattr(storage, "_create_r2_client", lambda: (fake_r2, "test-bucket"))
    monkeypatch.setattr("backend.business.UPLOAD_DIR", tmp_path / "uploads")
    monkeypatch.setattr("backend.business.PROJECT_ROOT", tmp_path)

    owner_a = _register(client, "ownera@example.com", "Alpha Goods")
    owner_b = _register(client, "ownerb@example.com", "Beta Goods")
    headers_a = {"Authorization": f"Bearer {owner_a['access_token']}"}
    headers_b = {"Authorization": f"Bearer {owner_b['access_token']}"}
    biz_a = owner_a["business"]["id"]
    biz_b = owner_b["business"]["id"]

    csv_a = (
        b"InvoiceDate,StockCode,Quantity\n"
        b"2025-01-06,SKU-A,10\n"
        b"2025-01-13,SKU-A,12\n"
        b"2025-01-20,SKU-A,15\n"
        b"2025-01-27,SKU-A,18\n"
    )
    up_a = client.post(
        f"/businesses/{biz_a}/datasets/upload",
        headers=headers_a,
        files={"file": ("alpha.csv", csv_a, "text/csv")},
    )
    assert up_a.status_code == 201
    ds_a = up_a.json()["dataset_id"]

    # Server-generated tenant-scoped R2 key exists
    upload_keys_a = [k for (_, k) in fake_r2.objects if k.startswith(f"uploads/business_{biz_a}/")]
    assert len(upload_keys_a) == 1

    # Tenant B cannot preview or delete Tenant A's R2-backed dataset
    assert client.get(f"/businesses/{biz_a}/datasets/{ds_a}/preview", headers=headers_b).status_code == 404
    assert client.delete(f"/businesses/{biz_a}/datasets/{ds_a}", headers=headers_b).status_code == 404

    # Preview + Map + Process
    assert client.get(f"/businesses/{biz_a}/datasets/{ds_a}/preview", headers=headers_a).status_code == 200
    map_resp = client.put(
        f"/businesses/{biz_a}/datasets/{ds_a}/mapping",
        headers=headers_a,
        json={"date_column": "InvoiceDate", "product_column": "StockCode", "quantity_column": "Quantity"},
    )
    assert map_resp.status_code == 200

    proc1 = client.post(f"/businesses/{biz_a}/datasets/{ds_a}/process", headers=headers_a)
    assert proc1.status_code == 200
    proc_keys_1 = [k for (_, k) in fake_r2.objects if k.startswith(f"processed/business_{biz_a}/")]
    assert len(proc_keys_1) == 1

    # Re-processing creates new R2 processed CSV and removes old one
    proc2 = client.post(f"/businesses/{biz_a}/datasets/{ds_a}/process", headers=headers_a)
    assert proc2.status_code == 200
    proc_keys_2 = [k for (_, k) in fake_r2.objects if k.startswith(f"processed/business_{biz_a}/")]
    assert len(proc_keys_2) == 1
    assert proc_keys_2[0] != proc_keys_1[0]
    assert ("test-bucket", proc_keys_1[0]) in fake_r2.deleted_keys

    # Analytics endpoint reads processed CSV from R2
    products = client.get(f"/businesses/{biz_a}/datasets/{ds_a}/products", headers=headers_a)
    assert products.status_code == 200
    assert products.json()["total_products"] == 1

    # Deleting dataset removes both raw and processed R2 objects for biz_a only
    del_resp = client.delete(f"/businesses/{biz_a}/datasets/{ds_a}", headers=headers_a)
    assert del_resp.status_code == 200
    assert [k for (_, k) in fake_r2.objects if f"business_{biz_a}/" in k] == []

    # Deleting workspace B does not fail when no R2 objects exist
    assert client.delete(f"/businesses/{biz_b}", headers=headers_b).status_code == 200


def test_neon_missing_config_raises_configuration_error(monkeypatch):
    monkeypatch.setenv("STORAGE_BACKEND", "neon")
    for var in (
        "AWS_ENDPOINT_URL_S3",
        "AWS_ACCESS_KEY_ID",
        "AWS_SECRET_ACCESS_KEY",
        "AWS_REGION",
        "NEON_STORAGE_BUCKET",
    ):
        monkeypatch.delenv(var, raising=False)

    with pytest.raises(storage.StorageConfigurationError):
        storage.save_upload_fileobj(
            business_id=1,
            extension=".csv",
            fileobj=BytesIO(b"a,b\n1,2\n"),
            local_upload_dir=Path("/tmp/unused"),
        )


def test_neon_storage_round_trip_and_legacy_local_path(monkeypatch, tmp_path):
    fake_neon = FakeR2Client()
    monkeypatch.setenv("STORAGE_BACKEND", "neon")
    monkeypatch.setattr(storage, "_create_neon_client", lambda: (fake_neon, "neon-bucket"))

    raw_ref = storage.save_upload_fileobj(
        business_id=11,
        extension=".csv",
        fileobj=BytesIO(b"InvoiceDate,StockCode,Quantity\n2025-01-06,SKU-N,9\n"),
        local_upload_dir=tmp_path / "uploads",
    )
    assert storage.is_neon_reference(raw_ref) is True
    assert storage.is_r2_reference(raw_ref) is False
    assert raw_ref.startswith("neon://uploads/business_11/")
    assert storage.exists(raw_ref) is True

    with storage.open_local_copy(raw_ref) as tmp_csv:
        assert b"SKU-N" in tmp_csv.read_bytes()
    assert not tmp_csv.exists()

    # Legacy local path must still be handled locally under STORAGE_BACKEND=neon
    legacy_file = tmp_path / "legacy_neon.csv"
    legacy_file.write_text("x,y\n1,2\n", encoding="utf-8")
    assert storage.exists(str(legacy_file)) is True
    with storage.open_local_copy(str(legacy_file)) as local_path:
        assert local_path == legacy_file

    storage.delete_object(raw_ref)
    assert storage.exists(raw_ref) is False


def test_end_to_end_neon_workflow_reprocess_delete(client, monkeypatch, tmp_path):
    fake_neon = FakeR2Client()
    monkeypatch.setenv("STORAGE_BACKEND", "neon")
    monkeypatch.setattr(storage, "_create_neon_client", lambda: (fake_neon, "neon-bucket"))
    monkeypatch.setattr("backend.business.UPLOAD_DIR", tmp_path / "uploads")
    monkeypatch.setattr("backend.business.PROJECT_ROOT", tmp_path)

    owner = _register(client, "neon_owner@example.com", "Neon Retail")
    headers = {"Authorization": f"Bearer {owner['access_token']}"}
    biz_id = owner["business"]["id"]

    csv_bytes = (
        b"InvoiceDate,StockCode,Quantity\n"
        b"2025-01-06,SKU-1,10\n"
        b"2025-01-13,SKU-1,12\n"
        b"2025-01-20,SKU-1,15\n"
        b"2025-01-27,SKU-1,18\n"
    )
    up_resp = client.post(
        f"/businesses/{biz_id}/datasets/upload",
        headers=headers,
        files={"file": ("neon.csv", csv_bytes, "text/csv")},
    )
    assert up_resp.status_code == 201
    ds_id = up_resp.json()["dataset_id"]

    assert client.get(f"/businesses/{biz_id}/datasets/{ds_id}/preview", headers=headers).status_code == 200
    assert (
        client.put(
            f"/businesses/{biz_id}/datasets/{ds_id}/mapping",
            headers=headers,
            json={"date_column": "InvoiceDate", "product_column": "StockCode", "quantity_column": "Quantity"},
        ).status_code
        == 200
    )
    assert client.post(f"/businesses/{biz_id}/datasets/{ds_id}/process", headers=headers).status_code == 200
    assert len([k for (_, k) in fake_neon.objects if k.startswith(f"processed/business_{biz_id}/")]) == 1

    products = client.get(f"/businesses/{biz_id}/datasets/{ds_id}/products", headers=headers)
    assert products.status_code == 200
    assert products.json()["total_products"] == 1

    assert client.delete(f"/businesses/{biz_id}/datasets/{ds_id}", headers=headers).status_code == 200
    assert [k for (_, k) in fake_neon.objects if f"business_{biz_id}/" in k] == []
