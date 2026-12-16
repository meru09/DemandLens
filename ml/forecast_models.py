"""
DemandLens Forecasting Engine.

Provides multi-model weekly product demand forecasting, leakage-free
rolling-origin backtesting, automatic model selection, empirical
prediction intervals, and business-oriented demand explanations.
"""

from __future__ import annotations

import math
from typing import Any

import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestRegressor


MODEL_LABELS: dict[str, str] = {
    "naive": "Naive (Last Week)",
    "moving_average_3": "3-Week Moving Average",
    "exponential_smoothing": "Exponential Smoothing",
    "seasonal_naive": "Seasonal Naive (52-Week)",
    "random_forest": "Random Forest (ML)",
}


def prepare_weekly_series(product_sales: pd.DataFrame) -> pd.DataFrame:
    """Sort and aggregate a single product's weekly sales chronologically."""
    if product_sales.empty:
        raise ValueError("Cannot forecast an empty sales history.")

    df = product_sales[["InvoiceDate", "UnitsSold"]].copy()
    df["InvoiceDate"] = pd.to_datetime(df["InvoiceDate"])
    df["UnitsSold"] = pd.to_numeric(df["UnitsSold"], errors="coerce").fillna(0.0)
    df["UnitsSold"] = df["UnitsSold"].clip(lower=0.0)

    df = (
        df.groupby("InvoiceDate", as_index=False)["UnitsSold"]
        .sum()
        .sort_values("InvoiceDate")
        .reset_index(drop=True)
    )
    return df


