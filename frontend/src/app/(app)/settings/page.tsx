"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import AppShell from "@/components/AppShell";
import { BrandIcon } from "@/components/BrandMark";
import { fetchAuthenticatedJson } from "@/lib/api";
import { useWorkspace } from "@/lib/workspace-context";
import type { AuthBusiness, BusinessMemberDetail } from "@/types/api";

type BusinessDetail = {
  business_id: number;
  business_name: string;
  created_at?: string | null;
  member_count?: number;
  dataset_count?: number;
  max_upload_size_bytes?: number;
  allowed_extensions?: string[];
};

type SettingsTab = "workspace" | "team" | "account" | "data";

const SETTINGS_TABS: { id: SettingsTab; label: string }[] = [
  { id: "workspace", label: "Workspace" },
  { id: "team", label: "Team & Permissions" },
  { id: "account", label: "Account" },
  { id: "data", label: "Data & Storage" },
];

function formatDateTime(value: string | null | undefined) {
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

function formatBytesLimit(bytes: number | undefined) {
  if (!bytes || bytes <= 0) return "—";
  const mb = bytes / (1024 * 1024);
  return `${mb % 1 === 0 ? mb.toFixed(0) : mb.toFixed(1)} MB`;
}

function getFileFormat(filename: string) {
  const ext = filename.split(".").pop()?.toUpperCase();
  return ext === "XLSX" || ext === "CSV" ? ext : "File";
}

export default function SettingsPage() {
  const {
    token,
    user,
    businesses,
    selectedBusinessId,
    selectedBusiness,
    setSelectedBusinessId,
    createBusiness,
    renameBusiness,
    deleteBusiness,
    datasets,
    processedDatasets,
    selectedDatasetId,
    setSelectedDatasetId,
    refreshDatasets,
    signOut,
  } = useWorkspace();

  const [activeTab, setActiveTab] = useState<SettingsTab>("workspace");

  const [businessDetailState, setBusinessDetailState] = useState<{
    businessId: number;
    detail: BusinessDetail | null;
    error: string;
  } | null>(null);

  // Rename workspace state
  const [renaming, setRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState("");
  const [confirmingRename, setConfirmingRename] = useState(false);
  const [savingRename, setSavingRename] = useState(false);
  const [renameError, setRenameError] = useState("");
  const [renameSuccess, setRenameSuccess] = useState("");

  // Create workspace state
  const [newWorkspaceName, setNewWorkspaceName] = useState("");
  const [creatingWorkspace, setCreatingWorkspace] = useState(false);
  const [workspaceCreateMsg, setWorkspaceCreateMsg] = useState("");
  const [workspaceCreateErr, setWorkspaceCreateErr] = useState("");

  // Members state
  const [membersState, setMembersState] = useState<{
    businessId: number;
    members: BusinessMemberDetail[];
    loading: boolean;
    error: string;
  } | null>(null);
  const [memberEmail, setMemberEmail] = useState("");
  const [addingMember, setAddingMember] = useState(false);
  const [memberActionMsg, setMemberActionMsg] = useState("");
  const [removingUserId, setRemovingUserId] = useState<number | null>(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState<number | null>(null);

  // Delete workspace state
  const [confirmingDeleteWorkspace, setConfirmingDeleteWorkspace] =
    useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deletingWorkspace, setDeletingWorkspace] = useState(false);
  const [deleteWorkspaceError, setDeleteWorkspaceError] = useState("");
  const [deleteWorkspaceSuccess, setDeleteWorkspaceSuccess] = useState("");

  // Account password state
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [changingPassword, setChangingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState("");
  const [passwordSuccess, setPasswordSuccess] = useState("");

  // Dataset deletion state
  const [confirmDeleteDatasetId, setConfirmDeleteDatasetId] = useState<
    number | null
  >(null);
  const [deletingDatasetId, setDeletingDatasetId] = useState<number | null>(
    null
  );
  const [datasetActionError, setDatasetActionError] = useState("");
  const [datasetActionSuccess, setDatasetActionSuccess] = useState("");

  const isOwner = selectedBusiness?.role === "owner";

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
        const detail: BusinessDetail =
          "business_id" in res
            ? res
            : { business_id: res.id, business_name: res.business_name };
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

  useEffect(() => {
    if (!token || selectedBusinessId === null || !isOwner) {
      return;
    }

    const controller = new AbortController();
    const targetId = selectedBusinessId;

    void Promise.resolve().then(() => {
      if (controller.signal.aborted) return;
      setMembersState((prev) => ({
        businessId: targetId,
        members: prev?.businessId === targetId ? prev.members : [],
        loading: true,
        error: "",
      }));

      return fetchAuthenticatedJson<BusinessMemberDetail[]>(
        `/businesses/${targetId}/members`,
        token,
        { signal: controller.signal }
      )
        .then((list) => {
          if (!controller.signal.aborted) {
            setMembersState({
              businessId: targetId,
              members: list,
              loading: false,
              error: "",
            });
          }
        })
        .catch((err) => {
          if (!controller.signal.aborted) {
            setMembersState({
              businessId: targetId,
              members: [],
              loading: false,
              error:
                err instanceof Error
                  ? err.message
                  : "Could not load workspace members.",
            });
          }
        });
    });

    return () => controller.abort();
  }, [token, selectedBusinessId, isOwner]);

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

  const members =
    isOwner &&
    selectedBusinessId !== null &&
    membersState?.businessId === selectedBusinessId
      ? membersState.members
      : [];
  const membersLoading =
    isOwner &&
    selectedBusinessId !== null &&
    (membersState?.businessId !== selectedBusinessId || membersState.loading);
  const membersError =
    isOwner &&
    selectedBusinessId !== null &&
    membersState?.businessId === selectedBusinessId
      ? membersState.error
      : "";

  async function handleSaveRename(event: React.FormEvent) {
    event.preventDefault();
    if (selectedBusinessId === null) return;
    const trimmed = renameValue.trim();
    if (trimmed.length < 2) {
      setRenameError("Workspace name must be at least 2 characters.");
      return;
    }
    if (!confirmingRename) {
      setRenameError("");
      setConfirmingRename(true);
      return;
    }
    setSavingRename(true);
    setRenameError("");
    setRenameSuccess("");
    try {
      const updated = await renameBusiness(selectedBusinessId, trimmed);
      setBusinessDetailState((prev) =>
        prev && prev.businessId === selectedBusinessId && prev.detail
          ? {
              ...prev,
              detail: { ...prev.detail, business_name: updated.business_name },
            }
          : prev
      );
      setRenaming(false);
      setConfirmingRename(false);
      setRenameSuccess(`Workspace renamed to "${updated.business_name}".`);
    } catch (err) {
      setRenameError(
        err instanceof Error ? err.message : "Could not rename workspace."
      );
    } finally {
      setSavingRename(false);
    }
  }

  async function handleCreateWorkspace(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = newWorkspaceName.trim();
    if (trimmed.length < 2) {
      setWorkspaceCreateErr("Business name must be at least 2 characters.");
      return;
    }
    setCreatingWorkspace(true);
    setWorkspaceCreateErr("");
    setWorkspaceCreateMsg("");
    try {
      const created = await createBusiness(trimmed);
      setNewWorkspaceName("");
      setWorkspaceCreateMsg(
        `Created workspace "${created.business_name}" and switched to it.`
      );
    } catch (err) {
      setWorkspaceCreateErr(
        err instanceof Error ? err.message : "Could not create workspace."
      );
    } finally {
      setCreatingWorkspace(false);
    }
  }

  async function handleAddMember(event: React.FormEvent) {
    event.preventDefault();
    if (!token || selectedBusinessId === null) return;
    const targetId = selectedBusinessId;
    const trimmed = memberEmail.trim();
    if (!trimmed) {
      setMembersState((prev) => ({
        businessId: targetId,
        members: prev?.businessId === targetId ? prev.members : [],
        loading: false,
        error: "Enter a registered user email.",
      }));
      return;
    }
    setAddingMember(true);
    setMembersState((prev) => ({
      businessId: targetId,
      members: prev?.businessId === targetId ? prev.members : [],
      loading: false,
      error: "",
    }));
    setMemberActionMsg("");
    try {
      const added = await fetchAuthenticatedJson<BusinessMemberDetail>(
        `/businesses/${targetId}/members`,
        token,
        {
          method: "POST",
          body: JSON.stringify({ email: trimmed, role: "member" }),
        }
      );
      setMembersState((prev) => ({
        businessId: targetId,
        members: [
          ...(prev?.businessId === targetId ? prev.members : []),
          added,
        ],
        loading: false,
        error: "",
      }));
      setMemberEmail("");
      setMemberActionMsg(`Added ${added.email} to this workspace.`);
    } catch (err) {
      setMembersState((prev) => ({
        businessId: targetId,
        members: prev?.businessId === targetId ? prev.members : [],
        loading: false,
        error: err instanceof Error ? err.message : "Could not add member.",
      }));
    } finally {
      setAddingMember(false);
    }
  }

  async function handleRemoveMember(userId: number) {
    if (!token || selectedBusinessId === null) return;
    const targetId = selectedBusinessId;
    setRemovingUserId(userId);
    setMembersState((prev) => ({
      businessId: targetId,
      members: prev?.businessId === targetId ? prev.members : [],
      loading: false,
      error: "",
    }));
    setMemberActionMsg("");
    try {
      await fetchAuthenticatedJson(
        `/businesses/${targetId}/members/${userId}`,
        token,
        { method: "DELETE" }
      );
      setMembersState((prev) => ({
        businessId: targetId,
        members: (prev?.businessId === targetId ? prev.members : []).filter(
          (m) => m.user_id !== userId
        ),
        loading: false,
        error: "",
      }));
      setConfirmRemoveId(null);
      setMemberActionMsg("Member removed from workspace.");
    } catch (err) {
      setMembersState((prev) => ({
        businessId: targetId,
        members: prev?.businessId === targetId ? prev.members : [],
        loading: false,
        error: err instanceof Error ? err.message : "Could not remove member.",
      }));
    } finally {
      setRemovingUserId(null);
    }
  }

  async function handleApproveMember(userId: number) {
    if (!token || selectedBusinessId === null) return;
    const targetId = selectedBusinessId;
    setRemovingUserId(userId);
    setMemberActionMsg("");
    try {
      const updated = await fetchAuthenticatedJson<BusinessMemberDetail>(
        `/businesses/${targetId}/members/${userId}/approve`,
        token,
        { method: "POST" }
      );
      setMembersState((prev) => ({
        businessId: targetId,
        members: (prev?.businessId === targetId ? prev.members : []).map((m) =>
          m.user_id === userId ? updated : m
        ),
        loading: false,
        error: "",
      }));
      setMemberActionMsg(`Approved ${updated.email}.`);
    } catch (err) {
      setMembersState((prev) => ({
        businessId: targetId,
        members: prev?.businessId === targetId ? prev.members : [],
        loading: false,
        error: err instanceof Error ? err.message : "Could not approve member.",
      }));
    } finally {
      setRemovingUserId(null);
    }
  }

  async function handleRejectMember(userId: number) {
    if (!token || selectedBusinessId === null) return;
    const targetId = selectedBusinessId;
    setRemovingUserId(userId);
    setMemberActionMsg("");
    try {
      await fetchAuthenticatedJson(
        `/businesses/${targetId}/members/${userId}/reject`,
        token,
        { method: "POST" }
      );
      setMembersState((prev) => ({
        businessId: targetId,
        members: (prev?.businessId === targetId ? prev.members : []).filter(
          (m) => m.user_id !== userId
        ),
        loading: false,
        error: "",
      }));
      setMemberActionMsg("Join request rejected.");
    } catch (err) {
      setMembersState((prev) => ({
        businessId: targetId,
        members: prev?.businessId === targetId ? prev.members : [],
        loading: false,
        error: err instanceof Error ? err.message : "Could not reject request.",
      }));
    } finally {
      setRemovingUserId(null);
    }
  }

  async function handleDeleteWorkspace(event: React.FormEvent) {
    event.preventDefault();
    if (selectedBusinessId === null || !selectedBusiness) return;
    if (deleteConfirmText.trim() !== selectedBusiness.business_name) {
      setDeleteWorkspaceError(
        `Type "${selectedBusiness.business_name}" exactly to confirm deletion.`
      );
      return;
    }
    setDeletingWorkspace(true);
    setDeleteWorkspaceError("");
    setDeleteWorkspaceSuccess("");
    try {
      const deletedName = selectedBusiness.business_name;
      await deleteBusiness(selectedBusinessId);
      setConfirmingDeleteWorkspace(false);
      setDeleteConfirmText("");
      setDeleteWorkspaceSuccess(
        `Workspace "${deletedName}" was permanently deleted.`
      );
    } catch (err) {
      setDeleteWorkspaceError(
        err instanceof Error ? err.message : "Could not delete workspace."
      );
    } finally {
      setDeletingWorkspace(false);
    }
  }

  async function handleChangePassword(event: React.FormEvent) {
    event.preventDefault();
    if (!token) return;
    setPasswordError("");
    setPasswordSuccess("");
    if (newPassword.length < 8) {
      setPasswordError("New password must be at least 8 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("New password and confirmation do not match.");
      return;
    }
    setChangingPassword(true);
    try {
      const res = await fetchAuthenticatedJson<{ message: string }>(
        "/auth/change-password",
        token,
        {
          method: "POST",
          body: JSON.stringify({
            current_password: currentPassword,
            new_password: newPassword,
            confirm_password: confirmPassword,
          }),
        }
      );
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordSuccess(res.message);
    } catch (err) {
      setPasswordError(
        err instanceof Error ? err.message : "Could not update password."
      );
    } finally {
      setChangingPassword(false);
    }
  }

  async function handleDeleteDataset(datasetId: number) {
    if (!token || selectedBusinessId === null) return;
    setDeletingDatasetId(datasetId);
    setDatasetActionError("");
    setDatasetActionSuccess("");
    try {
      await fetchAuthenticatedJson(
        `/businesses/${selectedBusinessId}/datasets/${datasetId}`,
        token,
        { method: "DELETE" }
      );
      setConfirmDeleteDatasetId(null);
      await refreshDatasets();
      setDatasetActionSuccess(`Dataset #${datasetId} deleted.`);
    } catch (err) {
      setDatasetActionError(
        err instanceof Error ? err.message : "Could not delete dataset."
      );
    } finally {
      setDeletingDatasetId(null);
    }
  }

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
      {/* Page Header + Active Context */}
      <header className="flex flex-col gap-xs">
        <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
          Workspace &amp; Account Administration
        </span>
        <div className="flex flex-wrap items-center justify-between gap-md">
          <div>
            <h1 className="font-headline text-headline-lg-mobile lg:text-headline-lg tracking-[-0.02em] leading-[1.08] text-on-surface">
              Settings
            </h1>
            <p className="mt-xs font-body text-body-md text-secondary-muted">
              Manage workspace details, team permissions, account security, and
              uploaded datasets.
            </p>
          </div>
          {selectedBusiness && (
            <div className="rounded-md border border-white/[0.08] bg-surface-deep/80 px-md py-xs text-body-sm shadow-[inset_0_1px_0_0_rgba(255,255,255,0.05)]">
              <span className="text-secondary-muted">Active workspace: </span>
              <span className="font-label text-on-surface">
                {selectedBusiness.business_name}
              </span>
              <span className="ml-xs font-eyebrow text-eyebrow uppercase text-chart-forecast">
                ({selectedBusiness.role})
              </span>
            </div>
          )}
        </div>

        {/* Underline Section Navigation */}
        <nav
          aria-label="Settings sections"
          className="mt-md flex flex-wrap gap-lg border-b border-white/[0.08]"
        >
          {SETTINGS_TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`-mb-px border-b-2 pb-sm pt-xs font-label text-label-md transition-colors duration-state-change cursor-pointer ${
                  active
                    ? "border-chart-forecast text-on-surface"
                    : "border-transparent text-secondary-muted hover:text-on-surface"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>
      </header>

      {/* SECTION 1: WORKSPACE */}
      {activeTab === "workspace" && (
        <div className="max-w-3xl space-y-6">
          {/* Card 1: Workspace Information */}
          <section className="dl-surface rounded-lg border border-white/[0.08] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.05)] p-6 flex flex-col gap-md">
            <div className="flex flex-wrap items-start justify-between gap-md">
              <div>
                <h2 className="font-sans text-lg font-semibold tracking-tight text-on-surface">
                  Workspace information
                </h2>
                <p className="mt-xs font-body text-body-sm text-secondary-muted">
                  Datasets, SKUs, and forecasts are strictly isolated per
                  workspace.
                </p>
              </div>
              {isOwner && !renaming && selectedBusinessId !== null && (
                <button
                  type="button"
                  onClick={() => {
                    setRenameValue(
                      verifiedBusiness?.business_name ??
                        selectedBusiness?.business_name ??
                        ""
                    );
                    setRenaming(true);
                    setConfirmingRename(false);
                    setRenameError("");
                    setRenameSuccess("");
                  }}
                  className="rounded-md border border-white/[0.1] bg-surface-deep px-md py-xs font-label text-label-sm text-on-surface hover:border-chart-forecast/50 transition-colors cursor-pointer shrink-0"
                >
                  Rename workspace
                </button>
              )}
            </div>

            {businessError && (
              <p role="alert" className="font-body text-body-sm text-error">
                {businessError}
              </p>
            )}
            {renameSuccess && (
              <p className="font-body text-body-sm text-chart-forecast">
                {renameSuccess}
              </p>
            )}

            {renaming && isOwner && (
              <form
                onSubmit={handleSaveRename}
                className="rounded-md border border-white/[0.08] bg-surface-deep/80 p-md flex flex-col gap-sm"
              >
                <label
                  htmlFor="rename-workspace-input"
                  className="font-eyebrow text-eyebrow uppercase text-secondary-muted"
                >
                  New workspace name
                </label>
                <input
                  id="rename-workspace-input"
                  type="text"
                  value={renameValue}
                  onChange={(e) => {
                    setRenameValue(e.target.value);
                    setConfirmingRename(false);
                  }}
                  disabled={savingRename}
                  className="rounded bg-surface-deep border border-white/[0.1] px-md py-sm font-body text-body-sm text-on-surface focus:border-chart-forecast focus:outline-none"
                />
                {renameError && (
                  <p role="alert" className="font-body text-body-sm text-error">
                    {renameError}
                  </p>
                )}
                {confirmingRename && (
                  <p className="font-body text-body-sm text-chart-forecast">
                    Confirm renaming this workspace to &ldquo;
                    {renameValue.trim()}&rdquo;?
                  </p>
                )}
                <div className="flex flex-wrap gap-sm">
                  <button
                    type="submit"
                    disabled={savingRename}
                    className="rounded bg-primary px-md py-xs font-label text-label-sm text-on-primary hover:bg-primary-hover disabled:opacity-60 cursor-pointer"
                  >
                    {savingRename
                      ? "Saving..."
                      : confirmingRename
                        ? "Confirm rename"
                        : "Save name"}
                  </button>
                  <button
                    type="button"
                    disabled={savingRename}
                    onClick={() => {
                      setRenaming(false);
                      setConfirmingRename(false);
                      setRenameError("");
                    }}
                    className="rounded border border-white/[0.1] px-md py-xs font-label text-label-sm text-secondary-muted hover:text-on-surface cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}

            <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-px bg-white/[0.08] border border-white/[0.08] rounded-md overflow-hidden text-body-sm">
              <div className="bg-surface-deep/85 p-md flex flex-col gap-xs">
                <dt className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
                  Business name
                </dt>
                <dd className="font-label text-label-md text-on-surface truncate">
                  {verifiedBusiness?.business_name ??
                    selectedBusiness?.business_name ??
                    "—"}
                </dd>
              </div>
              <div className="bg-surface-deep/85 p-md flex flex-col gap-xs">
                <dt className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
                  Workspace ID
                </dt>
                <dd className="font-metric text-metric-md tabular-nums text-chart-forecast">
                  #{verifiedBusiness?.business_id ?? selectedBusinessId ?? "—"}
                </dd>
              </div>
              <div className="bg-surface-deep/85 p-md flex flex-col gap-xs">
                <dt className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
                  Your role
                </dt>
                <dd className="font-eyebrow text-eyebrow uppercase text-chart-forecast">
                  {selectedBusiness?.role ?? "—"}
                </dd>
              </div>
              <div className="bg-surface-deep/85 p-md flex flex-col gap-xs">
                <dt className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
                  Created
                </dt>
                <dd className="font-metric text-metric-sm text-on-surface">
                  {formatDateTime(verifiedBusiness?.created_at)}
                </dd>
              </div>
              <div className="bg-surface-deep/85 p-md flex flex-col gap-xs">
                <dt className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
                  Team members
                </dt>
                <dd className="font-metric text-metric-md tabular-nums text-on-surface">
                  {verifiedBusiness?.member_count ?? "—"}
                </dd>
              </div>
              <div className="bg-surface-deep/85 p-md flex flex-col gap-xs">
                <dt className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
                  Uploaded datasets
                </dt>
                <dd className="font-metric text-metric-md tabular-nums text-on-surface">
                  {verifiedBusiness?.dataset_count ?? datasets.length}
                </dd>
              </div>
            </dl>

            {businesses.length > 1 && (
              <div className="pt-xs">
                <label
                  htmlFor="settings-business-select"
                  className="mb-xs block font-eyebrow text-eyebrow uppercase text-secondary-muted"
                >
                  Switch active workspace
                </label>
                <select
                  id="settings-business-select"
                  value={selectedBusinessId ?? ""}
                  onChange={(event) =>
                    setSelectedBusinessId(Number(event.target.value))
                  }
                  className="w-full rounded bg-surface-deep border border-white/[0.1] px-md py-sm font-body text-body-sm text-on-surface focus:border-chart-forecast focus:outline-none"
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
          </section>

          {/* Card 2: Create Additional Workspace */}
          <section className="dl-surface rounded-lg border border-white/[0.08] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.05)] p-6 flex flex-col gap-md">
            <div>
              <h2 className="font-sans text-lg font-semibold tracking-tight text-on-surface">
                Create additional workspace
              </h2>
              <p className="mt-xs font-body text-body-sm text-secondary-muted">
                Spin up a separate isolated workspace for another store,
                warehouse, or brand.
              </p>
            </div>
            <form onSubmit={handleCreateWorkspace} className="flex flex-col gap-sm">
              <div className="flex flex-col sm:flex-row gap-sm">
                <input
                  id="new-workspace-name"
                  type="text"
                  value={newWorkspaceName}
                  onChange={(e) => setNewWorkspaceName(e.target.value)}
                  placeholder="e.g. Regional Warehouse"
                  aria-label="New workspace name"
                  disabled={creatingWorkspace}
                  className="flex-1 rounded bg-surface-deep border border-white/[0.1] px-md py-sm font-body text-body-sm text-on-surface placeholder:text-secondary-muted focus:border-chart-forecast focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={creatingWorkspace}
                  className="rounded bg-primary px-md py-sm font-label text-label-md text-on-primary hover:bg-primary-hover disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {creatingWorkspace ? "Creating..." : "Create workspace"}
                </button>
              </div>
              {workspaceCreateErr && (
                <p role="alert" className="font-body text-body-sm text-error">
                  {workspaceCreateErr}
                </p>
              )}
              {workspaceCreateMsg && (
                <p className="font-body text-body-sm text-chart-forecast">
                  {workspaceCreateMsg}
                </p>
              )}
            </form>
          </section>

          {/* Card 3: Danger Zone */}
          <section className="rounded-lg border border-red-500/25 bg-red-500/[0.04] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)] p-6 flex flex-col gap-md">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-md">
              <div className="max-w-xl">
                <span className="font-eyebrow text-eyebrow uppercase text-error">
                  Danger Zone
                </span>
                <h2 className="mt-xs font-sans text-lg font-semibold tracking-tight text-on-surface">
                  Delete workspace
                </h2>
                <p className="mt-xs font-body text-body-sm text-secondary-muted">
                  Permanently deletes this workspace, its memberships, and all
                  uploaded datasets. This action cannot be undone.
                </p>
              </div>

              {isOwner && !confirmingDeleteWorkspace && (
                <button
                  type="button"
                  disabled={selectedBusinessId === null}
                  onClick={() => {
                    setConfirmingDeleteWorkspace(true);
                    setDeleteConfirmText("");
                    setDeleteWorkspaceError("");
                  }}
                  className="rounded border border-red-500/40 bg-red-500/10 px-md py-sm font-label text-label-md text-error hover:bg-red-500/20 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Delete workspace
                </button>
              )}
            </div>

            {deleteWorkspaceSuccess && (
              <p className="font-body text-body-sm text-chart-forecast">
                {deleteWorkspaceSuccess}
              </p>
            )}

            {!isOwner ? (
              <p className="rounded bg-surface-deep/70 px-md py-sm font-body text-body-sm text-secondary-muted">
                Only the workspace owner can delete this workspace.
              </p>
            ) : (
              confirmingDeleteWorkspace && (
                <form
                  onSubmit={handleDeleteWorkspace}
                  className="flex flex-col gap-sm rounded-md bg-surface-deep/80 border border-red-500/30 p-md"
                >
                  <label
                    htmlFor="delete-workspace-confirm"
                    className="font-body text-body-sm text-on-surface"
                  >
                    Type{" "}
                    <span className="font-label text-error">
                      {selectedBusiness?.business_name}
                    </span>{" "}
                    to permanently delete this workspace:
                  </label>
                  <input
                    id="delete-workspace-confirm"
                    type="text"
                    value={deleteConfirmText}
                    onChange={(e) => setDeleteConfirmText(e.target.value)}
                    placeholder={
                      selectedBusiness?.business_name ?? "Workspace name"
                    }
                    disabled={deletingWorkspace}
                    className="rounded bg-surface-deep border border-white/[0.1] px-md py-sm font-body text-body-sm text-on-surface focus:border-error focus:outline-none"
                  />
                  {deleteWorkspaceError && (
                    <p role="alert" className="font-body text-body-sm text-error">
                      {deleteWorkspaceError}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center gap-sm pt-xs">
                    <button
                      type="submit"
                      disabled={deletingWorkspace}
                      className="rounded bg-error px-md py-sm font-label text-label-md text-white hover:opacity-90 disabled:opacity-60 cursor-pointer"
                    >
                      {deletingWorkspace
                        ? "Deleting workspace..."
                        : "Permanently delete workspace"}
                    </button>
                    <button
                      type="button"
                      disabled={deletingWorkspace}
                      onClick={() => {
                        setConfirmingDeleteWorkspace(false);
                        setDeleteConfirmText("");
                        setDeleteWorkspaceError("");
                      }}
                      className="rounded border border-white/[0.1] px-md py-sm font-label text-label-md text-secondary-muted hover:text-on-surface cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )
            )}
          </section>
        </div>
      )}

      {/* SECTION 2: TEAM & PERMISSIONS */}
      {activeTab === "team" && (
        <div className="max-w-3xl space-y-6">
          <section className="dl-surface rounded-lg border border-white/[0.08] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.05)] p-6 flex flex-col gap-md">
          <div>
            <h2 className="font-sans text-lg font-semibold tracking-tight text-on-surface">
              Team &amp; Permissions
            </h2>
            <p className="mt-xs font-body text-body-sm text-secondary-muted">
              Owners can add existing registered users by email or remove
              non-owner members. Members can view datasets, products, forecasts,
              and insights.
            </p>
          </div>

          {!isOwner ? (
            <p className="rounded bg-surface-deep/70 p-md font-body text-body-sm text-secondary-muted">
              You have <span className="text-on-surface">Member</span> access
              to this workspace. Only workspace owners can view and manage the
              team roster.
            </p>
          ) : (
            <>
              <form onSubmit={handleAddMember} className="flex flex-wrap gap-sm">
                <input
                  type="email"
                  value={memberEmail}
                  onChange={(e) => setMemberEmail(e.target.value)}
                  placeholder="Registered user email"
                  aria-label="Member email"
                  disabled={addingMember}
                  className="flex-1 min-w-[220px] rounded bg-surface-deep border border-outline/25 px-md py-sm font-body text-body-sm text-on-surface placeholder:text-secondary-muted focus:border-chart-forecast focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={addingMember}
                  className="rounded bg-primary px-md py-sm font-label text-label-md text-on-primary hover:bg-primary-hover disabled:opacity-60 cursor-pointer"
                >
                  {addingMember ? "Adding..." : "Add member"}
                </button>
              </form>

              {membersError && (
                <p role="alert" className="font-body text-body-sm text-error">
                  {membersError}
                </p>
              )}
              {memberActionMsg && (
                <p className="font-body text-body-sm text-chart-forecast">
                  {memberActionMsg}
                </p>
              )}

              {membersLoading ? (
                <p className="font-body text-body-sm text-secondary-muted">
                  Loading members...
                </p>
              ) : (
                <>
                  {members.some((m) => m.status === "PENDING") && (
                    <div className="rounded-md border border-chart-forecast/30 bg-surface-deep/80 p-md flex flex-col gap-sm">
                      <span className="font-eyebrow text-eyebrow uppercase text-chart-forecast">
                        Pending requests (
                        {members.filter((m) => m.status === "PENDING").length})
                      </span>
                      <ul className="divide-y divide-white/[0.08] text-body-sm">
                        {members
                          .filter((m) => m.status === "PENDING")
                          .map((req) => (
                            <li
                              key={req.user_id}
                              className="flex flex-wrap items-center justify-between gap-sm py-sm"
                            >
                              <div className="min-w-0">
                                <p className="font-label text-label-md text-on-surface truncate">
                                  {req.email}
                                </p>
                                <p className="font-body text-body-sm text-secondary-muted">
                                  Requested {formatDateTime(req.created_at)}
                                </p>
                              </div>
                              <div className="flex items-center gap-xs">
                                <button
                                  type="button"
                                  disabled={removingUserId === req.user_id}
                                  onClick={() =>
                                    void handleApproveMember(req.user_id)
                                  }
                                  className="rounded bg-primary px-sm py-xs font-label text-label-sm text-on-primary hover:bg-primary-hover disabled:opacity-60 cursor-pointer"
                                >
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  disabled={removingUserId === req.user_id}
                                  onClick={() =>
                                    void handleRejectMember(req.user_id)
                                  }
                                  className="rounded border border-error/45 bg-error/10 px-sm py-xs font-label text-label-sm text-error hover:bg-error/20 disabled:opacity-60 cursor-pointer"
                                >
                                  Reject
                                </button>
                              </div>
                            </li>
                          ))}
                      </ul>
                    </div>
                  )}

                  {members.filter((m) => m.status !== "PENDING").length === 0 ? (
                    <p className="rounded bg-surface-deep/70 p-md font-body text-body-sm text-secondary-muted">
                      No approved team members found for this workspace.
                    </p>
                  ) : (
                    <ul className="divide-y divide-outline/15 text-body-sm">
                      {members
                        .filter((m) => m.status !== "PENDING")
                        .map((member) => (
                          <li
                            key={member.user_id}
                            className="flex flex-wrap items-center justify-between gap-sm py-sm"
                          >
                            <div className="min-w-0">
                              <p className="font-label text-label-md text-on-surface truncate">
                                {member.email}
                              </p>
                              <p className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
                                {member.role} · User #{member.user_id}
                              </p>
                            </div>

                            {member.role !== "owner" && (
                              <div className="flex items-center gap-xs">
                                {confirmRemoveId === member.user_id ? (
                                  <>
                                    <button
                                      type="button"
                                      disabled={
                                        removingUserId === member.user_id
                                      }
                                      onClick={() =>
                                        void handleRemoveMember(member.user_id)
                                      }
                                      className="rounded border border-error/50 bg-error/15 px-sm py-xs font-label text-label-sm text-error hover:bg-error/25 cursor-pointer"
                                    >
                                      {removingUserId === member.user_id
                                        ? "Removing..."
                                        : "Confirm remove"}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmRemoveId(null)}
                                      className="rounded px-sm py-xs font-label text-label-sm text-secondary-muted hover:text-on-surface cursor-pointer"
                                    >
                                      Cancel
                                    </button>
                                  </>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setConfirmRemoveId(member.user_id)
                                    }
                                    className="rounded border border-outline/25 px-sm py-xs font-label text-label-sm text-secondary-muted hover:border-error/45 hover:text-error cursor-pointer"
                                  >
                                    Remove
                                  </button>
                                )}
                              </div>
                            )}
                          </li>
                        ))}
                    </ul>
                  )}
                </>
              )}
            </>
          )}
        </section>
        </div>
      )}

      {/* SECTION 3: ACCOUNT */}
      {activeTab === "account" && (
        <div className="max-w-3xl space-y-6">
          <section className="dl-surface rounded-lg border border-white/[0.08] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.05)] p-6 flex flex-col gap-md">
            <div>
              <h2 className="font-sans text-lg font-semibold tracking-tight text-on-surface">
                Account profile
              </h2>
              <p className="mt-xs font-body text-body-sm text-secondary-muted">
                Personal credentials apply across all workspaces you own or
                belong to.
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
                <dd className="font-metric text-metric-sm tabular-nums text-on-surface">
                  {formatDateTime(user?.created_at)}
                </dd>
              </div>
            </dl>
            <p className="font-body text-body-sm text-secondary-muted">
              Email addresses are read-only and cannot be changed without
              verification.
            </p>
          </section>

          <section className="dl-surface rounded-lg border border-white/[0.08] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.05)] p-6 flex flex-col gap-md">
            <div>
              <h2 className="font-sans text-lg font-semibold tracking-tight text-on-surface">
                Change password
              </h2>
              <p className="mt-xs font-body text-body-sm text-secondary-muted">
                Verify your current password before setting a new password (8+
                characters).
              </p>
            </div>

            <form
              onSubmit={handleChangePassword}
              className="flex flex-col gap-sm"
            >
              <label className="flex flex-col gap-xs">
                <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
                  Current password
                </span>
                <input
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  required
                  disabled={changingPassword}
                  className="rounded bg-surface-deep border border-outline/25 px-md py-sm font-body text-body-sm text-on-surface focus:border-chart-forecast focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-xs">
                <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
                  New password
                </span>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                  minLength={8}
                  disabled={changingPassword}
                  className="rounded bg-surface-deep border border-outline/25 px-md py-sm font-body text-body-sm text-on-surface focus:border-chart-forecast focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-xs">
                <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
                  Confirm new password
                </span>
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                  minLength={8}
                  disabled={changingPassword}
                  className="rounded bg-surface-deep border border-outline/25 px-md py-sm font-body text-body-sm text-on-surface focus:border-chart-forecast focus:outline-none"
                />
              </label>

              {passwordError && (
                <p role="alert" className="font-body text-body-sm text-error">
                  {passwordError}
                </p>
              )}
              {passwordSuccess && (
                <p className="font-body text-body-sm text-chart-forecast">
                  {passwordSuccess}
                </p>
              )}

              <div className="pt-xs">
                <button
                  type="submit"
                  disabled={changingPassword}
                  className="rounded bg-primary px-md py-sm font-label text-label-md text-on-primary hover:bg-primary-hover disabled:opacity-60 cursor-pointer"
                >
                  {changingPassword ? "Updating password..." : "Update password"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {/* SECTION 4: DATA & STORAGE */}
      {activeTab === "data" && (
        <div className="max-w-3xl space-y-6">
          <section className="dl-surface rounded-lg border border-white/[0.08] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.05)] p-6 flex flex-col gap-md">
            <div className="flex flex-wrap items-center justify-between gap-sm">
              <div>
                <h2 className="font-sans text-lg font-semibold tracking-tight text-on-surface">
                  Workspace datasets
                </h2>
                <p className="mt-xs font-body text-body-sm text-secondary-muted">
                  Select which processed dataset powers analytics, or delete
                  obsolete datasets.
                </p>
              </div>
              <Link
                href="/datasets/upload"
                className="inline-flex items-center gap-xs rounded bg-primary px-md py-sm font-label text-label-md text-on-primary hover:bg-primary-hover"
              >
                <BrandIcon name="upload_file" className="h-[16px] w-[16px]" />
                <span>Upload dataset</span>
              </Link>
            </div>

            {processedDatasets.length > 0 && (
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
                  className="w-full rounded bg-surface-deep border border-outline/25 px-md py-sm font-metric text-metric-sm text-on-surface focus:border-chart-forecast focus:outline-none"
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
            )}

            {datasetActionError && (
              <p role="alert" className="font-body text-body-sm text-error">
                {datasetActionError}
              </p>
            )}
            {datasetActionSuccess && (
              <p className="font-body text-body-sm text-chart-forecast">
                {datasetActionSuccess}
              </p>
            )}

            {datasets.length === 0 ? (
              <p className="rounded bg-surface-deep/70 p-md font-body text-body-sm text-secondary-muted">
                No datasets uploaded yet for this workspace.
              </p>
            ) : (
              <ul className="divide-y divide-outline/15 text-body-sm">
                {datasets.map((dataset) => (
                  <li
                    key={dataset.dataset_id}
                    className="flex flex-wrap items-center justify-between gap-sm py-sm"
                  >
                    <div className="min-w-0">
                      <p className="font-label text-label-md text-on-surface truncate">
                        #{dataset.dataset_id} · {dataset.original_filename}
                      </p>
                      <p className="font-body text-body-sm text-secondary-muted">
                        {getFileFormat(dataset.original_filename)} ·{" "}
                        <span className="capitalize">{dataset.status}</span> ·{" "}
                        {dataset.row_count !== null &&
                        dataset.row_count !== undefined
                          ? `${dataset.row_count} rows`
                          : "Unprocessed"}{" "}
                        · Uploaded {formatDateTime(dataset.uploaded_at)}
                      </p>
                    </div>

                    {isOwner && (
                      <div className="flex items-center gap-xs">
                        {confirmDeleteDatasetId === dataset.dataset_id ? (
                          <>
                            <button
                              type="button"
                              disabled={
                                deletingDatasetId === dataset.dataset_id
                              }
                              onClick={() =>
                                void handleDeleteDataset(dataset.dataset_id)
                              }
                              className="rounded border border-error/50 bg-error/15 px-sm py-xs font-label text-label-sm text-error hover:bg-error/25 cursor-pointer"
                            >
                              {deletingDatasetId === dataset.dataset_id
                                ? "Deleting..."
                                : "Confirm delete"}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteDatasetId(null)}
                              className="rounded px-sm py-xs font-label text-label-sm text-secondary-muted hover:text-on-surface cursor-pointer"
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmDeleteDatasetId(dataset.dataset_id)
                            }
                            className="rounded border border-outline/25 px-sm py-xs font-label text-label-sm text-secondary-muted hover:border-error/45 hover:text-error cursor-pointer"
                          >
                            Delete
                          </button>
                        )}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="dl-surface rounded-lg border border-white/[0.08] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.05)] p-6 flex flex-col gap-md">
            <div>
              <h2 className="font-sans text-lg font-semibold tracking-tight text-on-surface">
                Upload limits
              </h2>
              <p className="mt-xs font-body text-body-sm text-secondary-muted">
                Server-enforced limits for dataset ingestion.
              </p>
            </div>

            <dl className="divide-y divide-outline/15 text-body-sm">
              <div className="flex flex-wrap items-center justify-between gap-sm py-sm">
                <dt className="text-secondary-muted">Supported formats</dt>
                <dd className="font-metric text-metric-sm text-chart-forecast">
                  {(verifiedBusiness?.allowed_extensions ?? [".csv", ".xlsx"])
                    .map((ext) => ext.replace(".", "").toUpperCase())
                    .join(", ")}
                </dd>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-sm py-sm">
                <dt className="text-secondary-muted">Max file size</dt>
                <dd className="font-metric text-metric-sm tabular-nums text-on-surface">
                  {formatBytesLimit(verifiedBusiness?.max_upload_size_bytes)}
                </dd>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-sm py-sm">
                <dt className="text-secondary-muted">Required columns</dt>
                <dd className="text-secondary-muted">
                  Date, Product/SKU, Quantity
                </dd>
              </div>
            </dl>
          </section>
        </div>
      )}
    </AppShell>
  );
}
