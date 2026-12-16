"""
Gemini AI Insights Service for DemandLens.

Gathers grounded historical sales, multi-horizon forecasts (W+1 to W+3),
rolling-origin evaluation metrics, and data-sufficiency signals for an
authorized business SKU, then generates structured natural-language insights
via the official `google-genai` SDK with graceful fallback when `GEMINI_API_KEY`
is missing or external calls fail.
"""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

import pandas as pd
from dotenv import load_dotenv
from pydantic import BaseModel, Field

from backend.forecast_service import (
    evaluate_product_forecast,
    forecast_product_horizon,
)


PROJECT_ROOT = Path(__file__).resolve().parents[1]
load_dotenv(PROJECT_ROOT / ".env")

DEFAULT_GEMINI_MODEL = "gemini-4-hydrogen"


class GeminiInsightSections(BaseModel):
    historical_summary: str = Field(
        description="Concise summary of historical weekly sales performance and demand trends."
    )
    forecast_explanation: str = Field(
        description="Plain-English explanation of W+1, W+2, and W+3 projections, selected model, and MAE/RMSE accuracy vs. Naive."
    )
    anomalies_and_risks: str = Field(
        description="Notable spikes, drops, volatility, or short/sparse history caveats affecting reliability."
    )
    recommendations: list[str] = Field(
        description="2 to 4 grounded, actionable business and demand-planning recommendations."
    )


def get_gemini_config() -> tuple[str | None, str]:
    load_dotenv(PROJECT_ROOT / ".env", override=True)
    api_key = (os.getenv("GEMINI_API_KEY") or "").strip()
    if not api_key or api_key == "replace_with_your_gemini_api_key":
        api_key = ""
    model_name = (os.getenv("GEMINI_MODEL") or DEFAULT_GEMINI_MODEL).strip()
    return (api_key or None), (model_name or DEFAULT_GEMINI_MODEL)


def build_grounded_context(
    business_name: str,
    stock_code: str,
    sales: pd.DataFrame,
) -> dict[str, Any]:
    """Assemble verified metrics and forecasts for a single SKU."""
    product_sales = sales[sales["StockCode"] == stock_code].copy()
    if product_sales.empty:
        raise ValueError("Product not found.")

    product_sales["InvoiceDate"] = pd.to_datetime(product_sales["InvoiceDate"])
    product_sales = product_sales.sort_values("InvoiceDate").reset_index(drop=True)

    total_weeks = int(len(product_sales))
    total_units = float(product_sales["UnitsSold"].sum())
    avg_weekly = total_units / total_weeks if total_weeks > 0 else 0.0
    peak_idx = product_sales["UnitsSold"].idxmax()
    low_idx = product_sales["UnitsSold"].idxmin()

    forecast_bundle = forecast_product_horizon(sales, stock_code, horizon=3)
    eval_bundle = evaluate_product_forecast(sales, stock_code, max_horizon=3)

    recent_rows = [
        {
            "week": pd.Timestamp(row.InvoiceDate).strftime("%Y-%m-%d"),
            "units_sold": round(float(row.UnitsSold), 2),
        }
        for row in product_sales.tail(8).itertuples(index=False)
    ]

    return {
        "business_name": business_name,
        "stock_code": stock_code,
        "history_summary": {
            "total_weeks": total_weeks,
            "total_units_sold": round(total_units, 2),
            "average_weekly_units": round(avg_weekly, 2),
            "peak_week": {
                "date": pd.Timestamp(
                    product_sales.loc[peak_idx, "InvoiceDate"]
                ).strftime("%Y-%m-%d"),
                "units": round(
                    float(product_sales.loc[peak_idx, "UnitsSold"]), 2
                ),
            },
            "low_week": {
                "date": pd.Timestamp(
                    product_sales.loc[low_idx, "InvoiceDate"]
                ).strftime("%Y-%m-%d"),
                "units": round(
                    float(product_sales.loc[low_idx, "UnitsSold"]), 2
                ),
            },
            "recent_8_weeks": recent_rows,
        },
        "forecast": {
            "origin": forecast_bundle["forecast_origin"],
            "selected_model": forecast_bundle.get("model_label")
            or forecast_bundle["model"],
            "selection_reason": forecast_bundle.get("selection_reason"),
            "predictions": forecast_bundle["forecasts"],
            "data_sufficiency": forecast_bundle.get("data_sufficiency"),
            "reliability": forecast_bundle.get("reliability"),
            "business_insights": forecast_bundle.get("business_insights"),
        },
        "evaluation": {
            "method": eval_bundle["evaluation_method"],
            "horizon_metrics": eval_bundle["metrics"],
        },
    }


