# DemandLens — Engineering Audit & Project Documentation Report

**Audit Date:** 2026-12-16  
**Scope:** Full-stack repository audit (Next.js/React/TypeScript frontend, FastAPI + SQLite/SQLAlchemy backend, ML/data processing & forecasting engine, configuration, and automated tests).

---

## 1. Executive Summary & Scoreboard

DemandLens is a multi-business demand intelligence platform with a working end-to-end pipeline: user registration and JWT/Argon2 authentication, isolated business workspaces, CSV/XLSX dataset upload, schema mapping, data cleaning/weekly aggregation, multi-model 3-week demand forecasting with rolling-origin backtesting, dataset deletion, and a Slate & Ocean Blue Next.js UI.

### Overall Project Readiness Score: **80.2 / 100**

| Category | Weight | Score (0–100) | Weighted Contribution | Key Justification |
| :--- | :---: | :---: | :---: | :--- |
| **Architecture & Code Quality** | 20% | 84 | 16.80 | Clean FastAPI + SQLAlchemy + Next.js App Router separation; minor schema/endpoint drift on dataset listing and legacy global routes in `backend/main.py`. |
| **Core Data & Forecasting Pipeline** | 25% | 86 | 21.50 | Leakage-free rolling-origin backtesting across W+1..W+3, 5 models (Naive, MA-3, Exp. Smoothing, Seasonal Naive, Random Forest), 2% stability guard, 80% intervals, and business insights; no per-SKU forecast caching yet. |
| **Security & Multi-Tenant Isolation** | 20% | 70 | 14.00 | Strong Argon2 + HS256 JWT + `BusinessMember` isolation + UUID upload paths; lacks email verification, password reset, rate limiting, owner-only delete/member RBAC, and `localStorage` JWT is XSS-exposed. |
| **Frontend UX & State Integrity** | 15% | 82 | 12.30 | Cohesive Slate & Ocean Blue UI, `WorkspaceProvider` fallback, inline Delete confirmation, and rich Forecasts workbench; dataset table expects fields omitted by `GET /datasets`, and `SalesChart` doesn't yet shade intervals. |
| **Testing, Reliability & Graduation Readiness** | 20% | 78 | 15.60 | 120 backend `pytest` tests, `eslint` (0 errors), and `next build` (13 routes) pass; lacks frontend automated tests, Gemini AI insights, and formal SRS/ERD/UML graduation diagrams. |
| **Total** | **100%** | — | **80.20** | **Production-capable core; security hardening, Gemini insights, and graduation docs remain.** |

---

## 2. Complete Project & Architecture Inventory

### 2.1 Backend Modules (`backend/`)
- **`backend/main.py`**: FastAPI app entry point with `lifespan` (`Base.metadata.create_all(bind=engine)`), `CORSMiddleware` (`http://localhost:3000`, `http://127.0.0.1:3000`; `GET, POST, PUT, DELETE, OPTIONS`), routers (`auth_router`, `business_router`, `business_products_router`), and legacy global-dataset routes (`/`, `/health`, `/products`, `/products/search`, `/dashboard/summary`, `/products/{stock_code}/history`, `/forecast`, `/forecasts`, `/evaluation`).
- **`backend/database.py`**: Loads `.env` via `python-dotenv`, configures SQLAlchemy `engine` (defaults to `sqlite:///backend/demandlens.db` with `PRAGMA foreign_keys=ON`), `SessionLocal`, `Base`, and `get_db`.
- **`backend/models.py`**:
  - `User` (`id`, `email` unique, `password_hash`, `created_at`)
  - `Business` (`id`, `business_name`, `created_at`)
  - `BusinessMember` (`business_id`, `user_id`, `role` in `('owner', 'member')`, composite PK, `ON DELETE CASCADE`)
  - `Dataset` (`id`, `business_id`, `original_filename`, `file_path`, `status`, `row_count`, `date_column`, `product_column`, `quantity_column`, `uploaded_at`)
  - `DatasetProcessing` (`id`, `dataset_id` unique FK `ON DELETE CASCADE`, `business_id`, `processed_file_path`, `cleaning_report` JSON, `retained_rows`, `created_at`)
