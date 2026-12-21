"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BrandIcon } from "@/components/BrandMark";
import BusinessSwitcher from "@/components/BusinessSwitcher";
import Sidebar from "@/components/Sidebar";
import { ApiError, fetchAuthenticatedJson } from "@/lib/api";
import { useWorkspace } from "@/lib/workspace-context";
import type { BusinessMembership } from "@/types/api";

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
  const router = useRouter();
  const {
    token,
    user,
    businesses,
    pendingBusinesses,
    selectedBusiness,
    processedDatasets,
    selectedDatasetId,
    setSelectedDatasetId,
    loading,
    error,
    datasetsError,
    refreshDatasets,
    requiresAuth,
    createBusiness,
    retryWorkspace,
    signOut,
  } = useWorkspace();

  const [checkingStatus, setCheckingStatus] = useState(false);
  const [approvalState, setApprovalState] = useState<
    "idle" | "pending" | "approved" | "declined"
  >("idle");
  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(null);
  const [checkCount, setCheckCount] = useState(0);
  const [checkError, setCheckError] = useState("");
  const [checkedBusinessName, setCheckedBusinessName] = useState<string | null>(
    null
  );
  const [joinBusinessName, setJoinBusinessName] = useState("");
  const [joinSubmitting, setJoinSubmitting] = useState(false);
  const [joinError, setJoinError] = useState("");
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newBusinessName, setNewBusinessName] = useState("");
  const [createSubmitting, setCreateSubmitting] = useState(false);
  const [createError, setCreateError] = useState("");
  const redirectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (redirectTimerRef.current) {
        clearTimeout(redirectTimerRef.current);
      }
    };
  }, []);

  const activePendingBusiness = pendingBusinesses[0] ?? null;
  const waitingBusinessName =
    activePendingBusiness?.business_name ??
    checkedBusinessName ??
    "your workspace";

  async function handleCheckApprovalStatus() {
    if (checkingStatus || !token) {
      if (!token) {
        await retryWorkspace();
      }
      return;
    }

    const currentName = activePendingBusiness?.business_name ?? checkedBusinessName;
    if (currentName) {
      setCheckedBusinessName(currentName);
    }

    setCheckingStatus(true);
    setCheckError("");

    try {
      const membershipList = await fetchAuthenticatedJson<BusinessMembership[]>(
        "/businesses",
        token
      );
      const approved = membershipList.filter(
        (b) => (b.status ?? "APPROVED") === "APPROVED"
      );
      const pending = membershipList.filter((b) => b.status === "PENDING");

      const formattedTime = new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      });
      setLastCheckedAt(formattedTime);
      setCheckCount((c) => c + 1);

      if (approved.length > 0) {
        setApprovalState("approved");
        redirectTimerRef.current = setTimeout(() => {
          void retryWorkspace().then(() => {
            router.push("/dashboard");
          });
        }, 700);
        return;
      }

      if (pending.length > 0) {
        setCheckedBusinessName(pending[0].business_name);
        setApprovalState("pending");
      } else {
        setApprovalState("declined");
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        await retryWorkspace();
        return;
      }
      setCheckError(
        err instanceof Error
          ? err.message
          : "Unable to check approval status right now. Please try again."
      );
    } finally {
      setCheckingStatus(false);
    }
  }

  async function handleRequestToJoin(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = joinBusinessName.trim();
    if (trimmed.length < 2) {
      setJoinError("Enter a valid business name (at least 2 characters).");
      return;
    }
    if (!token) {
      await retryWorkspace();
      return;
    }

    setJoinSubmitting(true);
    setJoinError("");
    try {
      const created = await fetchAuthenticatedJson<BusinessMembership>(
        "/businesses/join-request",
        token,
        {
          method: "POST",
          body: JSON.stringify({ business_name: trimmed }),
        }
      );
      setCheckedBusinessName(created.business_name);
      setApprovalState("idle");
      setLastCheckedAt(null);
      setJoinBusinessName("");
      await retryWorkspace();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        await retryWorkspace();
        return;
      }
      setJoinError(
        err instanceof Error
          ? err.message
          : "Could not submit your join request. Please try again."
      );
    } finally {
      setJoinSubmitting(false);
    }
  }

  async function handleCreateOwnWorkspace(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = newBusinessName.trim();
    if (trimmed.length < 2) {
      setCreateError("Enter a business name (at least 2 characters).");
      return;
    }

    setCreateSubmitting(true);
    setCreateError("");
    try {
      await createBusiness(trimmed);
      setNewBusinessName("");
      setShowCreateForm(false);
      router.push("/dashboard");
    } catch (err) {
      setCreateError(
        err instanceof Error
          ? err.message
          : "Could not create workspace. Please try again."
      );
    } finally {
      setCreateSubmitting(false);
    }
  }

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
              <h2 className="mt-sm font-sans text-xl font-semibold tracking-tight text-on-surface-elevated">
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
          ) : approvalState === "approved" ||
            approvalState === "declined" ||
            (businesses.length === 0 && pendingBusinesses.length > 0) ? (
            <div className="max-w-xl rounded-lg border border-white/[0.08] bg-surface-elevated p-xl shadow-[inset_0_1px_0_0_rgba(255,255,255,0.06)] flex flex-col gap-md">
              {approvalState === "declined" ? (
                <>
                  <span className="font-eyebrow text-eyebrow uppercase text-error">
                    Request Declined
                  </span>
                  <h2 className="font-sans text-xl font-semibold tracking-tight text-on-surface-elevated">
                    Workspace access declined
                  </h2>
                  <p
                    role="status"
                    className="font-body text-body-md text-secondary-muted"
                  >
                    Your request to join{" "}
                    <span className="font-label text-on-surface">
                      {waitingBusinessName}
                    </span>{" "}
                    was declined or removed. Contact the workspace owner or submit
                    a new request.
                  </p>
                  <div className="flex flex-wrap gap-sm pt-xs">
                    <Link
                      href="/register"
                      className="inline-flex items-center justify-center rounded bg-primary px-4 py-2 font-label text-label-md text-on-primary hover:bg-primary-hover transition-colors cursor-pointer"
                    >
                      Submit a new request
                    </Link>
                    <Link
                      href="/login"
                      className="inline-flex items-center justify-center rounded border border-outline/25 bg-surface-deep px-4 py-2 font-label text-label-md text-on-surface hover:bg-surface-elevated transition-colors cursor-pointer"
                    >
                      Return to sign in
                    </Link>
                  </div>
                </>
              ) : (
                <>
                  <span className="font-eyebrow text-eyebrow uppercase text-chart-forecast">
                    {approvalState === "approved"
                      ? "Access Approved"
                      : "Pending Workspace Approval"}
                  </span>
                  <h2 className="font-sans text-xl font-semibold tracking-tight text-on-surface-elevated">
                    {approvalState === "approved"
                      ? "Workspace approved"
                      : "Waiting for workspace approval"}
                  </h2>
                  <p className="font-body text-body-md text-secondary-muted">
                    {approvalState === "approved" ? (
                      <>
                        Your membership in{" "}
                        <span className="font-label text-on-surface">
                          {waitingBusinessName}
                        </span>{" "}
                        is active.
                      </>
                    ) : (
                      <>
                        Waiting for the owner of{" "}
                        <span className="font-label text-on-surface">
                          {waitingBusinessName}
                        </span>{" "}
                        to approve your access.
                      </>
                    )}
                  </p>

                  <div className="flex flex-wrap gap-sm pt-xs">
                    <button
                      type="button"
                      disabled={checkingStatus || approvalState === "approved"}
                      onClick={() => void handleCheckApprovalStatus()}
                      className="inline-flex items-center justify-center rounded bg-primary px-4 py-2 font-label text-label-md text-on-primary hover:bg-primary-hover transition-colors disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
                    >
                      {checkingStatus
                        ? "Checking status…"
                        : approvalState === "approved"
                          ? "Approved! Opening…"
                          : "Check approval status"}
                    </button>
                    <button
                      type="button"
                      onClick={signOut}
                      disabled={approvalState === "approved"}
                      className="inline-flex items-center justify-center rounded border border-outline/25 bg-surface-deep px-4 py-2 font-label text-label-md text-on-surface hover:bg-surface-elevated transition-colors disabled:opacity-60 cursor-pointer"
                    >
                      Sign out
                    </button>
                  </div>

                  {approvalState === "approved" && (
                    <div
                      role="status"
                      className="rounded-md border border-chart-forecast/35 bg-chart-forecast/10 px-md py-sm font-body text-body-sm text-chart-forecast animate-fade-up"
                    >
                      Approved! Opening your workspace…
                    </div>
                  )}

                  {approvalState === "pending" && lastCheckedAt && (
                    <div
                      key={checkCount}
                      role="status"
                      className="rounded-md border border-white/[0.08] bg-surface-deep/70 px-md py-sm flex flex-col gap-0.5 animate-fade-up"
                    >
                      <p className="font-body text-body-sm text-on-surface">
                        Still waiting for approval from the owner of{" "}
                        <span className="font-label">{waitingBusinessName}</span>.
                      </p>
                      <p className="font-label text-label-sm text-secondary-muted">
                        Last checked at {lastCheckedAt}
                      </p>
                    </div>
                  )}

                  {checkError && (
                    <div
                      role="alert"
                      className="rounded-md border border-error/40 bg-error/10 px-md py-sm font-body text-body-sm text-error"
                    >
                      {checkError}
                    </div>
                  )}
                </>
              )}
            </div>
          ) : businesses.length === 0 && pendingBusinesses.length === 0 ? (
            <div className="mx-auto my-lg max-w-lg rounded-lg border border-white/[0.08] bg-surface-elevated p-xl shadow-[inset_0_1px_0_0_rgba(255,255,255,0.06)] flex flex-col gap-md">
              <div className="flex flex-col gap-xs">
                <span className="font-eyebrow text-eyebrow uppercase text-chart-forecast">
                  Workspace Access
                </span>
                <h1 className="font-headline text-headline-lg-mobile sm:text-headline-lg tracking-[-0.02em] leading-[1.08] text-on-surface-elevated">
                  No active workspace
                </h1>
                <p className="font-body text-body-md text-secondary-muted">
                  You don&apos;t currently belong to an active workspace. Request
                  access to a business below or create your own.
                </p>
              </div>

              <form
                onSubmit={(e) => void handleRequestToJoin(e)}
                className="flex flex-col gap-sm pt-xs"
              >
                <label
                  htmlFor="join-business-name"
                  className="font-label text-label-md text-on-surface"
                >
                  Business name
                </label>
                <div className="flex flex-col sm:flex-row gap-sm">
                  <input
                    id="join-business-name"
                    type="text"
                    required
                    minLength={2}
                    maxLength={150}
                    value={joinBusinessName}
                    onChange={(e) => setJoinBusinessName(e.target.value)}
                    disabled={joinSubmitting}
                    placeholder="e.g. North Coast Supply"
                    className="flex-1 rounded bg-surface-deep border border-white/[0.1] px-md py-sm font-body text-body-sm text-on-surface placeholder:text-secondary-muted focus:border-teal-400/60 focus:ring-1 focus:ring-teal-400/30 focus:outline-none transition-colors"
                  />
                  <button
                    type="submit"
                    disabled={joinSubmitting}
                    className="inline-flex items-center justify-center rounded bg-primary px-4 py-2 font-label text-label-md text-on-primary hover:bg-primary-hover transition-colors disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {joinSubmitting ? "Sending request…" : "Request to join"}
                  </button>
                </div>
                {joinError && (
                  <p role="alert" className="font-body text-body-sm text-error">
                    {joinError}
                  </p>
                )}
              </form>

              <div className="border-t border-white/[0.08] pt-md flex flex-col gap-sm">
                {showCreateForm ? (
                  <form
                    onSubmit={(e) => void handleCreateOwnWorkspace(e)}
                    className="flex flex-col gap-sm"
                  >
                    <label
                      htmlFor="create-own-business-name"
                      className="font-label text-label-md text-on-surface"
                    >
                      New workspace name
                    </label>
                    <div className="flex flex-col sm:flex-row gap-sm">
                      <input
                        id="create-own-business-name"
                        type="text"
                        required
                        minLength={2}
                        maxLength={150}
                        value={newBusinessName}
                        onChange={(e) => setNewBusinessName(e.target.value)}
                        disabled={createSubmitting}
                        placeholder="e.g. Harborline Home"
                        className="flex-1 rounded bg-surface-deep border border-white/[0.1] px-md py-sm font-body text-body-sm text-on-surface placeholder:text-secondary-muted focus:border-teal-400/60 focus:ring-1 focus:ring-teal-400/30 focus:outline-none transition-colors"
                      />
                      <button
                        type="submit"
                        disabled={createSubmitting}
                        className="inline-flex items-center justify-center rounded border border-chart-forecast/40 bg-chart-forecast/15 px-4 py-2 font-label text-label-md text-chart-forecast hover:bg-chart-forecast/25 transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        {createSubmitting ? "Creating…" : "Create workspace"}
                      </button>
                    </div>
                    {createError && (
                      <p role="alert" className="font-body text-body-sm text-error">
                        {createError}
                      </p>
                    )}
                  </form>
                ) : null}

                <div className="flex flex-wrap items-center justify-between gap-sm">
                  <button
                    type="button"
                    onClick={() => {
                      setShowCreateForm((prev) => !prev);
                      setCreateError("");
                    }}
                    className="inline-flex items-center justify-center rounded border border-outline/25 bg-surface-deep px-4 py-2 font-label text-label-md text-on-surface hover:bg-surface-elevated transition-colors cursor-pointer"
                  >
                    {showCreateForm ? "Cancel" : "Create a workspace"}
                  </button>
                  <button
                    type="button"
                    onClick={signOut}
                    className="inline-flex items-center justify-center rounded border border-outline/25 bg-surface-deep px-4 py-2 font-label text-label-md text-secondary-muted hover:text-on-surface hover:bg-surface-elevated transition-colors cursor-pointer"
                  >
                    Sign out
                  </button>
                </div>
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