def _build_deterministic_fallback(
    context: dict[str, Any],
) -> GeminiInsightSections:
    hist = context["history_summary"]
    fc = context["forecast"]
    preds = fc["predictions"]
    biz = fc.get("business_insights") or {}
    rel = fc.get("reliability") or {}
    suff = fc.get("data_sufficiency") or {}

    pred_summary = ", ".join(
        f"W+{i + 1} ({p['forecast_date']}): {p['predicted_units']:.1f} units"
        for i, p in enumerate(preds)
    )

    metrics = context["evaluation"]["horizon_metrics"]
    w3 = next((m for m in metrics if m["horizon_weeks"] == 3), None)
    metric_note = ""
    if w3 and w3.get("selected_model_mae") is not None:
        metric_note = (
            f" At W+3, rolling-origin MAE is {w3['selected_model_mae']:.2f} "
            f"(Naive: {w3['naive_mae']:.2f}) and RMSE is "
            f"{w3['selected_model_rmse']:.2f}."
        )

    historical_summary = (
        f"SKU {context['stock_code']} recorded {hist['total_units_sold']:.1f} total units "
        f"across {hist['total_weeks']} weeks (avg {hist['average_weekly_units']:.1f} units/week). "
        f"Peak demand occurred on {hist['peak_week']['date']} ({hist['peak_week']['units']:.1f} units). "
        f"{biz.get('trend_summary', '')}"
    ).strip()

    forecast_explanation = (
        f"Using {fc['selected_model']}, projected demand is {pred_summary}."
        f"{metric_note} {fc.get('selection_reason') or ''}"
    ).strip()

    warnings = suff.get("warnings") or []
    anomalies_and_risks = " ".join(
        [
            biz.get(
                "unusual_movement_detail",
                "No unusual weekly spikes detected.",
            ),
            rel.get("summary", ""),
            *warnings,
        ]
    ).strip()

    recommendations = list(
        biz.get("recommended_actions")
        or [
            "Track weekly actuals against W+1 to W+3 projections and review forecast accuracy as new sales arrive."
        ]
    )

    return GeminiInsightSections(
        historical_summary=historical_summary,
        forecast_explanation=forecast_explanation,
        anomalies_and_risks=anomalies_and_risks,
        recommendations=recommendations,
    )


def _call_gemini_structured(
    api_key: str,
    model_name: str,
    context: dict[str, Any],
) -> GeminiInsightSections:
    from google import genai
    from google.genai import types

    client = genai.Client(
        api_key=api_key,
        http_options=types.HttpOptions(
            timeout=15000,
            retry_options=types.HttpRetryOptions(attempts=1),
        ),
    )

    prompt = (
        "You are a senior demand planning analyst for DemandLens. "
        "Analyze the verified JSON telemetry below for one SKU and produce concise, "
        "grounded business insights. Rules:\n"
        "1. Use ONLY numbers and dates present in the JSON telemetry.\n"
        "2. Explain historical performance, W+1/W+2/W+3 forecasts with MAE/RMSE "
        "and selected model context, anomalies/short-history caveats, and 2-4 practical "
        "demand-planning recommendations.\n"
        "3. Do NOT claim exact inventory reorder quantities since stock-on-hand "
        "and supplier lead times are not provided.\n\n"
        f"TELEMETRY JSON:\n{json.dumps(context, default=str)}"
    )

    candidate_models = [model_name]
    if model_name != "gemini-3.5-flash-lite":
        candidate_models.append("gemini-3.5-flash-lite")

    last_error: Exception | None = None
    for candidate in candidate_models:
        try:
            response = client.models.generate_content(
                model=candidate,
                contents=prompt,
                config=types.GenerateContentConfig(
                    response_mime_type="application/json",
                    response_schema=GeminiInsightSections,
                    temperature=0.2,
                ),
            )
            text = getattr(response, "text", None)
            if not text:
                raise ValueError("Gemini returned an empty response.")
            return GeminiInsightSections.model_validate_json(text)
        except Exception as exc:
            last_error = exc

    assert last_error is not None
    raise last_error


def generate_product_ai_insights(
    business_name: str,
    stock_code: str,
    sales: pd.DataFrame,
) -> dict[str, Any]:
    """Generate structured Gemini insights with safe fallback on missing key or error."""
    context = build_grounded_context(
        business_name=business_name,
        stock_code=stock_code,
        sales=sales,
    )
    fallback = _build_deterministic_fallback(context)

    api_key, model_name = get_gemini_config()
    if not api_key:
        return {
            "stock_code": stock_code,
            "model": model_name,
            "status": "unavailable",
            "fallback_used": True,
            "message": (
                "GEMINI_API_KEY is not configured. Showing deterministic "
                "grounded insights instead."
            ),
            "insights": fallback.model_dump(),
            "grounded_metrics": {
                "total_weeks": context["history_summary"]["total_weeks"],
                "average_weekly_units": context["history_summary"][
                    "average_weekly_units"
                ],
                "selected_model": context["forecast"]["selected_model"],
                "reliability_level": (
                    context["forecast"].get("reliability") or {}
                ).get("level"),
            },
        }

    try:
        ai_sections = _call_gemini_structured(api_key, model_name, context)
        return {
            "stock_code": stock_code,
            "model": model_name,
            "status": "ok",
            "fallback_used": False,
            "message": "AI insights generated from verified SKU history and forecasts.",
            "insights": ai_sections.model_dump(),
            "grounded_metrics": {
                "total_weeks": context["history_summary"]["total_weeks"],
                "average_weekly_units": context["history_summary"][
                    "average_weekly_units"
                ],
                "selected_model": context["forecast"]["selected_model"],
                "reliability_level": (
                    context["forecast"].get("reliability") or {}
                ).get("level"),
            },
        }
    except Exception:
        return {
            "stock_code": stock_code,
            "model": model_name,
            "status": "error",
            "fallback_used": True,
            "message": (
                "Gemini AI service could not be reached right now. Showing "
                "deterministic grounded insights instead."
            ),
            "insights": fallback.model_dump(),
            "grounded_metrics": {
                "total_weeks": context["history_summary"]["total_weeks"],
                "average_weekly_units": context["history_summary"][
                    "average_weekly_units"
                ],
                "selected_model": context["forecast"]["selected_model"],
                "reliability_level": (
                    context["forecast"].get("reliability") or {}
                ).get("level"),
            },
        }
