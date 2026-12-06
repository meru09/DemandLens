"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BrandIcon, DemandLensLogo, type IconName } from "@/components/BrandMark";
import BusinessSwitcher from "@/components/BusinessSwitcher";

type SidebarProps = {
  businessName?: string;
  businessRole?: string;
  userEmail?: string;
  onSignOut?: () => void;
};

const NAV_ITEMS: { href: string; label: string; icon: IconName }[] = [
  { href: "/dashboard", label: "Overview", icon: "dashboard" },
  { href: "/datasets", label: "Datasets", icon: "database" },
  { href: "/products", label: "Products", icon: "inventory_2" },
  { href: "/forecasts", label: "Forecasts", icon: "trending_up" },
  { href: "/insights", label: "Insights", icon: "insights" },
];

function getInitials(email?: string) {
  if (!email) return "DL";
  const localPart = email.split("@")[0] ?? "";
  const tokens = localPart.split(/[._-]+/).filter(Boolean);
  if (tokens.length >= 2) {
    return `${tokens[0][0]}${tokens[1][0]}`.toUpperCase();
  }
  return localPart.slice(0, 2).toUpperCase() || "DL";
}

export default function Sidebar({
  businessName,
  businessRole,
  userEmail,
  onSignOut,
}: SidebarProps) {
  const pathname = usePathname();
  const [isOpen, setIsOpen] = useState(false);

  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!isOpen) return;

    const menuButton = menuButtonRef.current;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButtonRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        setIsOpen(false);
        return;
      }

      if (event.key !== "Tab") return;

      const drawer = drawerRef.current;
      if (!drawer) return;

      const focusableElements = drawer.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'
      );
      const elements = Array.from(focusableElements);
      if (elements.length === 0) {
        event.preventDefault();
        return;
      }

      const firstElement = elements[0];
      const lastElement = elements[elements.length - 1];
      const activeElement = document.activeElement;

      if (
        !drawer.contains(activeElement) ||
        (event.shiftKey && activeElement === firstElement)
      ) {
        event.preventDefault();
        (event.shiftKey ? lastElement : firstElement).focus();
      } else if (!event.shiftKey && activeElement === lastElement) {
        event.preventDefault();
        firstElement.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
      menuButton?.focus();
    };
  }, [isOpen]);

  function isActiveRoute(href: string) {
    if (href === "/dashboard") {
      return pathname === "/dashboard";
    }
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  const settingsActive = isActiveRoute("/settings");
  const initials = getInitials(userEmail);

  const navigation = (
    <div className="flex h-full flex-col justify-between gap-lg">
      <div className="flex flex-col gap-xl">
        <div className="px-sm pt-xs">
          <Link
            href="/"
            onClick={() => setIsOpen(false)}
            className="inline-flex items-center rounded-sm whitespace-nowrap shrink-0"
          >
            <DemandLensLogo size={22} />
          </Link>
          <div className="mt-sm">
            <BusinessSwitcher
              compact
              onSelectComplete={() => setIsOpen(false)}
            />
          </div>
          {!businessName && null}
        </div>

        <nav aria-label="Workspace navigation" className="flex flex-col gap-xs">
          <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted px-sm pb-xs">
            Workspace
          </span>
          {NAV_ITEMS.map((item) => {
            const active = isActiveRoute(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                onClick={() => setIsOpen(false)}
                className={`flex items-center gap-sm px-sm py-sm rounded-md transition-colors duration-state-change ease-state-change whitespace-nowrap ${
                  active
                    ? "bg-primary-tint/35 text-on-surface"
                    : "text-secondary-muted hover:text-on-surface hover:bg-surface-elevated/55"
                }`}
              >
                <BrandIcon
                  name={item.icon}
                  className={`h-[18px] w-[18px] ${
                    active ? "text-chart-forecast" : ""
                  }`}
                />
                <span className="font-label text-label-md">{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="flex flex-col gap-xs pt-md border-t border-outline/15">
        <Link
          href="/settings"
          aria-current={settingsActive ? "page" : undefined}
          onClick={() => setIsOpen(false)}
          className={`flex items-center gap-sm px-sm py-sm rounded-md transition-colors duration-state-change ease-state-change whitespace-nowrap ${
            settingsActive
              ? "bg-primary-tint/35 text-on-surface"
              : "text-secondary-muted hover:text-on-surface hover:bg-surface-elevated/55"
          }`}
        >
          <BrandIcon
            name="settings"
            className={`h-[18px] w-[18px] ${
              settingsActive ? "text-chart-forecast" : ""
            }`}
          />
          <span className="font-label text-label-md">Settings</span>
        </Link>

        {userEmail && (
          <div className="px-sm py-sm flex items-center gap-sm">
            <div className="w-8 h-8 rounded bg-primary-tint/35 flex items-center justify-center shrink-0">
              <span className="font-label text-label-md text-chart-forecast">
                {initials}
              </span>
            </div>
            <div className="flex flex-col min-w-0">
              <span
                className="font-label text-label-md text-on-surface truncate"
                title={userEmail}
              >
                {userEmail}
              </span>
              <span className="font-body text-body-sm text-secondary-muted truncate capitalize">
                {businessRole ? `${businessRole} access` : "Workspace member"}
              </span>
            </div>
          </div>
        )}

        {onSignOut && (
          <button
            type="button"
            onClick={() => {
              setIsOpen(false);
              onSignOut();
            }}
            className="flex items-center gap-sm px-sm py-sm rounded-md text-secondary-muted hover:text-on-surface hover:bg-surface-elevated/55 transition-colors duration-state-change ease-state-change cursor-pointer text-left"
          >
            <BrandIcon name="logout" className="h-[18px] w-[18px]" />
            <span className="font-label text-label-md">Sign out</span>
          </button>
        )}
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:flex w-60 shrink-0 bg-surface-deep border-r border-outline/20 min-h-screen flex-col justify-between p-md">
        {navigation}
      </aside>

      <header className="fixed inset-x-0 top-0 z-30 flex h-16 items-center justify-between border-b border-outline/20 bg-surface-deep/95 backdrop-blur-md px-lg lg:hidden">
        <Link href="/dashboard" className="inline-flex items-center shrink-0">
          <DemandLensLogo size={22} />
        </Link>

        <button
          ref={menuButtonRef}
          type="button"
          aria-label="Open navigation menu"
          aria-expanded={isOpen}
          aria-controls="mobile-navigation"
          onClick={() => setIsOpen(true)}
          className="inline-flex items-center justify-center w-10 h-10 rounded border border-outline/20 text-secondary-muted hover:text-on-surface hover:bg-surface-elevated transition-colors duration-state-change ease-state-change"
        >
          <BrandIcon name="menu" className="h-[20px] w-[20px]" />
        </button>
      </header>

      {isOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            aria-label="Close navigation menu"
            onClick={() => setIsOpen(false)}
            tabIndex={-1}
            className="absolute inset-0 h-full w-full bg-surface-deep/80"
          />

          <aside
            ref={drawerRef}
            id="mobile-navigation"
            role="dialog"
            aria-modal="true"
            aria-label="Mobile navigation"
            className="absolute inset-y-0 left-0 flex w-64 max-w-[85vw] flex-col overflow-y-auto border-r border-outline/20 bg-surface-deep p-md"
          >
            <div className="mb-md flex justify-end">
              <button
                ref={closeButtonRef}
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setIsOpen(false)}
                className="rounded p-sm text-secondary-muted transition-colors duration-state-change ease-state-change hover:bg-surface-elevated hover:text-on-surface"
              >
                <BrandIcon name="close" className="h-[20px] w-[20px]" />
              </button>
            </div>

            <div className="flex-1">{navigation}</div>
          </aside>
        </div>
      )}
    </>
  );
}
