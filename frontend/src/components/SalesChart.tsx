"use client";

import { useId, useState } from "react";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Label,
  Line,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import type {
  BacktestComparisonPoint,
  ForecastHorizonResponse,
  WeeklySale,
} from "@/types/api";

const HISTORY_WINDOWS = [
  { weeks: 4, label: "4W" },
  { weeks: 12, label: "12W" },
  { weeks: 26, label: "26W" },
  { weeks: 52, label: "1Y" },
];

function formatDate(dateString: string) {
  const [year, month, day] = dateString.split("-").map(Number);

  return new Date(
    Date.UTC(year, month - 1, day)
  ).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function formatFullDate(dateString: string) {
  const [year, month, day] = dateString.split("-").map(Number);

  return new Date(
    Date.UTC(year, month - 1, day)
  ).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

type ChartTooltipPayloadItem = {
  dataKey?: string;
  value?: number;
};

function CustomChartTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: ChartTooltipPayloadItem[];
  label?: string;
}) {
  if (!active || !payload || payload.length === 0 || !label) {
    return null;
  }

  const actualItem = payload.find((p) => p.dataKey === "actual");
  const backtestItem = payload.find((p) => p.dataKey === "backtest");
  const forecastItem = payload.find((p) => p.dataKey === "predicted");
  const naiveItem = payload.find((p) => p.dataKey === "naive");

  const hasBacktestDiff =
    actualItem?.value !== undefined && backtestItem?.value !== undefined;
  const backtestDelta = hasBacktestDiff
    ? Number(backtestItem!.value) - Number(actualItem!.value)
    : null;

  return (
    <div className="rounded-md border border-outline/30 bg-surface-deep/95 px-md py-sm shadow-lg backdrop-blur-sm">
      <p className="font-eyebrow text-[10px] uppercase text-secondary-muted mb-xs">
        Week ending {formatFullDate(label)}
      </p>
      <div className="flex flex-col gap-1">
        {actualItem?.value !== undefined && (
          <div className="flex items-center justify-between gap-lg font-metric text-metric-sm">
            <span className="text-on-surface flex items-center gap-1.5">
              <span className="w-2.5 h-0.5 bg-chart-historical inline-block" />
              Actual
            </span>
            <span className="tabular-nums text-on-surface-elevated font-medium">
              {Number(actualItem.value).toLocaleString("en-US", {
                maximumFractionDigits: 1,
              })}{" "}
              units
            </span>
          </div>
        )}
        {backtestItem?.value !== undefined && (
          <div className="flex items-center justify-between gap-lg font-metric text-metric-sm">
            <span className="text-warning flex items-center gap-1.5">
              <span className="w-2.5 h-0.5 border-t border-dashed border-warning inline-block" />
              Backtest forecast
            </span>
            <span className="tabular-nums text-warning font-medium">
              {Number(backtestItem.value).toLocaleString("en-US", {
                maximumFractionDigits: 1,
              })}{" "}
              units
            </span>
          </div>
        )}
        {backtestDelta !== null && (
          <div className="flex items-center justify-between gap-lg font-metric text-metric-sm border-t border-outline/15 pt-1 mt-0.5">
            <span className="text-secondary-muted">Variance</span>
            <span className="tabular-nums text-on-surface">
              {backtestDelta >= 0 ? "+" : ""}
              {backtestDelta.toFixed(1)} units
            </span>
          </div>
        )}
        {forecastItem?.value !== undefined && (
          <div className="flex items-center justify-between gap-lg font-metric text-metric-sm">
            <span className="text-chart-forecast flex items-center gap-1.5">
              <span className="w-2.5 h-0.5 bg-chart-forecast inline-block" />
              Forecast
            </span>
            <span className="tabular-nums text-chart-forecast font-medium">
              {Number(forecastItem.value).toLocaleString("en-US", {
                maximumFractionDigits: 1,
              })}{" "}
              units
            </span>
          </div>
        )}
        {naiveItem?.value !== undefined && actualItem?.value === undefined && (
          <div className="flex items-center justify-between gap-lg font-metric text-metric-sm">
            <span className="text-secondary-muted flex items-center gap-1.5">
              <span className="w-2.5 h-0.5 border-t border-dotted border-chart-baseline inline-block" />
              Naive
            </span>
            <span className="tabular-nums text-secondary-muted">
              {Number(naiveItem.value).toLocaleString("en-US", {
                maximumFractionDigits: 1,
              })}{" "}
              units
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

type SalesChartProps = {
  data: WeeklySale[];
  forecast: ForecastHorizonResponse | null;
  comparisons?: BacktestComparisonPoint[];
  title?: string;
  subtitle?: string;
};

export default function SalesChart({
  data,
  forecast,
  comparisons = [],
  title = "Historical vs. Forecasted Demand",
  subtitle,
}: SalesChartProps) {
  const [historyWindow, setHistoryWindow] = useState(12);
  const [showBacktest, setShowBacktest] = useState(true);
  const gradientId = useId();
  const history = data.slice(-historyWindow);
  const points = forecast?.forecasts ?? [];
  const lastHistory = history.at(-1);
  const forecastMatchesHistory =
    lastHistory?.InvoiceDate === forecast?.forecast_origin;

  const naiveValue = lastHistory?.UnitsSold;
  const backtestMap = new Map(
    comparisons.map((point) => [point.week_date, point.predicted_units])
  );
  const hasBacktestPoints =
    comparisons.length > 0 &&
    history.some((week) => backtestMap.has(week.InvoiceDate));

  const chartData = [
    ...history.map((week, index) => ({
      date: week.InvoiceDate,
      actual: week.UnitsSold,
      backtest:
        showBacktest && backtestMap.has(week.InvoiceDate)
          ? backtestMap.get(week.InvoiceDate)
          : undefined,
      predicted:
        index === history.length - 1 && forecastMatchesHistory
          ? week.UnitsSold
          : undefined,
      naive:
        index === history.length - 1 && forecastMatchesHistory
          ? week.UnitsSold
          : undefined,
    })),
    ...(forecastMatchesHistory
      ? points.map((point) => ({
          date: point.forecast_date,
          actual: undefined,
          backtest: undefined,
          predicted: point.predicted_units,
          naive: naiveValue,
        }))
      : []),
  ];

  const horizonLabel =
    subtitle ??
    (points.length > 0
      ? `Observed weekly volume with ${points.length}-week horizon and naive baseline.`
      : "Observed weekly sales history");

  const firstForecastDate =
    forecastMatchesHistory && points.length > 0
      ? points[0].forecast_date
      : undefined;
  const lastForecastDate =
    forecastMatchesHistory && points.length > 0
      ? points[points.length - 1].forecast_date
      : undefined;

  return (
    <section
      aria-labelledby="demand-chart-title"
      className="dl-surface rounded-lg p-lg lg:p-xl flex flex-col justify-between gap-lg min-w-0"
    >
      {/* Chart Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-md">
        <div>
          <h2
            id="demand-chart-title"
            className="font-sans text-xl font-semibold tracking-tight text-on-surface-elevated"
          >
            {title}
          </h2>
          <p className="mt-xs font-body text-body-sm text-secondary-muted">
            {horizonLabel}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-md">
          <div className="flex flex-wrap items-center gap-md">
            <span className="inline-flex items-center gap-xs font-body text-body-sm text-on-surface">
              <span className="w-3 h-0.5 bg-chart-historical inline-block" />
              Historical
            </span>
            {hasBacktestPoints && showBacktest && (
              <span className="inline-flex items-center gap-xs font-body text-body-sm text-warning">
                <span className="w-3 h-0.5 border-t-2 border-dashed border-warning inline-block" />
                Backtest
              </span>
            )}
            <span className="inline-flex items-center gap-xs font-body text-body-sm text-chart-forecast">
              <span className="w-3 h-0.5 border-t-2 border-dashed border-chart-forecast inline-block" />
              Forecast
            </span>
            <span className="inline-flex items-center gap-xs font-body text-body-sm text-secondary-muted">
              <span className="w-3 h-0.5 border-t border-dotted border-chart-baseline inline-block" />
              Naive
            </span>
          </div>

          {comparisons.length > 0 && (
            <button
              type="button"
              aria-pressed={showBacktest}
              onClick={() => setShowBacktest((prev) => !prev)}
              className={`rounded border px-sm py-xs font-label text-label-md transition-colors duration-state-change whitespace-nowrap shrink-0 cursor-pointer ${
                showBacktest
                  ? "border-warning/45 bg-warning/10 text-warning"
                  : "border-outline/25 bg-surface-deep text-secondary-muted hover:text-on-surface"
              }`}
            >
              {showBacktest ? "Backtest: On" : "Backtest: Off"}
            </button>
          )}

          <div
            aria-label="Historical chart window"
            className="inline-flex w-fit rounded bg-surface-deep border border-outline/20 p-xs gap-xs"
          >
            {HISTORY_WINDOWS.map((option) => (
              <button
                key={option.weeks}
                type="button"
                aria-pressed={historyWindow === option.weeks}
                onClick={() => setHistoryWindow(option.weeks)}
                className={`rounded-sm px-sm py-xs font-metric text-metric-sm transition-colors duration-state-change ease-state-change cursor-pointer ${
                  historyWindow === option.weeks
                    ? "bg-primary text-on-primary"
                    : "text-secondary-muted hover:text-on-surface"
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Tonal Chart Canvas (no redundant double border) */}
      <div className="bg-surface-deep/70 rounded-md p-md">
        <div className="h-64 min-w-0 w-full sm:h-72">
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <ComposedChart
              data={chartData}
              margin={{ top: 20, right: 24, left: -10, bottom: 4 }}
            >
              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#4A7D97" stopOpacity={0.26} />
                  <stop offset="95%" stopColor="#4A7D97" stopOpacity={0.02} />
                </linearGradient>
              </defs>

              <CartesianGrid
                stroke="#748D92"
                strokeOpacity={0.14}
                vertical={false}
              />

              {lastHistory && lastForecastDate && (
                <ReferenceArea
                  x1={lastHistory.InvoiceDate}
                  x2={lastForecastDate}
                  fill="#2F647D"
                  fillOpacity={0.14}
                >
                  <Label
                    value="FORECAST"
                    position="insideTopRight"
                    fill="#8FC0DA"
                    fontSize={9}
                    fontWeight={600}
                    offset={8}
                  />
                </ReferenceArea>
              )}

              <XAxis
                dataKey="date"
                stroke="#9EB7BC"
                tick={{
                  fontSize: 11,
                  fontFamily: "var(--font-metric)",
                  fill: "#9EB7BC",
                }}
                minTickGap={28}
                tickFormatter={formatDate}
                tickLine={false}
                axisLine={{ stroke: "#748D92", strokeOpacity: 0.25 }}
              />
              <YAxis
                stroke="#9EB7BC"
                tick={{
                  fontSize: 11,
                  fontFamily: "var(--font-metric)",
                  fill: "#9EB7BC",
                }}
                tickLine={false}
                axisLine={false}
                allowDecimals={false}
                width={52}
                tickFormatter={(value: number) =>
                  value >= 1000
                    ? `${(value / 1000).toFixed(1)}k`
                    : String(value)
                }
              />
              <Tooltip content={<CustomChartTooltip />} />

              {lastHistory && firstForecastDate && (
                <ReferenceLine
                  x={lastHistory.InvoiceDate}
                  stroke="#748D92"
                  strokeOpacity={0.6}
                  strokeDasharray="4 4"
                />
              )}

              <Line
                type="monotone"
                dataKey="naive"
                name="naive"
                stroke="#748D92"
                strokeWidth={1.5}
                strokeDasharray="2 4"
                dot={false}
                activeDot={false}
              />

              <Area
                type="monotone"
                dataKey="actual"
                name="actual"
                stroke="#4A7D97"
                strokeWidth={2.5}
                fillOpacity={1}
                fill={`url(#${gradientId})`}
                dot={false}
                activeDot={{
                  r: 4,
                  fill: "#4A7D97",
                  stroke: "#141D23",
                  strokeWidth: 2,
                }}
              />

              {showBacktest && (
                <Line
                  type="monotone"
                  dataKey="backtest"
                  name="backtest"
                  stroke="#E2B96F"
                  strokeWidth={2}
                  strokeDasharray="4 3"
                  dot={{
                    r: 3,
                    fill: "#E2B96F",
                    stroke: "#141D23",
                    strokeWidth: 1.5,
                  }}
                  activeDot={{
                    r: 4,
                    fill: "#E2B96F",
                    stroke: "#141D23",
                    strokeWidth: 2,
                  }}
                />
              )}

              <Line
                type="monotone"
                dataKey="predicted"
                name="predicted"
                stroke="#8FC0DA"
                strokeWidth={2.5}
                strokeDasharray="6 4"
                dot={{
                  r: 4,
                  fill: "#8FC0DA",
                  stroke: "#141D23",
                  strokeWidth: 2,
                }}
                activeDot={{
                  r: 5,
                  fill: "#8FC0DA",
                  stroke: "#141D23",
                  strokeWidth: 2,
                }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>
    </section>
  );
}
