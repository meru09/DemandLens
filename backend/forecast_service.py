
import pandas as pd

from ml.forecast_baseline import (
    moving_average_forecast,
)
from ml.forecast_models import (
    evaluate_and_select_model,
    forecast_product_with_intelligence,
)


def forecast_product(
    sales: pd.DataFrame,
    stock_code: str
) -> dict[str, str | float]:
    product_sales = sales[
        sales["StockCode"] == stock_code
    ].copy()

    if product_sales.empty:
        raise ValueError("Product not found.")

    prediction = moving_average_forecast(
        product_sales,
        window=3
    )

    
    last_week = pd.to_datetime(
        product_sales["InvoiceDate"]
    ).max()

    forecast_week = last_week + pd.Timedelta(weeks=1)

    return {
        "stock_code": stock_code,
        "forecast_date": forecast_week.strftime("%Y-%m-%d"),
        "predicted_units": prediction,
        "model": "moving_average_3"
    }


def forecast_product_horizon(
    sales: pd.DataFrame,
    stock_code: str,
    horizon: int = 3
) -> dict:
    if not 1 <= horizon <= 3:
        raise ValueError("Forecast horizon must be between 1 and 3 weeks.")

    product_sales = sales[
        sales["StockCode"] == stock_code
    ].copy()

    if product_sales.empty:
        raise ValueError("Product not found.")

    dataset_end_date = pd.to_datetime(sales["InvoiceDate"]).max()

    return forecast_product_with_intelligence(
        product_sales=product_sales,
        stock_code=stock_code,
        horizon=horizon,
        dataset_end_date=dataset_end_date,
    )


def evaluate_product_forecast(
    sales: pd.DataFrame,
    stock_code: str,
    max_horizon: int = 3
) -> dict:
    product_sales = sales[
        sales["StockCode"] == stock_code
    ].copy()

    if product_sales.empty:
        raise ValueError("Product not found.")

    dataset_end_date = pd.to_datetime(sales["InvoiceDate"]).max()

    result = evaluate_and_select_model(
        product_sales=product_sales,
        max_horizon=max_horizon,
        train_ratio=0.8,
        dataset_end_date=dataset_end_date,
    )

    return {
        "stock_code": stock_code,
        "evaluation_method": "rolling_origin_last_20_percent",
        "selected_model": result["selected_model"],
        "selected_model_label": result["selected_model_label"],
        "selection_reason": result["selection_reason"],
        "data_sufficiency": result["data_sufficiency"],
        "reliability": result["reliability"],
        "metrics": result["horizon_metrics"],
        "model_comparisons": result["model_comparisons"],
    }

