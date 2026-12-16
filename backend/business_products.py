
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from backend.business import get_current_business
from backend.business_data import load_business_dataset
from backend.database import get_db
from backend.forecast_service import (
    evaluate_product_forecast,
    forecast_product_horizon,
)
from backend.gemini_insights import generate_product_ai_insights
from backend.models import Business
from backend.schemas import (
    BusinessProductsResponse,
    BusinessSalesHistoryPoint,
    BusinessSalesHistoryResponse,
    ForecastHorizonResponse,
    ProductAiInsightsResponse,
    ProductForecastEvaluationResponse,
)


router = APIRouter(
    prefix="/businesses/{business_id}/datasets/{dataset_id}",
    tags=["Business Products"],
)


@router.get(
    "/products",
    response_model=BusinessProductsResponse,
)
def get_business_products(
    business_id: int,
    dataset_id: int,
    current_business: Business = Depends(get_current_business),
    db: Session = Depends(get_db),
):
    sales = load_business_dataset(
        db,
        current_business.id,
        dataset_id,
    )

    products = sorted(
        sales["StockCode"].dropna().unique().tolist()
    )

    return BusinessProductsResponse(
        business_id=current_business.id,
        dataset_id=dataset_id,
        total_products=len(products),
        products=products,
    )


@router.get(
    "/products/{stock_code}/history",
    response_model=BusinessSalesHistoryResponse,
)
def get_business_product_history(
    business_id: int,
    dataset_id: int,
    stock_code: str,
    current_business: Business = Depends(get_current_business),
    db: Session = Depends(get_db),
):
    sales = load_business_dataset(
        db,
        current_business.id,
        dataset_id,
    )

    product_history = (
        sales[sales["StockCode"] == stock_code]
        .sort_values("InvoiceDate")
    )

    if product_history.empty:
        raise HTTPException(
            status_code=404,
            detail="Product not found in this dataset.",
        )

    history = [
        BusinessSalesHistoryPoint(
            week_ending=row.InvoiceDate.date(),
            units_sold=float(row.UnitsSold),
        )
        for row in product_history.itertuples(index=False)
    ]

    return BusinessSalesHistoryResponse(
        business_id=current_business.id,
        dataset_id=dataset_id,
        stock_code=stock_code,
        total_weeks=len(history),
        history=history,
    )


@router.get(
    "/products/{stock_code}/forecasts",
    response_model=ForecastHorizonResponse,
)
def get_business_product_forecasts(
    business_id: int,
    dataset_id: int,
    stock_code: str,
    horizon: int = Query(default=3, ge=1, le=3),
    current_business: Business = Depends(get_current_business),
    db: Session = Depends(get_db),
):
    sales = load_business_dataset(
        db,
        current_business.id,
        dataset_id,
    )

    try:
        return forecast_product_horizon(
            sales,
            stock_code,
            horizon,
        )
    except ValueError as error:
        message = str(error)

        if message == "Product not found.":
            raise HTTPException(
                status_code=404,
                detail=message,
            )

        raise HTTPException(
            status_code=422,
            detail=message,
        )


@router.post(
    "/products/{stock_code}/ai-insights",
    response_model=ProductAiInsightsResponse,
)
def generate_business_product_ai_insights(
    business_id: int,
    dataset_id: int,
    stock_code: str,
    current_business: Business = Depends(get_current_business),
    db: Session = Depends(get_db),
):
    sales = load_business_dataset(
        db,
        current_business.id,
        dataset_id,
    )

    try:
        return generate_product_ai_insights(
            business_name=current_business.business_name,
            stock_code=stock_code,
            sales=sales,
        )
    except ValueError as error:
        message = str(error)

        if message == "Product not found.":
            raise HTTPException(
                status_code=404,
                detail=message,
            )

        raise HTTPException(
            status_code=422,
            detail=message,
        )


@router.get(
    "/products/{stock_code}/evaluation",
    response_model=ProductForecastEvaluationResponse,
)
def get_business_product_forecast_evaluation(
    business_id: int,
    dataset_id: int,
    stock_code: str,
    current_business: Business = Depends(get_current_business),
    db: Session = Depends(get_db),
):
    sales = load_business_dataset(
        db,
        current_business.id,
        dataset_id,
    )

    try:
        return evaluate_product_forecast(
            sales,
            stock_code,
        )
    except ValueError as error:
        message = str(error)

        if message == "Product not found.":
            raise HTTPException(
                status_code=404,
                detail=message,
            )

        raise HTTPException(
            status_code=422,
            detail=message,
        )


@router.post(
    "/products/{stock_code}/ai-insights",
    response_model=ProductAiInsightsResponse,
)
def generate_business_product_ai_insights(
    business_id: int,
    dataset_id: int,
    stock_code: str,
    current_business: Business = Depends(get_current_business),
    db: Session = Depends(get_db),
):
    sales = load_business_dataset(
        db,
        current_business.id,
        dataset_id,
    )

    try:
        return generate_product_ai_insights(
            business_name=current_business.business_name,
            stock_code=stock_code,
            sales=sales,
        )
    except ValueError as error:
        message = str(error)

        if message == "Product not found.":
            raise HTTPException(
                status_code=404,
                detail=message,
            )

        raise HTTPException(
            status_code=422,
            detail=message,
        )
