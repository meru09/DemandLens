
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import AppShell from "@/components/AppShell";
import { BrandIcon } from "@/components/BrandMark";
import { fetchAuthenticatedJson } from "@/lib/api";
import { useWorkspace } from "@/lib/workspace-context";
import type { AuthBusiness } from "@/types/api";

type BusinessDetail = {
  business_id: number;
  business_name: string;
};

function formatDateTime(value: string | undefined) {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return value;

  return date.toLocaleString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function SettingsPage() {
  const {
    token,
    user,
    businesses,
    selectedBusinessId,
    selectedBusiness,
    setSelectedBusinessId,
    datasets,
    processedDatasets,
    selectedDatasetId,
    setSelectedDatasetId,
    signOut,
  } = useWorkspace();

  const [businessDetailState, setBusinessDetailState] = useState<{
    businessId: number;
    detail: BusinessDetail | null;
    error: string;
  } | null>(null);

  useEffect(() => {
    if (!token || selectedBusinessId === null) return;

    const controller = new AbortController();
    const targetId = selectedBusinessId;

    async function loadBusinessDetail() {
      try {
        const res = await fetchAuthenticatedJson<
          BusinessDetail | AuthBusiness
        >(`/businesses/${targetId}`, token!, {
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;

        const detail: BusinessDetail = {
          business_id:
            "business_id" in res ? res.business_id : res.id,
          business_name: res.business_name,
        };

        setBusinessDetailState({
          businessId: targetId,
          detail,
          error: "",
        });
      } catch (err) {
        if (!controller.signal.aborted) {
          setBusinessDetailState({
            businessId: targetId,
            detail: null,
            error:
              err instanceof Error
                ? err.message
                : "Could not verify active business workspace.",
          });
        }
      }
    }

    void loadBusinessDetail();

    return () => controller.abort();
  }, [token, selectedBusinessId]);

  const verifiedBusiness =
    selectedBusinessId !== null &&
    businessDetailState?.businessId === selectedBusinessId
      ? businessDetailState.detail
      : null;

  const businessError =
    selectedBusinessId !== null &&
    businessDetailState?.businessId === selectedBusinessId
      ? businessDetailState.error
      : "";

  return (
    <AppShell
      title="Settings"
      sectionLabel={selectedBusiness?.business_name ?? "Workspace"}
      action={
        <button
          type="button"
          onClick={signOut}
          className="inline-flex items-center gap-xs rounded border border-error/45 bg-error/10 px-md py-sm font-label text-label-md text-error whitespace-nowrap shrink-0 transition-colors duration-state-change ease-state-change hover:bg-error/20 cursor-pointer"
        >
          <BrandIcon name="logout" className="h-[16px] w-[16px]" />
          <span>Sign out</span>
        </button>
      }
    >
      {/* Page Header */}
      <header className="flex flex-col gap-xs pb-md border-b border-outline/20">
        <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
          Workspace Configuration
        </span>

        <h1 className="font-headline text-headline-lg-mobile lg:text-headline-lg text-on-surface">
          Account &amp; Workspace Settings
        </h1>

        <p className="font-body text-body-md text-secondary-muted max-w-2xl">
          Review your authenticated account details, active business isolation,
          and default processed dataset across DemandLens.
        </p>
      </header>

      <div className="grid gap-lg lg:grid-cols-2">
        {/* Account Information */}
        <section className="dl-surface rounded-md p-lg flex flex-col gap-md">
          <div>
            <h2 className="font-headline text-headline-md text-on-surface-elevated">
              Account profile
            </h2>

            <p className="mt-xs font-body text-body-sm text-secondary-muted">
              Authenticated via JWT session.
            </p>
          </div>

          <dl className="divide-y divide-outline/15 text-body-sm">
            <div className="flex flex-wrap items-center justify-between gap-sm py-sm">
              <dt className="text-secondary-muted">Email address</dt>
              <dd className="font-label text-label-md text-on-surface">
                {user?.email ?? "—"}
              </dd>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-sm py-sm">
              <dt className="text-secondary-muted">User ID</dt>
              <dd className="font-metric text-metric-sm tabular-nums text-chart-forecast">
                #{user?.id ?? "—"}
              </dd>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-sm py-sm">
              <dt className="text-secondary-muted">Account created</dt>
              <dd className="font-metric text-metric-sm tabular-nums text-secondary-muted">
                {formatDateTime(user?.created_at)}
              </dd>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-sm pt-md">
              <dt className="text-secondary-muted">Session control</dt>
              <dd>
                <button
                  type="button"
                  onClick={signOut}
                  className="inline-flex items-center gap-xs rounded border border-error/45 bg-error/10 px-md py-sm font-label text-label-md text-error transition-colors duration-state-change ease-state-change hover:bg-error/20 cursor-pointer"
                >
                  <BrandIcon name="logout" className="h-[16px] w-[16px]" />
                  <span>Sign out of DemandLens</span>
                </button>
              </dd>
            </div>
          </dl>
        </section>

        {/* Active Business Workspace */}
        <section className="dl-surface rounded-md p-lg flex flex-col gap-md">
          <div>
            <h2 className="font-headline text-headline-md text-on-surface-elevated">
              Active business workspace
            </h2>

            <p className="mt-xs font-body text-body-sm text-secondary-muted">
              All datasets, SKUs, and forecasts are strictly isolated per
              business.
            </p>
          </div>

          {businessError && (
            <p role="alert" className="font-body text-body-sm text-error">
              {businessError}
            </p>
          )}

          <dl className="divide-y divide-outline/15 text-body-sm">
            <div className="flex flex-wrap items-center justify-between gap-sm py-sm">
              <dt className="text-secondary-muted">Business name</dt>
              <dd className="font-label text-label-md text-on-surface">
                {verifiedBusiness?.business_name ??
                  selectedBusiness?.business_name ??
                  "—"}
              </dd>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-sm py-sm">
              <dt className="text-secondary-muted">Business ID</dt>
              <dd className="font-metric text-metric-sm tabular-nums text-chart-forecast">
                #{verifiedBusiness?.business_id ?? selectedBusinessId ?? "—"}
              </dd>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-sm py-sm">
              <dt className="text-secondary-muted">Workspace role</dt>
              <dd className="font-eyebrow text-eyebrow uppercase text-chart-forecast">
                {selectedBusiness?.role ?? "—"}
              </dd>
            </div>

            {businesses.length > 1 && (
              <div className="pt-md">
                <label
                  htmlFor="settings-business-select"
                  className="mb-xs block font-eyebrow text-eyebrow uppercase text-secondary-muted"
                >
                  Switch active business
                </label>

                <select
                  id="settings-business-select"
                  value={selectedBusinessId ?? ""}
                  onChange={(event) =>
                    setSelectedBusinessId(Number(event.target.value))
                  }
                  className="w-full rounded bg-surface-deep border border-outline/25 px-md py-sm font-body text-body-sm text-on-surface transition-colors duration-state-change ease-state-change focus:border-chart-forecast focus:outline-none"
                >
                  {businesses.map((business) => (
                    <option
                      key={business.business_id}
                      value={business.business_id}
                      className="bg-surface-deep text-on-surface"
                    >
                      {business.business_name} ({business.role})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </dl>
        </section>


        {/* Dataset & Forecasting Defaults */}
        <section className="dl-surface rounded-md p-lg flex flex-col gap-md">
          <div>
            <h2 className="font-headline text-headline-md text-on-surface-elevated">
              Dataset selection
            </h2>

            <p className="mt-xs font-body text-body-sm text-secondary-muted">
              Choose which processed dataset powers Overview, Products,
              Forecasts, and Insights.
            </p>
          </div>

          <div className="flex flex-col gap-md">
            <div className="grid grid-cols-2 divide-x divide-outline/20 rounded bg-surface-deep/70">
              <div className="p-md">
                <p className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
                  Uploaded files
                </p>

                <p className="mt-xs font-metric text-metric-lg tabular-nums text-on-surface-elevated">
                  {datasets.length}
                </p>
              </div>

              <div className="p-md">
                <p className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
                  Processed &amp; ready
                </p>

                <p className="mt-xs font-metric text-metric-lg tabular-nums text-chart-forecast">
                  {processedDatasets.length}
                </p>
              </div>
            </div>

            {processedDatasets.length > 0 ? (
              <div>
                <label
                  htmlFor="settings-dataset-select"
                  className="mb-xs block font-eyebrow text-eyebrow uppercase text-secondary-muted"
                >
                  Active processed dataset
                </label>

                <select
                  id="settings-dataset-select"
                  value={selectedDatasetId ?? ""}
                  onChange={(event) =>
                    setSelectedDatasetId(Number(event.target.value))
                  }
                  className="w-full rounded bg-surface-deep border border-outline/25 px-md py-sm font-metric text-metric-sm text-on-surface transition-colors duration-state-change ease-state-change focus:border-chart-forecast focus:outline-none"
                >
                  {processedDatasets.map((dataset) => (
                    <option
                      key={dataset.dataset_id}
                      value={dataset.dataset_id}
                      className="bg-surface-deep text-on-surface"
                    >
                      #{dataset.dataset_id} · {dataset.original_filename}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <p className="rounded bg-surface-deep/70 p-md font-body text-body-sm text-secondary-muted">
                No processed dataset is available yet for this business.
              </p>
            )}

            <div className="flex flex-wrap gap-sm pt-xs">
              <Link
                href="/datasets"
                className="rounded border border-outline/25 bg-surface-deep px-md py-sm font-label text-label-md text-on-surface transition-colors duration-state-change ease-state-change hover:bg-surface-elevated"
              >
                Manage datasets
              </Link>

              <Link
                href="/datasets/upload"
                className="inline-flex items-center gap-xs rounded bg-primary px-md py-sm font-label text-label-md text-on-primary hover:bg-primary-hover transition-colors duration-state-change ease-state-change"
              >
                <BrandIcon name="upload_file" className="h-[16px] w-[16px]" />
                <span>Upload new dataset</span>
              </Link>
            </div>
          </div>
        </section>

        {/* Forecasting Methodology */}
        <section className="dl-surface rounded-md p-lg flex flex-col gap-md">
          <div>
            <h2 className="font-headline text-headline-md text-on-surface">
              Forecasting configuration
            </h2>

            <p className="mt-xs font-body text-body-sm text-secondary-muted">
              Deterministic pipeline parameters used across your workspace.
            </p>
          </div>

          <dl className="divide-y divide-outline/15 text-body-sm">
            <div className="flex flex-wrap items-center justify-between gap-sm py-sm">
              <dt className="text-secondary-muted">Aggregation cadence</dt>
              <dd className="font-label text-label-md text-on-surface">
                Weekly (Monday bucket)
              </dd>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-sm py-sm">
              <dt className="text-secondary-muted">Forecasting model</dt>
              <dd className="font-metric text-metric-sm text-chart-forecast">
                moving_average_3_recursive
              </dd>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-sm py-sm">
              <dt className="text-secondary-muted">Supported horizons</dt>
              <dd className="font-metric text-metric-sm tabular-nums text-on-surface">
                1 to 3 weeks ahead
              </dd>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-sm py-sm">
              <dt className="text-secondary-muted">Evaluation method</dt>
              <dd className="text-secondary-muted">
                Rolling-origin backtest (MAE &amp; RMSE vs. naive)
              </dd>
            </div>
          </dl>
        </section>
      </div>
    </AppShell>
  );
}