- **`backend/security.py`**: Argon2 hashing via `pwdlib.PasswordHash.recommended()`, JWT HS256 (`ACCESS_TOKEN_EXPIRE_MINUTES = 30`), `get_secret_key()` rejecting missing/placeholder `SECRET_KEY`.
- **`backend/auth.py` & `backend/auth_schemas.py`**: `POST /auth/register` (creates `User`, `Business`, `BusinessMember(role="owner")`, returns JWT), `POST /auth/login`, `GET /auth/me` (`get_current_user` via `HTTPBearer`).
- **`backend/business.py` & `backend/business_schemas.py`**:
  - `get_current_business` dependency enforcing `BusinessMember` membership.
  - `GET /businesses`, `GET /businesses/{business_id}`
  - `POST /businesses/{business_id}/datasets/upload` (50 MB max, `.csv`/`.xlsx`, UUID filename in `data/uploads/business_{id}/`)
  - `GET /businesses/{business_id}/datasets/{dataset_id}/preview`
  - `PUT /businesses/{business_id}/datasets/{dataset_id}/mapping`
  - `POST /businesses/{business_id}/datasets/{dataset_id}/process` (atomic temp-file CSV write to `data/processed/business_{id}/`)
  - `GET /businesses/{business_id}/datasets`
  - `DELETE /businesses/{business_id}/datasets/{dataset_id}` (deletes `DatasetProcessing`, `Dataset`, and raw/processed files on disk)
- **`backend/business_products.py` & `backend/business_data.py`**: `load_business_dataset` (verifies business ownership, `processed` status, and CSV existence) + scoped `/products`, `/products/{stock_code}/history`, `/products/{stock_code}/forecasts`, `/products/{stock_code}/evaluation`.
- **`backend/dataset_validation.py` & `backend/dataset_processing.py`**: Header validation (non-empty, non-duplicate), 1,000-row preview, column-type validation (>= 80% valid dates/numbers, non-date product IDs), positive-demand filtering, weekly aggregation, and zero-filling missing weeks (`fill_missing_weeks`).
- **`backend/forecast_service.py` & `backend/schemas.py`**: Wraps `ml/forecast_models.py` for 1–3 week forecasts, rolling-origin evaluation, and schemas.

### 2.2 ML & Forecasting Engine (`ml/`)
- **`ml/forecast_models.py`**:
  - `prepare_weekly_series`, `assess_data_sufficiency`
  - Models: `naive_horizon`, `moving_average_horizon`, `exponential_smoothing_horizon` (SES + Damped Holt), `seasonal_naive_horizon` (52-week), `random_forest_horizon` (`RandomForestRegressor` with lags 1–4, rolling mean/std, cyclical week sin/cos, month).
  - `evaluate_and_select_model`: Expanding-window rolling-origin backtest on final 20% (up to 12 origins), MAE/RMSE/WAPE/MASE, 2% improvement stability guard over Naive.
  - `forecast_product_with_intelligence` & `generate_business_insights`: 80% empirical prediction intervals, trend classification, unusual movement z-score detection, monitoring priority, and non-prescriptive business actions.
- **Legacy/Utility ML Modules**: `ml/forecast_baseline.py`, `ml/aggregate_sales.py`, `ml/clean_data.py`, `ml/feature_engineering.py`, `ml/process_dataset.py`, `ml/evaluate_all_products.py`.

### 2.3 Frontend (`frontend/src/`)
- **Core Lib (`frontend/src/lib/`)**: `auth.ts` (`localStorage` key `demandlens_token`), `api.ts` (`fetchApiJson`, `fetchAuthenticatedJson`, `ApiError`), `business-analytics.ts`, `workspace-context.tsx` (`WorkspaceProvider`, `useWorkspace` managing token, user, businesses, datasets, and active dataset fallback).
- **Pages (`frontend/src/app/`)**: `/` (landing), `/login`, `/register`, `/(app)/dashboard`, `/(app)/datasets`, `/(app)/datasets/upload`, `/(app)/datasets/[businessId]/[datasetId]/mapping`, `/(app)/products`, `/(app)/forecasts`, `/(app)/insights`, `/(app)/settings`.
- **Components (`frontend/src/components/`)**: `AppShell.tsx`, `Sidebar.tsx`, `BusinessSwitcher.tsx`, `BrandMark.tsx`, `SalesChart.tsx`, `ForecastCard.tsx`, `InsightCards.tsx`, `ProductSelector.tsx`, `StatCard.tsx`, `DashboardHeader.tsx`.

---

## 3. Security Findings

