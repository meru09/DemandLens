
"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";

import {
  fetchAuthenticatedJson,
} from "@/lib/api";

import { getToken } from "@/lib/auth";

import type {
  DatasetPreviewResponse,
  DatasetMappingRequest,
  DatasetMappingResponse,
  DatasetProcessingResponse,
} from "@/types/api";

export default function DatasetMappingPage() {
  const params = useParams<{
    businessId: string;
    datasetId: string;
  }>();

  const router = useRouter();

  const businessId = params.businessId;
  const datasetId = params.datasetId;

  const [token, setToken] = useState<string | null>(null);

  const [preview, setPreview] =
    useState<DatasetPreviewResponse | null>(null);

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

  // Suggest a column based on common column names.
  function findColumn(
    columns: string[],
    possibleNames: string[]
  ): string {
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

  // Load the uploaded dataset preview.
  useEffect(() => {
    async function loadPreview() {
      const accessToken = getToken();

      if (!accessToken) {
        router.push("/login");
        return;
      }

      setToken(accessToken);

      try {
        const result =
          await fetchAuthenticatedJson<DatasetPreviewResponse>(
            `/businesses/${businessId}/datasets/${datasetId}/preview`,
            accessToken
          );

        setPreview(result);

        const columns = result.columns;

        setDateColumn(
          findColumn(columns, [
            "date",
            "invoicedate",
            "transactiondate",
            "orderdate",
          ]) || columns[0] || ""
        );

        setProductColumn(
          findColumn(columns, [
            "product",
            "productid",
            "stockcode",
            "sku",
            "item",
          ]) || columns[1] || ""
        );

        setQuantityColumn(
          findColumn(columns, [
            "quantity",
            "qty",
            "unitssold",
            "units",
          ]) || columns[2] || ""
        );
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Failed to load dataset preview."
        );
      } finally {
        setIsLoading(false);
      }
    }

    loadPreview();
  }, [businessId, datasetId, router]);

  // Save the selected column mapping.
  async function handleSaveMapping() {
    if (!token) {
      router.push("/login");
      return;
    }

    if (!dateColumn || !productColumn || !quantityColumn) {
      setError("Please select all three columns.");
      return;
    }

    if (
      new Set([
        dateColumn,
        productColumn,
        quantityColumn,
      ]).size !== 3
    ) {
      setError(
        "Date, product, and quantity must use different columns."
      );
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
      const result =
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
      setSuccess("Column mapping saved successfully!");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to save column mapping."
      );
    } finally {
      setIsSaving(false);
    }
  }

  // Process the uploaded dataset using the saved mapping.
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
      const result =
        await fetchAuthenticatedJson<DatasetProcessingResponse>(
          `/businesses/${businessId}/datasets/${datasetId}/process`,
          token,
          {
            method: "POST",
          }
        );

      setProcessingResult(result);
      setSuccess("Dataset processed successfully!");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to process dataset."
      );
    } finally {
      setIsProcessing(false);
    }
  }

  // Loading screen.
  if (isLoading) {
    return (
      <main className="p-8">
        <p className="text-gray-500">
          Loading dataset preview...
        </p>
      </main>
    );
  }

  if (!preview) {
    return (
      <main className="p-8">
        <p className="text-red-500">
          {error || "Dataset preview is unavailable."}
        </p>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-6xl space-y-8 p-6 md:p-8">

      {/* Page heading */}
      <section>
        <p className="text-sm font-medium text-emerald-600">
          DATASET MANAGEMENT
        </p>

        <h1 className="mt-2 text-3xl font-bold text-gray-900">
          Configure Dataset
        </h1>

        <p className="mt-2 text-gray-500">
          Select the columns that represent your sales dates,
          products, and quantities.
        </p>
      </section>

      {/* Dataset information */}
      <section className="rounded-xl border border-gray-200 bg-white p-5">
        <h2 className="text-lg font-semibold text-gray-900">
          Uploaded Dataset
        </h2>

        <p className="mt-2 text-sm text-gray-600">
          {preview.original_filename}
        </p>

        <div className="mt-3 flex flex-wrap gap-4 text-sm text-gray-500">
          <span>
            Dataset ID: {preview.dataset_id}
          </span>

          <span>
            Columns: {preview.columns.length}
          </span>

          <span>
            Preview rows: {preview.sample_row_count}
          </span>
        </div>
      </section>

      {/* Column mapping */}
      <section className="rounded-xl border border-gray-200 bg-white p-6">
        <h2 className="text-xl font-semibold text-gray-900">
          Column Mapping
        </h2>

        <p className="mt-1 text-sm text-gray-500">
          Match each business data field with the correct
          column from your uploaded file.
        </p>

        <div className="mt-6 grid gap-5 md:grid-cols-3">

          {/* Date column */}
          <div>
            <label
              htmlFor="date-column"
              className="mb-2 block text-sm font-medium text-gray-700"
            >
              Date Column
            </label>

            <select
              id="date-column"
              value={dateColumn}
              onChange={(event) => {
                setDateColumn(event.target.value);
                setMappingSaved(false);
                setProcessingResult(null);
              }}
              className="w-full rounded-lg border border-gray-300 bg-white p-3 text-sm"
            >
              <option value="">Select date column</option>

              {preview.columns.map((column) => (
                <option key={column} value={column}>
                  {column}
                </option>
              ))}
            </select>
          </div>

          {/* Product column */}
          <div>
            <label
              htmlFor="product-column"
              className="mb-2 block text-sm font-medium text-gray-700"
            >
              Product Column
            </label>

            <select
              id="product-column"
              value={productColumn}
              onChange={(event) => {
                setProductColumn(event.target.value);
                setMappingSaved(false);
                setProcessingResult(null);
              }}
              className="w-full rounded-lg border border-gray-300 bg-white p-3 text-sm"
            >
              <option value="">Select product column</option>

              {preview.columns.map((column) => (
                <option key={column} value={column}>
                  {column}
                </option>
              ))}
            </select>
          </div>

          {/* Quantity column */}
          <div>
            <label
              htmlFor="quantity-column"
              className="mb-2 block text-sm font-medium text-gray-700"
            >
              Quantity Column
            </label>

            <select
              id="quantity-column"
              value={quantityColumn}
              onChange={(event) => {
                setQuantityColumn(event.target.value);
                setMappingSaved(false);
                setProcessingResult(null);
              }}
              className="w-full rounded-lg border border-gray-300 bg-white p-3 text-sm"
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

        {/* Mapping actions */}
        <div className="mt-6 flex flex-wrap gap-3">

          <button
            type="button"
            onClick={handleSaveMapping}
            disabled={isSaving || isProcessing}
            className="rounded-lg bg-emerald-700 px-5 py-3 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isSaving ? "Saving..." : "Save Mapping"}
          </button>

          <button
            type="button"
            onClick={handleProcessDataset}
            disabled={
              !mappingSaved ||
              isProcessing ||
              isSaving
            }
            className="rounded-lg bg-gray-900 px-5 py-3 text-sm font-semibold text-white transition hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {isProcessing ? "Processing..." : "Process Dataset"}
          </button>
        </div>

        {!mappingSaved && (
          <p className="mt-3 text-xs text-gray-500">
            Save your mapping before processing the dataset.
          </p>
        )}
      </section>

      {/* Error and success messages */}
      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          {error}
        </div>
      )}

      {success && (
        <div
          role="status"
          className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800"
        >
          {success}
        </div>
      )}

      {/* Dataset preview */}
      <section className="rounded-xl border border-gray-200 bg-white p-6">
        <h2 className="text-xl font-semibold text-gray-900">
          Data Preview
        </h2>

        <p className="mt-1 text-sm text-gray-500">
          Review a sample of your uploaded data before processing.
        </p>

        <div className="mt-5 overflow-x-auto">
          <table className="w-full min-w-[600px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-gray-200 bg-gray-50">
                {preview.columns.map((column) => (
                  <th
                    key={column}
                    className="px-4 py-3 font-semibold text-gray-700"
                  >
                    {column}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody>
              {preview.preview.map((row, rowIndex) => (
                <tr
                  key={rowIndex}
                  className="border-b border-gray-100 last:border-0"
                >
                  {preview.columns.map((column) => (
                    <td
                      key={column}
                      className="px-4 py-3 text-gray-600"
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

      {/* Processing results */}
      {processingResult && (
        <section className="rounded-xl border border-emerald-200 bg-white p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-semibold text-gray-900">
                Processing Results
              </h2>

              <p className="mt-1 text-sm text-gray-500">
                Your dataset has been cleaned and aggregated.
              </p>
            </div>

            <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800">
              {processingResult.status}
            </span>
          </div>

          <div className="mt-6 grid gap-4 sm:grid-cols-3">

            <div className="rounded-lg bg-gray-50 p-4">
              <p className="text-sm text-gray-500">
                Total Rows
              </p>

              <p className="mt-2 text-2xl font-bold text-gray-900">
                {processingResult.total_rows.toLocaleString()}
              </p>
            </div>

            <div className="rounded-lg bg-emerald-50 p-4">
              <p className="text-sm text-emerald-700">
                Retained Rows
              </p>

              <p className="mt-2 text-2xl font-bold text-emerald-800">
                {processingResult.retained_rows.toLocaleString()}
              </p>
            </div>

            <div className="rounded-lg bg-red-50 p-4">
              <p className="text-sm text-red-700">
                Removed Rows
              </p>

              <p className="mt-2 text-2xl font-bold text-red-800">
                {processingResult.removed_rows.toLocaleString()}
              </p>
            </div>
          </div>

          <div className="mt-5 rounded-lg bg-gray-50 p-4">
            <p className="text-sm text-gray-600">
              Dataset ID: {processingResult.dataset_id}
            </p>

            <p className="mt-1 text-sm text-gray-600">
              Business ID: {processingResult.business_id}
            </p>
          </div>
        </section>
      )}

    </main>
  );
}
