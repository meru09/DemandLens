
"""
Gemini AI Insights Service for DemandLens.

Generates grounded, structured business insights using:
- Historical weekly sales
- W+1 to W+3 forecasts
- Rolling-origin forecast evaluation
- Data sufficiency and reliability indicators

Falls back to deterministic insights if Gemini is unavailable.
"""

from __future__ import annotations

import json
import logging
import os
import random
import time
from pathlib import Path
from typing import Any

import pandas as pd
from dotenv import load_dotenv
from pydantic import BaseModel, Field, ValidationError

from backend.forecast_service import (
    evaluate_product_forecast,
    forecast_product_horizon,
)


PROJECT_ROOT = Path(__file__).resolve().parents[1]
ENV_FILE = PROJECT_ROOT / ".env"

# Do not overwrite environment variables supplied by the hosting platform.
load_dotenv(ENV_FILE, override=False)

logger = logging.getLogger(__name__)

DEFAULT_GEMINI_MODEL = "gemini-4-hydrogen"
DEFAULT_FALLBACK_MODELS = (
    "gemini-3.5-flash-lite",
    "gemini-3.8-flash",
    "gemini-2.5-flash",
)
FALLBACK_GEMINI_MODEL = DEFAULT_FALLBACK_MODELS[0]

REQUEST_TIMEOUT_MS = 15000
MAX_RETRIES_PER_MODEL = 1
BACKOFF_BASE_SECONDS = 0.6
BACKOFF_MAX_SECONDS = 3.0


class GeminiInsightSections(BaseModel):
    historical_summary: str = Field(
        description=(
            "Concise summary of historical weekly sales performance "
            "and demand trends."
        )
    )

    forecast_explanation: str = Field(
        description=(
            "Plain-English explanation of W+1, W+2, and W+3 projections, "
            "selected model, and MAE/RMSE accuracy versus Naive."
        )
    )

    anomalies_and_risks: str = Field(
        description=(
            "Notable spikes, drops, volatility, or short-history "
            "caveats affecting reliability."
        )
    )

    recommendations: list[str] = Field(
        description=(
            "Two to four grounded, actionable business "
            "and demand-planning recommendations."
        )
    )


def get_gemini_config() -> tuple[str | None, str]:
    """
    Read Gemini configuration from environment variables or .env.

    Environment variables take priority over .env values.
    """
    load_dotenv(PROJECT_ROOT / ".env", override=False)

    api_key = (os.getenv("GEMINI_API_KEY") or "").strip()

    invalid_keys = {
        "",
        "replace_with_your_gemini_api_key",
        "your_api_key_here",
    }

    if api_key.lower() in invalid_keys:
        api_key = ""

    model_name = (
        os.getenv("GEMINI_MODEL") or DEFAULT_GEMINI_MODEL
    ).strip()

    return (
        api_key or None,
        model_name or DEFAULT_GEMINI_MODEL,
    )


def build_grounded_context(
    business_name: str,
    stock_code: str,
    sales: pd.DataFrame,
) -> dict[str, Any]:
    """Build verified historical, forecasting, and evaluation metrics."""

    product_sales = sales[
        sales["StockCode"].astype(str) == str(stock_code)
    ].copy()

    if product_sales.empty:
        raise ValueError("Product not found.")

    product_sales["InvoiceDate"] = pd.to_datetime(
        product_sales["InvoiceDate"]
    )

    product_sales = (
        product_sales
        .sort_values("InvoiceDate")
        .reset_index(drop=True)
    )

    total_weeks = int(len(product_sales))
    total_units = float(product_sales["UnitsSold"].sum())

    avg_weekly = (
        total_units / total_weeks
        if total_weeks > 0
        else 0.0
    )

    peak_idx = product_sales["UnitsSold"].idxmax()
    low_idx = product_sales["UnitsSold"].idxmin()

    forecast_bundle = forecast_product_horizon(
        sales,
        stock_code,
        horizon=3,
    )

    eval_bundle = evaluate_product_forecast(
        sales,
        stock_code,
        max_horizon=3,
    )

    recent_rows = [
        {
            "week": pd.Timestamp(row.InvoiceDate).strftime(
                "%Y-%m-%d"
            ),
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
                    float(product_sales.loc[peak_idx, "UnitsSold"]),
                    2,
                ),
            },

            "low_week": {
                "date": pd.Timestamp(
                    product_sales.loc[low_idx, "InvoiceDate"]
                ).strftime("%Y-%m-%d"),
                "units": round(
                    float(product_sales.loc[low_idx, "UnitsSold"]),
                    2,
                ),
            },

            "recent_8_weeks": recent_rows,
        },

        "forecast": {
            "origin": forecast_bundle["forecast_origin"],

            "selected_model": (
                forecast_bundle.get("model_label")
                or forecast_bundle["model"]
            ),

            "selection_reason": forecast_bundle.get(
                "selection_reason"
            ),

            "predictions": forecast_bundle["forecasts"],

            "data_sufficiency": forecast_bundle.get(
                "data_sufficiency"
            ),

            "reliability": forecast_bundle.get("reliability"),

            "business_insights": forecast_bundle.get(
                "business_insights"
            ),
        },

        "evaluation": {
            "method": eval_bundle["evaluation_method"],
            "horizon_metrics": eval_bundle["metrics"],
        },
    }


