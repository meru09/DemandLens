import type {
  ForecastHorizonMetric,
  ProductForecastEvaluationResponse,
  ProductHistoryResponse,
} from "@/types/api";

type InsightCardsProps = {
  history: ProductHistoryResponse;
  evaluation: ProductForecastEvaluationResponse | null;
  evaluationError: string;
};

function formatNumber(value: number, digits = 1) {
  return value.toLocaleString("en-US", {
    minimumFractionDigits: digits === 2 ? 2 : 0,
    maximumFractionDigits: digits,
  });
}

function getTrend(history: ProductHistoryResponse) {
  const recent = history.history.slice(-12);
  const previous = history.history.slice(-24, -12);

  if (recent.length < 12 || previous.length < 12) {
    return null;
  }

  const recentUnits = recent.reduce((total, week) => total + week.UnitsSold, 0);
  const previousUnits = previous.reduce(
    (total, week) => total + week.UnitsSold,
    0
  );

  if (previousUnits === 0) {
    return {
      recentUnits,
      previousUnits,
      percentage: null,
    };
  }

  return {
    recentUnits,
    previousUnits,
    percentage: ((recentUnits - previousUnits) / previousUnits) * 100,
  };
}

function getThreeWeekMetric(
  evaluation: ProductForecastEvaluationResponse | null
): ForecastHorizonMetric | null {
  return (
    evaluation?.metrics.find((metric) => metric.horizon_weeks === 3) ?? null
  );
}

export default function InsightCards({
  history,
  evaluation,
  evaluationError,
}: InsightCardsProps) {
  const trend = getTrend(history);
  const metric = getThreeWeekMetric(evaluation);
  const modelWon =
    metric?.moving_average_mae !== null &&
    metric?.moving_average_mae !== undefined &&
    metric.naive_mae !== null &&
    metric.naive_mae !== undefined &&
    metric.moving_average_mae <= metric.naive_mae;

  return (
    <div className="grid gap-lg lg:grid-cols-2">
      <article className="dl-surface rounded-lg p-lg flex flex-col justify-between gap-md">
        <div className="flex items-start justify-between gap-md">
          <div className="flex flex-col gap-xs">
            <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
              Forecast evaluation
            </span>
            <h3 className="font-label text-label-lg text-on-surface-elevated">
              Holdout accuracy (3-week lead)
            </h3>
          </div>
          {metric && metric.evaluation_origins > 0 && (
            <span className="shrink-0 font-metric text-metric-sm tabular-nums text-chart-forecast">
              {metric.evaluation_origins} origins
            </span>
          )}
        </div>

        {metric?.moving_average_mae !== null &&
        metric?.moving_average_mae !== undefined &&
        metric.moving_average_rmse !== null ? (
          <>
            <div className="grid grid-cols-2 divide-x divide-outline/20 bg-surface-deep/70 rounded">
              <div className="px-md py-sm flex flex-col gap-xs">
                <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
                  Model MAE
                </span>
                <span className="font-metric text-metric-md text-chart-forecast tabular-nums">
                  {formatNumber(metric.moving_average_mae, 2)}{" "}
                  <span className="text-body-sm text-secondary-muted">
                    / Naive{" "}
                    {metric.naive_mae !== null
                      ? formatNumber(metric.naive_mae, 2)
                      : "—"}
                  </span>
                </span>
              </div>
              <div className="px-md py-sm flex flex-col gap-xs">
                <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
                  Model RMSE
                </span>
                <span className="font-metric text-metric-md text-chart-forecast tabular-nums">
                  {formatNumber(metric.moving_average_rmse, 2)}{" "}
                  <span className="text-body-sm text-secondary-muted">
                    / Naive{" "}
                    {metric.naive_rmse !== null
                      ? formatNumber(metric.naive_rmse, 2)
                      : "—"}
                  </span>
                </span>
              </div>
            </div>
            <p className="font-body text-body-sm text-secondary-muted tabular-nums">
              {modelWon
                ? "Recursive 3-week moving average outperforms the naive persistence baseline on MAE."
                : "Naive persistence baseline has lower MAE over this holdout window."}
            </p>
          </>
        ) : evaluationError ? (
          <p className="rounded bg-surface-deep/70 p-md font-body text-body-sm text-secondary-muted">
            Backtest metrics unavailable: {evaluationError}
          </p>
        ) : (
          <p className="rounded bg-surface-deep/70 p-md font-body text-body-sm text-secondary-muted">
            Three-week accuracy is unavailable because this product does not have enough held-out history for a rolling backtest.
          </p>
        )}
      </article>

      <article className="dl-surface rounded-lg p-lg flex flex-col justify-between gap-md">
        <div className="flex flex-col gap-xs">
          <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
            Demand trend
          </span>
          <h3 className="font-label text-label-lg text-on-surface-elevated">
            Latest 12 weeks vs. prior 12
          </h3>
        </div>

        {trend ? (
          <>
            <p
              className={`font-metric text-metric-lg tabular-nums ${
                trend.percentage !== null && trend.percentage >= 0
                  ? "text-chart-forecast"
                  : "text-warning"
              }`}
            >
              {trend.percentage === null
                ? "—"
                : `${trend.percentage >= 0 ? "+" : ""}${trend.percentage.toFixed(1)}%`}
            </p>
            <p className="font-body text-body-sm text-secondary-muted tabular-nums">
              <span className="font-metric text-on-surface">
                {formatNumber(trend.recentUnits, 0)}
              </span>{" "}
              units recently, compared with{" "}
              <span className="font-metric text-on-surface">
                {formatNumber(trend.previousUnits, 0)}
              </span>{" "}
              units in the prior 12 weeks.
            </p>
          </>
        ) : (
          <p className="rounded bg-surface-deep/70 p-md font-body text-body-sm text-secondary-muted">
            At least 24 observed weeks are needed to compare two 12-week periods.
          </p>
        )}
      </article>
    </div>
  );
}
