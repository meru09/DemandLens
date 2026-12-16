import math
from datetime import date, timedelta

import pandas as pd
import pytest

from ml.forecast_models import (
    assess_data_sufficiency,
    evaluate_and_select_model,
    exponential_smoothing_horizon,
    forecast_product_with_intelligence,
    moving_average_horizon,
    naive_horizon,
    random_forest_horizon,
    seasonal_naive_horizon,
)


def _make_weekly_df(values: list[float], start: date = date(2025, 1, 6)) -> pd.DataFrame:
    return pd.DataFrame(
        {
            "InvoiceDate": [
                pd.Timestamp(start + timedelta(weeks=i)) for i in range(len(values))
            ],
            "UnitsSold": values,
        }
    )


def test_individual_models_produce_non_negative_horizon_predictions():
    values = [10.0 + (i % 5) * 2.0 for i in range(60)]
    df = _make_weekly_df(values)

    assert len(naive_horizon(values, 3)) == 3
    assert len(moving_average_horizon(values, 3, window=3)) == 3
    assert len(exponential_smoothing_horizon(values, 3)) == 3
    assert len(seasonal_naive_horizon(values, 3, season_length=52)) == 3
    assert len(random_forest_horizon(df, 3)) == 3

    for pred in random_forest_horizon(df, 3):
        assert pred >= 0.0


def test_model_eligibility_thresholds_raise_on_short_history():
    with pytest.raises(ValueError):
        moving_average_horizon([10.0, 20.0], 3, window=3)
    with pytest.raises(ValueError):
        exponential_smoothing_horizon([10.0, 20.0, 30.0], 3)
    with pytest.raises(ValueError):
        seasonal_naive_horizon([10.0] * 30, 3, season_length=52)
    with pytest.raises(ValueError):
        random_forest_horizon(_make_weekly_df([10.0] * 15), 3)


def test_short_history_falls_back_honestly_with_warnings():
    df = _make_weekly_df([12.0, 15.0, 18.0])
    result = forecast_product_with_intelligence(df, "SKU_SHORT", horizon=3)

    assert result["model"] == "moving_average_3"
    assert result["data_sufficiency"]["level"] == "insufficient"
    assert len(result["data_sufficiency"]["warnings"]) >= 1
    assert result["reliability"]["level"] == "insufficient"
    assert len(result["forecasts"]) == 3


def test_single_week_history_uses_naive_fallback():
    df = _make_weekly_df([25.0])
    result = forecast_product_with_intelligence(df, "SKU_ONE", horizon=3)

    assert result["model"] == "naive"
    assert [f["predicted_units"] for f in result["forecasts"]] == [25.0, 25.0, 25.0]
    assert result["reliability"]["level"] == "insufficient"


def test_zero_sales_and_intermittent_demand_handled_cleanly():
    df = _make_weekly_df([0.0] * 12)
    eval_res = evaluate_and_select_model(df, max_horizon=3)
    assert eval_res["data_sufficiency"]["zero_share"] == 1.0
    assert any(
        "Intermittent demand" in w
        for w in eval_res["data_sufficiency"]["warnings"]
    )
    for m in eval_res["horizon_metrics"]:
        assert m["selected_model_wape"] is None

    forecast_res = forecast_product_with_intelligence(df, "SKU_ZERO", horizon=3)
    assert all(p["predicted_units"] == 0.0 for p in forecast_res["forecasts"])


def test_seasonal_naive_wins_on_strong_annual_seasonality():
    # 65 weeks with strong 52-week repeating pattern
    cycle = [10.0 + 30.0 * (1 + math.sin(2 * math.pi * i / 52.0)) for i in range(52)]
    values = cycle + cycle[:13]
    df = _make_weekly_df(values)

    eval_res = evaluate_and_select_model(df, max_horizon=3)
    assert eval_res["selected_model"] == "seasonal_naive"
    for comp in eval_res["model_comparisons"]:
        if comp["model"] == "seasonal_naive":
            assert comp["eligible"] is True
            assert comp["is_selected"] is True
            assert comp["overall_mae"] is not None
            assert comp["overall_mae"] < 1.0


def test_stability_guard_keeps_naive_on_constant_series():
    df = _make_weekly_df([50.0] * 25)
    eval_res = evaluate_and_select_model(df, max_horizon=3)
    assert eval_res["selected_model"] == "naive"


def test_prediction_intervals_and_unusual_spike_detection():
    values = [20.0, 21.0, 19.0, 20.0, 22.0, 19.0, 20.0, 21.0, 20.0, 95.0]
    df = _make_weekly_df(values)
    result = forecast_product_with_intelligence(df, "SKU_SPIKE", horizon=3)

    assert result["business_insights"]["unusual_movement"] is True
    assert result["business_insights"]["monitoring_priority"] == "high"

    for point in result["forecasts"]:
        if point["lower_bound"] is not None and point["upper_bound"] is not None:
            assert 0.0 <= point["lower_bound"] <= point["predicted_units"]
            assert point["predicted_units"] <= point["upper_bound"]


def test_assess_data_sufficiency_levels():
    assert assess_data_sufficiency(_make_weekly_df([5.0] * 3))["level"] == "insufficient"
    assert assess_data_sufficiency(_make_weekly_df([5.0] * 8))["level"] == "limited"
    assert assess_data_sufficiency(_make_weekly_df([5.0] * 18))["level"] == "moderate"
    assert assess_data_sufficiency(_make_weekly_df([5.0] * 30))["level"] == "strong"


def test_dormant_vs_active_product_trailing_weeks_detection():
    active_df = _make_weekly_df([12.0] * 10, start=date(2025, 1, 5))
    dataset_end = pd.Timestamp("2025-03-09")
    active_suff = assess_data_sufficiency(active_df, dataset_end_date=dataset_end)
    assert active_suff["dormant"] is False
    assert active_suff["trailing_inactive_weeks"] == 0

    # Product stopped selling 8 weeks before dataset end
    later_end = pd.Timestamp("2025-05-04")
    dormant_result = forecast_product_with_intelligence(
        active_df, "SKU_DORMANT", horizon=3, dataset_end_date=later_end
    )
    suff = dormant_result["data_sufficiency"]
    assert suff["dormant"] is True
    assert suff["trailing_inactive_weeks"] == 8
    assert any("Dormant product" in w for w in suff["warnings"])
    assert dormant_result["business_insights"]["monitoring_priority"] == "high"


def test_intermittent_demand_flag():
    intermittent_df = _make_weekly_df([0.0, 0.0, 12.0, 0.0, 0.0, 8.0, 0.0, 0.0])
    suff = assess_data_sufficiency(intermittent_df)
    assert suff["zero_share"] >= 0.4
    assert any("Intermittent demand" in w for w in suff["warnings"])
