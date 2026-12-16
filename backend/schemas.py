
from datetime import date
from pydantic import BaseModel


class ForecastResponse(BaseModel):
    stock_code: str
    forecast_date: date
    predicted_units: float
    model: str


class ForecastPoint(BaseModel):
    forecast_date: date
    predicted_units: float
    lower_bound: float | None = None
    upper_bound: float | None = None


class DataSufficiencyInfo(BaseModel):
    total_weeks: int
    non_zero_weeks: int
    zero_share: float
    dormant: bool = False
    trailing_inactive_weeks: int = 0
    level: str
    warnings: list[str]


class ForecastReliabilityInfo(BaseModel):
    level: str
    summary: str


class BusinessInsightsInfo(BaseModel):
    demand_trend: str
    trend_change_pct: float
    trend_summary: str
    unusual_movement: bool
    unusual_movement_detail: str
    monitoring_priority: str
    recommended_actions: list[str]


class ForecastHorizonResponse(BaseModel):
    stock_code: str
    forecast_origin: date
    model: str
    model_label: str | None = None
    selection_reason: str | None = None
    horizon_weeks: int
    forecasts: list[ForecastPoint]
    data_sufficiency: DataSufficiencyInfo | None = None
    reliability: ForecastReliabilityInfo | None = None
    business_insights: BusinessInsightsInfo | None = None


class ForecastHorizonMetrics(BaseModel):
    horizon_weeks: int
    evaluation_origins: int
    naive_mae: float | None
    naive_rmse: float | None
    moving_average_mae: float | None
    moving_average_rmse: float | None
    selected_model_mae: float | None = None
    selected_model_rmse: float | None = None
    selected_model_wape: float | None = None
    selected_model_mase: float | None = None


class ModelComparisonEntry(BaseModel):
    model: str
    label: str
    eligible: bool
    reason: str | None = None
    overall_mae: float | None = None
    overall_rmse: float | None = None
    overall_wape: float | None = None
    overall_mase: float | None = None
    is_selected: bool


class ProductForecastEvaluationResponse(BaseModel):
    stock_code: str
    evaluation_method: str
    selected_model: str | None = None
    selected_model_label: str | None = None
    selection_reason: str | None = None
    data_sufficiency: DataSufficiencyInfo | None = None
    reliability: ForecastReliabilityInfo | None = None
    metrics: list[ForecastHorizonMetrics]
    model_comparisons: list[ModelComparisonEntry] | None = None


class ProductSearchResponse(BaseModel):
    query: str
    total_matches: int
    products: list[str]


class DashboardSummaryResponse(BaseModel):
    dataset_start: date
    dataset_end: date
    weeks: int
    total_units_sold: int
    total_products: int
    total_transactions: int
    average_units_per_week: float


class BusinessProductsResponse(BaseModel):
    business_id: int
    dataset_id: int
    total_products: int
    products: list[str]


class BusinessSalesHistoryPoint(BaseModel):
    week_ending: date
    units_sold: float


class BusinessSalesHistoryResponse(BaseModel):
    business_id: int
    dataset_id: int
    stock_code: str
    total_weeks: int
    history: list[BusinessSalesHistoryPoint]


class GeminiInsightPayload(BaseModel):
    historical_summary: str
    forecast_explanation: str
    anomalies_and_risks: str
    recommendations: list[str]


class GroundedInsightMetrics(BaseModel):
    total_weeks: int
    average_weekly_units: float
    selected_model: str
    reliability_level: str | None = None


class ProductAiInsightsResponse(BaseModel):
    stock_code: str
    model: str
    status: str
    fallback_used: bool
    message: str
    insights: GeminiInsightPayload
    grounded_metrics: GroundedInsightMetrics
