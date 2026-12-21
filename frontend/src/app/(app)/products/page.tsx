"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import AppShell from "@/components/AppShell";
import { BrandIcon } from "@/components/BrandMark";
import ForecastCard from "@/components/ForecastCard";
import InsightCards from "@/components/InsightCards";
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

const MAX_VISIBLE_SKUS = 80;

function ProductsExplorerContent() {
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
    totalProducts: number;
    error: string;
  } | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [manualSku, setManualSku] = useState("");

  const [skuDetail, setSkuDetail] = useState<{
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

  const products = useMemo(
    () =>
      datasetKey && catalogState?.key === datasetKey
        ? catalogState.products
        : [],
    [datasetKey, catalogState]
  );

  const totalProducts =
    datasetKey && catalogState?.key === datasetKey
      ? catalogState.totalProducts
      : 0;
  const catalogError =
    datasetKey && catalogState?.key === datasetKey ? catalogState.error : "";
  const catalogLoading = Boolean(datasetKey) && catalogState?.key !== datasetKey;

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return products;
    return products.filter((code) => code.toLowerCase().includes(q));
  }, [products, searchQuery]);

  const activeSku = useMemo(() => {
    if (manualSku && products.includes(manualSku)) return manualSku;
    if (initialSkuParam && products.includes(initialSkuParam)) {
      return initialSkuParam;
    }
    return filteredProducts[0] ?? products[0] ?? null;
  }, [manualSku, initialSkuParam, products, filteredProducts]);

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

    async function loadSkuAnalytics() {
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

        setSkuDetail({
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
          setSkuDetail({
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

    void loadSkuAnalytics();
    return () => controller.abort();
  }, [token, selectedBusinessId, selectedDatasetId, activeSku]);

  const currentDetail = skuKey && skuDetail?.key === skuKey ? skuDetail : null;
  const detailLoading = Boolean(skuKey) && skuDetail?.key !== skuKey;

  const totalUnitsSold =
    currentDetail?.history?.history.reduce(
      (sum, point) => sum + point.UnitsSold,
      0
    ) ?? 0;
  const avgWeeklyUnits =
    currentDetail?.history && currentDetail.history.history.length > 0
      ? totalUnitsSold / currentDetail.history.history.length
      : null;
  const latestWeek = currentDetail?.history?.history.at(-1) ?? null;

  return (
    <AppShell
      title="Products"
      sectionLabel={selectedBusiness?.business_name ?? "Workspace"}
      action={
        activeSku ? (
          <Link
            href={`/forecasts?sku=${encodeURIComponent(activeSku)}`}
            className="inline-flex items-center justify-center gap-xs px-md py-sm rounded bg-primary text-on-primary hover:bg-primary-hover font-label text-label-md transition-colors duration-state-change ease-state-change whitespace-nowrap shrink-0"
          >
            <BrandIcon name="trending_up" className="h-[16px] w-[16px]" />
            <span>Forecast workbench</span>
          </Link>
        ) : (
          <Link
            href="/datasets/upload"
            className="inline-flex items-center justify-center gap-xs px-md py-sm rounded bg-primary text-on-primary hover:bg-primary-hover font-label text-label-md transition-colors duration-state-change ease-state-change whitespace-nowrap shrink-0"
          >
            <BrandIcon name="upload_file" className="h-[16px] w-[16px]" />
            <span>Upload dataset</span>
          </Link>
        )
      }
    >
      {/* Page Header */}
      <header className="flex flex-col md:flex-row md:items-end justify-between gap-md pb-md border-b border-outline/20">
        <div className="flex flex-col gap-xs">
          <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
            Business SKU Catalog
          </span>
          <h1 className="font-headline text-headline-lg-mobile lg:text-headline-lg tracking-[-0.02em] leading-[1.08] text-on-surface">
            Product Demand Explorer
          </h1>
          <p className="font-body text-body-md text-secondary-muted max-w-2xl">
            {selectedDataset
              ? `Inspect weekly historical sales, three-week forecasts, and rolling backtests across ${totalProducts.toLocaleString("en-US")} SKUs in ${selectedDataset.original_filename}.`
              : "Select or process a business dataset to browse SKU demand profiles."}
          </p>
        </div>
      </header>

      {datasetsLoading ? (
        <div className="h-80 animate-pulse rounded-md border border-outline/20 bg-surface-elevated" />
      ) : processedDatasets.length === 0 ? (
        <section className="bg-surface-elevated border border-dashed border-outline/30 rounded-lg p-2xl text-center">
          <h2 className="font-sans text-xl font-semibold tracking-tight text-on-surface-elevated">
            No processed dataset available
          </h2>
          <p className="mx-auto mt-sm max-w-md font-body text-body-md text-secondary-muted">
            Upload a sales file and complete column mapping to explore individual SKU demand curves.
          </p>
          <div className="mt-lg flex flex-wrap justify-center gap-sm">
            <Link
              href="/datasets"
              className="rounded border border-outline/25 bg-surface-deep px-lg py-sm font-label text-label-md text-on-surface hover:bg-surface-elevated transition-colors duration-state-change ease-state-change"
            >
              Manage datasets
            </Link>
            <Link
              href="/datasets/upload"
              className="rounded bg-primary px-lg py-sm font-label text-label-md text-on-primary hover:bg-primary-hover transition-colors duration-state-change ease-state-change"
            >
              Upload dataset
            </Link>
          </div>
        </section>
      ) : (
        <div className="grid min-w-0 gap-lg lg:grid-cols-12 items-start">
          {/* Catalog Browser */}
          <aside className="min-w-0 lg:col-span-4 flex flex-col gap-lg">
            <section className="dl-surface rounded-md p-lg flex flex-col gap-md">
              <div className="flex items-center justify-between gap-sm">
                <h2 className="font-title text-title-lg text-on-surface-elevated">
                  Catalog SKUs
                </h2>
                <span className="font-metric text-metric-sm tabular-nums text-chart-forecast">
                  {catalogLoading
                    ? "…"
                    : `${filteredProducts.length.toLocaleString("en-US")} / ${totalProducts.toLocaleString("en-US")}`}
                </span>
              </div>

              <div>
                <label htmlFor="sku-filter" className="sr-only">
                  Filter product codes
                </label>
                <input
                  id="sku-filter"
                  type="search"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder="Filter by SKU code…"
                  className="w-full rounded bg-surface-deep border border-outline/25 px-md py-sm font-body text-body-sm text-on-surface placeholder:text-secondary transition-colors duration-state-change ease-state-change focus:border-chart-forecast focus:outline-none"
                />
              </div>

              {catalogError && (
                <p role="alert" className="font-body text-body-sm text-error">
                  {catalogError}
                </p>
              )}

              {catalogLoading ? (
                <div className="space-y-xs">
                  {Array.from({ length: 6 }, (_, index) => (
                    <div
                      key={index}
                      className="h-10 animate-pulse rounded bg-surface-deep"
                    />
                  ))}
                </div>
              ) : filteredProducts.length === 0 ? (
                <p className="font-body text-body-sm text-secondary-muted">
                  No SKUs match &ldquo;{searchQuery.trim()}&rdquo;.
                </p>
              ) : (
                <>
                  <ul
                    aria-label="Product catalog list"
                    className="max-h-[420px] space-y-xs overflow-y-auto pr-xs"
                  >
                    {filteredProducts.slice(0, MAX_VISIBLE_SKUS).map((sku) => {
                      const isSelected = sku === activeSku;
                      return (
                        <li key={sku}>
                          <button
                            type="button"
                            onClick={() => setManualSku(sku)}
                            aria-current={isSelected ? "true" : undefined}
                            className={`flex w-full items-center justify-between rounded-md px-md py-sm text-left font-metric text-metric-sm transition-colors duration-state-change ease-state-change cursor-pointer ${
                              isSelected
                                ? "bg-primary-tint/35 text-on-surface font-medium"
                                : "bg-surface-deep/50 text-secondary-muted hover:bg-surface-deep hover:text-on-surface"
                            }`}
                          >
                            <span className="truncate">{sku}</span>
                            {isSelected && (
                              <span className="font-eyebrow text-[10px] uppercase text-chart-forecast">
                                Active
                              </span>
                            )}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                  {filteredProducts.length > MAX_VISIBLE_SKUS && (
                    <p className="font-body text-body-sm text-secondary-muted tabular-nums">
                      Showing first {MAX_VISIBLE_SKUS} matching SKUs. Refine your search to narrow further.
                    </p>
                  )}
                </>
              )}
            </section>

            {currentDetail?.forecast && (
              <ForecastCard
                forecast={currentDetail.forecast}
                averageWeeklyUnits={avgWeeklyUnits}
                exploreHref={
                  activeSku
                    ? `/forecasts?sku=${encodeURIComponent(activeSku)}`
                    : undefined
                }
              />
            )}
          </aside>

          {/* Selected Product Analytics */}
          <section className="min-w-0 lg:col-span-8 flex flex-col gap-lg">
            {detailLoading && (
              <div className="flex flex-col gap-lg">
                <div className="grid gap-lg sm:grid-cols-3">
                  {Array.from({ length: 3 }, (_, i) => (
                    <div
                      key={i}
                      className="h-28 animate-pulse rounded-md border border-outline/20 bg-surface-elevated"
                    />
                  ))}
                </div>
                <div className="h-80 animate-pulse rounded-md border border-outline/20 bg-surface-elevated" />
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

            {!detailLoading && currentDetail?.history && (
              <>
                <div className="grid gap-lg sm:grid-cols-3">
                  <article className="dl-surface-interactive rounded-md p-lg flex flex-col justify-between gap-sm">
                    <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
                      Selected SKU
                    </span>
                    <span className="font-metric text-metric-lg text-chart-forecast truncate">
                      {currentDetail.history.stock_code}
                    </span>
                  </article>

                  <article className="dl-surface-interactive rounded-md p-lg flex flex-col justify-between gap-sm">
                    <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
                      Observed weeks
                    </span>
                    <span className="font-metric text-metric-lg tabular-nums text-on-surface-elevated">
                      {currentDetail.history.total_weeks.toLocaleString("en-US")}
                    </span>
                  </article>

                  <article className="dl-surface-interactive rounded-md p-lg flex flex-col justify-between gap-sm">
                    <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
                      Total units · Latest week
                    </span>
                    <div className="flex flex-col gap-xs">
                      <span className="font-metric text-metric-lg tabular-nums text-on-surface-elevated">
                        {totalUnitsSold.toLocaleString("en-US", {
                          maximumFractionDigits: 0,
                        })}
                      </span>
                      {latestWeek && (
                        <span className="font-metric text-metric-sm text-secondary-muted tabular-nums">
                          {latestWeek.UnitsSold.toLocaleString("en-US")} last wk
                        </span>
                      )}
                    </div>
                  </article>
                </div>

                {currentDetail.history.history.length > 0 ? (
                  <SalesChart
                    data={currentDetail.history.history}
                    forecast={currentDataOrFallbackForecast(currentDetail.forecast)}
                    title={`SKU ${currentDetail.history.stock_code} Demand Curve`}
                  />
                ) : (
                  <div className="dl-surface rounded-md p-xl text-center">
                    <p className="font-body text-body-md text-on-surface">
                      No weekly history available for this product.
                    </p>
                  </div>
                )}

                {currentDetail.forecastError && (
                  <div
                    role="alert"
                    className="rounded-md border border-error/40 bg-error/10 p-md font-body text-body-sm text-error"
                  >
                    <p className="font-label text-label-md">
                      3-week forecast unavailable
                    </p>
                    <p className="mt-xs text-secondary-muted">
                      {currentDetail.forecastError}
                    </p>
                  </div>
                )}

                <InsightCards
                  history={currentDetail.history}
                  evaluation={currentDetail.evaluation}
                  evaluationError={currentDetail.evaluationError}
                />
              </>
            )}
          </section>
        </div>
      )}
    </AppShell>
  );
}

function currentDataOrFallbackForecast(
  forecast: ForecastHorizonResponse | null
) {
  return forecast;
}

export default function ProductsPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-canvas p-xl font-body text-body-sm text-secondary-muted">
          Loading product catalog…
        </div>
      }
    >
      <ProductsExplorerContent />
    </Suspense>
  );
}