| Severity | Finding | Location | Impact | Remediation |
| :---: | :--- | :--- | :--- | :--- |
| **High** | **Legacy Global Endpoints Lack Authentication** | `backend/main.py` (`/products`, `/products/search`, `/dashboard/summary`, `/products/{stock_code}/*`) | Anyone can query the global `data/processed/weekly_sales.csv` and `cleaned_sales.csv` without a JWT token. | Gate behind `Depends(get_current_user)` or remove/disable in production when multi-tenant mode is active. |
| **High** | **No Rate Limiting on Auth Endpoints** | `backend/auth.py` (`/auth/login`, `/auth/register`) | Vulnerable to credential-stuffing, brute-force password guessing, and spam account creation. | Add rate limiting (e.g., `slowapi` or reverse-proxy limits) on `/auth/login` and `/auth/register`. |
| **Medium** | **JWT Stored in `localStorage` Without Refresh Flow** | `frontend/src/lib/auth.ts`, `backend/security.py` | `localStorage` tokens are readable by any XSS script; 30-minute expiry (`ACCESS_TOKEN_EXPIRE_MINUTES = 30`) forces abrupt re-login. | Move to `HttpOnly; Secure; SameSite=Lax` cookies or pair short-lived access tokens with refresh tokens. |
| **Medium** | **No Role-Based Check (`owner` vs `member`) on Destructive Actions** | `backend/business.py` (`delete_business_dataset`, `get_current_business`) | Any `member` (not just `owner`) can delete datasets or overwrite mappings/processing. | Add a `require_business_owner` dependency checking `membership.role == "owner"` for `DELETE` and future member-management routes. |
| **Medium** | **Missing Account Recovery & Email Verification** | `backend/auth.py`, `backend/models.py` | Unverified emails can be registered; locked-out users have no self-service password reset. | Implement `is_verified`, single-use hashed expiring tokens (`email_verification`, `password_reset`), and Resend/SMTP delivery. |
| **Low** | **CORS `allow_headers=["*"]` with Static Origin List** | `backend/main.py` (lines 47–56) | Overly broad header allowance; production origin is hardcoded to `localhost:3000`. | Configure `CORS_ORIGINS` via `.env` and restrict `allow_headers` to `["Authorization", "Content-Type"]`. |
| **Informational** | **Raw/Processed Disk Path Storage** | `backend/business.py`, `backend/models.py` | File paths are stored as absolute paths in SQLite; however, filenames are generated with `uuid4().hex`, preventing path traversal. | Keep UUID naming; ensure error responses never echo filesystem paths. |

---

## 4. Bugs, Type Mismatches & Edge Cases

1. **Confirmed Schema Drift — `GET /businesses/{business_id}/datasets` omits fields expected by UI** (`Medium`):
   - **Location**: `backend/business.py` (`list_business_datasets`, lines 482–490) vs. `frontend/src/types/api.ts` (`DatasetListItem`, lines 113–123) and `frontend/src/app/(app)/datasets/page.tsx` (lines 416–436).
   - **Behavior**: `DatasetListItemResponse` only returns `dataset_id`, `original_filename`, `status`, `uploaded_at`. It omits `row_count` (or `retained_rows` from `DatasetProcessing`), `date_column`, `product_column`, `quantity_column`, and `error_message`. As a result, the **Retained rows** column in `datasets/page.tsx` always renders `—`, and mapped column badges never appear in the table.
2. **Confirmed Legacy Endpoint Behavior — 1-Week `/products/{stock_code}/forecast`** (`Low`):
   - **Location**: `backend/main.py` (`get_product_forecast`) & `backend/forecast_service.py` (`forecast_product`).
   - **Behavior**: Still uses `moving_average_forecast(..., window=3)` directly (and fails with 422 if `< 3` weeks) rather than `forecast_product_with_intelligence`.
3. **Edge Case — Forecast Recomputation Latency on Large Datasets** (`Medium`):
   - **Location**: `backend/business_products.py` & `ml/forecast_models.py`.
   - **Behavior**: Every call to `/forecasts` or `/evaluation` reloads the processed CSV from disk and runs rolling-origin backtesting + `RandomForestRegressor` training on the fly. For SKUs with 52+ weeks, simultaneous `/forecasts` and `/evaluation` requests run `evaluate_and_select_model` twice per page load.
4. **Edge Case — `SalesChart.tsx` Does Not Yet Render Prediction Interval Bands** (`Low`):
   - **Location**: `frontend/src/components/SalesChart.tsx`.
   - **Behavior**: `lower_bound` and `upper_bound` are displayed numerically in `forecasts/page.tsx` cards, but `SalesChart.tsx` does not yet plot a shaded confidence area around the forecast line.
5. **Unverified / Environment-Dependent Items**:
   - Live end-to-end browser session (running `uvicorn` + `next dev` together with interactive login/upload) was not executed in a browser; backend behavior was verified via FastAPI `TestClient` (120 pytest cases), and frontend compilation was verified via `eslint` + `next build`.