def _build_deterministic_fallback(
    context: dict[str, Any],
) -> GeminiInsightSections:
    """
    Generate rule-based insights when Gemini cannot be reached.

    These insights use actual calculated metrics rather than
    invented AI-generated values.
    """

    hist = context["history_summary"]
    fc = context["forecast"]

    preds = fc["predictions"]

    biz = fc.get("business_insights") or {}
    rel = fc.get("reliability") or {}
    suff = fc.get("data_sufficiency") or {}

    pred_summary = ", ".join(
        (
            f"W+{i + 1} ({p['forecast_date']}): "
            f"{p['predicted_units']:.1f} units"
        )
        for i, p in enumerate(preds)
    )

    metrics = context["evaluation"]["horizon_metrics"]

    w3 = next(
        (
            metric
            for metric in metrics
            if metric["horizon_weeks"] == 3
        ),
        None,
    )

    metric_note = ""

    if w3 and w3.get("selected_model_mae") is not None:
        metric_note = (
            f" At W+3, rolling-origin MAE is "
            f"{w3['selected_model_mae']:.2f} "
            f"(Naive: {w3['naive_mae']:.2f}) "
            f"and RMSE is "
            f"{w3['selected_model_rmse']:.2f}."
        )

    historical_summary = (
        f"SKU {context['stock_code']} recorded "
        f"{hist['total_units_sold']:.1f} total units "
        f"across {hist['total_weeks']} weeks "
        f"(avg {hist['average_weekly_units']:.1f} units/week). "
        f"Peak demand occurred on "
        f"{hist['peak_week']['date']} "
        f"({hist['peak_week']['units']:.1f} units). "
        f"{biz.get('trend_summary', '')}"
    ).strip()

    forecast_explanation = (
        f"Using {fc['selected_model']}, "
        f"projected demand is {pred_summary}."
        f"{metric_note} "
        f"{fc.get('selection_reason') or ''}"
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
            (
                "Track weekly actuals against W+1 to W+3 "
                "projections and review forecast accuracy "
                "as new sales arrive."
            )
        ]
    )

    return GeminiInsightSections(
        historical_summary=historical_summary,
        forecast_explanation=forecast_explanation,
        anomalies_and_risks=anomalies_and_risks,
        recommendations=recommendations,
    )


def get_gemini_model_chain(primary_model: str | None = None) -> list[str]:
    """Return the ordered, deduplicated list of Gemini models to try."""
    primary = (primary_model or os.getenv("GEMINI_MODEL") or DEFAULT_GEMINI_MODEL).strip()
    if not primary:
        primary = DEFAULT_GEMINI_MODEL

    raw_fallbacks = os.getenv("GEMINI_FALLBACK_MODELS")
    if raw_fallbacks is not None:
        fallbacks = [m.strip() for m in raw_fallbacks.split(",") if m.strip()]
    else:
        fallbacks = list(DEFAULT_FALLBACK_MODELS)

    chain: list[str] = []
    for candidate in [primary, *fallbacks]:
        if candidate and candidate not in chain:
            chain.append(candidate)
    return chain


