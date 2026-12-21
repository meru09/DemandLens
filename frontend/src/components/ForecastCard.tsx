import Link from "next/link";
import type { ForecastHorizonResponse } from "@/types/api";

type ForecastCardProps = {
  forecast: ForecastHorizonResponse;
  averageWeeklyUnits?: number | null;
  exploreHref?: string;
};

function formatDate(value: string) {
  return new Date(`${value}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function formatFullDate(value: string) {
  return new Date(`${value}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

function formatUnits(value: number) {
  return value.toLocaleString("en-US", {
    maximumFractionDigits: 1,
  });
}

function modelLabel(model: string) {
  if (model === "moving_average_3_recursive") {
    return "Recursive 3-week moving average";
  }
  return model;
}

export default function ForecastCard({
  forecast,
  averageWeeklyUnits = null,
  exploreHref,
}: ForecastCardProps) {
  const totalPredictedUnits = forecast.forecasts.reduce(
    (total, point) => total + point.predicted_units,
    0
  );

  const horizonCount = forecast.forecasts.length;
  const horizonTitle =
    horizonCount === 1
      ? "One-week outlook"
      : horizonCount === 2
        ? "Two-week outlook"
        : "Three-week outlook";

  return (
    <section
      aria-labelledby="forecast-summary-title"
      className="dl-surface rounded-lg p-lg flex flex-col gap-md"
    >
      <div className="flex items-center justify-between gap-sm">
        <div>
          <h2
            id="forecast-summary-title"
            className="font-label text-label-lg text-on-surface-elevated"
          >
            {horizonTitle}
          </h2>
          <p className="font-metric text-metric-sm text-secondary-muted">
            SKU {forecast.stock_code}
          </p>
        </div>
        {exploreHref && (
          <Link
            href={exploreHref}
            className="font-label text-label-md text-chart-forecast hover:underline shrink-0"
          >
            Explore
          </Link>
        )}
      </div>

      <div className="bg-surface-deep/70 rounded border border-outline/15 px-md py-sm flex flex-col gap-xs">
        <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
          Total ({horizonCount}w)
        </span>
        <span className="font-metric text-metric-lg text-chart-forecast tabular-nums">
          {formatUnits(totalPredictedUnits)} units
        </span>
      </div>

      <ol className="flex flex-col divide-y divide-outline/15">
        {forecast.forecasts.map((point, index) => {
          const vsAvgPct =
            averageWeeklyUnits && averageWeeklyUnits > 0
              ? ((point.predicted_units - averageWeeklyUnits) /
                  averageWeeklyUnits) *
                100
              : null;

          return (
            <li
              key={point.forecast_date}
              className="py-sm flex items-center justify-between gap-md"
            >
              <div>
                <span className="font-body text-body-sm text-on-surface block">
                  Week +{index + 1} ({formatDate(point.forecast_date)})
                </span>
                {averageWeeklyUnits !== null && averageWeeklyUnits > 0 && (
                  <span className="font-body text-body-sm text-secondary-muted">
                    vs. avg ({formatUnits(averageWeeklyUnits)})
                  </span>
                )}
              </div>
              <div className="text-right">
                <span className="font-metric text-metric-sm text-chart-forecast tabular-nums block">
                  {formatUnits(point.predicted_units)} units
                </span>
                {vsAvgPct !== null && (
                  <span
                    className={`font-metric text-metric-sm tabular-nums ${
                      vsAvgPct >= 0 ? "text-chart-forecast" : "text-warning"
                    }`}
                  >
                    {vsAvgPct >= 0 ? "+" : ""}
                    {vsAvgPct.toFixed(1)}%
                  </span>
                )}
              </div>
            </li>
          );
        })}
      </ol>

      <dl className="pt-sm border-t border-outline/15 flex flex-col gap-xs font-body text-body-sm">
        <div className="flex items-center justify-between gap-sm">
          <dt className="text-secondary-muted">Origin</dt>
          <dd className="font-metric text-metric-sm text-on-surface tabular-nums">
            {formatFullDate(forecast.forecast_origin)}
          </dd>
        </div>
        <div className="flex items-center justify-between gap-sm">
          <dt className="text-secondary-muted">Model</dt>
          <dd className="text-secondary-muted text-right">
            {modelLabel(forecast.model)}
          </dd>
        </div>
      </dl>
    </section>
  );
}