---

## 5. Missing Features & Roadmap Gap Matrix

| Area | Feature | Status | Notes |
| :--- | :--- | :---: | :--- |
| **Account Security** | Registration, Login, Argon2, JWT `/auth/me` | **Implemented** | Verified in `tests/test_auth.py`. |
| **Account Security** | Email verification & Resend verification | **Missing** | No `is_verified` column or token table. |
| **Account Security** | Forgot password & single-use expiring reset tokens | **Missing** | No reset endpoints or UI pages. |
| **Business & Datasets** | Multi-business workspace switching, CSV/XLSX upload, mapping, processing | **Implemented** | Verified in `tests/test_dataset_processing_api.py`. |
| **Business & Datasets** | Dataset deletion (DB + disk cleanup + active dataset fallback) | **Implemented** | Verified in `tests/test_dataset_delete_api.py`; currently allows any member, not owner-only. |
| **Business & Datasets** | Owner-only member management (invite/add/remove/role change) | **Missing** | `BusinessMember` supports `owner`/`member`, but no management endpoints/UI exist. |
| **Forecasting** | Multi-model suite (Naive, MA-3, Exp. Smoothing, Seasonal Naive, Random Forest) | **Implemented** | `ml/forecast_models.py`, verified in `tests/test_forecast_models.py`. |
| **Forecasting** | Rolling-origin backtest (W+1, W+2, W+3), MAE/RMSE/WAPE/MASE, auto-selection | **Implemented** | Includes 2% stability guard and 80% prediction intervals. |
| **AI Insights** | Deterministic business demand outlook & unusual movement detection | **Implemented** | Shown in `forecasts/page.tsx` (`Demand Outlook`). |
| **AI Insights** | Gemini AI natural-language insights & interactive Q&A | **Missing** | `insights/page.tsx` only uses statistical metrics; no Gemini API integration. |
| **QA & Graduation** | Backend automated test suite (120 tests) | **Implemented** | `pytest -q` passes 120/120. |
| **QA & Graduation** | Frontend automated tests (unit/E2E) | **Missing** | No Jest/Vitest/Playwright suite in `frontend/`. |
| **QA & Graduation** | Methodology documentation | **Implemented** | `docs/forecasting_methodology.md`. |
| **QA & Graduation** | Formal SRS, ERD, Sequence & Activity diagrams | **Missing** | Not present in `docs/`. |

---

## 6. Prioritized Action Plan

### Immediate Quick Wins
1. **Enrich `GET /businesses/{business_id}/datasets`**: Return `row_count` (from `DatasetProcessing.retained_rows`), `date_column`, `product_column`, and `quantity_column` in `DatasetListItemResponse` (`backend/business_schemas.py`, `backend/business.py`) so the Datasets table displays retained rows and mapped columns accurately.
2. **Restrict `DELETE` dataset to `owner` role**: Add a `require_business_owner` dependency in `backend/business.py`.
3. **Protect or deprecate legacy global routes**: Add `Depends(get_current_user)` to global `/products*` and `/dashboard/summary` endpoints in `backend/main.py`.

### Core Feature Completions
4. **Add Gemini AI Insights**: Create a backend endpoint (e.g., `POST /businesses/{business_id}/datasets/{dataset_id}/products/{stock_code}/ai-insights`) that passes the deterministic history, forecast, metrics, and `business_insights` to Gemini and surfaces concise narratives on `insights/page.tsx`.
5. **Owner-Only Member Management**: Add endpoints and UI in `/settings` to add/remove business members and update roles.
6. **Account Recovery & Email Verification**: Add `is_verified` and hashed single-use expiring tokens for email verification and password reset, plus login/register rate limiting.
7. **Render Prediction Interval Band in `SalesChart.tsx`**: Plot `lower_bound`–`upper_bound` as a subtle shaded area on the forecast chart.

### Pre-Graduation Verification Checklist
- [x] `.\.venv\Scripts\python.exe -m pytest -q` — **120 passed**
- [x] `cd frontend; npm run lint` — **0 errors, 0 warnings**
- [x] `cd frontend; npm run build` — **13/13 routes compiled**
- [ ] Add Playwright/Vitest smoke tests for login, upload, mapping, forecasting, and delete flows.
- [ ] Generate formal SRS, ERD (`users`, `businesses`, `business_members`, `datasets`, `dataset_processings`), and UML sequence/activity diagrams in `docs/`.
