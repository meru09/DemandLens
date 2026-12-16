"use client";

import { useEffect, useRef, useState } from "react";
import { BrandIcon } from "@/components/BrandMark";
import { useWorkspace } from "@/lib/workspace-context";

export default function BusinessSwitcher({
  compact = false,
  onSelectComplete,
}: {
  compact?: boolean;
  onSelectComplete?: () => void;
}) {
  const {
    businesses,
    selectedBusinessId,
    selectedBusiness,
    setSelectedBusinessId,
    createBusiness,
  } = useWorkspace();

  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [createError, setCreateError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    function handleClickOutside(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);


  if (businesses.length === 0) {
    return null;
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Switch business workspace"
        onClick={() => {
          setOpen((prev) => !prev);
        }}
        className={`flex items-center justify-between gap-xs rounded border border-outline/25 bg-surface-elevated/85 px-sm py-xs font-label text-label-md text-on-surface hover:border-chart-forecast/45 hover:bg-surface-elevated transition-colors duration-state-change ease-state-change whitespace-nowrap cursor-pointer ${
          compact ? "w-full" : "shrink-0"
        }`}
      >
        <span className="flex items-center gap-xs min-w-0">
          <BrandIcon
            name="business"
            className="h-[15px] w-[15px] text-chart-forecast"
          />
          <span className="truncate max-w-[165px]">
            {selectedBusiness?.business_name ?? "Select business"}
          </span>
        </span>
        <BrandIcon
          name="chevron_right"
          className={`h-[14px] w-[14px] text-secondary-muted transition-transform duration-state-change ${
            open ? "rotate-90" : ""
          }`}
        />
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Business workspaces"
          className={`z-40 mt-xs rounded-md border border-outline/30 bg-surface-deep p-sm shadow-xl ${
            compact
              ? "w-full"
              : "absolute right-0 w-72 max-w-[calc(100vw-2rem)]"
          }`}
        >
          <div className="px-sm py-xs flex items-center justify-between gap-sm border-b border-outline/15 mb-xs">
            <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
              Business workspaces ({businesses.length})
            </span>
          </div>

          <ul className="max-h-56 overflow-y-auto space-y-xs">
            {businesses.map((business) => {
              const isActive = business.business_id === selectedBusinessId;
              return (
                <li key={business.business_id}>
                  <button
                    type="button"
                    role="menuitemradio"
                    aria-checked={isActive}
                    onClick={() => {
                      setSelectedBusinessId(business.business_id);
                      setOpen(false);
                      onSelectComplete?.();
                    }}
                    className={`w-full flex items-center justify-between gap-sm rounded px-sm py-sm text-left transition-colors duration-state-change cursor-pointer ${
                      isActive
                        ? "bg-primary-tint/35 text-on-surface"
                        : "text-secondary-muted hover:bg-surface-elevated hover:text-on-surface"
                    }`}
                  >
                    <div className="min-w-0">
                      <span className="block font-label text-label-md text-on-surface truncate">
                        {business.business_name}
                      </span>
                      <span className="block font-body text-body-sm text-secondary-muted capitalize">
                        {business.role} · Workspace #{business.business_id}
                      </span>
                    </div>
                    {isActive && (
                      <BrandIcon
                        name="check_circle"
                        className="h-[16px] w-[16px] text-chart-forecast"
                      />
                    )}
                  </button>
                </li>
              );
            })}
          </ul>

          <div className="mt-xs border-t border-outline/15 pt-xs">
            {!creating ? (
              <button
                type="button"
                onClick={() => {
                  setCreating(true);
                  setCreateError("");
                }}
                className="w-full flex items-center gap-xs rounded px-sm py-sm font-label text-label-md text-chart-forecast hover:bg-surface-elevated transition-colors duration-state-change cursor-pointer"
              >
                <span>+ Create workspace</span>
              </button>
            ) : (
              <form
                onSubmit={async (event) => {
                  event.preventDefault();
                  const trimmed = newName.trim();
                  if (trimmed.length < 2) {
                    setCreateError("Enter at least 2 characters.");
                    return;
                  }
                  setSubmitting(true);
                  setCreateError("");
                  try {
                    await createBusiness(trimmed);
                    setNewName("");
                    setCreating(false);
                    setOpen(false);
                    onSelectComplete?.();
                  } catch (err) {
                    setCreateError(
                      err instanceof Error
                        ? err.message
                        : "Could not create workspace."
                    );
                  } finally {
                    setSubmitting(false);
                  }
                }}
                className="space-y-xs p-xs"
              >
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="New workspace name"
                  aria-label="New workspace name"
                  disabled={submitting}
                  className="w-full rounded bg-surface-elevated border border-outline/30 px-sm py-xs font-body text-body-sm text-on-surface placeholder:text-secondary-muted focus:border-chart-forecast focus:outline-none"
                />
                {createError && (
                  <p role="alert" className="font-body text-body-sm text-error">
                    {createError}
                  </p>
                )}
                <div className="flex items-center justify-end gap-xs">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => {
                      setCreating(false);
                      setCreateError("");
                    }}
                    className="rounded px-sm py-xs font-label text-label-sm text-secondary-muted hover:text-on-surface cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="rounded bg-primary px-sm py-xs font-label text-label-sm text-on-primary hover:bg-primary-hover disabled:opacity-60 cursor-pointer"
                  >
                    {submitting ? "Creating..." : "Create"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
