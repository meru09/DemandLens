"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import AppShell from "@/components/AppShell";
import { BrandIcon } from "@/components/BrandMark";
import ForecastCard from "@/components/ForecastCard";
import SalesChart from "@/components/SalesChart";
import StatCard from "@/components/StatCard";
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

function formatShortDate(value: string) {
  return new Date(`${value}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

function formatUploadDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function formatMetric(value: number | null | undefined, digits = 2) {
  if (value === null || value === undefined) return "—";
  return value.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function escapeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") {
    return Number.isFinite(value) ? String(value) : "";
  }
  const str = String(value);
  const formulaSafe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\r\n]/.test(formulaSafe)) {
    return `"${formulaSafe.replace(/"/g, '""')}"`;
  }
  return formulaSafe;
}

export default function DashboardPage() {
  const {
    user,
    token,
    selectedBusiness,
    selectedBusinessId,
    datasets,
    processedDatasets,
    selectedDatasetId,
    selectedDataset,
    datasetsLoading,
  } = useWorkspace();

  const [catalogState, setCatalogState] = useState<{
    key: string;
    products: string[];
    totalProducts: number;
    error: string;
  } | null>(null);

  const [manualSku, setManualSku] = useState<string>("");

  const [skuAnalytics, setSkuAnalytics] = useState<{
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
          totalProducts: res.total_products,
          error: "",
        });
      } catch (err) {
        if (!controller.signal.aborted) {
          setCatalogState({
            key,
            products: [],
            totalProducts: 0,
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

  const products =
    datasetKey && catalogState?.key === datasetKey ? catalogState.products : [];
  const totalProducts =
    datasetKey && catalogState?.key === datasetKey
      ? catalogState.totalProducts
      : 0;
  const catalogError =
    datasetKey && catalogState?.key === datasetKey ? catalogState.error : "";
  const catalogLoading = Boolean(datasetKey) && catalogState?.key !== datasetKey;

  const activeSku =
    manualSku && products.includes(manualSku) ? manualSku : (products[0] ?? null);

  const skuKey =
    datasetKey && activeSku ? `${datasetKey}:${activeSku}` : null;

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

    async function loadSkuDetail() {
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

        setSkuAnalytics({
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
          setSkuAnalytics({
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

    void loadSkuDetail();
    return () => controller.abort();
  }, [token, selectedBusinessId, selectedDatasetId, activeSku]);

  const currentDetail =
    skuKey && skuAnalytics?.key === skuKey ? skuAnalytics : null;
  const skuLoading = Boolean(skuKey) && skuAnalytics?.key !== skuKey;

  const historyRows = currentDetail?.history?.history ?? [];
  const observedUnitsSum = historyRows.reduce(
    (sum, point) => sum + point.UnitsSold,
    0
  );
  const avgWeeklyUnits =
    historyRows.length > 0 ? observedUnitsSum / historyRows.length : null;

  const nextWeekUnits =
    currentDetail?.forecast?.forecasts[0]?.predicted_units ?? null;
  const nextWeekDeltaPct =
    nextWeekUnits !== null && avgWeeklyUnits !== null && avgWeeklyUnits > 0
      ? ((nextWeekUnits - avgWeeklyUnits) / avgWeeklyUnits) * 100
      : null;

  const threeWeekMetric =
    currentDetail?.evaluation?.metrics.find(
      (metric) => metric.horizon_weeks === 3
    ) ?? null;

  const maeImprovementPct =
    threeWeekMetric?.moving_average_mae !== null &&
    threeWeekMetric?.moving_average_mae !== undefined &&
    threeWeekMetric?.naive_mae !== null &&
    threeWeekMetric?.naive_mae !== undefined &&
    threeWeekMetric.naive_mae > 0
      ? ((threeWeekMetric.naive_mae - threeWeekMetric.moving_average_mae) /
          threeWeekMetric.naive_mae) *
        100
      : null;

  const recent12 = historyRows.slice(-12);
  const prior12 = historyRows.slice(-24, -12);
  const recent12Sum = recent12.reduce((sum, r) => sum + r.UnitsSold, 0);
  const prior12Sum = prior12.reduce((sum, r) => sum + r.UnitsSold, 0);
  const momentumPct =
    recent12.length === 12 && prior12.length === 12 && prior12Sum > 0
      ? ((recent12Sum - prior12Sum) / prior12Sum) * 100
      : null;

  const peakWeek =
    historyRows.length > 0
      ? historyRows.reduce((best, row) =>
          row.UnitsSold > best.UnitsSold ? row : best
        )
      : null;
  const lowWeek =
    historyRows.length > 0
      ? historyRows.reduce((lowest, row) =>
          row.UnitsSold < lowest.UnitsSold ? row : lowest
        )
      : null;

  function handleExportCsv() {
    if (!currentDetail?.history) return;

    const sku = currentDetail.history.stock_code;
    const rows: Array<Array<string | number | null | undefined>> = [
      ["Section", "Metric / Date", "SKU", "Series Type", "Value / Units", "Notes"],
      [
        "Signal Summary",
        "Business Workspace",
        sku,
        "Metadata",
        selectedBusiness?.business_name ?? "Workspace",
        selectedDataset?.original_filename ?? "",
      ],
      [
        "Signal Summary",
        "Observed Weeks",
        sku,
        "Metadata",
        currentDetail.history.total_weeks,
        "Weekly aggregated history",
      ],
      [
        "Signal Summary",
        "Total Observed Units",
        sku,
        "Observed",
        observedUnitsSum,
        "Sum across observed weeks",
      ],
      [
        "Signal Summary",
        "Weekly Average Units",
        sku,
        "Observed",
        avgWeeklyUnits !== null ? Number(avgWeeklyUnits.toFixed(2)) : "",
        "Mean weekly volume",
      ],
      [
        "Signal Summary",
        "12-Week Demand Momentum (%)",
        sku,
        "Signal",
        momentumPct !== null ? Number(momentumPct.toFixed(2)) : "Needs 24w",
        "Latest 12w vs. prior 12w",
      ],
      [
        "Signal Summary",
        peakWeek ? `Peak Demand Week (${peakWeek.InvoiceDate})` : "Peak Demand Week",
        sku,
        "Signal",
        peakWeek ? peakWeek.UnitsSold : "",
        "Highest weekly volume",
      ],
      [
        "Signal Summary",
        lowWeek ? `Lowest Demand Week (${lowWeek.InvoiceDate})` : "Lowest Demand Week",
        sku,
        "Signal",
        lowWeek ? lowWeek.UnitsSold : "",
        "Lowest weekly volume",
      ],
      [
        "Evaluation",
        "Holdout MAE (3-Week MA / Naive)",
        sku,
        "Backtest",
        threeWeekMetric?.moving_average_mae ?? "",
        threeWeekMetric?.naive_mae !== null && threeWeekMetric?.naive_mae !== undefined
          ? `Naive MAE: ${threeWeekMetric.naive_mae}`
          : "",
      ],
      [
        "Evaluation",
        "Holdout RMSE (3-Week MA / Naive)",
        sku,
        "Backtest",
        threeWeekMetric?.moving_average_rmse ?? "",
        threeWeekMetric?.naive_rmse !== null && threeWeekMetric?.naive_rmse !== undefined
          ? `Naive RMSE: ${threeWeekMetric.naive_rmse}`
          : "",
      ],
      ...historyRows.map((point) => [
        "Demand Series",
        point.InvoiceDate,
        sku,
        "Observed",
        point.UnitsSold,
        "Historical weekly units",
      ]),
      ...(currentDetail.forecast?.forecasts.map((point, index) => [
        "Forecast Series",
        point.forecast_date,
        sku,
        `Forecast W+${index + 1}`,
        point.predicted_units,
        `${currentDetail.forecast?.model ?? "3-week moving average"} (origin ${currentDetail.forecast?.forecast_origin ?? ""})`,
      ]) ?? []),
    ];

    const csvContent =
      "\uFEFF" +
      rows.map((row) => row.map((cell) => escapeCsvCell(cell)).join(",")).join("\r\n");

    const safeSku = sku.replace(/[^a-zA-Z0-9_-]+/g, "_");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `demandlens-${safeSku}-signals-forecast.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  return (
    <AppShell
      title="Overview"
      sectionLabel="Workspace"
    >
      {/* Editorial Page Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-md pb-lg border-b border-outline/20">
        <div className="flex flex-col gap-xs">
          <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
            {selectedBusiness?.business_name ?? "Workspace"} ·{" "}
            {selectedBusiness?.role ?? "member"} access
          </span>
          <h1 className="font-headline text-headline-lg-mobile lg:text-headline-lg tracking-[-0.02em] leading-[1.08] text-on-surface">
            Demand Overview
          </h1>
          <p className="font-body text-body-md text-secondary-muted">
            {selectedDataset ? (
              <>
                {user?.email ? `Signed in as ${user.email}. ` : ""}
                Reviewing{" "}
                <span className="font-metric text-metric-sm text-on-surface">
                  {selectedDataset.original_filename}
                </span>{" "}
                uploaded{" "}
                <span className="font-metric text-metric-sm text-on-surface">
                  {formatUploadDate(selectedDataset.uploaded_at)}
                </span>
                .
              </>
            ) : (
              "Upload and process a sales dataset to unlock SKU demand analytics and three-week forecasts."
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-sm">
          {products.length > 1 && activeSku && (
            <label className="flex items-center gap-xs bg-surface-elevated border border-outline/20 rounded px-sm py-xs">
              <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
                SKU
              </span>
              <select
                aria-label="Featured SKU preview"
                value={activeSku}
                onChange={(event) => setManualSku(event.target.value)}
                className="bg-transparent border-0 p-0 pr-sm font-metric text-metric-sm text-on-surface focus:outline-none"
              >
                {products.slice(0, 50).map((sku) => (
                  <option
                    key={sku}
                    value={sku}
                    className="bg-surface-deep text-on-surface"
                  >
                    {sku}
                  </option>
                ))}
              </select>
            </label>
          )}

          {selectedDataset && (
            <span
              role="status"
              className="inline-flex items-center gap-xs font-metric text-metric-sm text-chart-forecast whitespace-nowrap"
            >
              <BrandIcon name="check_circle" className="h-[15px] w-[15px]" />
              <span>
                {totalProducts > 0
                  ? `${totalProducts.toLocaleString("en-US")} SKUs verified`
                  : "Dataset processed"}
              </span>
            </span>
          )}
        </div>
      </div>

      {/* 4 Separated Primary KPI Cards */}
      <section
        aria-label="Key demand metrics"
        className="mt-xs grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-lg items-stretch"
      >
        <StatCard
          title={activeSku ? `SKU ${activeSku} units` : "Observed SKU units"}
          value={
            skuLoading
              ? "…"
              : currentDetail?.history
                ? observedUnitsSum.toLocaleString("en-US", {
                    maximumFractionDigits: 0,
                  })
                : "—"
          }
          description={
            currentDetail?.history
              ? `${currentDetail.history.total_weeks}-week history`
              : "Awaiting active SKU"
          }
          icon="units"
        />

        <StatCard
          title="Product count"
          value={
            catalogLoading ? "…" : totalProducts.toLocaleString("en-US")
          }
          description={
            selectedDataset ? "active SKUs" : "No active dataset"
          }
          icon="products"
        />

        <StatCard
          title="Weekly average"
          value={
            skuLoading
              ? "…"
              : avgWeeklyUnits !== null
                ? avgWeeklyUnits.toLocaleString("en-US", {
                    maximumFractionDigits: 1,
                  })
                : "—"
          }
          description={activeSku ? `units / week (${activeSku})` : "units / week"}
          icon="transactions"
        />

        <StatCard
          title="Next-week outlook"
          value={
            skuLoading
              ? "…"
              : nextWeekUnits !== null
                ? nextWeekUnits.toLocaleString("en-US", {
                    maximumFractionDigits: 1,
                  })
                : "—"
          }
          description={
            nextWeekDeltaPct !== null
              ? `${nextWeekDeltaPct >= 0 ? "+" : ""}${nextWeekDeltaPct.toFixed(1)}% vs. avg`
              : "Recursive 3-week moving average"
          }
          icon="weekly"
          highlight
        />
      </section>

      {/* Main Content Based on Business Dataset State */}
      {datasetsLoading ? (
        <div className="space-y-lg">
          <div className="h-72 animate-pulse rounded-lg border border-outline/20 bg-surface-elevated" />
        </div>
      ) : datasets.length === 0 ? (
        <section className="bg-surface-elevated border border-dashed border-outline/40 rounded-lg p-xl text-center">
          <h2 className="font-sans text-xl font-semibold tracking-tight text-on-surface-elevated">
            No datasets uploaded to{" "}
            {selectedBusiness?.business_name ?? "this workspace"} yet
          </h2>
          <p className="mx-auto mt-sm max-w-lg font-body text-body-md text-secondary-muted">
            Upload a CSV or Excel transaction file, map your date, product, and quantity columns, and generate SKU demand forecasts scoped exclusively to your business.
          </p>
          <Link
            href="/datasets/upload"
            className="mt-lg inline-flex items-center justify-center rounded bg-primary px-lg py-sm font-label text-label-lg text-on-primary hover:bg-primary-hover transition-colors duration-state-change ease-state-change"
          >
            Upload first dataset
          </Link>
        </section>
      ) : processedDatasets.length === 0 ? (
        <section className="bg-surface-elevated border border-outline/20 rounded-lg p-lg lg:p-xl">
          <div className="flex flex-wrap items-center justify-between gap-md">
            <div>
              <span className="inline-flex items-center px-sm py-xs rounded bg-warning/15 text-warning border border-warning/30 font-label text-label-md">
                Action required
              </span>
              <h2 className="mt-sm font-sans text-xl font-semibold tracking-tight text-on-surface-elevated">
                Map and process an uploaded dataset
              </h2>
              <p className="mt-xs font-body text-body-md text-secondary-muted">
                You have {datasets.length} uploaded{" "}
                {datasets.length === 1 ? "file" : "files"} awaiting column mapping and cleaning before forecasts can run.
              </p>
            </div>
            <Link
              href="/datasets"
              className="inline-flex items-center justify-center rounded border border-outline/25 bg-surface-deep px-md py-sm font-label text-label-md text-on-surface hover:bg-primary-tint hover:text-on-primary-tint transition-colors duration-state-change ease-state-change"
            >
              Manage datasets
            </Link>
          </div>

          <div className="mt-lg space-y-sm">
            {datasets.map((dataset) => (
              <Link
                key={dataset.dataset_id}
                href={`/datasets/${selectedBusinessId}/${dataset.dataset_id}/mapping`}
                className="flex flex-wrap items-center justify-between gap-md rounded-md border border-outline/20 bg-surface-deep p-md transition-colors duration-state-change ease-state-change hover:border-chart-forecast/50"
              >
                <div>
                  <p className="font-metric text-metric-sm text-on-surface">
                    {dataset.original_filename}
                  </p>
                  <p className="mt-xs font-metric text-metric-sm text-secondary-muted tabular-nums">
                    Dataset #{dataset.dataset_id} · Status:{" "}
                    <span className="text-warning">{dataset.status}</span>
                  </p>
                </div>
                <span className="font-label text-label-md text-chart-forecast">
                  Configure &amp; process →
                </span>
              </Link>
            ))}
          </div>
        </section>
      ) : (
        <>
          {catalogError && (
            <div
              role="alert"
              className="rounded-md border border-error/40 bg-error/10 p-md font-body text-body-sm text-error"
            >
              {catalogError}
            </div>
          )}

          {currentDetail?.historyError && (
            <div
              role="alert"
              className="rounded-md border border-error/40 bg-error/10 p-md font-body text-body-sm text-error"
            >
              {currentDetail.historyError}
            </div>
          )}

          {skuLoading && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-lg">
              <div className="h-80 animate-pulse rounded-lg border border-outline/20 bg-surface-elevated lg:col-span-8" />
              <div className="h-80 animate-pulse rounded-lg border border-outline/20 bg-surface-elevated lg:col-span-4" />
            </div>
          )}

          {!skuLoading && currentDetail?.history && (
            <>
              {/* Hero Analytics Band (8 cols Chart + Forecast Evaluation | 4 cols Intelligence Rail) */}
              <section
                aria-label="Primary demand outlook and executive summary"
                className="grid grid-cols-1 lg:grid-cols-12 gap-lg items-stretch"
              >
                <div className="lg:col-span-8 h-full flex flex-col gap-lg min-w-0">
                  <SalesChart
                    data={currentDetail.history.history}
                    forecast={currentDetail.forecast}
                    title={`SKU ${currentDetail.history.stock_code} Demand`}
                  />

                  {/* Forecast Evaluation directly below Chart */}
                  <article className="dl-surface rounded-lg p-lg flex flex-col sm:flex-row sm:items-center justify-between gap-lg">
                    <div className="flex flex-col gap-xs">
                      <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
                        Forecast evaluation
                      </span>
                      <h3 className="font-label text-label-lg text-on-surface-elevated">
                        Holdout accuracy
                      </h3>
                      <span className="font-body text-body-sm text-secondary-muted">
                        {threeWeekMetric && threeWeekMetric.evaluation_origins > 0
                          ? `Measured over ${threeWeekMetric.evaluation_origins} rolling-origin evaluations (3-wk lead)`
                          : currentDetail.evaluationError ||
                            "Insufficient held-out weeks for 3-week backtest"}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 divide-x divide-outline/20 bg-surface-deep/70 rounded shrink-0">
                      <div className="px-md py-sm flex flex-col gap-xs">
                        <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
                          Model MAE
                        </span>
                        <span className="font-metric text-metric-md text-chart-forecast tabular-nums">
                          {formatMetric(threeWeekMetric?.moving_average_mae)}{" "}
                          <span className="text-body-sm text-secondary-muted">
                            / Naive {formatMetric(threeWeekMetric?.naive_mae)}
                          </span>
                        </span>
                      </div>
                      <div className="px-md py-sm flex flex-col gap-xs">
                        <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
                          Model RMSE
                        </span>
                        <span className="font-metric text-metric-md text-chart-forecast tabular-nums">
                          {formatMetric(threeWeekMetric?.moving_average_rmse)}{" "}
                          <span className="text-body-sm text-secondary-muted">
                            / Naive {formatMetric(threeWeekMetric?.naive_rmse)}
                          </span>
                        </span>
                      </div>
                    </div>
                  </article>
                </div>

                {/* Right 4 cols: Intelligence Rail */}
                <div className="lg:col-span-4 h-full flex flex-col gap-lg min-w-0">
                  <article className="flex-1 dl-surface-accent rounded-lg p-lg flex flex-col justify-between gap-md">
                    <div className="flex flex-col gap-md">
                      <div className="flex items-center justify-between gap-sm">
                        <span className="font-eyebrow text-eyebrow uppercase text-chart-forecast">
                          Executive Summary
                        </span>
                        <Link
                          href={`/insights?sku=${encodeURIComponent(
                            currentDetail.history.stock_code
                          )}`}
                          className="font-label text-label-md text-chart-forecast hover:underline shrink-0"
                        >
                          Full brief
                        </Link>
                      </div>
                      <p className="font-body text-body-md text-on-surface-elevated text-pretty">
                        SKU{" "}
                        <span className="font-metric text-metric-sm text-on-surface">
                          {currentDetail.history.stock_code}
                        </span>{" "}
                        averaged{" "}
                        <span className="font-metric text-metric-sm text-on-surface tabular-nums">
                          {avgWeeklyUnits !== null
                            ? avgWeeklyUnits.toFixed(1)
                            : "—"}
                        </span>{" "}
                        units/week across {currentDetail.history.total_weeks} weeks.{" "}
                        {nextWeekUnits !== null && (
                          <>
                            Next-week volume is projected at{" "}
                            <span className="font-metric text-metric-sm text-chart-forecast tabular-nums">
                              {nextWeekUnits.toLocaleString("en-US", {
                                maximumFractionDigits: 1,
                              })}
                            </span>{" "}
                            units
                            {maeImprovementPct !== null
                              ? maeImprovementPct >= 0
                                ? `, beating naive MAE by ${maeImprovementPct.toFixed(1)}%.`
                                : `, with naive MAE ${Math.abs(maeImprovementPct).toFixed(1)}% lower on holdout.`
                              : "."}
                          </>
                        )}
                      </p>
                    </div>

                    <div className="bg-surface-deep/65 rounded px-md py-sm flex flex-col gap-xs">
                      <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
                        Demand Analysis
                      </span>
                      <p className="font-body text-body-sm text-on-surface">
                        Review historical sales patterns, forecast outputs, and evaluation metrics for{" "}
                        <span className="font-metric text-chart-forecast">
                          {currentDetail.history.stock_code}
                        </span>{" "}
                        on the Insights page.
                      </p>
                    </div>
                  </article>

                  {currentDetail.forecast ? (
                    <ForecastCard
                      forecast={currentDetail.forecast}
                      averageWeeklyUnits={avgWeeklyUnits}
                      exploreHref={`/forecasts?sku=${encodeURIComponent(
                        currentDetail.history.stock_code
                      )}`}
                    />
                  ) : (
                    <article className="bg-surface-elevated border border-outline/20 rounded-lg p-lg flex flex-col gap-sm">
                      <h3 className="font-label text-label-lg text-on-surface-elevated">
                        Three-week outlook
                      </h3>
                      <p className="font-body text-body-sm text-secondary-muted">
                        {currentDetail.forecastError ||
                          "At least 3 observed weeks are required to run a forecast."}
                      </p>
                    </article>
                  )}
                </div>
              </section>

              {/* Lower Product Intelligence Row (7 cols Catalog Explorer | 5 cols Observed Signals) */}
              <section
                aria-label="Catalog and demand signal highlights"
                className="grid grid-cols-1 lg:grid-cols-12 gap-lg items-stretch"
              >
                {/* Left 7 cols: Active Catalog SKUs */}
                <div className="lg:col-span-7 h-full dl-surface rounded-lg p-lg flex flex-col justify-between gap-md">
                  <div className="flex items-center justify-between gap-md">
                    <h2 className="font-title text-title-lg text-on-surface-elevated">
                      Active catalog SKUs
                    </h2>
                    <Link
                      href="/products"
                      className="font-label text-label-md text-chart-forecast hover:underline shrink-0"
                    >
                      View catalog ({totalProducts})
                    </Link>
                  </div>

                  <div className="overflow-x-auto flex-1">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-outline/20">
                          <th
                            scope="col"
                            className="py-sm pr-md text-secondary-muted uppercase"
                          >
                            <span className="font-eyebrow text-eyebrow">SKU</span>
                          </th>
                          <th
                            scope="col"
                            className="py-sm pr-md text-secondary-muted uppercase"
                          >
                            <span className="font-eyebrow text-eyebrow">
                              Status
                            </span>
                          </th>
                          <th
                            scope="col"
                            className="py-sm text-secondary-muted uppercase text-right"
                          >
                            <span className="font-eyebrow text-eyebrow">
                              Workbench
                            </span>
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-outline/15">
                        {products.slice(0, 6).map((sku) => {
                          const isFeatured = sku === activeSku;
                          return (
                            <tr
                              key={sku}
                              className="transition-colors duration-state-change hover:bg-surface-deep/45"
                            >
                              <td className="py-3 pr-md font-metric text-metric-sm text-on-surface-elevated tabular-nums">
                                <button
                                  type="button"
                                  onClick={() => setManualSku(sku)}
                                  className="hover:text-chart-forecast transition-colors duration-state-change ease-state-change cursor-pointer text-left"
                                >
                                  {sku}
                                </button>
                              </td>
                              <td className="py-3 pr-md">
                                {isFeatured ? (
                                  <span className="font-label text-label-md text-chart-forecast">
                                    Previewing
                                  </span>
                                ) : (
                                  <span className="font-body text-body-sm text-secondary-muted">
                                    Active in dataset
                                  </span>
                                )}
                              </td>
                              <td className="py-3 text-right">
                                <div className="inline-flex items-center gap-md">
                                  <Link
                                    href={`/forecasts?sku=${encodeURIComponent(sku)}`}
                                    className="font-label text-label-md text-chart-forecast hover:underline"
                                  >
                                    Forecast
                                  </Link>
                                  <Link
                                    href={`/insights?sku=${encodeURIComponent(sku)}`}
                                    className="font-label text-label-md text-secondary-muted hover:text-on-surface"
                                  >
                                    Insights
                                  </Link>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Right 5 cols: Observed Demand Signals for Selected SKU */}
                <article className="lg:col-span-5 h-full dl-surface rounded-lg p-lg flex flex-col justify-between gap-md">
                  <div className="flex items-start justify-between gap-md">
                    <div className="flex flex-col gap-xs min-w-0">
                      <span className="font-eyebrow text-eyebrow uppercase text-chart-forecast">
                        Verified
                      </span>
                      <h3 className="font-title text-title-lg text-on-surface-elevated">
                        Observed signals ({currentDetail.history.stock_code})
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={handleExportCsv}
                      aria-label={`Export CSV of demand signals and forecast for SKU ${currentDetail.history.stock_code}`}
                      className="inline-flex items-center gap-xs rounded border border-outline/25 bg-surface-deep/75 px-sm py-xs font-label text-label-md text-on-surface hover:border-chart-forecast/40 hover:bg-surface-elevated hover:text-chart-forecast transition-colors duration-state-change ease-state-change whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <BrandIcon name="download" className="h-[14px] w-[14px]" />
                      <span>Export CSV</span>
                    </button>
                  </div>

                  <div className="flex-1 flex flex-col justify-center divide-y divide-outline/15">
                    <div className="flex items-center justify-between py-sm">
                      <div>
                        <span className="font-body text-body-md text-on-surface block">
                          12-week demand momentum
                        </span>
                        <span className="font-body text-body-sm text-secondary-muted">
                          Latest 12w vs. prior 12w
                        </span>
                      </div>
                      <span
                        className={`font-metric text-metric-sm tabular-nums ${
                          momentumPct === null
                            ? "text-secondary-muted"
                            : momentumPct >= 0
                              ? "text-chart-forecast"
                              : "text-warning"
                        }`}
                      >
                        {momentumPct === null
                          ? "Needs 24w"
                          : `${momentumPct >= 0 ? "+" : ""}${momentumPct.toFixed(1)}%`}
                      </span>
                    </div>

                    {peakWeek && (
                      <div className="flex items-center justify-between py-sm">
                        <div>
                          <span className="font-body text-body-md text-on-surface block">
                            Peak demand week
                          </span>
                          <span className="font-metric text-metric-sm text-secondary-muted">
                            {formatShortDate(peakWeek.InvoiceDate)}
                          </span>
                        </div>
                        <span className="font-metric text-metric-sm text-chart-forecast tabular-nums">
                          {peakWeek.UnitsSold.toLocaleString("en-US")} units
                        </span>
                      </div>
                    )}

                    {lowWeek && (
                      <div className="flex items-center justify-between py-sm">
                        <div>
                          <span className="font-body text-body-md text-on-surface block">
                            Lowest demand week
                          </span>
                          <span className="font-metric text-metric-sm text-secondary-muted">
                            {formatShortDate(lowWeek.InvoiceDate)}
                          </span>
                        </div>
                        <span className="font-metric text-metric-sm text-warning tabular-nums">
                          {lowWeek.UnitsSold.toLocaleString("en-US")} units
                        </span>
                      </div>
                    )}
                  </div>
                </article>
              </section>
            </>
          )}

          {/* Bottom Full-Width Dataset Activity Strip */}
          {selectedDataset && (
            <article className="bg-surface-deep border border-outline/20 rounded-md px-lg py-md flex flex-col sm:flex-row sm:items-center justify-between gap-md">
              <div className="flex flex-wrap items-center gap-md">
                <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
                  Latest dataset activity
                </span>
                <span className="font-metric text-metric-sm text-on-surface">
                  {selectedDataset.original_filename}
                </span>
                <span className="font-metric text-metric-sm text-chart-forecast tabular-nums">
                  {totalProducts.toLocaleString("en-US")} SKUs
                </span>
              </div>
              <div className="flex items-center gap-md">
                <span className="font-body text-body-sm text-secondary-muted flex items-center gap-xs">
                  <BrandIcon
                    name="check_circle"
                    className="h-[16px] w-[16px] text-chart-forecast"
                  />
                  Processed &amp; evaluated ·{" "}
                  {formatUploadDate(selectedDataset.uploaded_at)}
                </span>
                <Link
                  href="/datasets"
                  className="font-label text-label-md text-chart-forecast hover:underline shrink-0"
                >
                  Manage datasets
                </Link>
              </div>
            </article>
          )}
        </>
      )}
    </AppShell>
  );
}
