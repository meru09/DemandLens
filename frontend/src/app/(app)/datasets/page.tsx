"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import AppShell from "@/components/AppShell";
import { BrandIcon } from "@/components/BrandMark";
import { fetchAuthenticatedJson } from "@/lib/api";
import { useWorkspace } from "@/lib/workspace-context";
import type {
  DatasetDeleteResponse,
  DatasetUploadResponse,
} from "@/types/api";

const MAX_FILE_SIZE = 50 * 1024 * 1024;

function formatTimestamp(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export default function DatasetsPage() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const {
    token,
    selectedBusiness,
    selectedBusinessId,
    datasets,
    processedDatasets,
    selectedDatasetId,
    selectedDataset,
    setSelectedDatasetId,
    datasetsLoading,
    refreshDatasets,
  } = useWorkspace();

  const [refreshing, setRefreshing] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [statusFilter, setStatusFilter] = useState<
    "all" | "processed" | "pending" | "failed"
  >("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [deleteError, setDeleteError] = useState("");

  async function handleRefresh() {
    setRefreshing(true);
    try {
      await refreshDatasets();
    } finally {
      setRefreshing(false);
    }
  }

  function handleActivateAndOpen(datasetId: number, destination: string) {
    setSelectedDatasetId(datasetId);
    router.push(destination);
  }

  async function handleDeleteDataset(datasetId: number) {
    if (!token || selectedBusinessId === null) return;

    setDeleteError("");
    setDeletingId(datasetId);

    try {
      await fetchAuthenticatedJson<DatasetDeleteResponse>(
        `/businesses/${selectedBusinessId}/datasets/${datasetId}`,
        token,
        {
          method: "DELETE",
        }
      );

      if (datasetId === selectedDatasetId) {
        setSelectedDatasetId(null);
      }
      setConfirmDeleteId(null);
      await refreshDatasets();
    } catch (err) {
      setDeleteError(
        err instanceof Error
          ? err.message
          : "Could not delete this dataset. Please try again."
      );
    } finally {
      setDeletingId(null);
    }
  }

  async function uploadFile(selectedFile: File | null) {
    setUploadError("");
    if (!selectedFile || !token || selectedBusinessId === null) return;

    const extension = selectedFile.name.split(".").pop()?.toLowerCase();
    if (!["csv", "xlsx"].includes(extension ?? "")) {
      setUploadError("Please select a .csv or .xlsx sales file.");
      return;
    }
    if (selectedFile.size === 0) {
      setUploadError("The selected file is empty.");
      return;
    }
    if (selectedFile.size > MAX_FILE_SIZE) {
      setUploadError("The maximum supported file size is 50 MB.");
      return;
    }

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", selectedFile);

      const result = await fetchAuthenticatedJson<DatasetUploadResponse>(
        `/businesses/${selectedBusinessId}/datasets/upload`,
        token,
        {
          method: "POST",
          body: formData,
        }
      );

      await refreshDatasets();
      router.push(
        `/datasets/${result.business_id}/${result.dataset_id}/mapping`
      );
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : "The upload failed."
      );
    } finally {
      setUploading(false);
    }
  }

  const failedCount = datasets.filter((d) =>
    ["failed", "error"].includes(d.status.toLowerCase())
  ).length;
  const pendingCount = datasets.filter(
    (d) =>
      d.status.toLowerCase() !== "processed" &&
      !["failed", "error"].includes(d.status.toLowerCase())
  ).length;

  const filteredDatasets = datasets.filter((dataset) => {
    const statusLower = dataset.status.toLowerCase();
    const isProcessed = statusLower === "processed";
    const isFailed = statusLower === "failed" || statusLower === "error";

    if (statusFilter === "processed" && !isProcessed) return false;
    if (statusFilter === "failed" && !isFailed) return false;
    if (statusFilter === "pending" && (isProcessed || isFailed)) return false;

    const q = searchQuery.trim().toLowerCase();
    if (q && !dataset.original_filename.toLowerCase().includes(q)) {
      return false;
    }
    return true;
  });

  return (
    <AppShell
      title="Datasets"
      sectionLabel={selectedBusiness?.business_name ?? "Workspace"}
    >
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-md pb-md border-b border-outline/20">
        <div className="flex flex-col gap-xs">
          <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
            Data Management
          </span>
          <h1 className="font-headline text-headline-lg-mobile lg:text-headline-lg tracking-[-0.02em] leading-[1.08] text-on-surface">
            Sales Datasets
          </h1>
          <p className="font-body text-body-md text-secondary-muted">
            Upload historical sales ledgers, map required columns, manage old uploads, and choose the active dataset for forecasting.
          </p>
        </div>

        <div className="flex items-center gap-sm shrink-0">
          <button
            type="button"
            onClick={handleRefresh}
            disabled={refreshing || datasetsLoading}
            className="inline-flex items-center justify-center rounded border border-outline/25 bg-surface-elevated px-md py-sm font-label text-label-md text-on-surface hover:bg-primary-tint hover:text-on-primary-tint transition-colors duration-state-change ease-state-change disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
          >
            {refreshing ? "Refreshing…" : "Refresh list"}
          </button>
          <Link
            href="/datasets/upload"
            className="inline-flex items-center justify-center rounded bg-primary px-md py-sm font-label text-label-md text-on-primary hover:bg-primary-hover transition-colors duration-state-change ease-state-change whitespace-nowrap shrink-0"
          >
            Full upload wizard
          </Link>
        </div>
      </div>

      {/* CSV/XLSX Drag-and-Drop Area */}
      <section
        aria-label="Upload sales dataset"
        onDragOver={(event) => {
          event.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragActive(false);
          const droppedFile = event.dataTransfer.files?.[0] ?? null;
          void uploadFile(droppedFile);
        }}
        className={`dl-surface border-dashed rounded-md p-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-lg transition-colors duration-state-change ease-state-change ${
          dragActive
            ? "border-chart-forecast bg-primary-tint/20"
            : "border-outline/40 hover:border-chart-forecast/60"
        }`}
      >
        <div className="flex items-start gap-md">
          <div className="w-11 h-11 rounded bg-surface-deep border border-outline/20 flex items-center justify-center shrink-0">
            <BrandIcon
              name="cloud_upload"
              className="h-[22px] w-[22px] text-chart-forecast"
            />
          </div>
          <div className="flex flex-col gap-xs">
            <h2 className="font-title text-title-lg text-on-surface-elevated">
              Drop CSV or XLSX sales file here
            </h2>
            <p className="font-body text-body-sm text-secondary-muted">
              Supports <span className="font-metric text-on-surface">.csv</span>{" "}
              and <span className="font-metric text-on-surface">.xlsx</span> up
              to <span className="font-metric text-on-surface">50 MB</span>.
              Required columns: Date, Product/SKU, and Quantity.
            </p>
            {uploadError && (
              <p role="alert" className="font-body text-body-sm text-error">
                {uploadError}
              </p>
            )}
          </div>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".csv,.xlsx"
          className="sr-only"
          onChange={(event) => {
            const selected = event.target.files?.[0] ?? null;
            void uploadFile(selected);
            event.target.value = "";
          }}
        />
        <button
          type="button"
          disabled={uploading || selectedBusinessId === null}
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center justify-center px-lg py-sm rounded bg-primary text-on-primary hover:bg-primary-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-chart-forecast transition-colors duration-state-change ease-state-change shrink-0 whitespace-nowrap disabled:opacity-50 cursor-pointer"
        >
          <span className="font-label text-label-lg">
            {uploading ? "Uploading…" : "Select file"}
          </span>
        </button>
      </section>

      {/* Dataset Listing Table */}
      <section className="flex flex-col gap-md">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-md">
          <div>
            <h2 className="font-sans text-xl font-semibold tracking-tight text-on-surface">
              Uploaded Datasets
            </h2>
            <p className="mt-xs font-metric text-metric-sm text-secondary-muted tabular-nums">
              {datasets.length} {datasets.length === 1 ? "dataset" : "datasets"} ·{" "}
              {processedDatasets.length} processed · {pendingCount} awaiting setup
              {failedCount > 0 ? ` · ${failedCount} failed` : ""}
            </p>
          </div>

          {datasets.length > 0 && (
            <div className="flex flex-wrap items-center gap-sm">
              <div
                role="group"
                aria-label="Filter datasets by status"
                className="inline-flex rounded bg-surface-deep border border-outline/20 p-xs gap-xs"
              >
                {(
                  [
                    { key: "all", label: `All (${datasets.length})` },
                    { key: "processed", label: `Processed (${processedDatasets.length})` },
                    { key: "pending", label: `Pending (${pendingCount})` },
                    ...(failedCount > 0
                      ? [{ key: "failed" as const, label: `Failed (${failedCount})` }]
                      : []),
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    aria-pressed={statusFilter === tab.key}
                    onClick={() => setStatusFilter(tab.key)}
                    className={`px-sm py-xs rounded-sm font-label text-label-md transition-colors duration-state-change whitespace-nowrap shrink-0 cursor-pointer ${
                      statusFilter === tab.key
                        ? "bg-primary text-on-primary"
                        : "text-secondary-muted hover:text-on-surface"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <label className="sr-only" htmlFor="dataset-search">
                Search datasets by filename
              </label>
              <input
                id="dataset-search"
                type="search"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Search filename…"
                className="rounded border border-outline/25 bg-surface-elevated px-md py-xs font-body text-body-sm text-on-surface placeholder:text-secondary focus:border-chart-forecast focus:outline-none min-w-[180px]"
              />
            </div>
          )}
        </div>

        {deleteError && (
          <div
            role="alert"
            className="flex items-center justify-between gap-md rounded-md border border-error/40 bg-error/10 px-md py-sm font-body text-body-sm text-error"
          >
            <span>{deleteError}</span>
            <button
              type="button"
              onClick={() => setDeleteError("")}
              className="font-label text-label-sm text-error hover:underline cursor-pointer shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {datasetsLoading ? (
          <div className="space-y-sm">
            {Array.from({ length: 3 }, (_, index) => (
              <div
                key={index}
                className="h-16 animate-pulse rounded-md border border-outline/20 bg-surface-elevated"
              />
            ))}
          </div>
        ) : datasets.length === 0 ? (
          <div className="bg-surface-elevated border border-dashed border-outline/40 rounded-md p-xl text-center">
            <h3 className="font-title text-title-lg text-on-surface-elevated">
              No sales datasets uploaded yet
            </h3>
            <p className="mx-auto mt-xs max-w-md font-body text-body-sm text-secondary-muted">
              Start by uploading a CSV or Excel transaction file. You will map your date, product code, and quantity columns before generating forecasts.
            </p>
            <Link
              href="/datasets/upload"
              className="mt-lg inline-flex items-center justify-center rounded bg-primary px-lg py-sm font-label text-label-lg text-on-primary hover:bg-primary-hover transition-colors duration-state-change ease-state-change"
            >
              Upload first dataset
            </Link>
          </div>
        ) : filteredDatasets.length === 0 ? (
          <div className="dl-surface rounded-md p-xl text-center">
            <h3 className="font-title text-title-lg text-on-surface-elevated">
              No matching datasets
            </h3>
            <p className="mx-auto mt-xs max-w-md font-body text-body-sm text-secondary-muted">
              No uploaded files match your current filter or search query.
            </p>
            <button
              type="button"
              onClick={() => {
                setStatusFilter("all");
                setSearchQuery("");
              }}
              className="mt-md inline-flex items-center justify-center rounded border border-outline/25 bg-surface-deep px-md py-xs font-label text-label-md text-on-surface hover:bg-surface-elevated cursor-pointer"
            >
              Reset filters
            </button>
          </div>
        ) : (
          <div className="dl-surface rounded-md overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[860px]">
              <thead>
                <tr className="border-b border-outline/20 bg-surface-deep/55">
                  <th scope="col" className="py-sm px-md text-secondary-muted uppercase">
                    <span className="font-eyebrow text-eyebrow">
                      Dataset filename &amp; schema
                    </span>
                  </th>
                  <th scope="col" className="py-sm px-md text-secondary-muted uppercase">
                    <span className="font-eyebrow text-eyebrow">
                      Upload date
                    </span>
                  </th>
                  <th
                    scope="col"
                    className="py-sm px-md text-secondary-muted uppercase text-right"
                  >
                    <span className="font-eyebrow text-eyebrow">
                      Retained rows
                    </span>
                  </th>
                  <th scope="col" className="py-sm px-md text-secondary-muted uppercase">
                    <span className="font-eyebrow text-eyebrow">Status</span>
                  </th>
                  <th
                    scope="col"
                    className="py-sm px-md text-secondary-muted uppercase text-right"
                  >
                    <span className="font-eyebrow text-eyebrow">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline/15">
                {filteredDatasets.map((dataset) => {
                  const statusLower = dataset.status.toLowerCase();
                  const isProcessed = statusLower === "processed";
                  const isFailed = statusLower === "failed" || statusLower === "error";
                  const isProcessing = statusLower === "processing";
                  const isSelected = dataset.dataset_id === selectedDatasetId;
                  const mappingHref = `/datasets/${selectedBusinessId}/${dataset.dataset_id}/mapping`;
                  const hasMappedColumns =
                    dataset.date_column &&
                    dataset.product_column &&
                    dataset.quantity_column;

                  return (
                    <tr
                      key={dataset.dataset_id}
                      className={
                        isSelected
                          ? "bg-primary-tint/15"
                          : "hover:bg-surface-deep/45 transition-colors duration-state-change ease-state-change"
                      }
                    >
                      <td className="py-md px-md">
                        <div className="flex flex-col gap-xs">
                          <div className="flex items-center gap-sm flex-wrap">
                            <span className="font-metric text-metric-sm text-on-surface-elevated">
                              {dataset.original_filename}
                            </span>
                            <span className="font-metric text-metric-sm text-secondary-muted tabular-nums">
                              #{dataset.dataset_id}
                            </span>
                            {isSelected && (
                              <span className="font-label text-label-md text-chart-forecast">
                                · Active
                              </span>
                            )}
                          </div>
                          {hasMappedColumns && (
                            <span className="font-metric text-[12px] text-secondary-muted">
                              {dataset.date_column} · {dataset.product_column} ·{" "}
                              {dataset.quantity_column}
                            </span>
                          )}
                          {isFailed && dataset.error_message && (
                            <p className="font-body text-body-sm text-error max-w-xl">
                              {dataset.error_message}
                            </p>
                          )}
                        </div>
                      </td>
                      <td className="py-md px-md font-metric text-metric-sm text-secondary-muted tabular-nums whitespace-nowrap">
                        {formatTimestamp(dataset.uploaded_at)}
                      </td>
                      <td className="py-md px-md font-metric text-metric-sm text-on-surface-elevated text-right tabular-nums whitespace-nowrap">
                        {dataset.row_count !== null &&
                        dataset.row_count !== undefined
                          ? dataset.row_count.toLocaleString("en-US")
                          : "—"}
                      </td>
                      <td className="py-md px-md whitespace-nowrap">
                        {isProcessed ? (
                          <span
                            role="status"
                            className="inline-flex items-center gap-xs font-label text-label-md text-chart-forecast capitalize"
                          >
                            <BrandIcon name="check_circle" className="h-[15px] w-[15px]" />
                            <span>{dataset.status}</span>
                          </span>
                        ) : isFailed ? (
                          <span
                            role="status"
                            className="inline-flex items-center gap-xs font-label text-label-md text-error capitalize"
                          >
                            <BrandIcon name="info" className="h-[15px] w-[15px]" />
                            <span>Processing failed</span>
                          </span>
                        ) : isProcessing ? (
                          <span
                            role="status"
                            className="font-label text-label-md text-on-surface capitalize"
                          >
                            {dataset.status}
                          </span>
                        ) : (
                          <span
                            role="status"
                            className="inline-flex items-center gap-xs whitespace-nowrap font-label text-label-md text-warning"
                          >
                            <BrandIcon name="info" className="h-[15px] w-[15px]" />
                            <span>Mapping required ({dataset.status})</span>
                          </span>
                        )}
                      </td>
                      <td className="py-md px-md text-right">
                        <div className="inline-flex items-center gap-sm flex-wrap justify-end">
                          {isProcessed && !isSelected && (
                            <button
                              type="button"
                              onClick={() => setSelectedDatasetId(dataset.dataset_id)}
                              className="font-label text-label-md text-on-surface hover:text-chart-forecast cursor-pointer whitespace-nowrap"
                            >
                              Set active
                            </button>
                          )}

                          <div
                            role="group"
                            aria-label={`Actions for ${dataset.original_filename}`}
                            className="inline-flex items-center rounded bg-surface-deep border border-outline/20 p-xs gap-xs"
                          >
                            <button
                              type="button"
                              disabled={!isProcessed}
                              onClick={() =>
                                handleActivateAndOpen(dataset.dataset_id, "/products")
                              }
                              className="px-sm py-xs rounded font-label text-label-md text-chart-forecast hover:bg-surface-elevated disabled:opacity-40 disabled:cursor-not-allowed transition-colors duration-state-change ease-state-change cursor-pointer whitespace-nowrap"
                            >
                              Products
                            </button>
                            <button
                              type="button"
                              disabled={!isProcessed}
                              onClick={() =>
                                handleActivateAndOpen(dataset.dataset_id, "/forecasts")
                              }
                              className="px-sm py-xs rounded font-label text-label-md text-secondary-muted hover:text-on-surface hover:bg-surface-elevated disabled:opacity-40 disabled:cursor-not-allowed transition-colors duration-state-change ease-state-change cursor-pointer whitespace-nowrap"
                            >
                              Forecasts
                            </button>
                            <Link
                              href={mappingHref}
                              className={`px-sm py-xs rounded font-label text-label-md transition-colors duration-state-change ease-state-change whitespace-nowrap ${
                                !hasMappedColumns || !isProcessed
                                  ? "text-warning hover:bg-warning/10"
                                  : "text-secondary-muted hover:text-on-surface hover:bg-surface-elevated"
                              }`}
                            >
                              Mapping
                            </Link>
                            {confirmDeleteId === dataset.dataset_id ? (
                              <>
                                <button
                                  type="button"
                                  disabled={deletingId === dataset.dataset_id}
                                  onClick={() =>
                                    void handleDeleteDataset(dataset.dataset_id)
                                  }
                                  className="px-sm py-xs rounded font-label text-label-md text-red-400 hover:text-red-600 bg-red-950/40 hover:bg-red-950/70 disabled:opacity-50 transition-colors duration-state-change ease-state-change cursor-pointer whitespace-nowrap"
                                >
                                  {deletingId === dataset.dataset_id
                                    ? "Deleting..."
                                    : "Confirm"}
                                </button>
                                <button
                                  type="button"
                                  disabled={deletingId === dataset.dataset_id}
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-sm py-xs rounded font-label text-label-md text-secondary-muted hover:text-on-surface hover:bg-surface-elevated disabled:opacity-50 transition-colors duration-state-change ease-state-change cursor-pointer whitespace-nowrap"
                                >
                                  Cancel
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                disabled={deletingId !== null}
                                onClick={() => {
                                  setDeleteError("");
                                  setConfirmDeleteId(dataset.dataset_id);
                                }}
                                className="px-sm py-xs rounded font-label text-label-md text-red-400 hover:text-red-600 hover:bg-red-950/40 disabled:opacity-50 transition-colors duration-state-change ease-state-change cursor-pointer whitespace-nowrap"
                              >
                                Delete
                              </button>
                            )}
                          </div>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Active Dataset Summary Panel */}
      {selectedDataset && (
        <section className="bg-surface-deep border border-outline/20 rounded-md p-lg flex flex-col gap-md">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-sm border-b border-outline/20 pb-md">
            <div>
              <span className="font-eyebrow text-eyebrow uppercase text-chart-forecast">
                Active Dataset Summary
              </span>
              <h3 className="font-title text-title-lg text-on-surface">
                {selectedDataset.original_filename}
              </h3>
            </div>
            <span className="font-metric text-metric-sm text-secondary-muted">
              Uploaded {formatTimestamp(selectedDataset.uploaded_at)}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-lg">
            <div className="flex flex-col gap-xs">
              <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
                Business workspace
              </span>
              <span className="font-metric text-metric-md text-on-surface">
                {selectedBusiness?.business_name ?? "Active workspace"}
              </span>
            </div>
            <div className="flex flex-col gap-xs">
              <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
                Pipeline status
              </span>
              <span className="font-metric text-metric-md text-chart-forecast capitalize">
                {selectedDataset.status}
              </span>
            </div>
            <div className="flex flex-col gap-xs">
              <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
                Inspection
              </span>
              <Link
                href={`/datasets/${selectedBusinessId}/${selectedDataset.dataset_id}/mapping`}
                className="font-label text-label-md text-chart-forecast hover:underline w-fit"
              >
                Inspect schema mapping &amp; cleaning →
              </Link>
            </div>
          </div>
        </section>
      )}
    </AppShell>
  );
}
