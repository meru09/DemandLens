# DemandLens

**A Multi-Business Demand Intelligence Platform**

DemandLens is a web-based sales analytics and demand forecasting platform designed to help small and medium-sized businesses understand their historical sales patterns and make more informed demand-planning decisions.

Businesses can create workspaces, upload their own sales datasets, explore product-level sales history, and generate short-term demand forecasts through an interactive dashboard.

## 1. Project Objectives

- Make sales data analysis more accessible to small and medium-sized businesses.
- Transform raw sales data into structured, meaningful information.
- Provide product-level demand forecasts based on historical sales.
- Support multiple businesses with isolated data and controlled access.
- Present analytical results through an intuitive web interface.

## 2. Core Features

### Business Workspace and Authentication
- User registration and login.
- Business workspace management.
- Business membership and role-based access.
- Business-level data isolation.

### Dataset Management
- Upload CSV and Excel sales files.
- Preview uploaded datasets.
- Map date, product, and quantity columns.
- Validate and process sales data.
- View dataset processing information.

### Sales Analytics
- Explore available products.
- View product-level historical sales.
- Analyze weekly sales patterns.
- Access business-specific dashboard information.

### Demand Forecasting
- Generate short-term product demand forecasts.
- Forecast up to three weeks ahead.
- Compare forecast results with historical sales.
- Evaluate forecasting performance.

## 3. Main User Workflow

1. Register and access a business workspace.
2. Upload a CSV or Excel sales dataset.
3. Preview the uploaded data.
4. Map the required date, product, and quantity columns.
5. Validate and process the dataset.
6. Explore the available products.
7. Select a product to view its sales history.
8. Generate and review its demand forecast.
9. Evaluate forecasting performance.

## 4. Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | Next.js, React, TypeScript |
| Styling | Tailwind CSS |
| Data Visualization | Recharts |
| Backend API | Python, FastAPI |
| Database ORM | SQLAlchemy |
| Data Processing | Pandas, NumPy |
| Machine Learning | Scikit-learn |
| File Processing | OpenPyXL |
| Authentication | JWT, password hashing |
| Testing | Pytest |

## 5. System Architecture

DemandLens follows a client-server architecture.

```text
                  USER
                    |
                    v
          Next.js Web Application
                    |
              HTTP Requests
                    |
                    v
              FastAPI Backend
                    |
          +---------+---------+
          |         |         |
          v         v         v
       Auth     Business   Dataset
       Module   Services   Processing
          |         |         |
          +---------+---------+
                    |
                    v
             Database Layer
                    |
                    v
          Sales Data Processing
                    |
                    v
          Forecasting Services
                    |
                    v
          Analytics & Forecasts
                    |
                    v
             Web Dashboard
```

## 6. Project Structure

```text
DemandLens/
│
├── backend/
│   ├── auth.py
│   ├── auth_schemas.py
│   ├── business.py
│   ├── business_data.py
│   ├── business_products.py
│   ├── business_schemas.py
│   ├── dashboard_service.py
│   ├── database.py
│   ├── dataset_processing.py
│   ├── dataset_validation.py
│   ├── forecast_service.py
│   ├── main.py
│   ├── models.py
│   ├── schemas.py
│   └── security.py
│
├── frontend/
│   ├── src/
│   │   ├── app/
│   │   ├── components/
│   │   ├── lib/
│   │   └── types/
│   └── package.json
│
├── ml/
│   ├── aggregate_sales.py
│   ├── clean_data.py
│   ├── feature_engineering.py
│   ├── forecast_baseline.py
│   └── evaluate_all_products.py
│
├── tests/
├── data/
├── docs/
├── requirements.txt
├── .env.example
├── .gitignore
└── README.md
```

Local datasets, processed files, uploaded files, and database files are excluded from version control.

## 7. Getting Started

### Prerequisites

- Python 3.12
- Node.js 20.9 or later
- npm
- Git

### Clone the repository

```bash
git clone https://github.com/meru09/DemandLens.git
cd DemandLens
```

### Backend Setup

Create and activate a virtual environment:

```bash
python3 -m venv .venv
source .venv/bin/activate
```

Install dependencies:

```bash
pip install -r requirements.txt
```

Configure environment variables using `.env.example` as a reference. Set a secure secret key in your local `.env` file.

Start the backend:

```bash
uvicorn backend.main:app --reload
```

The API will be available at:

`http://127.0.0.1:8000`

Interactive API documentation:

`http://127.0.0.1:8000/docs`

### Frontend Setup

Open another terminal:

```bash
cd frontend
npm install
npm run dev
```

The frontend will be available at:

`http://localhost:3000`

The frontend API client uses `http://127.0.0.1:8000` by default. Configure `NEXT_PUBLIC_DEMANDLENS_API_URL` if your backend runs at a different address.

## 8. Testing

Run the backend test suite from the project root:

```bash
pytest
```

Tests cover important backend functionality, including authentication, business authorization, dataset processing, and forecasting services.

## 9. Security and Data Isolation

DemandLens is designed around business-level data separation.

- Authenticated requests use JWT-based authentication.
- Passwords are stored using password hashing.
- Business resources are accessed through membership authorization.
- Dataset uploads and processed files are organized by business.
- API operations enforce business-level access restrictions.

## 10. Current Development Status

DemandLens is under active development as a university graduation project.

The main development areas are:

- Business authentication and workspace access.
- Sales dataset upload and processing.
- Product-level sales analytics.
- Short-term demand forecasting.
- Frontend integration and user experience.
- Testing, evaluation, and documentation.

## 11. Future Improvements

Potential future improvements include:

- More advanced forecasting models.
- Additional forecasting evaluation methods.
- Improved data visualization.
- Expanded business reporting.
- Enhanced workspace collaboration.

---

**Developed as a Software Engineering Graduation Project.**

GitHub: https://github.com/meru09/DemandLens