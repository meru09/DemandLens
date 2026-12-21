# DemandLens

A Multi-Business Demand Intelligence Platform built for small and medium-sized businesses to upload historical sales data, benchmark rolling-origin demand forecasts, and generate grounded AI business insights.

---

## Live Demo
- **Frontend (Vercel):** [https://demand-lens-pi.vercel.app](https://demand-lens-pi.vercel.app)
- **Backend API (Render):** [https://demandlens-api-n0i5.onrender.com](https://demandlens-api-n0i5.onrender.com)
- **Health Check:** [https://demandlens-api-n0i5.onrender.com/health](https://demandlens-api-n0i5.onrender.com/health)

> **Cold Start Note:** The backend runs on Render's Free tier and spins down after inactivity. The first request can take ~50 seconds to wake up.
> **Network Note:** On some ISPs where `*.vercel.app` hits TLS handshake interference, enable Secure DNS (DoH) in your browser or use a VPN.

---

## 1. Project Overview
DemandLens enables businesses to:
- Register accounts and manage isolated multi-business workspaces with owner/member permissions.
- Upload CSV and Excel (`.xlsx`) sales histories, map columns, and validate/clean records.
- Extract SKU-level weekly demand series and benchmark 5 forecasting models via rolling-origin backtesting.
- Generate grounded natural-language insights and recommendations via Google Gemini (with deterministic fallback).

## 2. Main Features
- **Authentication & Persistence**: Argon2 password hashing, HS256 JWT tokens, password reset tokens, and persistent storage (SQLite locally via `backend/demandlens.db`, PostgreSQL on Neon in production).
- **Multi-Business Workspaces & Members**: Create multiple workspaces (`POST /businesses`), request to join existing workspaces (`POST /businesses/join-request`), switch active workspaces in the UI, and manage team members (`GET/POST/DELETE /businesses/{id}/members`, `/approve`, `/reject`) with `owner` and `member` role enforcement.
- **Dataset Ingestion & Validation**: CSV/XLSX upload (up to 50 MB), exact-duplicate deduplication, column preview & mapping, data-quality cleaning report, and owner-only deletion.
- **ML Forecasting Engine**: Weekly aggregation, 1–3 week recursive horizons, 80% empirical prediction intervals, rolling-origin evaluation (MAE, RMSE, WAPE, MASE), data-sufficiency warnings, and dormant-SKU detection.
- **Gemini AI Insights**: Configurable model fallback chain (`gemini-4-hydrogen` → `gemini-3.5-flash-lite` → `gemini-3.8-flash` → `gemini-2.5-flash`), bounded exponential backoff with jitter, structured Pydantic output, and deterministic fallback.

## 3. Architecture
- **Backend**: FastAPI REST API (`backend/`) deployed on **Render**, with SQLAlchemy ORM, Pandas data processing, Scikit-learn/statistical forecasting (`ml/`), and `google-genai` SDK.
- **Frontend**: Next.js 16 App Router (`frontend/`) deployed on **Vercel**, with React 19, TypeScript, Tailwind CSS v4, and Recharts.
- **Database**: SQLite (`backend/demandlens.db`) by default for local development; **Neon PostgreSQL** (pooled connection) in production via `DATABASE_URL`.
- **File Storage**: Local disk (`UPLOAD_DIR`) by default in development; S3-compatible object storage (`STORAGE_BACKEND=neon` or `r2` via `boto3`) in production.

## 4. Technologies Used
- **Backend**: Python 3.12, FastAPI, SQLAlchemy 2, `psycopg[binary]`, Pydantic v2, Pandas, Scikit-learn, PyJWT, pwdlib (Argon2), `google-genai`, `boto3`
- **Frontend**: Next.js 16.4.6, React 19.3.0, TypeScript 5, Tailwind CSS 4, Recharts 3
- **Infrastructure**: Vercel (Frontend), Render (Backend API), Neon (PostgreSQL & Object Storage)
- **Testing**: `pytest` (backend), `node --test` + ESLint + TypeScript + `next build` (frontend)

## 5. Project Structure
```text
DemandLens V2/
├── backend/              # FastAPI routers, auth, security, DB models, storage, Gemini service
├── ml/                   # Weekly aggregation, baseline & ML forecasting, backtesting
├── frontend/             # Next.js 16 App Router UI, components, workspace context, tests
├── tests/                # Backend pytest suite (auth, persistence, ML, Gemini, storage, datasets)
├── docs/                 # Forecasting methodology documentation
├── .env.example          # Environment variable template
└── requirements.txt      # Python dependencies
```

## 6. Prerequisites
- Python 3.12+
- Node.js 20+ (tested with Node v26.0.0) and `npm`

## 7. Installation Instructions
```bash
# 1. Create and activate Python virtual environment
python3 -m venv .venv
source .venv/bin/activate

# 2. Install backend dependencies
pip install -r requirements.txt

# 3. Install frontend dependencies
cd frontend
npm install
cd ..
```

## 8. Backend Environment Setup
Copy `.env.example` to `.env` in the repository root and configure your keys.

**Local Development (SQLite + local disk):**
```dotenv
SECRET_KEY=replace_with_a_secure_random_secret
GEMINI_API_KEY=replace_with_your_gemini_api_key
GEMINI_MODEL=gemini-4-hydrogen
GEMINI_FALLBACK_MODELS=gemini-3.5-flash-lite,gemini-3.8-flash,gemini-2.5-flash
```

**Production (Render + Neon PostgreSQL + optional S3-compatible Object Storage):**
```dotenv
ENVIRONMENT=production
SECRET_KEY=replace_with_a_secure_random_secret
DATABASE_URL=postgresql://user:password@ep-example-pooler.region.aws.neon.tech/neondb?sslmode=require
FRONTEND_URL=https://demand-lens-pi.vercel.app
ALLOWED_ORIGINS=https://demand-lens-pi.vercel.app
UPLOAD_DIR=/tmp/demandlens_uploads
GEMINI_API_KEY=replace_with_your_gemini_api_key
GEMINI_MODEL=gemini-4-hydrogen
GEMINI_FALLBACK_MODELS=gemini-3.5-flash-lite,gemini-3.8-flash,gemini-2.5-flash

# Optional S3-compatible object storage (e.g. Neon Object Storage)
STORAGE_BACKEND=neon
NEON_STORAGE_BUCKET=demandlens-datasets
AWS_ENDPOINT_URL_S3=https://<branch-id>.storage.<region>.aws.neon.tech
AWS_REGION=eu-central-1
AWS_ACCESS_KEY_ID=your_access_key_id
AWS_SECRET_ACCESS_KEY=your_secret_access_key
```
Generate a strong `SECRET_KEY` with:
```bash
python3 -c "import secrets; print(secrets.token_hex(32))"
```

## 9. Frontend Environment Setup
By default, the frontend connects to `http://localhost:8000`.

- **Local (`frontend/.env.local`)**:
  ```dotenv
  NEXT_PUBLIC_API_URL=http://localhost:8000
  ```
- **Production (Vercel Environment Variables, Root Directory: `frontend`)**:
  ```dotenv
  NEXT_PUBLIC_API_URL=https://demandlens-api-n0i5.onrender.com
  ```
  *(Use the plain URL with no trailing slash.)*

## 10. Database Configuration
- **Development (default)**: Uses `sqlite:///.../backend/demandlens.db` (`backend/database.py`). Tables are initialized non-destructively on startup via `Base.metadata.create_all(bind=engine)`.
- **Production (Neon PostgreSQL)**: Set `DATABASE_URL` to your Neon pooled PostgreSQL connection string (`?sslmode=require`). `backend/database.py` automatically normalizes `postgres://` and `postgresql://` URLs to `postgresql+psycopg://` with `pool_pre_ping=True` and preserves query parameters. Introduce Alembic migrations before applying schema changes to existing production databases.

## 11. Backend Startup Command
From the repository root:
```bash
# Local development
.venv/bin/uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000

# Production (Render)
uvicorn backend.main:app --host 0.0.0.0 --port $PORT
```

## 12. Frontend Startup Command
From `frontend/`:
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) in your browser.

## 13. Test Commands
```bash
# Backend full test suite
.venv/bin/python -m pytest tests/ -v

# Frontend smoke tests, lint, TypeScript, and production build
cd frontend
npm test
npm run lint
npx tsc --noEmit
npm run build
```

## 14. API Documentation Location
When the backend is running, interactive OpenAPI documentation is available at:
- Swagger UI: `http://127.0.0.1:8000/docs`
- ReDoc: `http://127.0.0.1:8000/redoc`

## 15. Gemini API Configuration
- Set `GEMINI_API_KEY` in `.env` using a key from [Google AI Studio](https://aistudio.google.com/apikey).
- Primary and fallback models are configurable via `GEMINI_MODEL` and `GEMINI_FALLBACK_MODELS`.
- If Google's API returns `503 UNAVAILABLE`, `429 RESOURCE_EXHAUSTED`, or `504 DEADLINE_EXCEEDED`, DemandLens retries with bounded jittered backoff, tries fallback models, and gracefully falls back to deterministic grounded insights.

## 16. Troubleshooting Common Errors
- **`Unable to reach the DemandLens backend at http://localhost:8000`**: Ensure the FastAPI server (`uvicorn`) is running on port `8000` and `NEXT_PUBLIC_API_URL` matches.
- **`SECRET_KEY is missing or invalid`**: Ensure `.env` exists at the project root with a non-placeholder `SECRET_KEY`.
- **`Preflight response is not successful. Status code: 400`**: Ensure `ALLOWED_ORIGINS` and `FRONTEND_URL` on Render contain plain URLs only (`https://demand-lens-pi.vercel.app`) with no trailing slash and no Markdown link syntax (`[url](url)`).
- **`ValueError: Invalid endpoint` on upload**: Ensure `AWS_ENDPOINT_URL_S3` is a valid `https://...` URL (no quotes or Markdown formatting) when using `STORAGE_BACKEND=neon`, or fall back to local storage (`STORAGE_BACKEND=local` with `UPLOAD_DIR=/tmp/demandlens_uploads`).
- **Gemini shows deterministic fallback insights**: Check backend terminal logs for HTTP status (`401`/`403` indicates an invalid/unauthorized key; `503`/`429` indicates temporary Google free-tier capacity/rate limits).

```

## 6. Prerequisites
- Python 3.12+
- Node.js 20+ (tested with Node v26.0.0) and `npm`

## 7. Installation Instructions
```bash
# 1. Create and activate Python virtual environment
python3 -m venv .venv
source .venv/bin/activate

# 2. Install backend dependencies
pip install -r requirements.txt

# 3. Install frontend dependencies
cd frontend
npm install
cd ..
```

## 8. Backend Environment Setup
Copy `.env.example` to `.env` in the repository root and configure your keys.

**Local Development (SQLite + local disk):**
```dotenv
SECRET_KEY=replace_with_a_secure_random_secret
GEMINI_API_KEY=replace_with_your_gemini_api_key
GEMINI_MODEL=gemini-4-hydrogen
GEMINI_FALLBACK_MODELS=gemini-3.5-flash-lite,gemini-3.8-flash,gemini-2.5-flash
```

**Production (Render + Neon PostgreSQL + optional S3-compatible Object Storage):**
```dotenv
ENVIRONMENT=production
SECRET_KEY=replace_with_a_secure_random_secret
DATABASE_URL=postgresql://user:password@ep-example-pooler.region.aws.neon.tech/neondb?sslmode=require
FRONTEND_URL=https://demand-lens-pi.vercel.app
ALLOWED_ORIGINS=https://demand-lens-pi.vercel.app
UPLOAD_DIR=/tmp/demandlens_uploads
GEMINI_API_KEY=replace_with_your_gemini_api_key
GEMINI_MODEL=gemini-4-hydrogen
GEMINI_FALLBACK_MODELS=gemini-3.5-flash-lite,gemini-3.8-flash,gemini-2.5-flash

# Optional S3-compatible object storage (e.g. Neon Object Storage)
STORAGE_BACKEND=neon
NEON_STORAGE_BUCKET=demandlens-datasets
AWS_ENDPOINT_URL_S3=https://<branch-id>.storage.<region>.aws.neon.tech
AWS_REGION=eu-central-1
AWS_ACCESS_KEY_ID=your_access_key_id
AWS_SECRET_ACCESS_KEY=your_secret_access_key
```
Generate a strong `SECRET_KEY` with:
```bash
python3 -c "import secrets; print(secrets.token_hex(32))"
```

## 9. Frontend Environment Setup
By default, the frontend connects to `http://localhost:8000`.

- **Local (`frontend/.env.local`)**:
  ```dotenv
  NEXT_PUBLIC_API_URL=http://localhost:8000
  ```
- **Production (Vercel Environment Variables, Root Directory: `frontend`)**:
  ```dotenv
  NEXT_PUBLIC_API_URL=https://demandlens-api-n0i5.onrender.com
  ```
  *(Use the plain URL with no trailing slash.)*

## 10. Database Configuration
- **Development (default)**: Uses `sqlite:///.../backend/demandlens.db` (`backend/database.py`). Tables are initialized non-destructively on startup via `Base.metadata.create_all(bind=engine)`.
- **Production (Neon PostgreSQL)**: Set `DATABASE_URL` to your Neon pooled PostgreSQL connection string (`?sslmode=require`). `backend/database.py` automatically normalizes `postgres://` and `postgresql://` URLs to `postgresql+psycopg://` with `pool_pre_ping=True` and preserves query parameters. Introduce Alembic migrations before applying schema changes to existing production databases.

## 11. Backend Startup Command
From the repository root:
```bash
# Local development
.venv/bin/uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000

# Production (Render)
uvicorn backend.main:app --host 0.0.0.0 --port $PORT
```

## 12. Frontend Startup Command
From `frontend/`:
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) in your browser.

## 13. Test Commands
```bash
# Backend full test suite
.venv/bin/python -m pytest tests/ -v

# Frontend smoke tests, lint, TypeScript, and production build
cd frontend
npm test
npm run lint
npx tsc --noEmit
npm run build
```

## 14. API Documentation Location
When the backend is running, interactive OpenAPI documentation is available at:
- Swagger UI: `http://127.0.0.1:8000/docs`
- ReDoc: `http://127.0.0.1:8000/redoc`

## 15. Gemini API Configuration
- Set `GEMINI_API_KEY` in `.env` using a key from [Google AI Studio](https://aistudio.google.com/apikey).
- Primary and fallback models are configurable via `GEMINI_MODEL` and `GEMINI_FALLBACK_MODELS`.
- If Google's API returns `503 UNAVAILABLE`, `429 RESOURCE_EXHAUSTED`, or `504 DEADLINE_EXCEEDED`, DemandLens retries with bounded jittered backoff, tries fallback models, and gracefully falls back to deterministic grounded insights.

## 16. Troubleshooting Common Errors
- **`Unable to reach the DemandLens backend at http://localhost:8000`**: Ensure the FastAPI server (`uvicorn`) is running on port `8000` and `NEXT_PUBLIC_API_URL` matches.
- **`SECRET_KEY is missing or invalid`**: Ensure `.env` exists at the project root with a non-placeholder `SECRET_KEY`.
- **`Preflight response is not successful. Status code: 400`**: Ensure `ALLOWED_ORIGINS` and `FRONTEND_URL` on Render contain plain URLs only (`https://demand-lens-pi.vercel.app`) with no trailing slash and no Markdown link syntax (`[url](url)`).
- **`ValueError: Invalid endpoint` on upload**: Ensure `AWS_ENDPOINT_URL_S3` is a valid `https://...` URL (no quotes or Markdown formatting) when using `STORAGE_BACKEND=neon`, or fall back to local storage (`STORAGE_BACKEND=local` with `UPLOAD_DIR=/tmp/demandlens_uploads`).
- **Gemini shows deterministic fallback insights**: Check backend terminal logs for HTTP status (`401`/`403` indicates an invalid/unauthorized key; `503`/`429` indicates temporary Google free-tier capacity/rate limits).