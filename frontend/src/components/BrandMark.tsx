import type { SVGProps } from "react";

export function DemandLensLogo({
  size = 24,
  className = "",
}: {
  size?: number;
  className?: string;
}) {
  return (
    <span className={`inline-flex items-center gap-sm ${className}`}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect
          x="2"
          y="2"
          width="20"
          height="20"
          rx="4"
          stroke="#748D92"
          strokeWidth="1.5"
        />
        <path
          d="M5 15.5L9.5 11.5L13.5 13.5L19 7.5"
          stroke="#8FC0DA"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="19" cy="7.5" r="2" fill="#8FC0DA" />
      </svg>
      <span className="font-title text-title-lg tracking-tight text-on-surface">
        DemandLens
      </span>
    </span>
  );
}

export type IconName =
  | "dashboard"
  | "database"
  | "inventory_2"
  | "trending_up"
  | "insights"
  | "settings"
  | "logout"
  | "upload_file"
  | "business"
  | "dataset"
  | "shopping_bag"
  | "analytics"
  | "cloud_upload"
  | "article"
  | "auto_awesome"
  | "arrow_forward"
  | "query_stats"
  | "chevron_right"
  | "check_circle"
  | "info"
  | "menu"
  | "close"
  | "download"
  | "plus"
  | "trash";

export function BrandIcon({
  name,
  className = "h-[18px] w-[18px]",
  ...props
}: { name: IconName } & SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
      {...props}
    >
      {name === "dashboard" && (
        <>
          <rect x="3" y="3" width="7" height="9" rx="1" />
          <rect x="14" y="3" width="7" height="5" rx="1" />
          <rect x="14" y="12" width="7" height="9" rx="1" />
          <rect x="3" y="16" width="7" height="5" rx="1" />
        </>
      )}
      {name === "database" && (
        <>
          <ellipse cx="12" cy="5" rx="8" ry="3" />
          <path d="M4 5v14c0 1.66 3.58 3 8 3s8-1.34 8-3V5" />
          <path d="M4 12c0 1.66 3.58 3 8 3s8-1.34 8-3" />
        </>
      )}
      {name === "inventory_2" && (
        <>
          <rect x="3" y="4" width="18" height="4" rx="1" />
          <path d="M5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8" />
          <path d="M10 12h4" />
        </>
      )}
      {name === "trending_up" && (
        <>
          <path d="M3 17l6-6 4 4 8-8" />
          <path d="M16 7h5v5" />
        </>
      )}
      {name === "insights" && (
        <>
          <path d="M3 19h18" />
          <path d="M5 14l4-4 4 3 6-7" />
          <circle cx="19" cy="6" r="1.5" fill="currentColor" stroke="none" />
        </>
      )}
      {name === "settings" && (
        <>
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.77 1.02 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
        </>
      )}
      {name === "logout" && (
        <>
          <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
          <path d="M16 17l5-5-5-5" />
          <path d="M21 12H9" />
        </>
      )}
      {name === "upload_file" && (
        <>
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" />
          <path d="M14 2v6h6" />
          <path d="M12 18v-6" />
          <path d="M9 15l3-3 3 3" />
        </>
      )}
      {name === "business" && (
        <>
          <path d="M3 21h18" />
          <path d="M5 21V7l7-4v18" />
          <path d="M19 21V11l-7-4" />
          <path d="M9 9v.01M9 13v.01M9 17v.01M15 13v.01M15 17v.01" />
        </>
      )}
      {name === "dataset" && (
        <>
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <path d="M3 10h18M9 10v10" />
        </>
      )}
      {name === "shopping_bag" && (
        <>
          <path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z" />
          <path d="M3 6h18" />
          <path d="M16 10a4 4 0 0 1-8 0" />
        </>
      )}
      {name === "analytics" && (
        <>
          <path d="M3 3v18h18" />
          <path d="M8 16v-5" />
          <path d="M13 16V8" />
          <path d="M18 16v-8" />
        </>
      )}
      {name === "cloud_upload" && (
        <>
          <path d="M4 14.9A7 7 0 1 1 15.7 8h1.8a4.5 4.5 0 0 1 2.5 8.2" />
          <path d="M12 12v9" />
          <path d="m9 15 3-3 3 3" />
        </>
      )}
      {name === "article" && (
        <>
          <rect x="4" y="3" width="16" height="18" rx="2" />
          <path d="M8 8h8M8 12h8M8 16h5" />
        </>
      )}
      {name === "auto_awesome" && (
        <>
          <path d="m12 3 1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9Z" />
          <path d="M19 3v3M20.5 4.5h-3" />
        </>
      )}
      {name === "arrow_forward" && (
        <>
          <path d="M5 12h14" />
          <path d="m13 6 6 6-6 6" />
        </>
      )}
      {name === "query_stats" && (
        <>
          <path d="M3 16l5-5 4 4 6-6" />
          <circle cx="17.5" cy="17.5" r="3" />
          <path d="m20 20 1.5 1.5" />
        </>
      )}
      {name === "chevron_right" && <path d="m9 6 6 6-6 6" />}
      {name === "check_circle" && (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="m9 12 2 2 4-4" />
        </>
      )}
      {name === "info" && (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 16v-4" />
          <path d="M12 8h.01" />
        </>
      )}
      {name === "menu" && <path d="M4 6h16M4 12h16M4 18h16" />}
      {name === "close" && <path d="M18 6 6 18M6 6l12 12" />}
      {name === "download" && (
        <>
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <path d="m7 10 5 5 5-5" />
          <path d="M12 15V3" />
        </>
      )}
      {name === "plus" && <path d="M12 5v14M5 12h14" />}
      {name === "trash" && (
        <>
          <path d="M3 6h18" />
          <path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2" />
          <path d="M19 6v14a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V6" />
          <path d="M10 11v6M14 11v6" />
        </>
      )}
    </svg>
  );
}
