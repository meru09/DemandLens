import { fetchAuthenticatedJson } from "@/lib/api";
import type {
  BusinessProductsResponse,
  BusinessSalesHistoryResponse,
  ForecastHorizonResponse,
  ProductAiInsightsResponse,
  ProductForecastEvaluationResponse,
  ProductHistoryResponse,
} from "@/types/api";

export async function fetchBusinessProducts(
  businessId: number,
  datasetId: number,
  token: string,
  signal?: AbortSignal
): Promise<BusinessProductsResponse> {
  return fetchAuthenticatedJson<BusinessProductsResponse>(
    `/businesses/${businessId}/datasets/${datasetId}/products`,
    token,
    { signal }
  );
}

export async function fetchBusinessProductHistory(
  businessId: number,
  datasetId: number,
  stockCode: string,
  token: string,
  signal?: AbortSignal
): Promise<ProductHistoryResponse> {
  const encodedSku = encodeURIComponent(stockCode);
  const res = await fetchAuthenticatedJson<BusinessSalesHistoryResponse>(
    `/businesses/${businessId}/datasets/${datasetId}/products/${encodedSku}/history`,
    token,
    { signal }
  );

  return {
    stock_code: res.stock_code,
    total_weeks: res.total_weeks,
    history: res.history.map((point) => ({
      InvoiceDate: point.week_ending,
      UnitsSold: point.units_sold,
    })),
  };
}

export async function fetchBusinessProductForecast(
  businessId: number,
  datasetId: number,
  stockCode: string,
  token: string,
  horizon = 3,
  signal?: AbortSignal
): Promise<ForecastHorizonResponse> {
  const encodedSku = encodeURIComponent(stockCode);
  return fetchAuthenticatedJson<ForecastHorizonResponse>(
    `/businesses/${businessId}/datasets/${datasetId}/products/${encodedSku}/forecasts?horizon=${horizon}`,
    token,
    { signal }
  );
}

export async function fetchBusinessProductEvaluation(
  businessId: number,
  datasetId: number,
  stockCode: string,
  token: string,
  signal?: AbortSignal
): Promise<ProductForecastEvaluationResponse> {
  const encodedSku = encodeURIComponent(stockCode);
  return fetchAuthenticatedJson<ProductForecastEvaluationResponse>(
    `/businesses/${businessId}/datasets/${datasetId}/products/${encodedSku}/evaluation`,
    token,
    { signal }
  );
}

export async function fetchBusinessProductAiInsights(
  businessId: number,
  datasetId: number,
  stockCode: string,
  token: string,
  signal?: AbortSignal
): Promise<ProductAiInsightsResponse> {
  const encodedSku = encodeURIComponent(stockCode);
  return fetchAuthenticatedJson<ProductAiInsightsResponse>(
    `/businesses/${businessId}/datasets/${datasetId}/products/${encodedSku}/ai-insights`,
    token,
    { method: "POST", signal }
  );
}
