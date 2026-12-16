from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

from backend.database import Base, get_db
from backend.main import app


def _make_file_session_factory(db_path):
    engine = create_engine(
        f"sqlite:///{db_path}",
        connect_args={"check_same_thread": False},
    )

    @event.listens_for(engine, "connect")
    def enable_fk(dbapi_connection, _record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    Base.metadata.create_all(bind=engine)
    factory = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    return engine, factory


def test_user_workspace_and_dataset_persist_across_backend_restarts(
    monkeypatch, tmp_path
):
    db_file = tmp_path / "persistent_demandlens.db"
    monkeypatch.setattr("backend.business.UPLOAD_DIR", tmp_path / "uploads")
    monkeypatch.setattr("backend.business.PROJECT_ROOT", tmp_path)

    # Boot 1: register user, create workspace, upload dataset
    engine_1, factory_1 = _make_file_session_factory(db_file)

    def override_db_1():
        db = factory_1()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_db_1
    try:
        with TestClient(app) as client_1:
            reg = client_1.post(
                "/auth/register",
                json={
                    "email": "persist@example.com",
                    "password": "StrongPassword123!",
                    "business_name": "Persist Retail Co",
                },
            )
            assert reg.status_code == 201
            reg_data = reg.json()
            token_1 = reg_data["access_token"]
            business_id = reg_data["business"]["id"]

            csv_content = "InvoiceDate,StockCode,Quantity\n2025-01-06,SKU10,12\n"
            upload = client_1.post(
                f"/businesses/{business_id}/datasets/upload",
                headers={"Authorization": f"Bearer {token_1}"},
                files={"file": ("sales.csv", csv_content.encode("utf-8"), "text/csv")},
            )
            assert upload.status_code == 201
            dataset_id = upload.json()["dataset_id"]
    finally:
        app.dependency_overrides.clear()
        engine_1.dispose()

    # Boot 2: fresh engine & TestClient simulating backend restart
    engine_2, factory_2 = _make_file_session_factory(db_file)

    def override_db_2():
        db = factory_2()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_db_2
    try:
        with TestClient(app) as client_2:
            # Duplicate registration must be rejected, not duplicate user
            dup = client_2.post(
                "/auth/register",
                json={
                    "email": "persist@example.com",
                    "password": "StrongPassword123!",
                    "business_name": "Another Name",
                },
            )
            assert dup.status_code == 409

            # Existing user signs in with same email and password
            login = client_2.post(
                "/auth/login",
                json={
                    "email": "persist@example.com",
                    "password": "StrongPassword123!",
                },
            )
            assert login.status_code == 200
            token_2 = login.json()["access_token"]
            headers_2 = {"Authorization": f"Bearer {token_2}"}

            me = client_2.get("/auth/me", headers=headers_2)
            assert me.status_code == 200
            assert me.json()["email"] == "persist@example.com"

            businesses = client_2.get("/businesses", headers=headers_2)
            assert businesses.status_code == 200
            biz_list = businesses.json()
            assert len(biz_list) == 1
            assert biz_list[0]["business_id"] == business_id
            assert biz_list[0]["business_name"] == "Persist Retail Co"
            assert biz_list[0]["role"] == "owner"

            datasets = client_2.get(
                f"/businesses/{business_id}/datasets",
                headers=headers_2,
            )
            assert datasets.status_code == 200
            ds_list = datasets.json()
            assert len(ds_list) == 1
            assert ds_list[0]["dataset_id"] == dataset_id
    finally:
        app.dependency_overrides.clear()
        engine_2.dispose()
