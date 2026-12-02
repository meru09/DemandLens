
"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

import Sidebar from "@/components/Sidebar";
import { fetchAuthenticatedJson } from "@/lib/api";
import { getToken } from "@/lib/auth";

import type {
  BusinessMembership,
  DatasetListItem,
} from "@/types/api";

export default function Home() {
  const router = useRouter();

  const [token, setToken] = useState<string | null>(null);
  const [businesses, setBusinesses] = useState<BusinessMembership[]>([]);
  const [selectedBusinessId, setSelectedBusinessId] = useState<number | null>(
    null
  );
  const [datasets, setDatasets] = useState<DatasetListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Read the authentication token in the browser.
  useEffect(() => {
    const storedToken = getToken();

    if (!storedToken) {
      router.replace("/login");
      return;
    }

    setToken(storedToken);
  }, [router]);

  // Load businesses accessible to the logged-in user.
  useEffect(() => {
    if (!token) return;

    let cancelled = false;

    async function loadBusinesses() {
      try {
        const result = await fetchAuthenticatedJson<BusinessMembership[]>(
          "/businesses",
          token!
        );

        if (cancelled) return;

        setBusinesses(result);

        if (result.length > 0) {
          setSelectedBusinessId(result[0].business_id);
        } else {
          setError("No business workspace was found for this account.");
          setLoading(false);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Could not load businesses."
          );
          setLoading(false);
        }
      }
    }

    loadBusinesses();

    return () => {
      cancelled = true;
    };
  }, [token]);

  // Load datasets belonging to the selected business.
  useEffect(() => {
    if (!token || selectedBusinessId === null) return;

    let cancelled = false;

    async function loadDatasets() {
      setLoading(true);
      setError("");

      try {
        const result = await fetchAuthenticatedJson<DatasetListItem[]>(
          `/businesses/${selectedBusinessId}/datasets`,
          token!
        );

        if (!cancelled) {
          setDatasets(result);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Could not load datasets."
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadDatasets();

    return () => {
      cancelled = true;
    };
  }, [token, selectedBusinessId]);

  const selectedBusiness = businesses.find(
    (business) => business.business_id === selectedBusinessId
  );

  return (
    <div className="min-h-screen bg-background text-foreground md:flex">
      <Sidebar />

      <main className="min-w-0 flex-1 px-4 pb-10 pt-24 sm:px-6 md:px-8 md:py-10">
        <div className="mx-auto max-w-7xl">
          <header className="mb-10">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">
              DemandLens workspace
            </p>

            <h1 className="mt-2 font-display text-3xl font-semibold">
              Business overview
            </h1>

            <p className="mt-2 text-sm text-text-muted">
              Manage your business sales data and demand analysis.
            </p>
          </header>

          {businesses.length > 1 && (
            <div className="mb-8 max-w-sm">
              <label
                htmlFor="business"
                className="mb-2 block text-sm font-medium"
              >
                Select business
              </label>

              <select
                id="business"
                value={selectedBusinessId ?? ""}
                onChange={(event) =>
                  setSelectedBusinessId(Number(event.target.value))
                }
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

          {selectedBusiness && (
            <section className="mb-8 rounded-xl border border-border p-5">
              <h2 className="text-lg font-semibold">
                {selectedBusiness.business_name}
              </h2>

              <p className="mt-1 text-sm text-text-muted">
                Your role: {selectedBusiness.role}
              </p>
            </section>
          )}

          {loading ? (
            <p className="text-sm text-text-muted">
              Loading your business data...
            </p>
          ) : error ? (
            <p className="rounded-lg border border-red-500/30 p-4 text-sm text-red-500">
              {error}
            </p>
          ) : (
            <section>
              <div className="mb-5">
                <h2 className="text-xl font-semibold">Your datasets</h2>

                <p className="mt-1 text-sm text-text-muted">
                  Sales files uploaded to this business workspace.
                </p>
              </div>

              {datasets.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border p-10 text-center">
                  <h3 className="font-semibold">No datasets yet</h3>

                  <p className="mt-2 text-sm text-text-muted">
                    Upload a CSV or Excel sales file to start analyzing demand.
                  </p>

                  <Link
                    href="/datasets/upload"
                    className="mt-4 inline-block rounded-lg bg-primary px-5 py-2.5 text-sm font-semibold text-white transition hover:opacity-90"
                  >
                    Upload dataset
                  </Link>
                </div>
              ) : (
                <div className="space-y-3">
                  {datasets.map((dataset) => (
                    <Link
                      key={dataset.dataset_id}
                      href={`/datasets/${selectedBusinessId}/${dataset.dataset_id}/mapping`}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-4 transition hover:border-primary hover:bg-primary/5"
                    >
                      <div>
                        <p className="font-medium">
                          {dataset.original_filename}
                        </p>

                        <p className="mt-1 text-xs text-text-muted">
                          Dataset #{dataset.dataset_id}
                        </p>
                      </div>

                      <div className="flex items-center gap-3">
                        <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
                          {dataset.status}
                        </span>

                        <span className="text-sm text-text-muted">
                          View details →
                        </span>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      </main>
    </div>
  );
}
