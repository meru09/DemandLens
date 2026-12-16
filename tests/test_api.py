import pytest
from fastapi.testclient import TestClient
from backend.auth import get_current_user
from backend.main import app
from backend.models import User
import pandas as pd
from unittest.mock import patch


@pytest.fixture(autouse=True)
def override_legacy_auth():
    app.dependency_overrides[get_current_user] = lambda: User(
        id=1, email="test@demandlens.com", password_hash="hashed"
    )
    yield
    app.dependency_overrides.pop(get_current_user, None)


client = TestClient(app)


@pytest.fixture(autouse=True)
def mock_legacy_sales_data():
    dates = pd.date_range(end="2011-04-24", periods=12, freq="W-SUN").strftime("%Y-%m-%d").tolist()
    rows = [
        {"StockCode": "10002", "InvoiceDate": d, "UnitsSold": 21.0}
        for d in dates
    ]
    for i in range(1, 12):
        rows.append({"StockCode": f"SKU{i:04d}", "InvoiceDate": dates[-1], "UnitsSold": 10.0 + i})
    sample_df = pd.DataFrame(rows)
    with patch("backend.main.load_sales_data", return_value=sample_df):
        yield


def test_legacy_product_routes_require_authentication():
    app.dependency_overrides.pop(get_current_user, None)
    unauth_client = TestClient(app)
    assert unauth_client.get("/products").status_code == 401
    assert unauth_client.get("/dashboard/summary").status_code == 401
    assert unauth_client.get("/products/10002/forecasts").status_code == 401


def test_health_endpoint():
    response = client.get("/health")

    assert response.status_code == 200

    assert response.json() == {
        "status": "healthy",
        "service": "DemandLens API"
    }


def test_get_products():
    response = client.get("/products")

    assert response.status_code == 200

    data = response.json()

    assert data["total_products"] == 12
    assert len(data["products"]) == 10
    assert "10002" in data["products"]



def test_product_history():
    response = client.get("/products/10002/history")

    assert response.status_code == 200

    data = response.json()

    assert data["stock_code"] == "10002"
    assert data["total_weeks"] == 12
    assert len(data["history"]) == 12

    first_week = data["history"][0]

    assert first_week["InvoiceDate"] == "2011-02-06"
    assert first_week["UnitsSold"] == 21.0



def test_product_not_found():
    response = client.get(
        "/products/INVALID123/history"
    )

    assert response.status_code == 404

    assert response.json() == {
        "detail": "Product 'INVALID123' not found"
    }



def test_product_forecast():
    response = client.get(
        "/products/10002/forecast"
    )

    assert response.status_code == 200

    data = response.json()

    assert data["stock_code"] == "10002"
    assert data["forecast_date"] == "2011-05-01"
    assert data["predicted_units"] == 21.0
    assert data["model"] == "moving_average_3"



def test_forecast_invalid_product():
    response = client.get(
        "/products/INVALID123/forecast"
    )

    assert response.status_code == 404

    data = response.json()

    assert data["detail"] == "Product not found."



def test_forecast_insufficient_history():
    sales = pd.DataFrame({
        "StockCode": ["TEST01", "TEST01"],
        "InvoiceDate": [
            "2026-01-04",
            "2026-01-11"
        ],
        "UnitsSold": [20, 30]
    })

    with patch(
        "backend.main.load_sales_data",
        return_value=sales
    ):
        response = client.get(
            "/products/TEST01/forecast"
        )

    assert response.status_code == 422

    assert response.json()["detail"] == (
        "At least 3 weeks of sales are required."
    )


def test_search_products():
    response = client.get(
        "/products/search",
        params={"q": "10002", "limit": 5}
    )

    assert response.status_code == 200
    data = response.json()
    assert data["query"] == "10002"
    assert data["total_matches"] >= 1
    assert "10002" in data["products"]
    assert len(data["products"]) <= 5


def test_three_week_forecast_preserves_existing_one_week_result():
    one_week = client.get("/products/10002/forecast")
    response = client.get("/products/10002/forecasts")

    assert one_week.status_code == 200
    assert response.status_code == 200

    data = response.json()
    assert data["stock_code"] == "10002"
    assert data["forecast_origin"] == "2011-04-24"
    assert data["horizon_weeks"] == 3
    assert [point["forecast_date"] for point in data["forecasts"]] == [
        "2011-05-01",
        "2011-05-08",
        "2011-05-15"
    ]
    assert len(data["forecasts"]) == 3


def test_three_week_forecast_rejects_unsupported_horizon():
    response = client.get(
        "/products/10002/forecasts",
        params={"horizon": 4}
    )

    assert response.status_code == 422


def test_product_forecast_evaluation_reports_three_leads():
    response = client.get("/products/10002/evaluation")

    assert response.status_code == 200
    data = response.json()
    assert data["stock_code"] == "10002"
    assert data["evaluation_method"] == (
        "rolling_origin_last_20_percent"
    )
    assert [metric["horizon_weeks"] for metric in data["metrics"]] == [
        1,
        2,
        3
    ]
    assert all(
        metric["evaluation_origins"] > 0
        for metric in data["metrics"]
    )


def test_dashboard_summary_uses_real_aggregates():
    weekly_sales = pd.DataFrame({
        "StockCode": ["A", "A", "B"],
        "InvoiceDate": [
            "2026-01-04",
            "2026-01-11",
            "2026-01-11"
        ],
        "UnitsSold": [10, 20, 5]
    })
    cleaned_sales = pd.DataFrame({
        "Invoice": ["100", "101", "101", "102"]
    })

    with (
        patch(
            "backend.main.load_sales_data",
            return_value=weekly_sales
        ),
        patch(
            "backend.main.load_cleaned_sales_data",
            return_value=cleaned_sales
        )
    ):
        response = client.get("/dashboard/summary")

    assert response.status_code == 200
    assert response.json() == {
        "dataset_start": "2026-01-04",
        "dataset_end": "2026-01-11",
        "weeks": 2,
        "total_units_sold": 35,
        "total_products": 2,
        "total_transactions": 3,
        "average_units_per_week": 17.5
    }
