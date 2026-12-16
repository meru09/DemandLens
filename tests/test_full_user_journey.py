from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

from backend.database import Base, get_db
from backend.gemini_insights import GeminiInsightSections
from backend.main import app


def _make_engine_and_factory(db_path):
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


def test_complete_multi_business_user_journey(monkeypatch, tmp_path):
    db_path = tmp_path / "journey.db"
    monkeypatch.setattr("backend.business.UPLOAD_DIR", tmp_path / "uploads")
    monkeypatch.setattr("backend.business.PROJECT_ROOT", tmp_path)
    monkeypatch.setattr("backend.gemini_insights.PROJECT_ROOT", tmp_path)
    monkeypatch.setenv("GEMINI_API_KEY", "fake-key")
    monkeypatch.setattr(
        "backend.gemini_insights._call_gemini_structured",
        lambda api_key, model_name, context: GeminiInsightSections(
            historical_summary="SKU_A sold steadily.",
            forecast_explanation="W+1 to W+3 remain stable.",
            anomalies_and_risks="None detected.",
            recommendations=["Monitor weekly sales."],
        ),
    )

    engine_1, factory_1 = _make_engine_and_factory(db_path)

    def override_1():
        db = factory_1()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_1
    try:
        with TestClient(app) as client:
            # 1-2. Register user + initial workspace, plus a second user to add as member
            reg = client.post(
                "/auth/register",
                json={
                    "email": "founder@example.com",
                    "password": "Password123!",
                    "business_name": "Journey Store 1",
                },
            )
            assert reg.status_code == 201
            headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}
            biz1_id = reg.json()["business"]["id"]

            member_reg = client.post(
                "/auth/register",
                json={
                    "email": "teammate@example.com",
                    "password": "Password123!",
                    "business_name": "Teammate Store",
                },
            )
            assert member_reg.status_code == 201
            member_headers = {
                "Authorization": f"Bearer {member_reg.json()['access_token']}"
            }

            # 3-4. Upload, map, process CSV
            csv_rows = ["InvoiceDate,StockCode,Quantity"] + [
                f"2025-01-{6 + i * 7:02d},SKU_A,{10 + i}" if 6 + i * 7 <= 31
                else f"2025-02-{6 + i * 7 - 31:02d},SKU_A,{10 + i}"
                for i in range(6)
            ]
            csv_bytes = "\n".join(csv_rows).encode("utf-8")
            up = client.post(
                f"/businesses/{biz1_id}/datasets/upload",
                headers=headers,
                files={"file": ("sales.csv", csv_bytes, "text/csv")},
            )
            assert up.status_code == 201
            ds_id = up.json()["dataset_id"]

            mp = client.put(
                f"/businesses/{biz1_id}/datasets/{ds_id}/mapping",
                headers=headers,
                json={
                    "date_column": "InvoiceDate",
                    "product_column": "StockCode",
                    "quantity_column": "Quantity",
                },
            )
            assert mp.status_code == 200

            proc = client.post(
                f"/businesses/{biz1_id}/datasets/{ds_id}/process",
                headers=headers,
            )
            assert proc.status_code == 200

            # 5-9. Products, forecast, evaluation, AI insights
            prods = client.get(
                f"/businesses/{biz1_id}/datasets/{ds_id}/products",
                headers=headers,
            )
            assert prods.status_code == 200
            assert "SKU_A" in prods.json()["products"]

            fc = client.get(
                f"/businesses/{biz1_id}/datasets/{ds_id}/products/SKU_A/forecasts?horizon=3",
                headers=headers,
            )
            assert fc.status_code == 200
            assert len(fc.json()["forecasts"]) == 3

            ev = client.get(
                f"/businesses/{biz1_id}/datasets/{ds_id}/products/SKU_A/evaluation",
                headers=headers,
            )
            assert ev.status_code == 200
            assert len(ev.json()["metrics"]) == 3

            ai = client.post(
                f"/businesses/{biz1_id}/datasets/{ds_id}/products/SKU_A/ai-insights",
                headers=headers,
            )
            assert ai.status_code == 200
            assert ai.json()["status"] == "ok"

            # 10-11. Create second workspace and verify isolation
            biz2 = client.post(
                "/businesses",
                headers=headers,
                json={"business_name": "Journey Store 2"},
            )
            assert biz2.status_code == 201
            biz2_id = biz2.json()["business_id"]
            assert (
                client.get(
                    f"/businesses/{biz2_id}/datasets", headers=headers
                ).json()
                == []
            )

            # 12-13. Add member and verify member permissions
            add_m = client.post(
                f"/businesses/{biz1_id}/members",
                headers=headers,
                json={"email": "teammate@example.com", "role": "member"},
            )
            assert add_m.status_code == 201
            assert (
                client.get(
                    f"/businesses/{biz1_id}/datasets", headers=member_headers
                ).status_code
                == 200
            )
            assert (
                client.delete(
                    f"/businesses/{biz1_id}/datasets/{ds_id}",
                    headers=member_headers,
                ).status_code
                == 403
            )
    finally:
        app.dependency_overrides.clear()
        engine_1.dispose()

    # 15-17. Simulated backend restart & sign in again
    engine_2, factory_2 = _make_engine_and_factory(db_path)

    def override_2():
        db = factory_2()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_2
    try:
        with TestClient(app) as client2:
            login = client2.post(
                "/auth/login",
                json={
                    "email": "founder@example.com",
                    "password": "Password123!",
                },
            )
            assert login.status_code == 200
            headers2 = {"Authorization": f"Bearer {login.json()['access_token']}"}
            businesses = client2.get("/businesses", headers=headers2).json()
            assert len(businesses) == 2
            datasets = client2.get(
                f"/businesses/{biz1_id}/datasets", headers=headers2
            ).json()
            assert len(datasets) == 1
    finally:
        app.dependency_overrides.clear()
        engine_2.dispose()
