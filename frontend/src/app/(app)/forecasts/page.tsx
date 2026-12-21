"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import AppShell from "@/components/AppShell";
import { BrandIcon } from "@/components/BrandMark";
import SalesChart from "@/components/SalesChart";
import {
  fetchBusinessProductEvaluation,
  fetchBusinessProductForecast,
  fetchBusinessProductHistory,
  fetchBusinessProducts,
} from "@/lib/business-analytics";
import { useWorkspace } from "@/lib/workspace-context";
import type {
  ForecastHorizonResponse,
  ProductForecastEvaluationResponse,
  ProductHistoryResponse,
} from "@/types/api";

const HORIZONS: { weeks: 1 | 2 | 3; label: string }[] = [
  { weeks: 1, label: "1 week" },
  { weeks: 2, label: "2 weeks" },
  { weeks: 3, label: "3 weeks" },
];

function formatShortDate(value: string) {
  return new Date(`${value}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function formatDate(value: string) {
  return new Date(`${value}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

function formatMetric(value: number | null | undefined, digits = 2) {
  if (value === null || value === undefined) return "—";
  return value.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function ForecastsWorkbenchContent() {
  const searchParams = useSearchParams();
  const initialSkuParam = searchParams.get("sku") ?? "";

  const {
    token,
    selectedBusiness,
    selectedBusinessId,
    processedDatasets,
    selectedDatasetId,
    selectedDataset,
    datasetsLoading,
  } = useWorkspace();

  const [catalogState, setCatalogState] = useState<{
    key: string;
    products: string[];
    error: string;
  } | null>(null);

  const [manualSku, setManualSku] = useState("");
  const [horizon, setHorizon] = useState<1 | 2 | 3>(3);

  const [workbenchState, setWorkbenchState] = useState<{
    key: string;
    history: ProductHistoryResponse | null;
    forecast: ForecastHorizonResponse | null;
    evaluation: ProductForecastEvaluationResponse | null;
    historyError: string;
    forecastError: string;
    evaluationError: string;
  } | null>(null);

  const datasetKey =
    selectedBusinessId !== null && selectedDatasetId !== null
      ? `${selectedBusinessId}:${selectedDatasetId}`
      : null;

  useEffect(() => {
    if (!token || selectedBusinessId === null || selectedDatasetId === null) {
      return;
    }

    const controller = new AbortController();
    const key = `${selectedBusinessId}:${selectedDatasetId}`;

    async function loadCatalog() {
      try {
        const res = await fetchBusinessProducts(
          selectedBusinessId!,
          selectedDatasetId!,
          token!,
          controller.signal
        );
        if (controller.signal.aborted) return;
        setCatalogState({
          key,
          products: res.products,
          error: "",
        });
      } catch (err) {
        if (!controller.signal.aborted) {
          setCatalogState({
            key,
            products: [],
            error:
              err instanceof Error
                ? err.message
                : "Could not load catalog products.",
          });
        }
      }
    }

    void loadCatalog();
    return () => controller.abort();
  }, [token, selectedBusinessId, selectedDatasetId]);

  const products = useMemo(
    () =>
      datasetKey && catalogState?.key === datasetKey
        ? catalogState.products
        : [],
    [datasetKey, catalogState]
  );

  const catalogLoading = Boolean(datasetKey) && catalogState?.key !== datasetKey;
  const catalogError =
    datasetKey && catalogState?.key === datasetKey ? catalogState.error : "";

  const activeSku = useMemo(() => {
    if (manualSku && products.includes(manualSku)) return manualSku;
    if (initialSkuParam && products.includes(initialSkuParam)) {
      return initialSkuParam;
    }
    return products[0] ?? null;
  }, [manualSku, initialSkuParam, products]);

  const targetKey =
    datasetKey && activeSku ? `${datasetKey}:${activeSku}:h${horizon}` : null;

  useEffect(() => {
    if (
      !token ||
      selectedBusinessId === null ||
      selectedDatasetId === null ||
      !activeSku
    ) {
      return;
    }

    const controller = new AbortController();
    const key = `${selectedBusinessId}:${selectedDatasetId}:${activeSku}:h${horizon}`;

    async function loadForecastWorkbench() {
      try {
        const history = await fetchBusinessProductHistory(
          selectedBusinessId!,
          selectedDatasetId!,
          activeSku!,
          token!,
          controller.signal
        );
        if (controller.signal.aborted) return;

        const [forecastRes, evaluationRes] = await Promise.allSettled([
          fetchBusinessProductForecast(
            selectedBusinessId!,
            selectedDatasetId!,
            activeSku!,
            token!,
            horizon,
            controller.signal
          ),
          fetchBusinessProductEvaluation(
            selectedBusinessId!,
            selectedDatasetId!,
            activeSku!,
            token!,
            controller.signal
          ),
        ]);

        if (controller.signal.aborted) return;

        setWorkbenchState({
          key,
          history,
          forecast:
            forecastRes.status === "fulfilled" ? forecastRes.value : null,
          evaluation:
            evaluationRes.status === "fulfilled" ? evaluationRes.value : null,
          historyError: "",
          forecastError:
            forecastRes.status === "rejected"
              ? forecastRes.reason instanceof Error
                ? forecastRes.reason.message
                : "Forecast unavailable."
              : "",
          evaluationError:
            evaluationRes.status === "rejected"
              ? evaluationRes.reason instanceof Error
                ? evaluationRes.reason.message
                : "Backtest evaluation unavailable."
              : "",
        });
      } catch (err) {
        if (!controller.signal.aborted) {
          setWorkbenchState({
            key,
            history: null,
            forecast: null,
            evaluation: null,
            historyError:
              err instanceof Error
                ? err.message
                : "Unable to load product history.",
            forecastError: "",
            evaluationError: "",
          });
        }
      }
    }

    void loadForecastWorkbench();
    return () => controller.abort();
  }, [token, selectedBusinessId, selectedDatasetId, activeSku, horizon]);

  const currentData =
    targetKey && workbenchState?.key === targetKey ? workbenchState : null;
  const workbenchLoading =
    Boolean(targetKey) && workbenchState?.key !== targetKey;

  const historyRows = useMemo(
    () => currentData?.history?.history ?? [],
    [currentData]
  );
  const historicalAvg = useMemo(() => {
    if (historyRows.length === 0) return null;
    const sum = historyRows.reduce((acc, row) => acc + row.UnitsSold, 0);
    return sum / historyRows.length;
  }, [historyRows]);

  const recentSeedWeeks = historyRows.slice(-3);

  const selectedHorizonMetric = useMemo(() => {
    const metrics = currentData?.evaluation?.metrics ?? [];
    return (
      metrics.find((m) => m.horizon_weeks === horizon) ??
      metrics.find((m) => m.horizon_weeks === 3) ??
      metrics.at(-1) ??
      null
    );
  }, [currentData?.evaluation, horizon]);

  return (
    <AppShell
      title="Forecasts"
      sectionLabel={selectedBusiness?.business_name ?? "Workspace"}
      action={
        <Link
          href={
            activeSku
              ? `/insights?sku=${encodeURIComponent(activeSku)}`
              : "/insights"
          }
          className="inline-flex items-center justify-center gap-xs px-md py-sm rounded border border-outline/25 bg-surface-elevated text-on-surface hover:bg-surface-deep font-label text-label-md transition-colors duration-state-change ease-state-change whitespace-nowrap shrink-0"
        >
          <BrandIcon name="insights" className="h-[16px] w-[16px] text-chart-forecast" />
          <span>Evaluation &amp; insights</span>
        </Link>
      }
    >
      {/* Page Header + Controls */}
      <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-lg pb-md border-b border-outline/20">
        <div className="flex flex-col gap-xs">
          <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
            Product-Level Projection
          </span>
          <h1 className="font-headline text-headline-lg-mobile lg:text-headline-lg tracking-[-0.02em] leading-[1.08] text-on-surface">
            Demand Forecasts
          </h1>
          <p className="font-body text-body-md text-secondary-muted max-w-2xl">
            {selectedDataset
              ? `Evaluate expected weekly unit demand per SKU in ${selectedDataset.original_filename} against historical velocity and naive baselines.`
              : "Evaluate expected weekly unit demand per SKU against historical velocity and naive baselines."}
          </p>
        </div>

        {processedDatasets.length > 0 && (
          <div className="flex flex-wrap items-center gap-md">
            <label className="flex flex-col gap-xs">
              <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
                Product / SKU ({products.length.toLocaleString("en-US")})
              </span>
              <select
                aria-label="Select product"
                disabled={catalogLoading || products.length === 0}
                value={activeSku ?? ""}
                onChange={(event) => setManualSku(event.target.value)}
                className="rounded bg-surface-elevated border border-outline/25 px-md py-sm font-metric text-metric-sm text-on-surface focus:border-chart-forecast focus:outline-none disabled:opacity-50 min-w-[200px]"
              >
                {products.map((sku) => (
                  <option key={sku} value={sku} className="bg-surface-deep text-on-surface">
                    {sku}
                  </option>
                ))}
              </select>
            </label>

            <div className="flex flex-col gap-xs">
              <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
                Forecast horizon
              </span>
              <div
                role="group"
                aria-label="Forecast horizon"
                className="inline-flex rounded bg-surface-deep border border-outline/20 p-xs gap-xs"
              >
                {HORIZONS.map((option) => (
                  <button
                    key={option.weeks}
                    type="button"
                    aria-pressed={horizon === option.weeks}
                    onClick={() => setHorizon(option.weeks)}
                    className={`px-md py-xs rounded-sm font-label text-label-md transition-colors duration-state-change ease-state-change cursor-pointer ${
                      horizon === option.weeks
                        ? "bg-primary text-on-primary"
                        : "text-secondary-muted hover:text-on-surface"
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </header>

      {datasetsLoading ? (
        <div className="h-80 animate-pulse rounded-md border border-outline/20 bg-surface-elevated" />
      ) : processedDatasets.length === 0 ? (
        <section className="bg-surface-elevated border border-dashed border-outline/30 rounded-lg p-2xl text-center">
          <h2 className="font-sans text-xl font-semibold tracking-tight text-on-surface-elevated">
            No processed dataset available
          </h2>
          <p className="mx-auto mt-sm max-w-md font-body text-body-md text-secondary-muted">
            Upload and process a business sales file to run 1- to 3-week demand forecasts.
          </p>
          <Link
            href="/datasets/upload"
            className="mt-lg inline-flex items-center gap-xs rounded bg-primary px-lg py-sm font-label text-label-lg text-on-primary hover:bg-primary-hover transition-colors duration-state-change ease-state-change"
          >
            <BrandIcon name="upload_file" className="h-[16px] w-[16px]" />
            <span>Upload dataset</span>
          </Link>
        </section>
      ) : (
        <div className="flex flex-col gap-xl">
          {catalogError && (
            <div
              role="alert"
              className="rounded-md border border-error/40 bg-error/10 p-md font-body text-body-sm text-error"
            >
              {catalogError}
            </div>
          )}

          {workbenchLoading && (
            <div className="flex flex-col gap-lg">
              <div className="h-80 animate-pulse rounded-md border border-outline/20 bg-surface-elevated" />
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-lg">
                <div className="h-56 animate-pulse rounded-md border border-outline/20 bg-surface-elevated lg:col-span-5" />
                <div className="h-56 animate-pulse rounded-md border border-outline/20 bg-surface-elevated lg:col-span-3" />
                <div className="h-56 animate-pulse rounded-md border border-outline/20 bg-surface-deep lg:col-span-4" />
              </div>
            </div>
          )}

          {currentData?.historyError && (
            <div
              role="alert"
              className="rounded-md border border-error/40 bg-error/10 p-md font-body text-body-sm text-error"
            >
              {currentData.historyError}
            </div>
          )}

          {!workbenchLoading && currentData?.history && (
            <>
              {/* Large Central Forecast Chart */}
              <SalesChart
                data={currentData.history.history}
                forecast={currentData.forecast}
                title={`SKU ${currentData.history.stock_code}`}
                subtitle={`${currentData.history.total_weeks}-week observed history vs. ${horizon}-week forecast and naive baseline`}
              />

              {/* Secondary Analytical Panels */}
              <section className="grid grid-cols-1 lg:grid-cols-12 gap-lg items-stretch">
                {/* Predicted Weekly Units */}
                <article className="lg:col-span-5 dl-surface rounded-md border border-chart-forecast/35 p-lg flex flex-col justify-between gap-md">
                  <div className="flex flex-col gap-md">
                    <div className="flex items-center justify-between gap-sm flex-wrap">
                      <div>
                        <h3 className="font-title text-title-lg text-on-surface-elevated">
                          Predicted Weekly Units
                        </h3>
                        {currentData.forecast?.model_label && (
                          <span className="mt-xs inline-flex items-center rounded bg-primary-tint/30 border border-chart-forecast/30 px-sm py-0.5 font-label text-label-sm text-chart-forecast">
                            {currentData.forecast.model_label}
                          </span>
                        )}
                      </div>
                      {currentData.forecast && (
                        <span className="font-metric text-metric-sm text-secondary-muted">
                          Origin {formatShortDate(currentData.forecast.forecast_origin)}
                        </span>
                      )}
                    </div>

                    {currentData.forecast ? (
                      <div className="divide-y divide-outline/15">
                        {currentData.forecast.forecasts.map((point, idx) => {
                          const vsAvgPct =
                            historicalAvg && historicalAvg > 0
                              ? ((point.predicted_units - historicalAvg) / historicalAvg) * 100
                              : null;

                          return (
                            <div
                              key={point.forecast_date}
                              className="py-sm flex items-center justify-between gap-md"
                            >
                              <div>
                                <span className="font-label text-label-md text-on-surface block">
                                  Week +{idx + 1} ({formatShortDate(point.forecast_date)})
                                </span>
                                {historicalAvg !== null && (
                                  <span className="font-body text-body-sm text-secondary-muted tabular-nums">
                                    vs. {historyRows.length}-wk avg (
                                    {historicalAvg.toLocaleString("en-US", {
                                      maximumFractionDigits: 1,
                                    })}
                                    )
                                  </span>
                                )}
                              </div>
                              <div className="text-right">
                                <span className="font-metric text-metric-md text-chart-forecast block tabular-nums">
                                  {point.predicted_units.toLocaleString("en-US", {
                                    maximumFractionDigits: 1,
                                  })}{" "}
                                  units
                                </span>
                                {point.lower_bound !== null &&
                                  point.lower_bound !== undefined &&
                                  point.upper_bound !== null &&
                                  point.upper_bound !== undefined && (
                                    <span className="font-metric text-[11px] text-secondary-muted block tabular-nums">
                                      80% range:{" "}
                                      {point.lower_bound.toLocaleString("en-US", {
                                        maximumFractionDigits: 1,
                                      })}{" "}
                                      –{" "}
                                      {point.upper_bound.toLocaleString("en-US", {
                                        maximumFractionDigits: 1,
                                      })}
                                    </span>
                                  )}
                                {vsAvgPct !== null && (
                                  <span
                                    className={`font-metric text-metric-sm tabular-nums ${
                                      vsAvgPct >= 0 ? "text-chart-forecast" : "text-warning"
                                    }`}
                                  >
                                    {vsAvgPct >= 0 ? "+" : ""}
                                    {vsAvgPct.toFixed(1)}%
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="rounded border border-error/35 bg-error/10 p-md font-body text-body-sm text-error">
                        {currentData.forecastError ||
                          "At least 3 weekly observations are required for forecasting."}
                      </div>
                    )}
                  </div>

                  {recentSeedWeeks.length > 0 && (
                    <div className="pt-sm border-t border-outline/15 flex flex-col gap-xs">
                      <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
                        3-week MA seed inputs
                      </span>
                      <div className="grid grid-cols-3 divide-x divide-outline/20 rounded bg-surface-deep/70">
                        {recentSeedWeeks.map((week) => (
                          <div
                            key={week.InvoiceDate}
                            className="px-sm py-xs"
                          >
                            <span className="font-metric text-[11px] text-secondary-muted block">
                              {formatShortDate(week.InvoiceDate)}
                            </span>
                            <span className="font-metric text-metric-sm text-on-surface tabular-nums">
                              {week.UnitsSold.toLocaleString("en-US")}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </article>

                {/* Evaluation & Baseline Comparison */}
                <article className="lg:col-span-3 dl-surface rounded-md border border-outline/25 p-lg flex flex-col justify-between gap-md">
                  <div className="flex flex-col gap-xs">
                    <h3 className="font-title text-title-lg text-on-surface-elevated">
                      Evaluation Metrics
                    </h3>
                    <p className="font-body text-body-sm text-secondary-muted">
                      {selectedHorizonMetric
                        ? `Rolling-origin backtest at W+${selectedHorizonMetric.horizon_weeks} (${selectedHorizonMetric.evaluation_origins} origins).`
                        : "Rolling-origin holdout comparison."}
                    </p>
                  </div>

                  {selectedHorizonMetric &&
                  (selectedHorizonMetric.selected_model_mae !== null &&
                  selectedHorizonMetric.selected_model_mae !== undefined
                    ? true
                    : selectedHorizonMetric.moving_average_mae !== null) ? (
                    <div className="flex flex-col divide-y divide-outline/20 rounded bg-surface-deep/70">
                      <div className="p-md">
                        <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted block">
                          MAE (Mean Absolute Error)
                        </span>
                        <div className="flex items-baseline justify-between mt-xs gap-sm">
                          <span className="font-metric text-metric-lg text-chart-forecast tabular-nums">
                            {formatMetric(
                              selectedHorizonMetric.selected_model_mae ??
                                selectedHorizonMetric.moving_average_mae
                            )}
                          </span>
                          <span className="font-metric text-metric-sm text-secondary-muted tabular-nums">
                            Naive: {formatMetric(selectedHorizonMetric.naive_mae)}
                          </span>
                        </div>
                      </div>
                      <div className="p-md">
                        <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted block">
                          RMSE (Root Mean Sq. Error)
                        </span>
                        <div className="flex items-baseline justify-between mt-xs gap-sm">
                          <span className="font-metric text-metric-lg text-chart-forecast tabular-nums">
                            {formatMetric(
                              selectedHorizonMetric.selected_model_rmse ??
                                selectedHorizonMetric.moving_average_rmse
                            )}
                          </span>
                          <span className="font-metric text-metric-sm text-secondary-muted tabular-nums">
                            Naive: {formatMetric(selectedHorizonMetric.naive_rmse)}
                          </span>
                        </div>
                      </div>
                      {(selectedHorizonMetric.selected_model_wape !== null &&
                        selectedHorizonMetric.selected_model_wape !== undefined) ||
                      (selectedHorizonMetric.selected_model_mase !== null &&
                        selectedHorizonMetric.selected_model_mase !== undefined) ? (
                        <div className="p-md grid grid-cols-2 gap-sm">
                          <div>
                            <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted block">
                              WAPE
                            </span>
                            <span className="font-metric text-metric-md text-on-surface tabular-nums">
                              {selectedHorizonMetric.selected_model_wape !== null &&
                              selectedHorizonMetric.selected_model_wape !== undefined
                                ? `${(selectedHorizonMetric.selected_model_wape * 100).toFixed(1)}%`
                                : "—"}
                            </span>
                          </div>
                          <div>
                            <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted block">
                              MASE
                            </span>
                            <span className="font-metric text-metric-md text-on-surface tabular-nums">
                              {formatMetric(selectedHorizonMetric.selected_model_mase)}
                            </span>
                          </div>
                        </div>
                      ) : null}
                    </div>
                  ) : (
                    <div className="rounded bg-surface-deep/70 p-md font-body text-body-sm text-secondary-muted">
                      {currentData.evaluationError ||
                        "Insufficient held-out weeks for rolling-origin evaluation."}
                    </div>
                  )}
                </article>

                {/* Reliability & Business Guidance */}
                <article className="lg:col-span-4 bg-surface-deep border border-outline/20 rounded-md p-lg flex flex-col justify-between gap-md">
                  <div className="flex flex-col gap-md">
                    <div className="flex items-center justify-between gap-sm">
                      <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
                        Reliability &amp; Selection
                      </span>
                      {currentData.forecast?.reliability && (
                        <span
                          className={`px-sm py-0.5 rounded font-label text-label-sm capitalize ${
                            currentData.forecast.reliability.level === "high"
                              ? "bg-chart-forecast/20 text-chart-forecast"
                              : currentData.forecast.reliability.level === "moderate"
                                ? "bg-primary-tint/30 text-on-surface"
                                : "bg-warning/15 text-warning"
                          }`}
                        >
                          {currentData.forecast.reliability.level} reliability
                        </span>
                      )}
                    </div>
                    <h3 className="font-title text-title-lg text-on-surface">
                      {currentData.forecast?.model_label ?? "How this forecast is built"}
                    </h3>
                    <p className="font-body text-body-sm text-secondary-muted text-pretty">
                      {currentData.forecast?.selection_reason ??
                        "Weekly unit totals are aggregated from verified order dates and benchmarked against a naive baseline."}
                    </p>
                    {currentData.forecast?.reliability && (
                      <p className="font-body text-body-sm text-on-surface/90 text-pretty">
                        {currentData.forecast.reliability.summary}
                      </p>
                    )}
                    {currentData.forecast?.data_sufficiency && (
                      <div className="rounded bg-surface-elevated/60 border border-outline/15 p-sm flex flex-col gap-xs">
                        <div className="flex items-center justify-between text-[12px]">
                          <span className="font-label text-secondary-muted">
                            Data sufficiency
                          </span>
                          <span className="font-metric text-on-surface capitalize">
                            {currentData.forecast.data_sufficiency.level} (
                            {currentData.forecast.data_sufficiency.total_weeks} wks,{" "}
                            {currentData.forecast.data_sufficiency.non_zero_weeks} active)
                          </span>
                        </div>
                        {currentData.forecast.data_sufficiency.warnings.map(
                          (warning, index) => (
                            <p
                              key={index}
                              className="font-body text-[12px] text-warning"
                            >
                              {warning}
                            </p>
                          )
                        )}
                      </div>
                    )}
                  </div>

                  {currentData.forecast && (
                    <div className="pt-sm border-t border-outline/15 flex items-center justify-between gap-sm text-body-sm">
                      <span className="font-metric text-metric-sm text-secondary-muted">
                        Origin: {formatDate(currentData.forecast.forecast_origin)}
                      </span>
                      <Link
                        href={`/insights?sku=${encodeURIComponent(currentData.history.stock_code)}`}
                        className="inline-flex items-center gap-xs font-label text-label-md text-chart-forecast hover:underline"
                      >
                        <span>Full diagnostics</span>
                        <BrandIcon name="chevron_right" className="h-[14px] w-[14px]" />
                      </Link>
                    </div>
                  )}
                </article>
              </section>

              {/* Business Intelligence & Model Comparison */}
              {(currentData.forecast?.business_insights ||
                currentData.evaluation?.model_comparisons) && (
                <section className="grid grid-cols-1 lg:grid-cols-12 gap-lg">
                  {currentData.forecast?.business_insights && (
                    <article className="lg:col-span-5 dl-surface rounded-md p-lg flex flex-col gap-md">
                      <div className="flex items-center justify-between gap-sm">
                        <div>
                          <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted block">
                            Business Decision Guidance
                          </span>
                          <h3 className="font-title text-title-lg text-on-surface-elevated">
                            Demand Outlook
                          </h3>
                        </div>
                        <span
                          className={`px-sm py-0.5 rounded font-label text-label-sm capitalize ${
                            currentData.forecast.business_insights.demand_trend ===
                            "increasing"
                              ? "bg-chart-forecast/20 text-chart-forecast"
                              : currentData.forecast.business_insights.demand_trend ===
                                  "decreasing"
                                ? "bg-warning/15 text-warning"
                                : "bg-surface-deep text-secondary-muted"
                          }`}
                        >
                          {currentData.forecast.business_insights.demand_trend}
                        </span>
                      </div>

                      <p className="font-body text-body-sm text-on-surface">
                        {currentData.forecast.business_insights.trend_summary}
                      </p>

                      <div
                        className={`rounded border p-sm font-body text-body-sm ${
                          currentData.forecast.business_insights.unusual_movement
                            ? "border-warning/40 bg-warning/10 text-warning"
                            : "border-outline/15 bg-surface-deep/60 text-secondary-muted"
                        }`}
                      >
                        {currentData.forecast.business_insights.unusual_movement_detail}
                      </div>

                      <div className="flex flex-col gap-xs">
                        <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
                          Monitoring priority:{" "}
                          <span className="text-on-surface">
                            {currentData.forecast.business_insights.monitoring_priority}
                          </span>
                        </span>
                        <ul className="list-disc pl-5 space-y-1 font-body text-body-sm text-secondary-muted">
                          {currentData.forecast.business_insights.recommended_actions.map(
                            (item, idx) => (
                              <li key={idx}>{item}</li>
                            )
                          )}
                        </ul>
                      </div>
                    </article>
                  )}

                  {currentData.evaluation?.model_comparisons && (
                    <article className="lg:col-span-7 dl-surface rounded-md border border-outline/25 p-lg flex flex-col gap-md">
                      <div>
                        <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted block">
                          Rolling-Origin Benchmark (W+1 to W+3)
                        </span>
                        <h3 className="font-title text-title-lg text-on-surface-elevated">
                          Model Comparison
                        </h3>
                      </div>

                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="border-b border-outline/20 text-secondary-muted uppercase">
                              <th className="py-xs pr-md font-eyebrow text-eyebrow">
                                Model
                              </th>
                              <th className="py-xs px-sm font-eyebrow text-eyebrow text-right">
                                MAE
                              </th>
                              <th className="py-xs px-sm font-eyebrow text-eyebrow text-right">
                                RMSE
                              </th>
                              <th className="py-xs px-sm font-eyebrow text-eyebrow text-right">
                                WAPE
                              </th>
                              <th className="py-xs pl-sm font-eyebrow text-eyebrow text-right">
                                MASE
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-outline/15">
                            {currentData.evaluation.model_comparisons.map((entry) => (
                              <tr
                                key={entry.model}
                                className={
                                  entry.is_selected ? "bg-primary-tint/15" : ""
                                }
                              >
                                <td className="py-sm pr-md">
                                  <div className="flex items-center gap-xs flex-wrap">
                                    <span className="font-label text-label-md text-on-surface">
                                      {entry.label}
                                    </span>
                                    {entry.is_selected && (
                                      <span className="inline-flex items-center rounded bg-primary-tint/30 border border-chart-forecast/35 px-1.5 py-0.5 font-eyebrow text-[10px] uppercase text-chart-forecast">
                                        Selected
                                      </span>
                                    )}
                                  </div>
                                  {!entry.eligible && entry.reason && (
                                    <span className="font-body text-[11px] text-secondary-muted block">
                                      {entry.reason}
                                    </span>
                                  )}
                                </td>
                                <td className="py-sm px-sm font-metric text-metric-sm text-right tabular-nums text-on-surface">
                                  {formatMetric(entry.overall_mae)}
                                </td>
                                <td className="py-sm px-sm font-metric text-metric-sm text-right tabular-nums text-secondary-muted">
                                  {formatMetric(entry.overall_rmse)}
                                </td>
                                <td className="py-sm px-sm font-metric text-metric-sm text-right tabular-nums text-secondary-muted">
                                  {entry.overall_wape !== null &&
                                  entry.overall_wape !== undefined
                                    ? `${(entry.overall_wape * 100).toFixed(1)}%`
                                    : "—"}
                                </td>
                                <td className="py-sm pl-sm font-metric text-metric-sm text-right tabular-nums text-secondary-muted">
                                  {formatMetric(entry.overall_mase)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </article>
                  )}
                </section>
              )}
            </>
          )}
        </div>
      )}
    </AppShell>
  );
}

export default function ForecastsPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-canvas p-xl font-body text-body-sm text-secondary-muted">
          Loading forecast workbench…
        </div>
      }
    >
      <ForecastsWorkbenchContent />
    </Suspense>
  );
}