def _build_genai_client(api_key: str) -> Any:
    """Create a Google GenAI client using the Gemini Developer API."""

    from google import genai
    from google.genai import types

    return genai.Client(
        api_key=api_key,
        http_options=types.HttpOptions(
            timeout=REQUEST_TIMEOUT_MS,
            retry_options=types.HttpRetryOptions(
                attempts=1,
            ),
        ),
    )


def _classify_gemini_error(exc: Exception) -> tuple[str, int | None, bool, bool]:
    """
    Classify a Gemini SDK/network/validation error.

    Returns (category, status_code, should_retry_same_model, should_try_next_model).
    """
    status_code = getattr(exc, "code", None)
    if not isinstance(status_code, int):
        status_code = None
    status_text = str(getattr(exc, "status", "") or "").upper()

    if status_code in (401, 403) or status_text in ("UNAUTHENTICATED", "PERMISSION_DENIED"):
        return ("auth_error", status_code, False, False)

    if status_code == 404 or status_text == "NOT_FOUND":
        return ("model_not_found", status_code, False, True)

    if status_code == 429 or status_text == "RESOURCE_EXHAUSTED":
        return ("rate_limit", status_code, True, True)

    if status_code == 504 or status_text == "DEADLINE_EXCEEDED":
        return ("timeout", status_code, True, True)

    if status_code in (500, 502, 503) or status_text in ("UNAVAILABLE", "INTERNAL", "BAD_GATEWAY"):
        return ("transient_unavailable", status_code, True, True)

    if isinstance(exc, (ValidationError, ValueError, json.JSONDecodeError)):
        return ("malformed_response", status_code, False, True)

    exc_info = f"{type(exc).__name__} {exc}".lower()
    if isinstance(exc, (TimeoutError, ConnectionError, OSError)) or any(
        token in exc_info for token in ("timeout", "timed out", "deadline", "connect")
    ):
        return ("timeout_or_network", status_code, True, True)

    return ("unexpected_error", status_code, False, True)


def _compute_backoff_seconds(attempt: int) -> float:
    """Compute bounded exponential backoff with jitter."""
    delay = min(BACKOFF_MAX_SECONDS, BACKOFF_BASE_SECONDS * (2**attempt))
    jitter = random.uniform(0.0, delay * 0.4)
    return min(BACKOFF_MAX_SECONDS, delay + jitter)


def _call_gemini_structured(
    api_key: str,
    model_name: str,
    context: dict[str, Any],
) -> GeminiInsightSections:
    """Call Gemini with model fallback chain, bounded jittered retries, and schema validation."""

    from google.genai import types

    client = _build_genai_client(api_key)

    prompt = (
        "You are a senior demand planning analyst for DemandLens. "
        "Analyze the verified JSON telemetry below for one SKU "
        "and produce concise, grounded business insights.\n\n"

        "Rules:\n"
        "1. Use ONLY numbers and dates present in the JSON telemetry.\n"
        "2. Explain historical performance, W+1/W+2/W+3 forecasts, "
        "MAE/RMSE, and selected model context.\n"
        "3. Explain anomalies, short-history caveats, and reliability.\n"
        "4. Give 2 to 4 practical demand-planning recommendations.\n"
        "5. Do NOT invent stock levels, revenue, costs, or supplier "
        "lead times.\n"
        "6. Do NOT claim exact inventory reorder quantities because "
        "stock-on-hand and supplier lead times are not provided.\n"
        "7. Keep the language understandable for a business owner.\n\n"

        f"TELEMETRY JSON:\n"
        f"{json.dumps(context, default=str)}"
    )

    candidate_models = get_gemini_model_chain(model_name)
    last_error: Exception | None = None

    for candidate in candidate_models:
        for attempt in range(MAX_RETRIES_PER_MODEL + 1):
            try:
                logger.info(
                    "Requesting Gemini insights using model '%s' (attempt %d/%d)",
                    candidate,
                    attempt + 1,
                    MAX_RETRIES_PER_MODEL + 1,
                )

                response = client.models.generate_content(
                    model=candidate,
                    contents=prompt,
                    config=types.GenerateContentConfig(
                        response_mime_type="application/json",
                        response_schema=GeminiInsightSections,
                        temperature=0.2,
                    ),
                )

                response_text = getattr(response, "text", None)
                if not response_text:
                    raise ValueError("Gemini returned an empty response.")

                result = GeminiInsightSections.model_validate_json(response_text)
                logger.info(
                    "Gemini insights successfully generated using model '%s'",
                    candidate,
                )
                return result

            except Exception as exc:
                last_error = exc
                category, status_code, should_retry, should_try_next = _classify_gemini_error(exc)
                status_label = f"HTTP {status_code}" if status_code is not None else type(exc).__name__
                summary = str(exc).splitlines()[0][:240]

                if category == "auth_error":
                    logger.error(
                        "Gemini authentication/permission failure (%s) on model '%s': %s",
                        status_label,
                        candidate,
                        summary,
                    )
                    raise

                if should_retry and attempt < MAX_RETRIES_PER_MODEL:
                    delay = _compute_backoff_seconds(attempt)
                    logger.warning(
                        "Temporary Gemini failure [%s] (%s) on model '%s'; retrying in %.2fs: %s",
                        category,
                        status_label,
                        candidate,
                        delay,
                        summary,
                    )
                    time.sleep(delay)
                    continue

                logger.warning(
                    "Gemini model '%s' failed [%s] (%s); %s: %s",
                    candidate,
                    category,
                    status_label,
                    "trying next fallback model" if should_try_next else "stopping",
                    summary,
                )
                if not should_try_next:
                    raise
                break

    if last_error is not None:
        raise last_error

    raise RuntimeError("No Gemini model was available to try.")


