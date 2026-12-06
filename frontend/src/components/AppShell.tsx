"use client";

import Link from "next/link";
import { BrandIcon } from "@/components/BrandMark";
import BusinessSwitcher from "@/components/BusinessSwitcher";
import Sidebar from "@/components/Sidebar";
import { useWorkspace } from "@/lib/workspace-context";

type AppShellProps = {
  title: string;
  sectionLabel?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
};

export default function AppShell({
  title,
  sectionLabel = "Workspace",
  action,
  children,
}: AppShellProps) {
  const {
    user,
    businesses,
    selectedBusiness,
    processedDatasets,
    selectedDatasetId,
    setSelectedDatasetId,
    loading,
    error,
    datasetsError,
    refreshDatasets,
    requiresAuth,
    retryWorkspace,
    signOut,
  } = useWorkspace();

  return (
    <div className="min-h-screen bg-canvas text-on-canvas font-body lg:flex">
      <Sidebar
        businessName={selectedBusiness?.business_name}
        businessRole={selectedBusiness?.role}
        userEmail={user?.email}
        onSignOut={signOut}
      />

      <div className="flex-1 flex flex-col min-w-0">
        {/* Contextual Top Navigation */}
        <header className="bg-surface-deep/80 backdrop-blur-md border-b border-outline/20 px-lg lg:px-xl pt-20 pb-3.5 lg:py-3 lg:min-h-16 flex flex-wrap items-center justify-between gap-md">
          <nav
            aria-label="Breadcrumb"
            className="flex items-center gap-xs font-body text-body-sm min-w-0 truncate"
          >
            <span className="text-secondary-muted truncate">{sectionLabel}</span>
            <span aria-hidden="true" className="text-secondary-muted">
              /
            </span>
            <span className="text-on-surface font-medium truncate">{title}</span>
          </nav>

          <div className="flex flex-wrap items-center gap-sm shrink-0">
            {businesses.length > 0 && (
              <div className="hidden sm:block">
                <BusinessSwitcher />
              </div>
            )}

            {processedDatasets.length > 0 && (
              <label className="hidden md:flex items-center gap-xs bg-surface-elevated/85 border border-outline/20 hover:border-outline/40 rounded px-sm py-xs transition-colors duration-state-change">
                <BrandIcon
                  name="dataset"
                  className="h-[15px] w-[15px] text-chart-forecast"
                />
                <span className="sr-only">Select active dataset</span>
                <select
                  aria-label="Select active dataset"
                  value={selectedDatasetId ?? ""}
                  onChange={(event) =>
                    setSelectedDatasetId(Number(event.target.value))
                  }
                  className="max-w-[220px] truncate bg-transparent border-0 p-0 pr-sm font-metric text-metric-sm text-on-surface focus:outline-none"
                >
                  {processedDatasets.map((dataset) => (
                    <option
                      key={dataset.dataset_id}
                      value={dataset.dataset_id}
                      className="bg-surface-deep text-on-surface"
                    >
                      {dataset.original_filename}
                    </option>
                  ))}
                </select>
              </label>
            )}

            {action ?? (
              <Link
                href="/datasets/upload"
                className="inline-flex items-center justify-center gap-xs px-4 py-2 rounded bg-primary text-on-primary hover:bg-primary-hover transition-colors duration-state-change ease-state-change shrink-0 whitespace-nowrap"
              >
                <BrandIcon name="upload_file" className="h-[16px] w-[16px]" />
                <span className="font-label text-label-md">Upload dataset</span>
              </Link>
            )}
          </div>
        </header>

        {/* Workspace Content */}
        <main className="flex-1 p-lg lg:p-xl max-w-[1360px] w-full mx-auto flex flex-col gap-xl min-w-0">
          {loading ? (
            <div className="space-y-lg">
              <div className="h-10 w-72 animate-pulse rounded bg-surface-elevated" />
              <div className="grid gap-lg sm:grid-cols-2 xl:grid-cols-4">
                {Array.from({ length: 4 }, (_, index) => (
                  <div
                    key={index}
                    className="h-32 animate-pulse rounded-md border border-outline/20 bg-surface-elevated"
                  />
                ))}
              </div>
            </div>
          ) : requiresAuth ? (
            <div className="mx-auto max-w-lg dl-surface-accent rounded-lg p-xl text-center">
              <p className="font-eyebrow text-eyebrow uppercase text-chart-forecast">
                Session required
              </p>
              <h2 className="mt-sm font-headline text-headline-md text-on-surface-elevated">
                Sign in to continue
              </h2>
              <p className="mt-sm font-body text-body-md text-secondary-muted">
                {error ||
                  "Your DemandLens session is not active. Sign in to load your business workspace."}
              </p>
              <Link
                href="/login"
                className="mt-lg inline-flex items-center justify-center rounded bg-primary px-lg py-2.5 font-label text-label-lg text-on-primary hover:bg-primary-hover transition-colors duration-state-change ease-state-change whitespace-nowrap"
              >
                Go to sign in
              </Link>
            </div>
          ) : error ? (
            <div
              role="alert"
              className="rounded-lg border border-error/40 bg-error/10 p-lg"
            >
              <p className="font-title text-title-lg text-error">
                Workspace unavailable
              </p>
              <p className="mt-xs font-body text-body-md text-on-surface">
                {error}
              </p>
              <div className="mt-md flex flex-wrap gap-sm">
                <button
                  type="button"
                  onClick={retryWorkspace}
                  className="inline-flex items-center justify-center rounded bg-primary px-4 py-2 font-label text-label-md text-on-primary hover:bg-primary-hover transition-colors duration-state-change ease-state-change cursor-pointer whitespace-nowrap"
                >
                  Retry connection
                </button>
                <Link
                  href="/login"
                  className="inline-flex items-center justify-center rounded border border-outline/25 bg-surface-deep px-4 py-2 font-label text-label-md text-on-surface hover:bg-surface-elevated transition-colors duration-state-change ease-state-change whitespace-nowrap"
                >
                  Return to sign in
                </Link>
              </div>
            </div>
          ) : (
            <>
              {datasetsError && (
                <div
                  role="alert"
                  className="rounded-lg border border-error/40 bg-error/10 p-md flex flex-wrap items-center justify-between gap-md"
                >
                  <div>
                    <p className="font-label text-label-md text-error">
                      Could not load datasets for{" "}
                      {selectedBusiness?.business_name ?? "this workspace"}
                    </p>
                    <p className="mt-xs font-body text-body-sm text-secondary-muted">
                      {datasetsError}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void refreshDatasets()}
                    className="rounded border border-error/40 bg-surface-deep px-md py-xs font-label text-label-md text-on-surface hover:bg-surface-elevated transition-colors duration-state-change cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Retry datasets
                  </button>
                </div>
              )}
              {children}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
