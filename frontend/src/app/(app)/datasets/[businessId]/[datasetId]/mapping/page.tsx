"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import AppShell from "@/components/AppShell";
import { fetchAuthenticatedJson } from "@/lib/api";
import { useWorkspace } from "@/lib/workspace-context";
import type {
  DatasetMappingRequest,
  DatasetMappingResponse,
  DatasetPreviewResponse,
  DatasetProcessingResponse,
} from "@/types/api";

function findColumn(columns: string[], possibleNames: string[]): string {
  const normalizedColumns = columns.map((column) => ({
    original: column,
    normalized: column.toLowerCase().replace(/[\s_-]/g, ""),
  }));

  for (const name of possibleNames) {
    const match = normalizedColumns.find(
      (column) => column.normalized === name
    );

    if (match) {
      return match.original;
    }
  }

  return "";
}

function formatReportLabel(key: string): string {
  return key
    .replace(/_/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

export default function DatasetMappingPage() {
  const params = useParams<{
    businessId: string;
    datasetId: string;
  }>();
  const router = useRouter();
  const {
    token,
    selectedBusiness,
    selectedBusinessId,
    refreshDatasets,
    setSelectedDatasetId,
  } = useWorkspace();

  const businessId = params.businessId;
  const datasetId = params.datasetId;

  const [preview, setPreview] = useState<DatasetPreviewResponse | null>(null);

  const [dateColumn, setDateColumn] = useState("");
  const [productColumn, setProductColumn] = useState("");
  const [quantityColumn, setQuantityColumn] = useState("");

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);

  const [mappingSaved, setMappingSaved] = useState(false);
  const [processingResult, setProcessingResult] =
    useState<DatasetProcessingResponse | null>(null);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    if (!token) return;
    let cancelled = false;

    async function loadPreview() {
      try {
        const result = await fetchAuthenticatedJson<DatasetPreviewResponse>(
          `/businesses/${businessId}/datasets/${datasetId}/preview`,
          token!
        );
        if (cancelled) return;

        setPreview(result);

        const columns = result.columns;

        setDateColumn(
          findColumn(columns, [
            "date",
            "invoicedate",
            "transactiondate",
            "orderdate",
          ]) ||
            columns[0] ||
            ""
        );

        setProductColumn(
          findColumn(columns, [
            "product",
            "productid",
            "stockcode",
            "sku",
            "item",
          ]) ||
            columns[1] ||
            ""
        );

        setQuantityColumn(
          findColumn(columns, ["quantity", "qty", "unitssold", "units"]) ||
            columns[2] ||
            ""
        );
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Failed to load dataset preview."
          );
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    void loadPreview();
    return () => {
      cancelled = true;
    };
  }, [businessId, datasetId, token]);

  async function handleSaveMapping() {
    if (!token) {
      router.push("/login");
      return;
    }

    if (!dateColumn || !productColumn || !quantityColumn) {
      setError("Please select all three columns.");
      return;
    }

    if (new Set([dateColumn, productColumn, quantityColumn]).size !== 3) {
      setError("Date, product, and quantity must use different columns.");
      return;
    }

    setIsSaving(true);
    setError("");
    setSuccess("");
    setMappingSaved(false);
    setProcessingResult(null);

    const mapping: DatasetMappingRequest = {
      date_column: dateColumn,
      product_column: productColumn,
      quantity_column: quantityColumn,
    };

    try {
      await fetchAuthenticatedJson<DatasetMappingResponse>(
        `/businesses/${businessId}/datasets/${datasetId}/mapping`,
        token,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(mapping),
        }
      );

      setMappingSaved(true);
      setSuccess(
        "Column mapping saved successfully. You can now process this dataset."
      );
      await refreshDatasets();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to save column mapping."
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function handleProcessDataset() {
    if (!token) {
      router.push("/login");
      return;
    }

    if (!mappingSaved) {
      setError("Please save your column mapping first.");
      return;
    }

    setIsProcessing(true);
    setError("");
    setSuccess("");
    setProcessingResult(null);

    try {
      const result = await fetchAuthenticatedJson<DatasetProcessingResponse>(
        `/businesses/${businessId}/datasets/${datasetId}/process`,
        token,
        {
          method: "POST",
        }
      );

      setProcessingResult(result);
      setSuccess(
        "Dataset cleaned, aggregated into weekly series, and ready for forecasting."
      );
      await refreshDatasets();
      if (Number(businessId) === selectedBusinessId) {
        setSelectedDatasetId(Number(datasetId));
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to process dataset."
      );
    } finally {
      setIsProcessing(false);
    }
  }

  const extraCleaningMetrics = processingResult
    ? Object.entries(processingResult.cleaning_report).filter(
        ([key, val]) =>
          !["total_rows", "retained_rows", "removed_rows"].includes(key) &&
          typeof val === "number"
      )
    : [];

  return (
    <AppShell
      title="Column mapping"
      sectionLabel={selectedBusiness?.business_name ?? "Datasets"}
      action={
        <Link
          href="/datasets"
          className="inline-flex items-center justify-center rounded border border-outline/25 bg-surface-elevated px-md py-sm font-label text-label-md text-on-surface whitespace-nowrap shrink-0 hover:bg-primary-tint hover:text-on-primary-tint transition-colors duration-state-change ease-state-change"
        >
          Back to datasets
        </Link>
      }
    >
      {isLoading ? (
        <div className="space-y-md">
          <div className="h-24 animate-pulse rounded-md border border-outline/20 bg-surface-elevated" />
          <div className="h-56 animate-pulse rounded-md border border-outline/20 bg-surface-elevated" />
        </div>
      ) : !preview ? (
        <div
          role="alert"
          className="rounded-md border border-error/40 bg-error/10 p-lg"
        >
          <p className="font-title text-title-lg text-error">
            Dataset preview unavailable
          </p>
          <p className="mt-xs font-body text-body-md text-on-surface">
            {error || "Could not inspect the uploaded dataset."}
          </p>
          <Link
            href="/datasets"
            className="mt-md inline-flex items-center justify-center rounded border border-outline/25 bg-surface-deep px-md py-sm font-label text-label-md text-on-surface hover:bg-surface-elevated transition-colors duration-state-change ease-state-change"
          >
            Return to datasets
          </Link>
        </div>
      ) : (
        <div className="flex flex-col gap-xl">
          {/* Page heading */}
          <header className="pb-md border-b border-outline/20">
            <span className="font-eyebrow text-eyebrow uppercase text-chart-forecast">
              Step 2 &amp; 3 · Schema mapping &amp; cleaning
            </span>
            <h1 className="mt-xs font-headline text-headline-lg-mobile lg:text-headline-lg tracking-[-0.02em] leading-[1.08] text-on-surface">
              Configure dataset
            </h1>
            <p className="mt-xs font-body text-body-md text-secondary-muted">
              Match your transaction date, product SKU, and unit quantity columns, then clean and aggregate weekly sales.
            </p>
          </header>

          {/* Dataset Metadata */}
          <section className="dl-surface rounded-md p-lg">
            <div className="flex flex-wrap items-center justify-between gap-md">
              <div>
                <p className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
                  Uploaded file
                </p>
                <h2 className="mt-xs font-metric text-metric-md text-on-surface-elevated">
                  {preview.original_filename}
                </h2>
              </div>

              <div className="flex flex-wrap gap-xl tabular-nums">
                <div>
                  <span className="block font-eyebrow text-eyebrow uppercase text-secondary-muted">
                    Dataset ID
                  </span>
                  <span className="mt-xs block font-metric text-metric-md text-on-surface">
                    #{preview.dataset_id}
                  </span>
                </div>
                <div>
                  <span className="block font-eyebrow text-eyebrow uppercase text-secondary-muted">
                    Detected columns
                  </span>
                  <span className="mt-xs block font-metric text-metric-md text-chart-forecast">
                    {preview.columns.length}
                  </span>
                </div>
                <div>
                  <span className="block font-eyebrow text-eyebrow uppercase text-secondary-muted">
                    Preview rows
                  </span>
                  <span className="mt-xs block font-metric text-metric-md text-on-surface">
                    {preview.sample_row_count}
                  </span>
                </div>
              </div>
            </div>
          </section>

          {/* Column Mapping */}
          <section className="dl-surface rounded-md p-lg">
            <h2 className="font-title text-title-lg text-on-surface-elevated">
              Column mapping
            </h2>
            <p className="mt-xs font-body text-body-sm text-secondary-muted">
              Select three distinct columns from your uploaded file. Suggested matches are pre-selected when detected.
            </p>

            <div className="mt-lg grid gap-md md:grid-cols-3">
              <div className="flex flex-col gap-xs">
                <label
                  htmlFor="date-column"
                  className="font-eyebrow text-eyebrow uppercase text-secondary-muted"
                >
                  Date column
                </label>
                <select
                  id="date-column"
                  value={dateColumn}
                  onChange={(event) => {
                    setDateColumn(event.target.value);
                    setMappingSaved(false);
                    setProcessingResult(null);
                  }}
                  className="w-full rounded bg-surface-deep border border-outline/25 px-md py-sm font-body text-body-md text-on-surface focus:border-chart-forecast focus:outline-none"
                >
                  <option value="">Select date column</option>
                  {preview.columns.map((column) => (
                    <option key={column} value={column}>
                      {column}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-xs">
                <label
                  htmlFor="product-column"
                  className="font-eyebrow text-eyebrow uppercase text-secondary-muted"
                >
                  Product / SKU column
                </label>
                <select
                  id="product-column"
                  value={productColumn}
                  onChange={(event) => {
                    setProductColumn(event.target.value);
                    setMappingSaved(false);
                    setProcessingResult(null);
                  }}
                  className="w-full rounded bg-surface-deep border border-outline/25 px-md py-sm font-body text-body-md text-on-surface focus:border-chart-forecast focus:outline-none"
                >
                  <option value="">Select product column</option>
                  {preview.columns.map((column) => (
                    <option key={column} value={column}>
                      {column}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-xs">
                <label
                  htmlFor="quantity-column"
                  className="font-eyebrow text-eyebrow uppercase text-secondary-muted"
                >
                  Quantity column
                </label>
                <select
                  id="quantity-column"
                  value={quantityColumn}
                  onChange={(event) => {
                    setQuantityColumn(event.target.value);
                    setMappingSaved(false);
                    setProcessingResult(null);
                  }}
                  className="w-full rounded bg-surface-deep border border-outline/25 px-md py-sm font-body text-body-md text-on-surface focus:border-chart-forecast focus:outline-none"
                >
                  <option value="">Select quantity column</option>
                  {preview.columns.map((column) => (
                    <option key={column} value={column}>
                      {column}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="mt-lg flex flex-wrap items-center gap-sm">
              <button
                type="button"
                onClick={handleSaveMapping}
                disabled={isSaving || isProcessing}
                className="inline-flex items-center justify-center rounded border border-chart-forecast/30 bg-primary-tint/30 px-lg py-sm font-label text-label-md text-chart-forecast hover:bg-primary hover:text-on-primary transition-colors duration-state-change ease-state-change disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
              >
                {isSaving ? "Saving mapping…" : "1. Save mapping"}
              </button>

              <button
                type="button"
                onClick={handleProcessDataset}
                disabled={!mappingSaved || isProcessing || isSaving}
                className="inline-flex items-center justify-center rounded bg-primary px-lg py-sm font-label text-label-md text-on-primary hover:bg-primary-hover transition-colors duration-state-change ease-state-change disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
              >
                {isProcessing
                  ? "Cleaning & aggregating…"
                  : "2. Process dataset"}
              </button>
            </div>

            {!mappingSaved && !processingResult && (
              <p className="mt-sm font-body text-body-sm text-secondary-muted">
                Save your column mapping first to unlock cleaning and weekly aggregation.
              </p>
            )}
          </section>

          {error && (
            <div
              role="alert"
              className="rounded-md border border-error/40 bg-error/10 p-md font-body text-body-sm text-error"
            >
              {error}
            </div>
          )}

          {success && (
            <div
              role="status"
              className="rounded-md border border-chart-forecast/30 bg-primary-tint/20 p-md font-body text-body-sm text-chart-forecast"
            >
              {success}
            </div>
          )}

          {/* Processing Results */}
          {processingResult && (
            <section className="dl-surface-accent rounded-md p-lg">
              <div className="flex flex-wrap items-center justify-between gap-md border-b border-outline/20 pb-md">
                <div>
                  <span className="font-eyebrow text-eyebrow uppercase text-chart-forecast">
                    Processing Report
                  </span>
                  <h2 className="mt-xs font-title text-title-lg text-on-surface">
                    Processing results
                  </h2>
                  <p className="mt-xs font-body text-body-sm text-secondary-muted">
                    Dataset #{processingResult.dataset_id} has been cleaned and aggregated for business #{processingResult.business_id}.
                  </p>
                </div>

                <span className="inline-flex items-center gap-xs font-metric text-metric-sm text-chart-forecast">
                  <span className="h-1.5 w-1.5 rounded-full bg-chart-forecast" />
                  Status: {processingResult.status}
                </span>
              </div>

              <div className="mt-lg grid sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-outline/20 rounded bg-surface-deep/70">
                <div className="p-md">
                  <p className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
                    Total rows
                  </p>
                  <p className="mt-xs font-metric text-metric-lg tabular-nums text-on-surface">
                    {processingResult.total_rows.toLocaleString("en-US")}
                  </p>
                </div>

                <div className="p-md">
                  <p className="font-eyebrow text-eyebrow uppercase text-chart-forecast">
                    Retained rows
                  </p>
                  <p className="mt-xs font-metric text-metric-lg tabular-nums text-chart-forecast">
                    {processingResult.retained_rows.toLocaleString("en-US")}
                  </p>
                </div>

                <div className="p-md">
                  <p className="font-eyebrow text-eyebrow uppercase text-warning">
                    Removed rows
                  </p>
                  <p className="mt-xs font-metric text-metric-lg tabular-nums text-warning">
                    {processingResult.removed_rows.toLocaleString("en-US")}
                  </p>
                </div>
              </div>

              {processingResult.total_rows > 0 && (
                <div className="mt-md space-y-1.5">
                  <div className="h-2 w-full overflow-hidden rounded-full bg-surface-deep flex">
                    <div
                      className="h-full bg-chart-forecast transition-all"
                      style={{
                        width: `${Math.min(
                          100,
                          (processingResult.retained_rows /
                            processingResult.total_rows) *
                            100
                        ).toFixed(1)}%`,
                      }}
                    />
                    <div
                      className="h-full bg-warning/80 transition-all"
                      style={{
                        width: `${Math.min(
                          100,
                          (processingResult.removed_rows /
                            processingResult.total_rows) *
                            100
                        ).toFixed(1)}%`,
                      }}
                    />
                  </div>
                  <div className="flex items-center justify-between font-metric text-[11px] text-secondary-muted tabular-nums">
                    <span>
                      {(
                        (processingResult.retained_rows /
                          processingResult.total_rows) *
                        100
                      ).toFixed(1)}
                      % retained
                    </span>
                    <span>
                      {(
                        (processingResult.removed_rows /
                          processingResult.total_rows) *
                        100
                      ).toFixed(1)}
                      % removed
                    </span>
                  </div>
                </div>
              )}

              {extraCleaningMetrics.length > 0 && (
                <div className="mt-md grid gap-sm sm:grid-cols-2 lg:grid-cols-4">
                  {extraCleaningMetrics.map(([key, value]) => {
                    const count = Number(value);
                    const hasIssues = count > 0;
                    return (
                      <div
                        key={key}
                        className={`rounded bg-surface-deep/70 px-md py-sm border transition-colors ${
                          hasIssues
                            ? "border-warning/35"
                            : "border-outline/15 opacity-70"
                        }`}
                      >
                        <p className="flex items-center gap-1.5 font-eyebrow text-eyebrow uppercase text-secondary-muted">
                          {hasIssues && (
                            <span className="h-1.5 w-1.5 rounded-full bg-warning shrink-0" />
                          )}
                          <span>{formatReportLabel(key)}</span>
                        </p>
                        <p
                          className={`mt-xs font-metric text-metric-md tabular-nums ${
                            hasIssues ? "text-on-surface-elevated" : "text-secondary-muted"
                          }`}
                        >
                          {count.toLocaleString("en-US")}
                        </p>
                      </div>
                    );
                  })}

                  <div className="rounded border border-chart-forecast/30 bg-surface-deep/70 px-md py-sm">
                    <p className="flex items-center gap-1.5 font-eyebrow text-eyebrow uppercase text-chart-forecast">
                      <span className="h-1.5 w-1.5 rounded-full bg-chart-forecast shrink-0" />
                      <span>Clean rate</span>
                    </p>
                    <p className="mt-xs font-metric text-metric-md tabular-nums text-chart-forecast">
                      {processingResult.total_rows > 0
                        ? `${(
                            (processingResult.retained_rows /
                              processingResult.total_rows) *
                            100
                          ).toFixed(1)}%`
                        : "—"}
                    </p>
                  </div>
                </div>
              )}

              <div className="mt-lg flex flex-wrap items-center gap-sm border-t border-outline/20 pt-md">
                <Link
                  href="/products"
                  className="inline-flex items-center justify-center rounded bg-primary px-md py-sm font-label text-label-md text-on-primary hover:bg-primary-hover transition-colors duration-state-change ease-state-change"
                >
                  Explore products →
                </Link>
                <Link
                  href="/forecasts"
                  className="inline-flex items-center justify-center rounded border border-chart-forecast/30 bg-primary-tint/30 px-md py-sm font-label text-label-md text-chart-forecast hover:bg-primary hover:text-on-primary transition-colors duration-state-change ease-state-change"
                >
                  View forecasts
                </Link>
                <Link
                  href="/dashboard"
                  className="inline-flex items-center justify-center rounded border border-outline/25 bg-surface-elevated px-md py-sm font-label text-label-md text-on-surface hover:bg-primary-tint hover:text-on-primary-tint transition-colors duration-state-change ease-state-change"
                >
                  Return to overview
                </Link>
              </div>
            </section>
          )}

          {/* Data Preview Table */}
          <section className="dl-surface rounded-md p-lg">
            <h2 className="font-title text-title-lg text-on-surface-elevated">
              Data preview
            </h2>
            <p className="mt-xs font-body text-body-sm text-secondary-muted">
              Sample records parsed from the uploaded file before cleaning.
            </p>

            <div className="mt-md overflow-x-auto rounded bg-surface-deep/70">
              <table className="w-full min-w-[600px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-outline/20 bg-surface-elevated/60">
                    {preview.columns.map((column) => {
                      const mappedRole =
                        column === dateColumn
                          ? "Date"
                          : column === productColumn
                            ? "Product"
                            : column === quantityColumn
                              ? "Quantity"
                              : null;

                      return (
                        <th
                          key={column}
                          className="px-md py-sm font-label text-label-md text-on-surface"
                        >
                          <span>{column}</span>
                          {mappedRole && (
                            <span className="ml-sm font-metric text-metric-sm text-chart-forecast">
                              · {mappedRole}
                            </span>
                          )}
                        </th>
                      );
                    })}
                  </tr>
                </thead>

                <tbody className="divide-y divide-outline/15">
                  {preview.preview.map((row, rowIndex) => (
                    <tr
                      key={rowIndex}
                      className="transition-colors duration-state-change ease-state-change hover:bg-surface-elevated/40"
                    >
                      {preview.columns.map((column) => (
                        <td
                          key={column}
                          className="px-md py-sm font-metric text-metric-sm text-secondary-muted tabular-nums"
                        >
                          {row[column] ?? "—"}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </AppShell>
  );
}
