# DemandLens Forecasting Architecture & Assumptions

## 1. Forecasting Models
DemandLens evaluates up to five forecasting models per SKU, gated by historical data sufficiency:

| Model | Key | Minimum Weeks | Description |
| :--- | :--- | :--- | :--- |
| Naive (Last Week) | `naive` | 1 | Repeats the most recent observed week's demand as a baseline reference. |
| 3-Week Moving Average | `moving_average_3` | 3 | Recursive 3-week trailing average that smooths short-term noise. |
| Exponential Smoothing | `exponential_smoothing` | 4 | In-sample SSE-optimized Simple Exponential Smoothing, or Damped Holt linear trend when >= 8 weeks exist. |
| Random Forest (ML) | `random_forest` | 20 | `RandomForestRegressor` trained on 4-week lags, 4-week rolling mean/std, and cyclical week-of-year/month features, rolled forward recursively. |
| Seasonal Naive (52-Week) | `seasonal_naive` | 52 | Uses the demand from the same week in the previous 52-week cycle. |

## 2. Rolling-Origin Evaluation & Leakage Prevention
- Evaluations run on a chronological expanding-window rolling-origin split over the held-out final 20% of each SKU's weekly history (up to 12 evenly spaced origins).
- At each origin `t`, models are fit/seeded strictly on `history[:t+1]` and evaluated at `W+1`, `W+2`, and `W+3` using recursive multi-step predictions.
- Metrics reported: **MAE**, **RMSE**, **WAPE** (when total actual units > 0), and **MASE** (scaled by in-sample 1-step naive MAE).

## 3. Automatic Model Selection & Stability Guard
- Candidate models are ranked by overall rolling-origin MAE across `W+1` to `W+3` (with RMSE as tie-breaker).
- **Stability guard**: DemandLens only switches away from the `naive` baseline if a candidate improves overall MAE by at least **2%**.
- When fewer than 5 weekly observations exist (no valid rolling-origin holdout), DemandLens falls back to `moving_average_3` (>= 3 weeks) or `naive` (1-2 weeks) and marks reliability as `insufficient`.

## 4. Uncertainty & Business Guidance Limitations
- **Prediction intervals**: Empirical 80% prediction intervals (`z = 1.2816`) are computed per horizon from out-of-sample backtest residuals (or scaled in-sample residuals when < 3 origins exist), clipped at `0`.
- **No inventory / reorder claims**: Because DemandLens ingests sales transaction history without current stock-on-hand, supplier lead times, or safety-stock policies, business guidance intentionally focuses on demand trends, unusual movements, and monitoring priority rather than calculating reorder quantities.
