"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import AppShell from "@/components/AppShell";
import { BrandIcon } from "@/components/BrandMark";
import {
  fetchBusinessProductAiInsights,
  fetchBusinessProductEvaluation,
  fetchBusinessProductForecast,
  fetchBusinessProductHistory,
  fetchBusinessProducts,
} from "@/lib/business-analytics";
import { useWorkspace } from "@/lib/workspace-context";
import type {
  ForecastHorizonResponse,
  ProductAiInsightsResponse,
  ProductForecastEvaluationResponse,
  ProductHistoryResponse,
} from "@/types/api";

function formatDate(value: string) {
  return new Date(`${value}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

function formatMetric(value: number | null | undefined, digits = 1) {
  if (value === null || value === undefined) return "—";
  return value.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function InsightsWorkspaceContent() {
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

  const [analysisState, setAnalysisState] = useState<{
    key: string;
    history: ProductHistoryResponse | null;
    forecast: ForecastHorizonResponse | null;
    evaluation: ProductForecastEvaluationResponse | null;
    historyError: string;
    forecastError: string;
    evaluationError: string;
  } | null>(null);

  const [aiInsightsState, setAiInsightsState] = useState<{
    key: string;
    data: ProductAiInsightsResponse | null;
    error: string;
    loading: boolean;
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

  const skuKey = datasetKey && activeSku ? `${datasetKey}:${activeSku}` : null;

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
    const key = `${selectedBusinessId}:${selectedDatasetId}:${activeSku}`;

    async function loadSkuDiagnostics() {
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
            3,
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

        setAnalysisState({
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
                : "Evaluation unavailable."
              : "",
        });
      } catch (err) {
        if (!controller.signal.aborted) {
          setAnalysisState({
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

    void loadSkuDiagnostics();
    return () => controller.abort();
  }, [token, selectedBusinessId, selectedDatasetId, activeSku]);

  const currentAnalysis =
    skuKey && analysisState?.key === skuKey ? analysisState : null;
  const analysisLoading = Boolean(skuKey) && analysisState?.key !== skuKey;

  const currentAiInsights =
    skuKey && aiInsightsState?.key === skuKey ? aiInsightsState : null;

  async function handleGenerateAiInsights() {
    if (
      !token ||
      selectedBusinessId === null ||
      selectedDatasetId === null ||
      !activeSku ||
      !skuKey
    ) {
      return;
    }

    setAiInsightsState({
      key: skuKey,
      data: currentAiInsights?.data ?? null,
      error: "",
      loading: true,
    });

    try {
      const res = await fetchBusinessProductAiInsights(
        selectedBusinessId,
        selectedDatasetId,
        activeSku,
        token
      );
      setAiInsightsState({
        key: skuKey,
        data: res,
        error: "",
        loading: false,
      });
    } catch (err) {
      setAiInsightsState({
        key: skuKey,
        data: null,
        error:
          err instanceof Error
            ? err.message
            : "Could not generate AI insights.",
        loading: false,
      });
    }
  }


  const diagnostics = useMemo(() => {
    const historyRows = currentAnalysis?.history?.history ?? [];
    if (historyRows.length === 0) return null;

    const totalUnits = historyRows.reduce((sum, row) => sum + row.UnitsSold, 0);
    const avgWeekly = totalUnits / historyRows.length;
    const peakWeek = historyRows.reduce((best, row) =>
      row.UnitsSold > best.UnitsSold ? row : best
    );
    const lowWeek = historyRows.reduce((lowest, row) =>
      row.UnitsSold < lowest.UnitsSold ? row : lowest
    );

    const recent12 = historyRows.slice(-12);
    const prior12 = historyRows.slice(-24, -12);
    const recent12Units = recent12.reduce((sum, row) => sum + row.UnitsSold, 0);
    const prior12Units = prior12.reduce((sum, row) => sum + row.UnitsSold, 0);
    const momentumPct =
      recent12.length === 12 && prior12.length === 12 && prior12Units > 0
        ? ((recent12Units - prior12Units) / prior12Units) * 100
        : null;

    const forecastTotal =
      currentAnalysis?.forecast?.forecasts.reduce(
        (sum, p) => sum + p.predicted_units,
        0
      ) ?? null;

    const horizon3Metric =
      currentAnalysis?.evaluation?.metrics.find(
        (metric) => metric.horizon_weeks === 3
      ) ??
      currentAnalysis?.evaluation?.metrics.at(-1) ??
      null;

    const maeReductionPct =
      horizon3Metric?.moving_average_mae !== null &&
      horizon3Metric?.moving_average_mae !== undefined &&
      horizon3Metric.naive_mae !== null &&
      horizon3Metric.naive_mae > 0
        ? ((horizon3Metric.moving_average_mae - horizon3Metric.naive_mae) /
            horizon3Metric.naive_mae) *
          100
        : null;

    const rmseReductionPct =
      horizon3Metric?.moving_average_rmse !== null &&
      horizon3Metric?.moving_average_rmse !== undefined &&
      horizon3Metric.naive_rmse !== null &&
      horizon3Metric.naive_rmse > 0
        ? ((horizon3Metric.moving_average_rmse - horizon3Metric.naive_rmse) /
            horizon3Metric.naive_rmse) *
          100
        : null;

    const takeaways: { tone: "positive" | "warning"; text: string }[] = [];

    if (forecastTotal !== null) {
      const forecastWeeklyAvg =
        forecastTotal / (currentAnalysis?.forecast?.forecasts.length || 3);
      const paceVsHistPct =
        avgWeekly > 0 ? ((forecastWeeklyAvg - avgWeekly) / avgWeekly) * 100 : 0;
      takeaways.push({
        tone: paceVsHistPct >= 0 ? "positive" : "warning",
        text: `Projected 3-week volume is ${formatMetric(forecastTotal)} units (${formatMetric(forecastWeeklyAvg)}/week), running ${Math.abs(paceVsHistPct).toFixed(1)}% ${paceVsHistPct >= 0 ? "above" : "below"} this SKU's historical weekly average of ${formatMetric(avgWeekly)}.`,
      });
    }

    if (momentumPct !== null) {
      takeaways.push({
        tone: momentumPct >= 0 ? "positive" : "warning",
        text: `Demand shifted ${momentumPct >= 0 ? "+" : ""}${momentumPct.toFixed(1)}% over the latest 12-week window (${formatMetric(recent12Units, 0)} vs. ${formatMetric(prior12Units, 0)} units in the prior 12 weeks).`,
      });
    } else {
      takeaways.push({
        tone: "warning",
        text: `Historical span covers ${historyRows.length} observed weeks; at least 24 weeks are required for a full 12-week period-over-period comparison.`,
      });
    }

    if (
      horizon3Metric?.moving_average_mae !== null &&
      horizon3Metric?.moving_average_mae !== undefined &&
      horizon3Metric.naive_mae !== null
    ) {
      const delta = horizon3Metric.naive_mae - horizon3Metric.moving_average_mae;
      takeaways.push({
        tone: delta >= 0 ? "positive" : "warning",
        text:
          delta >= 0
            ? `Recursive 3-week moving average outperforms the naive baseline by ${formatMetric(delta, 2)} MAE units at W+${horizon3Metric.horizon_weeks} (${formatMetric(horizon3Metric.moving_average_mae, 2)} vs. ${formatMetric(horizon3Metric.naive_mae, 2)}).`
            : `At W+${horizon3Metric.horizon_weeks}, the naive baseline achieves ${formatMetric(Math.abs(delta), 2)} lower MAE than MA(3)—plan buffer stock around ±${formatMetric(horizon3Metric.moving_average_mae, 2)} units/week.`,
      });
    }

    if (avgWeekly > 0 && peakWeek.UnitsSold > avgWeekly * 2) {
      takeaways.push({
        tone: "warning",
        text: `Peak week (${formatDate(peakWeek.InvoiceDate)} at ${formatMetric(peakWeek.UnitsSold, 0)} units) reached ${(peakWeek.UnitsSold / avgWeekly).toFixed(1)}x the weekly average, indicating episodic spikes.`,
      });
    }

    return {
      avgWeekly,
      peakWeek,
      lowWeek,
      momentumPct,
      recent12Units,
      prior12Units,
      has24Weeks: recent12.length === 12 && prior12.length === 12,
      horizon3Metric,
      maeReductionPct,
      rmseReductionPct,
      takeaways,
    };
  }, [currentAnalysis]);

  return (
    <AppShell
      title="Insights"
      sectionLabel={selectedBusiness?.business_name ?? "Workspace"}
      action={
        activeSku ? (
          <Link
            href={`/forecasts?sku=${encodeURIComponent(activeSku)}`}
            className="inline-flex items-center justify-center gap-xs px-md py-sm rounded border border-outline/25 bg-surface-elevated text-on-surface hover:bg-surface-deep font-label text-label-md transition-colors duration-state-change ease-state-change whitespace-nowrap shrink-0"
          >
            <BrandIcon name="trending_up" className="h-[16px] w-[16px] text-chart-forecast" />
            <span>Forecast workbench</span>
          </Link>
        ) : undefined
      }
    >
      {/* Page Header */}
      <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-md pb-md border-b border-outline/20">
        <div className="flex flex-col gap-xs">
          <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
            Analytical Intelligence Report
          </span>
          <h1 className="font-headline text-headline-lg-mobile lg:text-headline-lg tracking-[-0.02em] leading-[1.08] text-on-surface">
            Demand Insights &amp; Performance
          </h1>
          <p className="font-body text-body-md text-secondary-muted max-w-2xl">
            {selectedDataset
              ? `Explore historical sales patterns, forecast performance, and calculated demand signals from ${selectedDataset.original_filename}.`
              : "Explore historical sales patterns, forecast performance, and calculated demand signals from your business data."}
          </p>
        </div>

        {products.length > 0 && activeSku && (
          <div className="flex flex-wrap items-end gap-sm">
            <label className="flex flex-col gap-xs">
              <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
                Inspect SKU
              </span>
              <select
                aria-label="Select SKU for insights"
                disabled={catalogLoading}
                value={activeSku}
                onChange={(event) => setManualSku(event.target.value)}
                className="rounded bg-surface-elevated border border-outline/25 px-md py-sm font-metric text-metric-sm text-on-surface focus:border-chart-forecast focus:outline-none min-w-[180px]"
              >
                {products.map((sku) => (
                  <option key={sku} value={sku} className="bg-surface-deep text-on-surface">
                    {sku}
                  </option>
                ))}
              </select>
            </label>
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
            Upload and process a business sales file to evaluate forecast accuracy and generate product demand insights.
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

          {analysisLoading && (
            <div className="flex flex-col gap-lg">
              <div className="h-64 animate-pulse rounded-md border border-outline/20 bg-surface-elevated" />
              <div className="grid gap-lg sm:grid-cols-2 xl:grid-cols-4">
                {Array.from({ length: 4 }, (_, index) => (
                  <div
                    key={index}
                    className="h-32 animate-pulse rounded-md border border-outline/20 bg-surface-elevated"
                  />
                ))}
              </div>
            </div>
          )}

          {currentAnalysis?.historyError && (
            <div
              role="alert"
              className="rounded-md border border-error/40 bg-error/10 p-md font-body text-body-sm text-error"
            >
              {currentAnalysis.historyError}
            </div>
          )}

          {!analysisLoading && currentAnalysis?.history && diagnostics && (
            <>
              {/* Section 1: Grounded Gemini AI Insights */}
              <section className="bg-surface-deep border border-outline/20 rounded-md p-lg flex flex-col gap-md">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-md">
                  <div className="flex flex-col gap-xs">
                    <span className="font-eyebrow text-eyebrow uppercase text-chart-forecast">
                      Gemini Demand Intelligence
                    </span>
                    <h2 className="font-sans text-xl font-semibold tracking-tight text-on-surface">
                      AI-Grounded SKU Narrative
                    </h2>
                    <p className="font-body text-body-sm text-secondary-muted">
                      Synthesizes verified historical sales, W+1 to W+3 forecasts, and rolling-origin error metrics for {activeSku}.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={currentAiInsights?.loading}
                    onClick={() => void handleGenerateAiInsights()}
                    className="inline-flex items-center justify-center gap-xs px-md py-sm rounded bg-primary text-on-primary hover:bg-primary-hover font-label text-label-md disabled:opacity-50 transition-colors duration-state-change ease-state-change cursor-pointer shrink-0 whitespace-nowrap"
                  >
                    <BrandIcon name="insights" className="h-[16px] w-[16px]" />
                    <span>
                      {currentAiInsights?.loading
                        ? "Generating..."
                        : currentAiInsights?.data
                          ? "Refresh AI insights"
                          : "Generate AI insights"}
                    </span>
                  </button>
                </div>

                {currentAiInsights?.error && (
                  <div
                    role="alert"
                    className="rounded border border-error/40 bg-error/10 p-md font-body text-body-sm text-error"
                  >
                    {currentAiInsights.error}
                  </div>
                )}

                {currentAiInsights?.data && (
                  <div className="flex flex-col gap-md">
                    {currentAiInsights.data.fallback_used && (
                      <div
                        role="status"
                        className="rounded border border-warning/40 bg-warning/10 px-md py-sm font-body text-body-sm text-warning"
                      >
                        {currentAiInsights.data.message}
                      </div>
                    )}

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-md">
                      <article className="dl-surface rounded-md p-md flex flex-col gap-xs">
                        <span className="font-eyebrow text-eyebrow uppercase text-chart-forecast">
                          Historical Performance &amp; Trends
                        </span>
                        <p className="font-body text-body-sm text-on-surface">
                          {currentAiInsights.data.insights.historical_summary}
                        </p>
                      </article>

                      <article className="dl-surface rounded-md p-md flex flex-col gap-xs">
                        <span className="font-eyebrow text-eyebrow uppercase text-chart-forecast">
                          Forecast &amp; Accuracy Explanation
                        </span>
                        <p className="font-body text-body-sm text-on-surface">
                          {currentAiInsights.data.insights.forecast_explanation}
                        </p>
                      </article>

                      <article className="dl-surface rounded-md p-md flex flex-col gap-xs">
                        <span className="font-eyebrow text-eyebrow uppercase text-warning">
                          Anomalies, Volatility &amp; Caveats
                        </span>
                        <p className="font-body text-body-sm text-on-surface">
                          {currentAiInsights.data.insights.anomalies_and_risks}
                        </p>
                      </article>

                      <article className="dl-surface rounded-md p-md flex flex-col gap-xs">
                        <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
                          Actionable Recommendations
                        </span>
                        <ul className="list-disc pl-5 space-y-1 font-body text-body-sm text-on-surface">
                          {currentAiInsights.data.insights.recommendations.map(
                            (rec, idx) => (
                              <li key={idx}>{rec}</li>
                            )
                          )}
                        </ul>
                      </article>
                    </div>
                  </div>
                )}
              </section>

              {/* Section 2: Observed Facts (Historical Ledger) */}
              <section className="flex flex-col gap-md">
                <div className="flex flex-wrap items-center justify-between gap-sm">
                  <h2 className="font-sans text-xl font-semibold tracking-tight text-on-surface">
                    Observed Demand Signals
                  </h2>
                  <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
                    Observed Facts · Historical Ledger
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-lg items-stretch">
                  <article className="dl-surface rounded-md p-lg flex flex-col justify-between gap-md">
                    <span
                      className={`font-eyebrow text-eyebrow uppercase ${
                        diagnostics.momentumPct === null
                          ? "text-secondary-muted"
                          : diagnostics.momentumPct >= 0
                            ? "text-chart-forecast"
                            : "text-warning"
                      }`}
                    >
                      12-week momentum
                    </span>
                    <div>
                      <span className="font-metric text-metric-lg text-on-surface-elevated block tabular-nums">
                        {diagnostics.momentumPct === null
                          ? "Insufficient span"
                          : `${diagnostics.momentumPct >= 0 ? "+" : ""}${diagnostics.momentumPct.toFixed(1)}%`}
                      </span>
                      <p className="font-body text-body-sm text-secondary-muted mt-xs">
                        {diagnostics.has24Weeks
                          ? `${formatMetric(diagnostics.recent12Units, 0)} vs. ${formatMetric(diagnostics.prior12Units, 0)} prior units.`
                          : `Observed ${currentAnalysis.history.total_weeks} weeks (24 needed).`}
                      </p>
                    </div>
                  </article>

                  <article className="dl-surface rounded-md p-lg flex flex-col justify-between gap-md">
                    <span className="font-eyebrow text-eyebrow uppercase text-chart-forecast">
                      Average weekly demand
                    </span>
                    <div>
                      <span className="font-metric text-metric-lg text-on-surface-elevated block tabular-nums">
                        {formatMetric(diagnostics.avgWeekly, 1)}
                      </span>
                      <p className="font-body text-body-sm text-secondary-muted mt-xs">
                        Across {currentAnalysis.history.total_weeks} observed weeks.
                      </p>
                    </div>
                  </article>

                  <article className="dl-surface rounded-md p-lg flex flex-col justify-between gap-md">
                    <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
                      Peak demand week
                    </span>
                    <div>
                      <span className="font-metric text-metric-lg text-on-surface-elevated block tabular-nums">
                        {formatMetric(diagnostics.peakWeek.UnitsSold, 0)}
                      </span>
                      <p className="font-body text-body-sm text-secondary-muted mt-xs">
                        Observed {formatDate(diagnostics.peakWeek.InvoiceDate)}.
                      </p>
                    </div>
                  </article>

                  <article className="dl-surface rounded-md p-lg flex flex-col justify-between gap-md">
                    <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
                      Low demand floor
                    </span>
                    <div>
                      <span className="font-metric text-metric-lg text-on-surface-elevated block tabular-nums">
                        {formatMetric(diagnostics.lowWeek.UnitsSold, 0)}
                      </span>
                      <p className="font-body text-body-sm text-secondary-muted mt-xs">
                        Observed {formatDate(diagnostics.lowWeek.InvoiceDate)}.
                      </p>
                    </div>
                  </article>
                </div>
              </section>

              {/* Section 3: Calculated Metrics & Deterministic Diagnostics */}
              <section className="grid grid-cols-1 lg:grid-cols-12 gap-lg items-stretch">
                <article className="lg:col-span-6 dl-surface rounded-md p-lg flex flex-col gap-md">
                  <div className="flex flex-col gap-xs">
                    <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
                      Calculated Metrics
                    </span>
                    <h3 className="font-title text-title-lg text-on-surface-elevated">
                      Forecast Evaluation (MAE / RMSE)
                    </h3>
                  </div>

                  {diagnostics.horizon3Metric &&
                  diagnostics.horizon3Metric.moving_average_mae !== null ? (
                    <div className="grid grid-cols-2 divide-x divide-outline/20 bg-surface-deep/70 rounded">
                      <div className="p-md flex flex-col gap-xs">
                        <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
                          W+{diagnostics.horizon3Metric.horizon_weeks} MAE
                        </span>
                        <span className="font-metric text-metric-lg text-chart-forecast tabular-nums">
                          {formatMetric(diagnostics.horizon3Metric.moving_average_mae, 2)}
                        </span>
                        <span className="font-body text-body-sm text-secondary-muted tabular-nums">
                          Naive baseline:{" "}
                          <span className="font-metric">
                            {formatMetric(diagnostics.horizon3Metric.naive_mae, 2)}
                          </span>
                          {diagnostics.maeReductionPct !== null && (
                            <span className="ml-xs font-metric">
                              ({diagnostics.maeReductionPct >= 0 ? "+" : ""}
                              {diagnostics.maeReductionPct.toFixed(1)}%)
                            </span>
                          )}
                        </span>
                      </div>

                      <div className="p-md flex flex-col gap-xs">
                        <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
                          W+{diagnostics.horizon3Metric.horizon_weeks} RMSE
                        </span>
                        <span className="font-metric text-metric-lg text-chart-forecast tabular-nums">
                          {formatMetric(diagnostics.horizon3Metric.moving_average_rmse, 2)}
                        </span>
                        <span className="font-body text-body-sm text-secondary-muted tabular-nums">
                          Naive baseline:{" "}
                          <span className="font-metric">
                            {formatMetric(diagnostics.horizon3Metric.naive_rmse, 2)}
                          </span>
                          {diagnostics.rmseReductionPct !== null && (
                            <span className="ml-xs font-metric">
                              ({diagnostics.rmseReductionPct >= 0 ? "+" : ""}
                              {diagnostics.rmseReductionPct.toFixed(1)}%)
                            </span>
                          )}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <p className="rounded border border-outline/20 bg-surface-deep/60 p-md font-body text-body-sm text-secondary-muted">
                      {currentAnalysis.evaluationError ||
                        "Not enough historical weeks to compute rolling-origin backtest error."}
                    </p>
                  )}

                  {currentAnalysis.evaluation &&
                    currentAnalysis.evaluation.metrics.length > 0 && (
                      <div className="overflow-x-auto rounded border border-outline/20 bg-surface-deep/40">
                        <table className="w-full text-left font-body text-body-sm">
                          <thead className="border-b border-outline/20 text-secondary-muted">
                            <tr>
                              <th className="px-md py-sm font-eyebrow text-eyebrow uppercase">
                                Horizon
                              </th>
                              <th className="px-md py-sm text-right font-eyebrow text-eyebrow uppercase">
                                MA(3) MAE
                              </th>
                              <th className="px-md py-sm text-right font-eyebrow text-eyebrow uppercase">
                                Naive MAE
                              </th>
                              <th className="px-md py-sm text-right font-eyebrow text-eyebrow uppercase">
                                MA(3) RMSE
                              </th>
                              <th className="px-md py-sm text-right font-eyebrow text-eyebrow uppercase">
                                Origins
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-outline/15">
                            {currentAnalysis.evaluation.metrics.map((metric) => {
                              const beatsNaive =
                                metric.moving_average_mae !== null &&
                                metric.naive_mae !== null &&
                                metric.moving_average_mae <= metric.naive_mae;

                              return (
                                <tr key={metric.horizon_weeks}>
                                  <td className="px-md py-sm font-metric text-metric-sm text-chart-forecast">
                                    W+{metric.horizon_weeks}
                                  </td>
                                  <td
                                    className={`px-md py-sm text-right font-metric text-metric-sm tabular-nums ${
                                      beatsNaive
                                        ? "text-chart-forecast font-medium"
                                        : "text-on-surface"
                                    }`}
                                  >
                                    {formatMetric(metric.moving_average_mae, 2)}
                                  </td>
                                  <td className="px-md py-sm text-right font-metric text-metric-sm tabular-nums text-secondary-muted">
                                    {formatMetric(metric.naive_mae, 2)}
                                  </td>
                                  <td className="px-md py-sm text-right font-metric text-metric-sm tabular-nums text-on-surface">
                                    {formatMetric(metric.moving_average_rmse, 2)}
                                  </td>
                                  <td className="px-md py-sm text-right font-metric text-metric-sm tabular-nums text-secondary-muted">
                                    {metric.evaluation_origins}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                </article>

                <article className="lg:col-span-6 bg-surface-deep border border-outline/20 rounded-md p-lg flex flex-col gap-md">
                  <div className="flex flex-col gap-xs">
                    <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
                      Rule-Based
                    </span>
                    <h3 className="font-title text-title-lg text-on-surface">
                      Deterministic Diagnostic Takeaways
                    </h3>
                  </div>

                  <ul className="flex flex-col gap-sm">
                    {diagnostics.takeaways.map((item, idx) => (
                      <li
                        key={idx}
                        className="font-body text-body-sm text-on-surface flex items-start gap-sm"
                      >
                        <BrandIcon
                          name={item.tone === "positive" ? "check_circle" : "info"}
                          className={`h-[16px] w-[16px] mt-0.5 ${
                            item.tone === "positive"
                              ? "text-chart-forecast"
                              : "text-warning"
                          }`}
                        />
                        <span className="tabular-nums">{item.text}</span>
                      </li>
                    ))}
                  </ul>
                </article>
              </section>
            </>
          )}
        </div>
      )}
    </AppShell>
  );
}

export default function InsightsPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-canvas p-xl font-body text-body-sm text-secondary-muted">
          Loading forecast insights…
        </div>
      }
    >
      <InsightsWorkspaceContent />
    </Suspense>
  );
}
