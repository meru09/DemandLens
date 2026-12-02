
"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Sidebar from "@/components/Sidebar";
import { fetchAuthenticatedJson } from "@/lib/api";
import { getToken } from "@/lib/auth";
import type {
  BusinessMembership,
  DatasetUploadResponse,
} from "@/types/api";

const MAX_FILE_SIZE = 50 * 1024 * 1024;

export default function DatasetUploadPage() {
  const router = useRouter();

  const [token, setToken] = useState<string | null>(null);
  const [businesses, setBusinesses] = useState<BusinessMembership[]>([]);
  const [businessId, setBusinessId] = useState<number | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState<DatasetUploadResponse | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function loadBusinesses() {
      const storedToken = getToken();

      if (!storedToken) {
        router.replace("/login");
        return;
      }

      try {
        const result = await fetchAuthenticatedJson<BusinessMembership[]>(
          "/businesses",
          storedToken
        );

        if (cancelled) return;

        setToken(storedToken);
        setBusinesses(result);

        if (result.length > 0) {
          setBusinessId(result[0].business_id);
        } else {
          setError("No business workspace was found.");
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Could not load businesses."
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadBusinesses();

    return () => {
      cancelled = true;
    };
  }, [router]);

  function handleFileChange(
    event: React.ChangeEvent<HTMLInputElement>
  ) {
    const selectedFile = event.target.files?.[0] ?? null;

    setError("");
    setSuccess(null);

    if (!selectedFile) {
      setFile(null);
      return;
    }

    const extension = selectedFile.name.split(".").pop()?.toLowerCase();

    if (!["csv", "xlsx"].includes(extension ?? "")) {
      setFile(null);
      setError("Please select a CSV or XLSX file.");
      event.target.value = "";
      return;
    }

    if (selectedFile.size === 0) {
      setFile(null);
      setError("The selected file is empty.");
      event.target.value = "";
      return;
    }

    if (selectedFile.size > MAX_FILE_SIZE) {
      setFile(null);
      setError("The maximum file size is 50 MB.");
      event.target.value = "";
      return;
    }

    setFile(selectedFile);
  }

  async function handleUpload(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!token || businessId === null || !file) return;

    setError("");
    setSuccess(null);
    setUploading(true);

    try {
      const formData = new FormData();
      formData.append("file", file);

      const result = await fetchAuthenticatedJson<DatasetUploadResponse>(
        `/businesses/${businessId}/datasets/upload`,
        token,
        {
          method: "POST",
          body: formData,
        }
      );

      setSuccess(result);
      setFile(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "The upload failed."
      );
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="min-h-screen bg-background text-foreground md:flex">
      <Sidebar />

      <main className="min-w-0 flex-1 px-4 pb-10 pt-24 sm:px-6 md:px-8 md:py-10">
        <div className="mx-auto max-w-4xl">
          <header className="mb-10">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">
              Data management
            </p>
            <h1 className="mt-2 font-display text-3xl font-semibold">
              Upload sales data
            </h1>
            <p className="mt-2 text-sm text-text-muted">
              Upload your business sales history to start analyzing demand.
            </p>
          </header>

          <section className="rounded-2xl border border-border bg-surface p-6 sm:p-8">
            {loading ? (
              <p className="text-sm text-text-muted">
                Loading your workspaces...
              </p>
            ) : businesses.length === 0 ? (
              <p className="text-sm text-text-muted">
                No business workspace is available for this account.
              </p>
            ) : (
              <form onSubmit={handleUpload} className="space-y-7">
                {businesses.length > 1 && (
                  <div>
                    <label
                      htmlFor="business"
                      className="mb-2 block text-sm font-medium"
                    >
                      Business workspace
                    </label>
                    <select
                      id="business"
                      value={businessId ?? ""}
                      onChange={(event) => {
                        setBusinessId(Number(event.target.value));
                        setSuccess(null);
                      }}
                      className="w-full rounded-lg border border-border bg-background px-4 py-3"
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
                    className="mb-3 block text-sm font-medium"
                  >
                    Sales history file
                  </label>

                  <div className="rounded-xl border-2 border-dashed border-border p-8 text-center transition hover:border-primary/60">
                    <input
                      id="sales-file"
                      type="file"
                      accept=".csv,.xlsx"
                      onChange={handleFileChange}
                      className="block w-full text-sm text-text-muted file:mr-4 file:rounded-lg file:border-0 file:bg-primary/10 file:px-4 file:py-2 file:font-medium file:text-primary hover:file:bg-primary/20"
                    />

                    <p className="mt-4 text-xs text-text-muted">
                      Supported formats: CSV and XLSX
                    </p>
                    <p className="mt-1 text-xs text-text-muted">
                      Maximum file size: 50 MB
                    </p>
                  </div>
                </div>

                {file && (
                  <div className="rounded-lg border border-border p-4">
                    <p className="text-sm font-medium">{file.name}</p>
                    <p className="mt-1 text-xs text-text-muted">
                      {(file.size / (1024 * 1024)).toFixed(2)} MB
                    </p>
                  </div>
                )}

                {error && (
                  <p
                    role="alert"
                    className="rounded-lg border border-red-500/30 bg-red-500/5 p-3 text-sm text-red-500"
                  >
                    {error}
                  </p>
                )}

                {success && (
                  <div
                    role="status"
                    className="rounded-lg border border-primary/30 bg-primary/5 p-4"
                  >
                    <p className="font-semibold text-primary">
                      File uploaded successfully!
                    </p>
                    <p className="mt-1 text-sm">
                      {success.original_filename}
                    </p>
                    <p className="mt-1 text-xs text-text-muted">
                      Dataset ID: {success.dataset_id} · Status: {success.status}
                    </p>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={!file || uploading || businessId === null}
                  className="w-full rounded-lg bg-primary px-5 py-3 font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
                >
                  {uploading ? "Uploading..." : "Upload dataset"}
                </button>
              </form>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
