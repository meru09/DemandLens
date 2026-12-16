import pandas as pd
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from backend.database import Base, get_db
from backend.gemini_insights import (
    GeminiInsightSections,
    build_grounded_context,
)
from backend.main import app


@pytest.fixture
def test_session_factory():
    test_engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=test_engine)
    testing_session = sessionmaker(
        bind=test_engine, autoflush=False, autocommit=False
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


def _create_processed_dataset(client, monkeypatch, tmp_path, email="owner@example.com"):
    monkeypatch.setattr("backend.business.UPLOAD_DIR", tmp_path / "uploads")
    monkeypatch.setattr("backend.business.PROJECT_ROOT", tmp_path)
    monkeypatch.setattr("backend.gemini_insights.PROJECT_ROOT", tmp_path)

    reg = client.post(
        "/auth/register",
        json={
            "email": email,
            "password": "DemandLens123!",
            "business_name": "Meru Retail",
        },
    )
    assert reg.status_code == 201
    token = reg.json()["access_token"]
    business_id = reg.json()["business"]["id"]
    headers = {"Authorization": f"Bearer {token}"}

    csv_content = (
        "InvoiceDate,StockCode,Quantity\n"
        "2025-01-06,SKU100,10\n"
        "2025-01-13,SKU100,14\n"
        "2025-01-20,SKU100,12\n"
        "2025-01-27,SKU100,16\n"
        "2025-02-03,SKU100,18\n"
        "2025-02-10,SKU100,20\n"
    )
    up = client.post(
        f"/businesses/{business_id}/datasets/upload",
        headers=headers,
        files={"file": ("sales.csv", csv_content.encode("utf-8"), "text/csv")},
    )
    assert up.status_code == 201
    dataset_id = up.json()["dataset_id"]

    mp = client.put(
        f"/businesses/{business_id}/datasets/{dataset_id}/mapping",
        headers=headers,
        json={
            "date_column": "InvoiceDate",
            "product_column": "StockCode",
            "quantity_column": "Quantity",
        },
    )
    assert mp.status_code == 200

    proc = client.post(
        f"/businesses/{business_id}/datasets/{dataset_id}/process",
        headers=headers,
    )
    assert proc.status_code == 200
    return headers, business_id, dataset_id


def test_build_grounded_context_assembles_verified_metrics():
    sales = pd.DataFrame(
        {
            "InvoiceDate": pd.date_range("2025-01-06", periods=6, freq="W-SUN"),
            "StockCode": ["SKU100"] * 6,
            "UnitsSold": [10.0, 14.0, 12.0, 16.0, 18.0, 20.0],
        }
    )
    ctx = build_grounded_context("Meru Retail", "SKU100", sales)

    assert ctx["business_name"] == "Meru Retail"
    assert ctx["stock_code"] == "SKU100"
    assert ctx["history_summary"]["total_weeks"] == 6
    assert ctx["history_summary"]["total_units_sold"] == 90.0
    assert ctx["history_summary"]["average_weekly_units"] == 15.0
    assert len(ctx["forecast"]["predictions"]) == 3
    assert len(ctx["evaluation"]["horizon_metrics"]) == 3


def test_ai_insights_requires_auth_and_enforces_tenant_isolation(
    client, monkeypatch, tmp_path
):
    headers, business_id, dataset_id = _create_processed_dataset(
        client, monkeypatch, tmp_path
    )

    unauth = client.post(
        f"/businesses/{business_id}/datasets/{dataset_id}/products/SKU100/ai-insights"
    )
    assert unauth.status_code == 401

    other = client.post(
        "/auth/register",
        json={
            "email": "other@example.com",
            "password": "DemandLens123!",
            "business_name": "Other Retail",
        },
    )
    other_headers = {"Authorization": f"Bearer {other.json()['access_token']}"}
    forbidden = client.post(
        f"/businesses/{business_id}/datasets/{dataset_id}/products/SKU100/ai-insights",
        headers=other_headers,
    )
    assert forbidden.status_code == 404

    missing_sku = client.post(
        f"/businesses/{business_id}/datasets/{dataset_id}/products/UNKNOWN/ai-insights",
        headers=headers,
    )
    assert missing_sku.status_code == 404


def test_ai_insights_missing_key_returns_structured_fallback(
    client, monkeypatch, tmp_path
):
    headers, business_id, dataset_id = _create_processed_dataset(
        client, monkeypatch, tmp_path
    )
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)

    resp = client.post(
        f"/businesses/{business_id}/datasets/{dataset_id}/products/SKU100/ai-insights",
        headers=headers,
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "unavailable"
    assert data["fallback_used"] is True
    assert "GEMINI_API_KEY" in data["message"]
    assert data["insights"]["historical_summary"]
    assert data["insights"]["forecast_explanation"]
    assert len(data["insights"]["recommendations"]) >= 1


def test_ai_insights_mocked_gemini_success(client, monkeypatch, tmp_path):
    headers, business_id, dataset_id = _create_processed_dataset(
        client, monkeypatch, tmp_path
    )
    monkeypatch.setenv("GEMINI_API_KEY", "test-fake-key-123")
    monkeypatch.setenv("GEMINI_MODEL", "gemini-4-hydrogen")

    def fake_gemini(api_key, model_name, context):
        assert api_key == "test-fake-key-123"
        assert model_name == "gemini-4-hydrogen"
        assert context["stock_code"] == "SKU100"
        return GeminiInsightSections(
            historical_summary="SKU100 grew steadily from 10 to 20 units per week.",
            forecast_explanation="W+1 to W+3 projections continue upward with low MAE.",
            anomalies_and_risks="Short 6-week history limits long-term seasonal validation.",
            recommendations=[
                "Monitor W+1 actuals against the upper prediction bound.",
                "Review weekly demand momentum before increasing commitments.",
            ],
        )

    monkeypatch.setattr(
        "backend.gemini_insights._call_gemini_structured", fake_gemini
    )

    resp = client.post(
        f"/businesses/{business_id}/datasets/{dataset_id}/products/SKU100/ai-insights",
        headers=headers,
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "ok"
    assert data["fallback_used"] is False
    assert data["model"] == "gemini-4-hydrogen"
    assert "SKU100 grew steadily" in data["insights"]["historical_summary"]
    assert len(data["insights"]["recommendations"]) == 2
    assert "test-fake-key-123" not in resp.text


def test_ai_insights_api_error_returns_structured_fallback(
    client, monkeypatch, tmp_path
):
    headers, business_id, dataset_id = _create_processed_dataset(
        client, monkeypatch, tmp_path
    )
    monkeypatch.setenv("GEMINI_API_KEY", "test-fake-key-123")

    def failing_gemini(api_key, model_name, context):
        raise RuntimeError("Upstream Gemini timeout")

    monkeypatch.setattr(
        "backend.gemini_insights._call_gemini_structured", failing_gemini
    )

    resp = client.post(
        f"/businesses/{business_id}/datasets/{dataset_id}/products/SKU100/ai-insights",
        headers=headers,
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "error"
    assert data["fallback_used"] is True
    assert data["insights"]["historical_summary"]
    assert data["insights"]["forecast_explanation"]
    assert "test-fake-key-123" not in resp.text


def test_build_genai_client_uses_default_endpoint_for_aq_keys(monkeypatch):
    from backend.gemini_insights import _build_genai_client

    captured = {}

    class DummyClient:
        def __init__(self, **kwargs):
            captured.update(kwargs)

    import google.genai as genai_mod

    monkeypatch.setattr(genai_mod, "Client", DummyClient)

    _build_genai_client("AQ.Ab8testkey")
    assert "vertexai" not in captured
    assert captured.get("api_key") == "AQ.Ab8testkey"

    captured.clear()
    _build_genai_client("AIzaSyTestKey")
    assert "vertexai" not in captured
    assert captured.get("api_key") == "AIzaSyTestKey"


class _FakeApiError(Exception):
    def __init__(self, code: int, status: str, message: str):
        super().__init__(message)
        self.code = code
        self.status = status


class _FakeModels:
    def __init__(self, handler):
        self._handler = handler

    def generate_content(self, model, contents, config):
        return self._handler(model, contents, config)


class _FakeClient:
    def __init__(self, handler):
        self.models = _FakeModels(handler)


class _FakeResponse:
    def __init__(self, text: str | None):
        self.text = text


def _valid_sections_json() -> str:
    return GeminiInsightSections(
        historical_summary="SKU100 averaged 15.0 units/week across 6 weeks.",
        forecast_explanation="Projected demand rises from 16 to 18 units across W+1 to W+3.",
        anomalies_and_risks="Short 6-week history limits seasonal validation.",
        recommendations=[
            "Track W+1 actuals against the forecast.",
            "Review demand momentum weekly.",
        ],
    ).model_dump_json()


def test_primary_503_secondary_model_succeeds(monkeypatch):
    from backend.gemini_insights import _call_gemini_structured

    monkeypatch.setenv("GEMINI_FALLBACK_MODELS", "gemini-3.5-flash-lite,gemini-2.5-flash")
    monkeypatch.setattr("backend.gemini_insights.time.sleep", lambda _s: None)

    calls = []

    def handler(model, contents, config):
        calls.append(model)
        if model == "gemini-4-hydrogen":
            raise _FakeApiError(503, "UNAVAILABLE", "High demand")
        return _FakeResponse(_valid_sections_json())

    monkeypatch.setattr(
        "backend.gemini_insights._build_genai_client",
        lambda _key: _FakeClient(handler),
    )

    result = _call_gemini_structured("fake-key", "gemini-4-hydrogen", {"stock_code": "SKU100"})
    assert result.historical_summary.startswith("SKU100")
    assert calls == ["gemini-4-hydrogen", "gemini-4-hydrogen", "gemini-3.5-flash-lite"]


def test_all_models_503_returns_deterministic_fallback(client, monkeypatch, tmp_path):
    headers, business_id, dataset_id = _create_processed_dataset(
        client, monkeypatch, tmp_path
    )
    monkeypatch.setenv("GEMINI_API_KEY", "AIza-secret-test-key")
    monkeypatch.setenv("GEMINI_MODEL", "gemini-4-hydrogen")
    monkeypatch.setenv("GEMINI_FALLBACK_MODELS", "gemini-3.5-flash-lite")
    monkeypatch.setattr("backend.gemini_insights.time.sleep", lambda _s: None)

    calls = []

    def handler(model, contents, config):
        calls.append(model)
        raise _FakeApiError(503, "UNAVAILABLE", "Model overloaded")

    monkeypatch.setattr(
        "backend.gemini_insights._build_genai_client",
        lambda _key: _FakeClient(handler),
    )

    resp = client.post(
        f"/businesses/{business_id}/datasets/{dataset_id}/products/SKU100/ai-insights",
        headers=headers,
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "error"
    assert data["fallback_used"] is True
    assert data["insights"]["historical_summary"]
    assert len(data["insights"]["recommendations"]) >= 1
    assert calls == [
        "gemini-4-hydrogen",
        "gemini-4-hydrogen",
        "gemini-3.5-flash-lite",
        "gemini-3.5-flash-lite",
    ]
    assert "AIza-secret-test-key" not in resp.text


def test_429_quota_error_falls_back_gracefully(client, monkeypatch, tmp_path):
    headers, business_id, dataset_id = _create_processed_dataset(
        client, monkeypatch, tmp_path
    )
    monkeypatch.setenv("GEMINI_API_KEY", "AIza-quota-key")
    monkeypatch.setenv("GEMINI_MODEL", "gemini-4-hydrogen")
    monkeypatch.setenv("GEMINI_FALLBACK_MODELS", "gemini-3.5-flash-lite")
    monkeypatch.setattr("backend.gemini_insights.time.sleep", lambda _s: None)

    def handler(model, contents, config):
        raise _FakeApiError(429, "RESOURCE_EXHAUSTED", "Quota exceeded")

    monkeypatch.setattr(
        "backend.gemini_insights._build_genai_client",
        lambda _key: _FakeClient(handler),
    )

    resp = client.post(
        f"/businesses/{business_id}/datasets/{dataset_id}/products/SKU100/ai-insights",
        headers=headers,
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "error"
    assert data["fallback_used"] is True
    assert "AIza-quota-key" not in resp.text


def test_invalid_api_key_fails_fast_without_retrying_or_leaking(
    client, monkeypatch, tmp_path, caplog
):
    headers, business_id, dataset_id = _create_processed_dataset(
        client, monkeypatch, tmp_path
    )
    monkeypatch.setenv("GEMINI_API_KEY", "AIza-invalid-secret-key")
    monkeypatch.setenv("GEMINI_MODEL", "gemini-4-hydrogen")
    monkeypatch.setenv("GEMINI_FALLBACK_MODELS", "gemini-3.5-flash-lite,gemini-2.5-flash")
    monkeypatch.setattr("backend.gemini_insights.time.sleep", lambda _s: None)

    calls = []

    def handler(model, contents, config):
        calls.append(model)
        raise _FakeApiError(401, "UNAUTHENTICATED", "API key not valid")

    monkeypatch.setattr(
        "backend.gemini_insights._build_genai_client",
        lambda _key: _FakeClient(handler),
    )

    with caplog.at_level("WARNING"):
        resp = client.post(
            f"/businesses/{business_id}/datasets/{dataset_id}/products/SKU100/ai-insights",
            headers=headers,
        )

    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "error"
    assert data["fallback_used"] is True
    assert calls == ["gemini-4-hydrogen"]
    assert "AIza-invalid-secret-key" not in resp.text
    assert "AIza-invalid-secret-key" not in caplog.text
    assert "authentication/permission" in caplog.text


def test_invalid_model_404_skips_retry_and_uses_fallback(monkeypatch):
    from backend.gemini_insights import _call_gemini_structured

    monkeypatch.setenv("GEMINI_FALLBACK_MODELS", "gemini-3.5-flash-lite")
    monkeypatch.setattr("backend.gemini_insights.time.sleep", lambda _s: None)

    calls = []

    def handler(model, contents, config):
        calls.append(model)
        if model == "nonexistent-model":
            raise _FakeApiError(404, "NOT_FOUND", "Model not found")
        return _FakeResponse(_valid_sections_json())

    monkeypatch.setattr(
        "backend.gemini_insights._build_genai_client",
        lambda _key: _FakeClient(handler),
    )

    result = _call_gemini_structured("fake-key", "nonexistent-model", {"stock_code": "SKU100"})
    assert result.historical_summary.startswith("SKU100")
    assert calls == ["nonexistent-model", "gemini-3.5-flash-lite"]


def test_timeout_and_malformed_response_fall_back_to_next_model(monkeypatch):
    from backend.gemini_insights import _call_gemini_structured

    monkeypatch.setenv(
        "GEMINI_FALLBACK_MODELS",
        "gemini-3.5-flash-lite,gemini-3.8-flash",
    )
    monkeypatch.setattr("backend.gemini_insights.time.sleep", lambda _s: None)

    calls = []

    def handler(model, contents, config):
        calls.append(model)
        if model == "gemini-4-hydrogen":
            raise _FakeApiError(504, "DEADLINE_EXCEEDED", "Gateway timeout")
        if model == "gemini-3.5-flash-lite":
            return _FakeResponse("{not valid json")
        return _FakeResponse(_valid_sections_json())

    monkeypatch.setattr(
        "backend.gemini_insights._build_genai_client",
        lambda _key: _FakeClient(handler),
    )

    result = _call_gemini_structured("fake-key", "gemini-4-hydrogen", {"stock_code": "SKU100"})
    assert result.historical_summary.startswith("SKU100")
    assert calls == [
        "gemini-4-hydrogen",
        "gemini-4-hydrogen",
        "gemini-3.5-flash-lite",
        "gemini-3.8-flash",
    ]