def assess_data_sufficiency(
    sales: pd.DataFrame,
    dataset_end_date: pd.Timestamp | None = None,
) -> dict[str, Any]:
    """Evaluate historical data length, sparsity, dormancy, and reliability warnings."""
    total_weeks = int(len(sales))
    non_zero_weeks = int((sales["UnitsSold"] > 0).sum())
    zero_share = (
        float((sales["UnitsSold"] == 0).mean()) if total_weeks > 0 else 1.0
    )

    warnings: list[str] = []
    if total_weeks < 5:
        level = "insufficient"
        warnings.append(
            f"Only {total_weeks} weekly observations are available. "
            "At least 5 weeks are needed for rolling-origin validation."
        )
    elif total_weeks < 12:
        level = "limited"
        warnings.append(
            f"Limited history ({total_weeks} weeks). Simple statistical "
            "baselines are preferred over complex models."
        )
    elif total_weeks < 26:
        level = "moderate"
    else:
        level = "strong"

    if total_weeks >= 4 and zero_share >= 0.4:
        warnings.append(
            f"Intermittent demand detected ({zero_share:.0%} zero-sales weeks), "
            "which increases forecast uncertainty."
        )

    trailing_inactive_weeks = 0
    dormant = False
    if dataset_end_date is not None and total_weeks > 0:
        product_end = pd.to_datetime(sales["InvoiceDate"]).max()
        dataset_end = pd.to_datetime(dataset_end_date)
        if dataset_end > product_end:
            trailing_inactive_weeks = max(0, int((dataset_end - product_end).days // 7))
            if trailing_inactive_weeks >= 4:
                dormant = True
                warnings.append(
                    f"Dormant product: no recorded sales in the last {trailing_inactive_weeks} weeks "
                    f"of the dataset (last activity {product_end.strftime('%Y-%m-%d')}). "
                    "Verify whether this SKU is discontinued or out of stock."
                )

    return {
        "total_weeks": total_weeks,
        "non_zero_weeks": non_zero_weeks,
        "zero_share": round(zero_share, 4),
        "dormant": dormant,
        "trailing_inactive_weeks": trailing_inactive_weeks,
        "level": level,
        "warnings": warnings,
    }


def naive_horizon(values: list[float], horizon: int) -> list[float]:
    """Repeat the last observed weekly demand across all forecast horizons."""
    if not values:
        raise ValueError("Cannot forecast an empty sales history.")
    last_val = max(0.0, float(values[-1]))
    return [last_val for _ in range(horizon)]


def moving_average_horizon(
    values: list[float], horizon: int, window: int = 3
) -> list[float]:
    """Forecast recursively using the trailing `window`-week mean."""
    if len(values) < window:
        raise ValueError(f"At least {window} weeks of sales are required.")
    series = [max(0.0, float(v)) for v in values]
    preds: list[float] = []
    for _ in range(horizon):
        pred = max(0.0, float(sum(series[-window:]) / window))
        preds.append(pred)
        series.append(pred)
    return preds


def _ses_sse(values: list[float], alpha: float) -> tuple[float, float]:
    level = values[0]
    sse = 0.0
    for actual in values[1:]:
        err = actual - level
        sse += err * err
        level = alpha * actual + (1.0 - alpha) * level
    return sse, level


def _holt_damped_sse(
    values: list[float], alpha: float, beta: float, phi: float
) -> tuple[float, float, float]:
    level = values[0]
    trend = values[1] - values[0]
    sse = 0.0
    for actual in values[1:]:
        forecast = level + phi * trend
        err = actual - forecast
        sse += err * err
        prev_level = level
        level = alpha * actual + (1.0 - alpha) * forecast
        trend = beta * (level - prev_level) + (1.0 - beta) * phi * trend
    return sse, level, trend


def exponential_smoothing_horizon(
    values: list[float], horizon: int
) -> list[float]:
    """Fit Simple or Damped-Trend Exponential Smoothing on history only."""
    if len(values) < 4:
        raise ValueError(
            "At least 4 weeks are required for exponential smoothing."
        )
    clean = [max(0.0, float(v)) for v in values]

    best_sse = float("inf")
    best_preds: list[float] = []

    # Candidate 1: Simple Exponential Smoothing (optimal alpha)
    for alpha in (0.15, 0.3, 0.5, 0.7, 0.85):
        sse, level = _ses_sse(clean, alpha)
        if sse < best_sse:
            best_sse = sse
            best_preds = [max(0.0, level) for _ in range(horizon)]

    # Candidate 2: Damped Holt linear trend when >= 8 weeks exist
    if len(clean) >= 8:
        phi = 0.85
        for alpha in (0.2, 0.4, 0.6):
            for beta in (0.1, 0.25):
                sse, level, trend = _holt_damped_sse(clean, alpha, beta, phi)
                if sse < best_sse:
                    best_sse = sse
                    preds: list[float] = []
                    phi_sum = 0.0
                    for step in range(1, horizon + 1):
                        phi_sum += phi**step
                        preds.append(max(0.0, level + phi_sum * trend))
                    best_preds = preds

    return best_preds


def seasonal_naive_horizon(
    values: list[float], horizon: int, season_length: int = 52
) -> list[float]:
    """Forecast using the same week from the prior seasonal cycle."""
    if len(values) < season_length:
        raise ValueError(
            f"At least {season_length} weeks are required for Seasonal Naive."
        )
    preds: list[float] = []
    for step in range(1, horizon + 1):
        idx = len(values) - season_length + ((step - 1) % season_length)
        preds.append(max(0.0, float(values[idx])))
    return preds


def _build_rf_feature_row(
    history_values: list[float], target_date: pd.Timestamp
) -> list[float]:
    lag1 = history_values[-1]
    lag2 = history_values[-2]
    lag3 = history_values[-3]
    lag4 = history_values[-4]
    recent4 = history_values[-4:]
    roll_mean4 = float(sum(recent4) / 4.0)
    mean = roll_mean4
    roll_std4 = float(
        math.sqrt(sum((x - mean) ** 2 for x in recent4) / 4.0)
    )
    iso_week = int(target_date.isocalendar().week)
    angle = 2.0 * math.pi * iso_week / 52.0
    return [
        lag1,
        lag2,
        lag3,
        lag4,
        roll_mean4,
        roll_std4,
        math.sin(angle),
        math.cos(angle),
        float(target_date.month),
    ]


def random_forest_horizon(
    sales: pd.DataFrame, horizon: int
) -> list[float]:
    """Train a leakage-free Random Forest on lag, rolling, and calendar features."""
    if len(sales) < 20:
        raise ValueError(
            "At least 20 weeks are required for Random Forest."
        )

    values = [max(0.0, float(v)) for v in sales["UnitsSold"].tolist()]
    dates = pd.to_datetime(sales["InvoiceDate"]).tolist()

    X: list[list[float]] = []
    y: list[float] = []
    for idx in range(4, len(values)):
        X.append(_build_rf_feature_row(values[:idx], dates[idx]))
        y.append(values[idx])

    model = RandomForestRegressor(
        n_estimators=60,
        max_depth=6,
        min_samples_leaf=2,
        random_state=42,
        n_jobs=1,
    )
    model.fit(np.asarray(X, dtype=float), np.asarray(y, dtype=float))

    working_values = list(values)
    last_date = dates[-1]
    preds: list[float] = []

    for step in range(1, horizon + 1):
        target_date = last_date + pd.Timedelta(weeks=step)
        row = _build_rf_feature_row(working_values, target_date)
        pred = max(0.0, float(model.predict(np.asarray([row], dtype=float))[0]))
        preds.append(pred)
        working_values.append(pred)

    return preds


def _compute_error_summary(
    actuals: list[float],
    predictions: list[float],
    in_sample_naive_mae: float | None,
) -> dict[str, float | None]:
    if not actuals:
        return {"mae": None, "rmse": None, "wape": None, "mase": None}

    abs_errors = [abs(a - p) for a, p in zip(actuals, predictions)]
    sq_errors = [(a - p) ** 2 for a, p in zip(actuals, predictions)]

    mae = float(sum(abs_errors) / len(abs_errors))
    rmse = float(math.sqrt(sum(sq_errors) / len(sq_errors)))

    total_actual = sum(abs(a) for a in actuals)
    wape = float(sum(abs_errors) / total_actual) if total_actual > 0 else None

    mase = (
        float(mae / in_sample_naive_mae)
        if in_sample_naive_mae is not None and in_sample_naive_mae > 0
        else None
    )

    return {
        "mae": round(mae, 4),
        "rmse": round(rmse, 4),
        "wape": round(wape, 4) if wape is not None else None,
        "mase": round(mase, 4) if mase is not None else None,
    }


def _model_is_eligible(model_name: str, n_weeks: int) -> tuple[bool, str | None]:
    requirements = {
        "naive": 1,
        "moving_average_3": 3,
        "exponential_smoothing": 4,
        "random_forest": 20,
        "seasonal_naive": 52,
    }
    min_req = requirements[model_name]
    if n_weeks < min_req:
        return False, f"Requires at least {min_req} weeks (has {n_weeks})."
    return True, None


def _predict_with_model(
    model_name: str, history_df: pd.DataFrame, horizon: int
) -> list[float]:
    values = history_df["UnitsSold"].astype(float).tolist()
    if model_name == "naive":
        return naive_horizon(values, horizon)
    if model_name == "moving_average_3":
        return moving_average_horizon(values, horizon, window=3)
    if model_name == "exponential_smoothing":
        return exponential_smoothing_horizon(values, horizon)
    if model_name == "seasonal_naive":
        return seasonal_naive_horizon(values, horizon, season_length=52)
    if model_name == "random_forest":
        return random_forest_horizon(history_df, horizon)
    raise ValueError(f"Unknown model: {model_name}")


def evaluate_and_select_model(
    product_sales: pd.DataFrame,
    max_horizon: int = 3,
    train_ratio: float = 0.8,
    dataset_end_date: pd.Timestamp | None = None,
) -> dict[str, Any]:
    """
    Run rolling-origin backtesting across all eligible models,
    select the best model with a stability guard, and compute uncertainty.
    """
    sales = prepare_weekly_series(product_sales)
    sufficiency = assess_data_sufficiency(sales, dataset_end_date=dataset_end_date)
    n_weeks = len(sales)
    values = sales["UnitsSold"].astype(float).tolist()

    in_sample_naive_diffs = [
        abs(values[i] - values[i - 1]) for i in range(1, n_weeks)
    ]
    in_sample_naive_mae = (
        float(sum(in_sample_naive_diffs) / len(in_sample_naive_diffs))
        if in_sample_naive_diffs
        else None
    )

    candidate_models = [
        "naive",
        "moving_average_3",
        "exponential_smoothing",
        "seasonal_naive",
        "random_forest",
    ]

    split_index = int(n_weeks * train_ratio)
    # Require at least 3 weeks in initial history and at least 1 held-out step
    first_origin = max(split_index - 1, 2)
    max_possible_origin = n_weeks - 2  # leaves at least W+1

    model_results: dict[str, dict[str, Any]] = {}

    for model_name in candidate_models:
        eligible, reason = _model_is_eligible(model_name, n_weeks)
        if not eligible:
            model_results[model_name] = {
                "model": model_name,
                "label": MODEL_LABELS[model_name],
                "eligible": False,
                "reason": reason,
                "horizons": [],
                "overall_mae": None,
                "overall_rmse": None,
                "overall_wape": None,
                "overall_mase": None,
                "residual_std_by_horizon": {},
            }
            continue

        horizon_entries: list[dict[str, Any]] = []
        all_actuals: list[float] = []
        all_preds: list[float] = []
        residuals_by_h: dict[int, list[float]] = {}

        # Limit origins to at most 12 evenly spaced points for fast, consistent evaluation
        for h in range(1, max_horizon + 1):
            valid_origins = [
                origin
                for origin in range(first_origin, n_weeks - h)
                if _model_is_eligible(model_name, origin + 1)[0]
            ]
            if len(valid_origins) > 12:
                step = len(valid_origins) / 12.0
                valid_origins = [
                    valid_origins[int(i * step)] for i in range(12)
                ]

            actuals_h: list[float] = []
            preds_h: list[float] = []
            for origin in valid_origins:
                history_slice = sales.iloc[: origin + 1]
                preds = _predict_with_model(model_name, history_slice, h)
                actual = float(values[origin + h])
                pred = float(preds[-1])
                actuals_h.append(actual)
                preds_h.append(pred)

            summary_h = _compute_error_summary(
                actuals_h, preds_h, in_sample_naive_mae
            )
            residuals_by_h[h] = [a - p for a, p in zip(actuals_h, preds_h)]
            all_actuals.extend(actuals_h)
            all_preds.extend(preds_h)

            horizon_entries.append(
                {
                    "horizon_weeks": h,
                    "evaluation_origins": len(actuals_h),
                    **summary_h,
                }
            )

        overall = _compute_error_summary(
            all_actuals, all_preds, in_sample_naive_mae
        )

        residual_std_by_h: dict[int, float] = {}
        for h, res_list in residuals_by_h.items():
            if len(res_list) >= 2:
                mean_r = sum(res_list) / len(res_list)
                residual_std_by_h[h] = math.sqrt(
                    sum((r - mean_r) ** 2 for r in res_list) / (len(res_list) - 1)
                )
            elif len(res_list) == 1:
                residual_std_by_h[h] = abs(res_list[0])

        model_results[model_name] = {
            "model": model_name,
            "label": MODEL_LABELS[model_name],
            "eligible": bool(all_actuals),
            "reason": (
                None
                if all_actuals
                else "Insufficient held-out origins for rolling-origin evaluation."
            ),
            "horizons": horizon_entries,
            "overall_mae": overall["mae"],
            "overall_rmse": overall["rmse"],
            "overall_wape": overall["wape"],
            "overall_mase": overall["mase"],
            "residual_std_by_horizon": residual_std_by_h,
        }

    # Automatic model selection with parsimony / stability guard
    evaluated_candidates = [
        res
        for res in model_results.values()
        if res["eligible"] and res["overall_mae"] is not None
    ]

    fallback_model = "moving_average_3" if n_weeks >= 3 else "naive"
    selection_reason: str

    if not evaluated_candidates:
        selected_model = fallback_model
        selection_reason = (
            f"Selected {MODEL_LABELS[selected_model]} as baseline fallback "
            f"because {n_weeks} weekly observations are insufficient for "
            "rolling-origin validation."
        )
    else:
        naive_res = model_results.get("naive")
        naive_mae = (
            naive_res["overall_mae"]
            if naive_res and naive_res["overall_mae"] is not None
            else None
        )

        # Rank by overall MAE, then RMSE
        ranked = sorted(
            evaluated_candidates,
            key=lambda r: (
                r["overall_mae"],
                r["overall_rmse"] if r["overall_rmse"] is not None else float("inf"),
            ),
        )
        best = ranked[0]

        # Stability guard: require >= 2% improvement over Naive to switch away from Naive
        if (
            best["model"] != "naive"
            and naive_mae is not None
            and naive_mae > 0
            and (naive_mae - best["overall_mae"]) / naive_mae < 0.02
        ):
            # Prefer moving_average_3 only if it also beats naive by >= 2%, else naive
            selected_model = "naive"
            selection_reason = (
                f"Selected {MODEL_LABELS['naive']} because more complex models "
                "did not improve rolling-origin MAE by at least 2%."
            )
        else:
            selected_model = best["model"]
            if naive_mae is not None and naive_mae > 0 and selected_model != "naive":
                improvement_pct = (
                    (naive_mae - best["overall_mae"]) / naive_mae
                ) * 100.0
                selection_reason = (
                    f"Selected {best['label']} with {improvement_pct:.1f}% lower "
                    "rolling-origin MAE than the Naive baseline across W+1 to W+3."
                )
            else:
                selection_reason = (
                    f"Selected {best['label']} as the lowest-error model across "
                    "rolling-origin W+1 to W+3 validation."
                )

    # Build backward-compatible per-horizon metrics table
    naive_horizons = {
        h["horizon_weeks"]: h for h in model_results["naive"]["horizons"]
    }
    ma_horizons = {
        h["horizon_weeks"]: h
        for h in model_results["moving_average_3"]["horizons"]
    }
    selected_horizons = {
        h["horizon_weeks"]: h
        for h in model_results[selected_model]["horizons"]
    }

    horizon_metrics: list[dict[str, Any]] = []
    for h in range(1, max_horizon + 1):
        n_h = naive_horizons.get(h, {})
        m_h = ma_horizons.get(h, {})
        s_h = selected_horizons.get(h, {})
        origins = (
            s_h.get("evaluation_origins")
            or m_h.get("evaluation_origins")
            or n_h.get("evaluation_origins")
            or 0
        )
        horizon_metrics.append(
            {
                "horizon_weeks": h,
                "evaluation_origins": origins,
                "naive_mae": n_h.get("mae"),
                "naive_rmse": n_h.get("rmse"),
                "moving_average_mae": m_h.get("mae"),
                "moving_average_rmse": m_h.get("rmse"),
                "selected_model_mae": s_h.get("mae"),
                "selected_model_rmse": s_h.get("rmse"),
                "selected_model_wape": s_h.get("wape"),
                "selected_model_mase": s_h.get("mase"),
            }
        )

    # Reliability rating
    sel_res = model_results[selected_model]
    sel_wape = sel_res.get("overall_wape")
    sel_mase = sel_res.get("overall_mase")
    if sufficiency["level"] == "insufficient" or not evaluated_candidates:
        reliability_level = "insufficient"
        reliability_summary = (
            "Insufficient historical data to validate forecast accuracy."
        )
    elif sel_wape is not None and sel_wape <= 0.25 and (sel_mase is None or sel_mase <= 1.0):
        reliability_level = "high"
        reliability_summary = (
            f"High historical reliability (WAPE {sel_wape:.0%}, "
            "outperforming or matching naive baseline)."
        )
    elif sel_wape is not None and sel_wape <= 0.50:
        reliability_level = "moderate"
        reliability_summary = (
            f"Moderate historical reliability (WAPE {sel_wape:.0%}); "
            "use prediction intervals for planning."
        )
    else:
        reliability_level = "low"
        reliability_summary = (
            "Low historical predictability due to high demand volatility or "
            "sparse weekly sales."
        )

    model_comparisons = [
        {
            "model": res["model"],
            "label": res["label"],
            "eligible": res["eligible"],
            "reason": res["reason"],
            "overall_mae": res["overall_mae"],
            "overall_rmse": res["overall_rmse"],
            "overall_wape": res["overall_wape"],
            "overall_mase": res["overall_mase"],
            "is_selected": res["model"] == selected_model,
        }
        for res in model_results.values()
    ]

    return {
        "sales": sales,
        "selected_model": selected_model,
        "selected_model_label": MODEL_LABELS[selected_model],
        "selection_reason": selection_reason,
        "data_sufficiency": sufficiency,
        "reliability": {
            "level": reliability_level,
            "summary": reliability_summary,
        },
        "horizon_metrics": horizon_metrics,
        "model_comparisons": model_comparisons,
        "residual_std_by_horizon": sel_res["residual_std_by_horizon"],
        "in_sample_naive_mae": in_sample_naive_mae,
    }


def generate_business_insights(
    sales: pd.DataFrame,
    predictions: list[float],
    reliability_level: str,
    sufficiency: dict[str, Any],
) -> dict[str, Any]:
    """Translate numerical forecasts and history into business-ready guidance."""
    values = sales["UnitsSold"].astype(float).tolist()
    recent_window = values[-4:] if len(values) >= 4 else values
    recent_avg = float(sum(recent_window) / len(recent_window))
    forecast_avg = float(sum(predictions) / len(predictions)) if predictions else 0.0

    if recent_avg > 0:
        change_pct = ((forecast_avg - recent_avg) / recent_avg) * 100.0
    elif forecast_avg > 0:
        change_pct = 100.0
    else:
        change_pct = 0.0

    if change_pct >= 8.0:
        demand_trend = "increasing"
        trend_summary = (
            f"Projected weekly demand is {change_pct:.1f}% above the recent "
            f"{len(recent_window)}-week average ({recent_avg:.1f} units/wk)."
        )
    elif change_pct <= -8.0:
        demand_trend = "decreasing"
        trend_summary = (
            f"Projected weekly demand is {abs(change_pct):.1f}% below the recent "
            f"{len(recent_window)}-week average ({recent_avg:.1f} units/wk)."
        )
    else:
        demand_trend = "stable"
        trend_summary = (
            f"Projected weekly demand is broadly stable near the recent "
            f"{len(recent_window)}-week average ({recent_avg:.1f} units/wk)."
        )

    # Detect unusual recent sales movements (z-score of latest week vs prior history)
    unusual_movement = False
    unusual_detail = "Recent weekly demand is within normal historical variation."
    if len(values) >= 6:
        baseline_vals = values[:-1]
        mean_b = sum(baseline_vals) / len(baseline_vals)
        std_b = math.sqrt(
            sum((x - mean_b) ** 2 for x in baseline_vals) / len(baseline_vals)
        )
        latest = values[-1]
        if std_b > 0:
            z_score = (latest - mean_b) / std_b
            if abs(z_score) >= 2.0:
                unusual_movement = True
                direction = "spike" if z_score > 0 else "drop"
                unusual_detail = (
                    f"Unusual {direction} detected in the most recent week "
                    f"({latest:.1f} units vs. {mean_b:.1f} historical avg)."
                )
        elif latest != mean_b and mean_b > 0:
            unusual_movement = True
            unusual_detail = (
                f"Latest week ({latest:.1f} units) diverged from previously "
                f"constant demand ({mean_b:.1f} units)."
            )

    if unusual_movement or reliability_level in ("low", "insufficient"):
        monitoring_priority = "high"
    elif demand_trend != "stable" or reliability_level == "moderate":
        monitoring_priority = "medium"
    else:
        monitoring_priority = "low"

    actions: list[str] = []
    if demand_trend == "increasing":
        actions.append(
            "Review upcoming demand capacity and watch weekly sell-through as projected volume rises."
        )
    elif demand_trend == "decreasing":
        actions.append(
            "Monitor for slowing demand momentum before committing to additional purchasing."
        )
    else:
        actions.append(
            "Maintain current cadence while tracking weekly actuals against the W+1 projection."
        )

    if unusual_movement:
        actions.append(
            "Investigate whether the latest weekly shift reflects a one-time promotion, bulk order, or a lasting demand change."
        )

    if sufficiency["level"] in ("insufficient", "limited"):
        actions.append(
            "Collect additional weekly sales history before relying on automated model selection."
        )

    if sufficiency.get("dormant"):
        monitoring_priority = "high"
        actions.append(
            "Confirm whether this dormant SKU is discontinued or out of stock before acting on projections."
        )

    return {
        "demand_trend": demand_trend,
        "trend_change_pct": round(change_pct, 1),
        "trend_summary": trend_summary,
        "unusual_movement": unusual_movement,
        "unusual_movement_detail": unusual_detail,
        "monitoring_priority": monitoring_priority,
        "recommended_actions": actions,
    }


def forecast_product_with_intelligence(
    product_sales: pd.DataFrame,
    stock_code: str,
    horizon: int = 3,
    dataset_end_date: pd.Timestamp | None = None,
) -> dict[str, Any]:
    """Generate validated multi-step forecasts, prediction intervals, and insights."""
    if not 1 <= horizon <= 3:
        raise ValueError("Forecast horizon must be between 1 and 3 weeks.")

    eval_bundle = evaluate_and_select_model(
        product_sales,
        max_horizon=3,
        dataset_end_date=dataset_end_date,
    )
    sales = eval_bundle["sales"]
    selected_model = eval_bundle["selected_model"]
    forecast_origin = sales["InvoiceDate"].max()

    predictions = _predict_with_model(selected_model, sales, horizon)

    # Prediction intervals (80% empirical interval; fall back to in-sample residual * sqrt(step))
    residual_std_by_h = eval_bundle["residual_std_by_horizon"]
    fallback_std = eval_bundle["in_sample_naive_mae"]
    if fallback_std is not None:
        # Approximate std from MAE (sqrt(pi/2) * MAE)
        fallback_std = fallback_std * 1.2533

    z_80 = 1.2816
    forecasts: list[dict[str, Any]] = []
    for step, pred in enumerate(predictions, start=1):
        std_h = residual_std_by_h.get(step)
        if std_h is None and fallback_std is not None:
            std_h = fallback_std * math.sqrt(step)

        if std_h is not None:
            margin = z_80 * std_h
            lower = max(0.0, round(pred - margin, 2))
            upper = round(pred + margin, 2)
        else:
            lower = None
            upper = None

        forecasts.append(
            {
                "forecast_date": (
                    forecast_origin + pd.Timedelta(weeks=step)
                ).strftime("%Y-%m-%d"),
                "predicted_units": float(pred),
                "lower_bound": lower,
                "upper_bound": upper,
            }
        )

    business_insights = generate_business_insights(
        sales=sales,
        predictions=predictions,
        reliability_level=eval_bundle["reliability"]["level"],
        sufficiency=eval_bundle["data_sufficiency"],
    )

    return {
        "stock_code": stock_code,
        "forecast_origin": forecast_origin.strftime("%Y-%m-%d"),
        "model": selected_model,
        "model_label": eval_bundle["selected_model_label"],
        "selection_reason": eval_bundle["selection_reason"],
        "horizon_weeks": horizon,
        "forecasts": forecasts,
        "data_sufficiency": eval_bundle["data_sufficiency"],
        "reliability": eval_bundle["reliability"],
        "business_insights": business_insights,
    }
