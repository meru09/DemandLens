from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from backend.database import Base, get_db
from backend.main import app
from backend.models import BusinessMember, Dataset, DatasetProcessing, User


@pytest.fixture
def test_session_factory():
    test_engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )

    Base.metadata.create_all(bind=test_engine)

    testing_session = sessionmaker(
        bind=test_engine,
        autoflush=False,
        autocommit=False,
    )

    yield testing_session

    Base.metadata.drop_all(bind=test_engine)
    test_engine.dispose()


@pytest.fixture
def client(test_session_factory):
    def override_get_db():
        db = test_session_factory()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db

    with TestClient(app) as test_client:
        yield test_client

    app.dependency_overrides.clear()


def register_and_upload(
    client,
    monkeypatch,
    tmp_path,
    email="owner@example.com",
    business_name="Test Store",
):
    monkeypatch.setattr("backend.business.UPLOAD_DIR", tmp_path / "uploads")
    monkeypatch.setattr("backend.business.PROJECT_ROOT", tmp_path)

    registration = client.post(
        "/auth/register",
        json={
            "email": email,
            "password": "DemandLens123!",
            "business_name": business_name,
        },
    )
    assert registration.status_code == 201
    reg_data = registration.json()
    token = reg_data["access_token"]
    business_id = reg_data["business"]["id"]
    headers = {"Authorization": f"Bearer {token}"}

    csv_content = (
        "InvoiceDate,StockCode,Quantity\n"
        "2025-01-06,SKU1,5\n"
        "2025-01-13,SKU1,8\n"
    )
    upload = client.post(
        f"/businesses/{business_id}/datasets/upload",
        headers=headers,
        files={"file": ("sales.csv", csv_content.encode("utf-8"), "text/csv")},
    )
    assert upload.status_code == 201
    dataset_id = upload.json()["dataset_id"]

    return headers, business_id, dataset_id


def test_delete_pending_dataset_removes_record_and_file(
    client, test_session_factory, monkeypatch, tmp_path
):
    headers, business_id, dataset_id = register_and_upload(
        client, monkeypatch, tmp_path
    )

    with test_session_factory() as db:
        dataset = db.query(Dataset).filter(Dataset.id == dataset_id).first()
        assert dataset is not None
        raw_path = Path(dataset.file_path)
        assert raw_path.is_file()

    response = client.delete(
        f"/businesses/{business_id}/datasets/{dataset_id}",
        headers=headers,
    )
    assert response.status_code == 200
    assert response.json() == {
        "dataset_id": dataset_id,
        "business_id": business_id,
        "deleted": True,
    }

    assert not raw_path.exists()

    with test_session_factory() as db:
        assert db.query(Dataset).filter(Dataset.id == dataset_id).first() is None

    listing = client.get(f"/businesses/{business_id}/datasets", headers=headers)
    assert listing.status_code == 200
    assert listing.json() == []


def test_delete_processed_dataset_removes_dependent_records_and_files(
    client, test_session_factory, monkeypatch, tmp_path
):
    headers, business_id, dataset_id = register_and_upload(
        client, monkeypatch, tmp_path
    )

    mapping_resp = client.put(
        f"/businesses/{business_id}/datasets/{dataset_id}/mapping",
        headers=headers,
        json={
            "date_column": "InvoiceDate",
            "product_column": "StockCode",
            "quantity_column": "Quantity",
        },
    )
    assert mapping_resp.status_code == 200

    process_resp = client.post(
        f"/businesses/{business_id}/datasets/{dataset_id}/process",
        headers=headers,
    )
    assert process_resp.status_code == 200

    with test_session_factory() as db:
        dataset = db.query(Dataset).filter(Dataset.id == dataset_id).first()
        processing = (
            db.query(DatasetProcessing)
            .filter(DatasetProcessing.dataset_id == dataset_id)
            .first()
        )
        assert dataset is not None
        assert processing is not None
        raw_path = Path(dataset.file_path)
        processed_path = Path(processing.processed_file_path)
        assert raw_path.is_file()
        assert processed_path.is_file()

    delete_resp = client.delete(
        f"/businesses/{business_id}/datasets/{dataset_id}",
        headers=headers,
    )
    assert delete_resp.status_code == 200
    assert delete_resp.json()["deleted"] is True

    assert not raw_path.exists()
    assert not processed_path.exists()

    with test_session_factory() as db:
        assert db.query(Dataset).filter(Dataset.id == dataset_id).first() is None
        assert (
            db.query(DatasetProcessing)
            .filter(DatasetProcessing.dataset_id == dataset_id)
            .first()
            is None
        )


def test_delete_dataset_with_missing_disk_file_succeeds(
    client, test_session_factory, monkeypatch, tmp_path
):
    headers, business_id, dataset_id = register_and_upload(
        client, monkeypatch, tmp_path
    )

    with test_session_factory() as db:
        dataset = db.query(Dataset).filter(Dataset.id == dataset_id).first()
        assert dataset is not None
        Path(dataset.file_path).unlink()

    response = client.delete(
        f"/businesses/{business_id}/datasets/{dataset_id}",
        headers=headers,
    )
    assert response.status_code == 200
    assert response.json()["deleted"] is True


def test_delete_nonexistent_and_unauthorized_dataset(
    client, monkeypatch, tmp_path
):
    headers_owner, business_id, dataset_id = register_and_upload(
        client, monkeypatch, tmp_path, email="owner@example.com"
    )

    missing_resp = client.delete(
        f"/businesses/{business_id}/datasets/99999",
        headers=headers_owner,
    )
    assert missing_resp.status_code == 404

    unauth_resp = client.delete(
        f"/businesses/{business_id}/datasets/{dataset_id}",
    )
    assert unauth_resp.status_code == 401

    other_reg = client.post(
        "/auth/register",
        json={
            "email": "other@example.com",
            "password": "DemandLens123!",
            "business_name": "Other Store",
        },
    )
    assert other_reg.status_code == 201
    other_headers = {
        "Authorization": f"Bearer {other_reg.json()['access_token']}"
    }

    forbidden_resp = client.delete(
        f"/businesses/{business_id}/datasets/{dataset_id}",
        headers=other_headers,
    )
    assert forbidden_resp.status_code == 404


def test_member_cannot_delete_dataset_returns_403(
    client, test_session_factory, monkeypatch, tmp_path
):
    headers_owner, business_id, dataset_id = register_and_upload(
        client, monkeypatch, tmp_path, email="owner@example.com"
    )

    member_reg = client.post(
        "/auth/register",
        json={
            "email": "member@example.com",
            "password": "DemandLens123!",
            "business_name": "Member Own Store",
        },
    )
    assert member_reg.status_code == 201
    member_data = member_reg.json()
    member_id = member_data["user"]["id"]
    member_headers = {
        "Authorization": f"Bearer {member_data['access_token']}"
    }

    with test_session_factory() as db:
        db.add(
            BusinessMember(
                business_id=business_id,
                user_id=member_id,
                role="member",
            )
        )
        db.commit()

    member_delete = client.delete(
        f"/businesses/{business_id}/datasets/{dataset_id}",
        headers=member_headers,
    )
    assert member_delete.status_code == 403

    owner_list = client.get(
        f"/businesses/{business_id}/datasets",
        headers=headers_owner,
    )
    assert owner_list.status_code == 200
    assert len(owner_list.json()) == 1
