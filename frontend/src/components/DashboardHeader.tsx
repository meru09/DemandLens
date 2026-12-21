type DashboardHeaderProps = {
  datasetStart: string;
  datasetEnd: string;
};

function formatDate(value: string) {
  return new Date(`${value}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

export default function DashboardHeader({
  datasetStart,
  datasetEnd,
}: DashboardHeaderProps) {
  return (
    <header className="flex flex-col md:flex-row md:items-end justify-between gap-md pb-lg border-b border-outline/20">
      <div className="flex flex-col gap-xs">
        <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
          Retail intelligence
        </span>
        <h1 className="font-headline text-headline-lg-mobile lg:text-headline-lg tracking-[-0.02em] leading-[1.08] text-on-surface">
          Demand Overview
        </h1>
        <p className="font-body text-body-md text-secondary-muted">
          Historical dataset:{" "}
          <span className="font-metric text-metric-sm text-on-surface">
            {formatDate(datasetStart)} – {formatDate(datasetEnd)}
          </span>
        </p>
      </div>

      <span className="inline-flex items-center gap-xs px-sm py-xs rounded bg-primary-tint/30 text-chart-forecast border border-chart-forecast/30 whitespace-nowrap w-fit">
        <span className="font-label text-label-md">3-week forecast horizon</span>
      </span>
    </header>
  );
}
