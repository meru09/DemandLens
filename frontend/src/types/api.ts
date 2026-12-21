export type WeeklySale = {
  InvoiceDate: string;
  UnitsSold: number;
};

export type ProductHistoryResponse = {
  stock_code: string;
  total_weeks: number;
  history: WeeklySale[];
};

export type ForecastResponse = {
  stock_code: string;
  forecast_date: string;
  predicted_units: number;
  model: string;
};

export type ForecastPoint = {
  forecast_date: string;
  predicted_units: number;
  lower_bound?: number | null;
  upper_bound?: number | null;
};

export type DataSufficiencyInfo = {
  total_weeks: number;
  non_zero_weeks: number;
  zero_share: number;
  level: string;
  warnings: string[];
};

export type ForecastReliabilityInfo = {
  level: string;
  summary: string;
};

export type BusinessInsightsInfo = {
  demand_trend: string;
  trend_change_pct: number;
  trend_summary: string;
  unusual_movement: boolean;
  unusual_movement_detail: string;
  monitoring_priority: string;
  recommended_actions: string[];
};

export type ForecastHorizonResponse = {
  stock_code: string;
  forecast_origin: string;
  model: string;
  model_label?: string | null;
  selection_reason?: string | null;
  horizon_weeks: number;
  forecasts: ForecastPoint[];
  data_sufficiency?: DataSufficiencyInfo | null;
  reliability?: ForecastReliabilityInfo | null;
  business_insights?: BusinessInsightsInfo | null;
};

export type ForecastHorizonMetric = {
  horizon_weeks: number;
  evaluation_origins: number;
  naive_mae: number | null;
  naive_rmse: number | null;
  moving_average_mae: number | null;
  moving_average_rmse: number | null;
  selected_model_mae?: number | null;
  selected_model_rmse?: number | null;
  selected_model_wape?: number | null;
  selected_model_mase?: number | null;
};

export type ModelComparisonEntry = {
  model: string;
  label: string;
  eligible: boolean;
  reason?: string | null;
  overall_mae?: number | null;
  overall_rmse?: number | null;
  overall_wape?: number | null;
  overall_mase?: number | null;
  is_selected: boolean;
};

export type BacktestComparisonPoint = {
  week_date: string;
  origin_date: string;
  horizon_weeks: number;
  actual_units: number;
  predicted_units: number;
  naive_units: number;
  error_units: number;
  abs_error: number;
  pct_error: number | null;
};

export type ProductForecastEvaluationResponse = {
  stock_code: string;
  evaluation_method: string;
  selected_model?: string | null;
  selected_model_label?: string | null;
  selection_reason?: string | null;
  data_sufficiency?: DataSufficiencyInfo | null;
  reliability?: ForecastReliabilityInfo | null;
  metrics: ForecastHorizonMetric[];
  model_comparisons?: ModelComparisonEntry[] | null;
  comparisons?: BacktestComparisonPoint[];
  comparisons_by_horizon?: Record<number, BacktestComparisonPoint[]>;
};

export type ProductSearchResponse = {
  query: string;
  total_matches: number;
  products: string[];
};

export type DashboardSummaryResponse = {
  dataset_start: string;
  dataset_end: string;
  weeks: number;
  total_units_sold: number;
  total_products: number;
  total_transactions: number;
  average_units_per_week: number;
};

export type ProductsResponse = {
  total_products: number;
  products: string[];
};


export type AuthUser = {
  id: number;
  email: string;
  created_at: string;
};

export type AuthBusiness = {
  id: number;
  business_name: string;
};

export type RegisterResponse = {
  access_token: string;
  token_type: string;
  user: AuthUser;
  business: AuthBusiness;
};

export type LoginResponse = {
  access_token: string;
  token_type: string;
  user: AuthUser;
};

export type BusinessMembership = {
  business_id: number;
  business_name: string;
  role: "owner" | "member";
  status?: "APPROVED" | "PENDING";
};

export type BusinessMemberDetail = {
  user_id: number;
  email: string;
  role: "owner" | "member";
  status?: "APPROVED" | "PENDING";
  created_at?: string | null;
};

export type DatasetListItem = {
  dataset_id: number;
  original_filename: string;
  status: string;
  row_count?: number | null;
  date_column?: string | null;
  product_column?: string | null;
  quantity_column?: string | null;
  error_message?: string | null;
  uploaded_at: string;
};

export type BusinessProductsResponse = {
  business_id: number;
  dataset_id: number;
  total_products: number;
  products: string[];
};

export type BusinessSalesHistoryPoint = {
  week_ending: string;
  units_sold: number;
};

export type BusinessSalesHistoryResponse = {
  business_id: number;
  dataset_id: number;
  stock_code: string;
  total_weeks: number;
  history: BusinessSalesHistoryPoint[];
};


export type DatasetUploadResponse = {
  dataset_id: number;
  business_id: number;
  original_filename: string;
  status: string;
  uploaded_at: string;
};

export type DatasetPreviewResponse = {
  dataset_id: number;
  business_id: number;
  original_filename: string;
  status?: string;
  error_message?: string | null;
  date_column?: string | null;
  product_column?: string | null;
  quantity_column?: string | null;
  columns: string[];
  preview: Record<string, string>[];
  sample_row_count: number;
};

export type DatasetMappingRequest = {
  date_column: string;
  product_column: string;
  quantity_column: string;
};

export type DatasetMappingResponse = {
  dataset_id: number;
  business_id: number;
  date_column: string;
  product_column: string;
  quantity_column: string;
  status: string;
};

export type DatasetProcessingResponse = {
  dataset_id: number;
  business_id: number;
  status: string;
  total_rows: number;
  duplicate_rows?: number;
  retained_rows: number;
  removed_rows: number;
  cleaning_report: {
    total_rows: number;
    duplicate_rows?: number;
    retained_rows: number;
    removed_rows: number;
    [key: string]: unknown;
  };
};

export type DatasetDeleteResponse = {
  dataset_id: number;
  business_id: number;
  deleted: boolean;
};

export type GeminiInsightPayload = {
  historical_summary: string;
  forecast_explanation: string;
  anomalies_and_risks: string;
  recommendations: string[];
};

export type ProductAiInsightsResponse = {
  stock_code: string;
  model: string;
  status: "ok" | "unavailable" | "error";
  fallback_used: boolean;
  message: string;
  insights: GeminiInsightPayload;
  grounded_metrics: {
    total_weeks: number;
    average_weekly_units: number;
    selected_model: string;
    reliability_level?: string | null;
  };
};
