"use client";

import { useState } from "react";
import Link from "next/link";
import AppShell from "@/components/AppShell";
import { BrandIcon } from "@/components/BrandMark";
import { fetchAuthenticatedJson } from "@/lib/api";
import { useWorkspace } from "@/lib/workspace-context";
import type { DatasetUploadResponse } from "@/types/api";

const MAX_FILE_SIZE = 50 * 1024 * 1024;

export default function DatasetUploadPage() {
  const {
    token,
    businesses,
    selectedBusiness,
    selectedBusinessId,
    setSelectedBusinessId,
    refreshDatasets,
  } = useWorkspace();

  const [file, setFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState<DatasetUploadResponse | null>(null);

  function validateAndSelectFile(selectedFile: File | null): boolean {
    setError("");
    setSuccess(null);

    if (!selectedFile) {
      setFile(null);
      return false;
    }

    const extension = selectedFile.name.split(".").pop()?.toLowerCase();

    if (!["csv", "xlsx"].includes(extension ?? "")) {
      setFile(null);
      setError("Please select a CSV or XLSX file.");
      return false;
    }

    if (selectedFile.size === 0) {
      setFile(null);
      setError("The selected file is empty.");
      return false;
    }

    if (selectedFile.size > MAX_FILE_SIZE) {
      setFile(null);
      setError("The maximum file size is 50 MB.");
      return false;
    }

    setFile(selectedFile);
    return true;
  }

  function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const selectedFile = event.target.files?.[0] ?? null;
    const valid = validateAndSelectFile(selectedFile);
    if (!valid && selectedFile) {
      event.target.value = "";
    }
  }

  function handleDrop(event: React.DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragActive(false);
    const droppedFile = event.dataTransfer.files?.[0] ?? null;
    validateAndSelectFile(droppedFile);
  }

  async function handleUpload(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!token || selectedBusinessId === null || !file) return;

    setError("");
    setSuccess(null);
    setUploading(true);

    try {
      const formData = new FormData();
      formData.append("file", file);

      const result = await fetchAuthenticatedJson<DatasetUploadResponse>(
        `/businesses/${selectedBusinessId}/datasets/upload`,
        token,
        {
          method: "POST",
          body: formData,
        }
      );

      setSuccess(result);
      setFile(null);
      await refreshDatasets();
    } catch (err) {
      setError(err instanceof Error ? err.message : "The upload failed.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <AppShell
      title="Upload dataset"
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
      <div className="mx-auto w-full max-w-4xl flex flex-col gap-xl">
        <header className="pb-md border-b border-outline/20">
          <span className="font-eyebrow text-eyebrow uppercase text-chart-forecast">
            Step 1 of 3 · Data Ingestion
          </span>
          <h1 className="mt-xs font-headline text-headline-lg-mobile lg:text-headline-lg tracking-[-0.02em] leading-[1.08] text-on-surface">
            Upload sales data
          </h1>
          <p className="mt-xs font-body text-body-md text-secondary-muted">
            Upload your business transaction history in CSV or Excel format to prepare column mapping and weekly demand aggregation.
          </p>
        </header>

        <section className="dl-surface rounded-md p-lg lg:p-xl">
          {businesses.length === 0 ? (
            <p className="font-body text-body-md text-secondary-muted">
              No business workspace is available for this account.
            </p>
          ) : (
            <form onSubmit={handleUpload} className="space-y-lg">
              {businesses.length > 1 && (
                <div className="flex flex-col gap-xs">
                  <label
                    htmlFor="business"
                    className="font-eyebrow text-eyebrow uppercase text-secondary-muted"
                  >
                    Target business workspace
                  </label>
                  <select
                    id="business"
                    value={selectedBusinessId ?? ""}
                    onChange={(event) => {
                      setSelectedBusinessId(Number(event.target.value));
                      setSuccess(null);
                    }}
                    className="w-full rounded bg-surface-deep border border-outline/25 px-md py-sm font-body text-body-md text-on-surface focus:border-chart-forecast focus:outline-none"
                  >
                    {businesses.map((business) => (
                      <option
                        key={business.business_id}
                        value={business.business_id}
                      >
                        {business.business_name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label
                  htmlFor="sales-file"
                  className="mb-sm block font-eyebrow text-eyebrow uppercase text-secondary-muted"
                >
                  Sales history file
                </label>

                <div
                  onDragOver={(event) => {
                    event.preventDefault();
                    setDragActive(true);
                  }}
                  onDragLeave={() => setDragActive(false)}
                  onDrop={handleDrop}
                  className={`rounded-md border border-dashed p-xl text-center transition-colors duration-state-change ease-state-change ${
                    dragActive
                      ? "border-chart-forecast bg-primary-tint/20"
                      : "border-outline/40 bg-surface-deep hover:border-chart-forecast/60"
                  }`}
                >
                  <div className="mx-auto mb-md w-11 h-11 rounded bg-surface-elevated/90 flex items-center justify-center">
                    <BrandIcon
                      name="cloud_upload"
                      className="h-[22px] w-[22px] text-chart-forecast"
                    />
                  </div>

                  <input
                    id="sales-file"
                    type="file"
                    accept=".csv,.xlsx"
                    onChange={handleFileChange}
                    className="mx-auto block w-full max-w-md font-body text-body-sm text-secondary-muted file:mr-4 file:rounded file:border file:border-chart-forecast/30 file:bg-primary-tint/30 file:px-md file:py-sm file:font-label file:text-label-md file:text-chart-forecast file:transition-colors hover:file:bg-primary hover:file:text-on-primary cursor-pointer"
                  />

                  <p className="mt-md font-body text-body-sm text-secondary-muted">
                    Drag and drop a file here or browse from your computer
                  </p>
                  <p className="mt-xs font-metric text-metric-sm text-secondary-muted">
                    Supported formats: .csv, .xlsx · Maximum file size: 50 MB
                  </p>
                </div>
              </div>

              {file && (
                <div className="flex flex-wrap items-center justify-between gap-md rounded bg-surface-deep/70 p-md">
                  <div>
                    <p className="font-metric text-metric-sm text-on-surface">
                      {file.name}
                    </p>
                    <p className="mt-xs font-metric text-metric-sm text-secondary-muted tabular-nums">
                      {(file.size / (1024 * 1024)).toFixed(2)} MB · Ready to upload
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setFile(null)}
                    className="font-label text-label-md text-secondary-muted hover:text-error transition-colors duration-state-change ease-state-change cursor-pointer"
                  >
                    Clear file
                  </button>
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="rounded border border-error/40 bg-error/10 p-md font-body text-body-sm text-error"
                >
                  {error}
                </div>
              )}

              {success && (
                <div
                  role="status"
                  className="rounded-md border border-chart-forecast/25 bg-primary-tint/15 p-lg"
                >
                  <div className="flex flex-wrap items-start justify-between gap-md">
                    <div>
                      <p className="font-title text-title-lg text-chart-forecast">
                        File uploaded successfully
                      </p>
                      <p className="mt-xs font-metric text-metric-sm text-on-surface">
                        {success.original_filename}
                      </p>
                      <p className="mt-xs font-metric text-metric-sm text-secondary-muted tabular-nums">
                        Dataset #{success.dataset_id} · Status:{" "}
                        <span className="text-chart-forecast">
                          {success.status}
                        </span>
                      </p>
                    </div>

                    <Link
                      href={`/datasets/${success.business_id}/${success.dataset_id}/mapping`}
                      className="inline-flex items-center justify-center rounded bg-primary px-md py-sm font-label text-label-md text-on-primary hover:bg-primary-hover transition-colors duration-state-change ease-state-change whitespace-nowrap"
                    >
                      Continue to column mapping →
                    </Link>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-sm">
                <button
                  type="submit"
                  disabled={!file || uploading || selectedBusinessId === null}
                  className="inline-flex w-full sm:w-auto items-center justify-center rounded bg-primary px-lg py-sm font-label text-label-lg text-on-primary hover:bg-primary-hover transition-colors duration-state-change ease-state-change disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                >
                  {uploading ? "Uploading…" : "Upload dataset"}
                </button>

                <Link
                  href="/datasets"
                  className="inline-flex w-full sm:w-auto items-center justify-center rounded border border-outline/25 bg-surface-deep px-lg py-sm font-label text-label-md text-on-surface hover:bg-surface-elevated transition-colors duration-state-change ease-state-change"
                >
                  View all datasets
                </Link>
              </div>
            </form>
          )}
        </section>
      </div>
    </AppShell>
  );
}