def _build_response(
    stock_code: str,
    model_name: str,
    status: str,
    fallback_used: bool,
    message: str,
    insights: GeminiInsightSections,
    context: dict[str, Any],
) -> dict[str, Any]:
    """Build the common API response."""

    return {
        "stock_code": stock_code,
        "model": model_name,
        "status": status,
        "fallback_used": fallback_used,
        "message": message,

        "insights": insights.model_dump(),

        "grounded_metrics": {
            "total_weeks": context["history_summary"][
                "total_weeks"
            ],

            "average_weekly_units": context["history_summary"][
                "average_weekly_units"
            ],

            "selected_model": context["forecast"][
                "selected_model"
            ],

            "reliability_level": (
                context["forecast"].get("reliability") or {}
            ).get("level"),
        },
    }


def generate_product_ai_insights(
    business_name: str,
    stock_code: str,
    sales: pd.DataFrame,
) -> dict[str, Any]:
    """
    Generate Gemini-powered SKU insights.

    If Gemini fails, return deterministic insights instead.
    The application remains usable even if the external API
    is unavailable.
    """

    context = build_grounded_context(
        business_name=business_name,
        stock_code=stock_code,
        sales=sales,
    )

    fallback = _build_deterministic_fallback(context)

    api_key, model_name = get_gemini_config()

    # Missing API key: use deterministic insights.
    if not api_key:
        logger.error(
            "GEMINI_API_KEY is missing or invalid. "
            "Using deterministic fallback for SKU %s.",
            stock_code,
        )

        return _build_response(
            stock_code=stock_code,
            model_name=model_name,
            status="unavailable",
            fallback_used=True,
            message=(
                "GEMINI_API_KEY is not configured. "
                "Showing deterministic grounded insights instead."
            ),
            insights=fallback,
            context=context,
        )

    try:
        ai_sections = _call_gemini_structured(
            api_key=api_key,
            model_name=model_name,
            context=context,
        )

        return _build_response(
            stock_code=stock_code,
            model_name=model_name,
            status="ok",
            fallback_used=False,
            message=(
                "AI insights generated from verified SKU "
                "history and forecasts."
            ),
            insights=ai_sections,
            context=context,
        )

    except Exception:
        # This prints the complete traceback in the backend terminal.
        # It deliberately does not expose internal errors to the frontend.
        logger.exception(
            "Gemini AI insights failed for SKU %s using model %s. "
            "Falling back to deterministic insights.",
            stock_code,
            model_name,
        )

        return _build_response(
            stock_code=stock_code,
            model_name=model_name,
            status="error",
            fallback_used=True,
            message=(
                "Gemini AI service could not be reached right now. "
                "Showing deterministic grounded insights instead."
            ),
            insights=fallback,
            context=context,
        )
