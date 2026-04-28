# Third Places — Backend

Serverless REST API for the Third Places platform — helping young Melbourne adults (18–25) discover free community spaces by surfacing public third places from open datasets.

Built with **AWS Lambda Powertools** (Python). Deployed via **AWS CDK**.

---

## Tech Stack

| Layer           | Technology                                          |
| --------------- | --------------------------------------------------- |
| API Framework   | AWS Lambda Powertools (`APIGatewayHttpResolver`)    |
| Validation      | Pydantic v2                                         |
| ORM             | SQLAlchemy 2.0 + psycopg2 + GeoAlchemy2             |
| Observability   | Lambda Powertools Logger + Tracer (AWS X-Ray)       |
| Infrastructure  | AWS CDK (Python)                                    |
| Runtime         | AWS Lambda (Python 3.11) + API Gateway v2 (HTTP)    |

---

## Prerequisites

- Python ≥ 3.11
- Node.js ≥ 18 (required by AWS CDK CLI)
- AWS CLI configured with valid credentials (`aws configure`)
- AWS CDK CLI (`npm install -g aws-cdk`)
- Access to a PostgreSQL instance (local or AWS RDS) — managed by the `database/` module

---

## Project Structure

```
backend/
├── app.py                     # CDK App entry point
├── cdk.json                   # CDK project configuration
├── backend/                   # CDK constructs package
│   ├── __init__.py
│   └── backend_stack.py       # Stack: Lambda + API Gateway + VPC + Secrets
├── runtime/                   # Lambda application code (bundled & uploaded to Lambda)
│   ├── main.py                # Lambda handler + Powertools route registration
│   ├── config.py              # Configuration loader (env vars / Secrets Manager)
│   ├── database.py            # SQLAlchemy engine, session factory
│   ├── api/                   # Route handlers (one file per resource)
│   │   ├── places.py          # GET /api/popular-places, /api/places, /api/places/{id}
│   │   ├── amenities.py       # GET /api/nearby-amenities
│   │   ├── localities.py      # GET /api/localities
│   │   ├── categories.py      # GET /api/categories
│   │   └── waitlist.py        # POST /api/waitlist
│   ├── models/                # SQLAlchemy ORM models
│   ├── schemas/               # Pydantic request / response schemas
│   └── requirements.txt       # Runtime dependencies (Powertools, SQLAlchemy, etc.)
├── tests/                     # Test suite
│   └── unit/
│       ├── conftest.py        # Shared fixtures (SimpleNamespace factories)
│       ├── test_backend_stack.py
│       ├── test_places.py
│       ├── test_amenities.py
│       ├── test_categories.py
│       ├── test_localities.py
│       ├── test_schemas.py
│       └── test_waitlist.py
├── local_dev.py               # Local development entry point (ASGI shim + uvicorn)
├── pyproject.toml             # Pytest config (pythonpath = ["runtime"])
├── requirements.txt           # CDK dependencies (aws-cdk-lib, constructs)
├── requirements-dev.txt       # Dev dependencies (pytest, pytest-mock)
├── .env.example               # Environment variable template (local dev only)
├── .gitignore
├── API.md                     # Frontend API handoff document
└── README.md
```

> **Note:** Database schema, migrations (Alembic), and ETL pipelines are maintained separately in the `database/` module. Refer to [`database/README.md`](../database/README.md) for data model details.

---

## Quick Start — Local Development

```bash
# 1. Activate the virtual environment
source .venv/bin/activate

# 2. Install runtime dependencies
pip install -r runtime/requirements.txt

# 3. Configure environment variables
cp .env.example .env   # fill in your DATABASE_URL

# 4. Start local development server
python local_dev.py    # → http://localhost:8000
```

`local_dev.py` uses a custom ASGI shim that constructs API Gateway v2 events from HTTP requests and routes them through the same Lambda handler. Served by **uvicorn** — same logic as production, zero AWS dependency.

### Custom Port & Host

```bash
python local_dev.py --port 3000           # → http://0.0.0.0:3000
python local_dev.py --host 127.0.0.1      # bind to localhost only
```

### Smoke Test (curl)

Once the server is running, verify with:

```bash
# Health check
curl http://localhost:8000/

# Popular places (homepage carousel)
curl "http://localhost:8000/api/popular-places?limit=2"

# List places with filters
curl "http://localhost:8000/api/places?locality=Melbourne&category=park&page=1&size=5"

# Single place detail
curl "http://localhost:8000/api/places/ChIJgf0RD7FC1moRiEMpaluRHaQ"

# Localities
curl http://localhost:8000/api/localities

# Categories
curl http://localhost:8000/api/categories

# Nearby amenities (PostGIS spatial query)
curl "http://localhost:8000/api/nearby-amenities?lat=-37.8098&lng=144.9652&radius=300"
```

---

## Quick Start — Deploy to AWS

```bash
# 1. Activate the virtual environment
source .venv/bin/activate

# 2. Install CDK dependencies
pip install -r requirements.txt

# 3. Bootstrap CDK (first time only)
cdk bootstrap

# 4. Deploy
cdk deploy --context stage=dev
```

The deploy output will print the API Gateway endpoint URL. Use `--context stage=staging` or `stage=prod` for other environments.

---

## Environment Variables

| Variable                   | Description                        | Local         | Production      |
| -------------------------- | ---------------------------------- | ------------- | --------------- |
| `DATABASE_SECRET_ID`       | AWS Secrets Manager secret name/id | —             | CDK context     |
| `DATABASE_URL`             | PostgreSQL connection string       | `.env` file   | Secrets Manager |
| `DATABASE_SCHEMA`          | Database schema name               | `third_places`| `third_places`  |
| `LLM_API_KEY`              | API key for the LLM service        | `.env` file   | Secrets Manager |
| `ENV`                      | Runtime environment                | `development` | `production`    |
| `POWERTOOLS_SERVICE_NAME`  | Service name for structured logs   | `.env` file   | Auto-configured |
| `POWERTOOLS_LOG_LEVEL`     | Log level (DEBUG, INFO, etc.)      | `.env` file   | Auto-configured |

> **Production:** Database credentials are read from the existing AWS Secrets Manager secret named `third-places/database-url-prod` by default. CDK injects that stable secret name as `DATABASE_SECRET_ID` and grants the Lambda functions read access. Override the name with `--context databaseSecretName=<secret-name>` if a separate environment-specific secret is created later. The `.env` file is only used for local development.

---

## API Endpoints — Iteration 1

| Method | Path                       | Description                                            |
| ------ | -------------------------- | ------------------------------------------------------ |
| GET    | `/`                        | Root — API status message                              |
| GET    | `/health`                  | Health check                                           |
| GET    | `/api/popular-places`      | Popular places for homepage carousel                   |
| GET    | `/api/places`              | List places with filtering, pagination, summary hours, and active mood tags |
| GET    | `/api/places/{place_id}`   | Place details with hours, nearby amenities, and active mood tags |
| GET    | `/api/mood-tags`           | Predefined mood tag options                            |
| GET    | `/api/places/{place_id}/mood-tags` | Today's active mood tag counts for a place      |
| POST   | `/api/places/{place_id}/mood-tags` | Submit a mood tag after geolocation validation |
| GET    | `/api/localities`          | All covered localities with place counts               |
| GET    | `/api/categories`          | All categories grouped by theme                        |
| GET    | `/api/nearby-amenities`    | Nearby street furniture and toilets (PostGIS)          |
| POST   | `/api/waitlist`            | Register interest for an unsupported suburb            |

> For request/response schemas, query parameters, and example payloads, see [`API.md`](API.md).

### Future Endpoints (Iteration 2+)

| Method | Path              | Description                         | Iteration |
| ------ | ----------------- | ----------------------------------- | --------- |
| GET    | `/api/events`     | List community events               | 2         |
| POST   | `/api/events`     | Create a community event            | 2         |
| POST   | `/api/ai/plan`    | AI-powered place & event planner    | 3         |

---

## Error Response Format

All error responses follow a consistent structure:

```json
{
  "detail": "Human-readable error message"
}
```

| HTTP Status | Meaning                 | When                                          |
| ----------- | ----------------------- | --------------------------------------------- |
| 400         | Bad Request             | Missing or malformed query parameters         |
| 404         | Not Found               | Resource does not exist                       |
| 422         | Unprocessable Entity    | Request body fails Pydantic validation        |
| 500         | Internal Server Error   | Unexpected server-side failure                |

---

## Pagination

Paginated endpoints accept the following query parameters:

| Parameter | Type | Default | Max | Description         |
| --------- | ---- | ------- | --- | ------------------- |
| `page`    | int  | 1       | —   | Page number (1-based) |
| `size`    | int  | 20      | 100 | Items per page      |

Paginated responses return:

```json
{
  "items": [],
  "total": 42,
  "page": 1,
  "size": 20
}
```

---

## Deployment

Infrastructure is defined as code using **AWS CDK** (Python) in the `backend/` package.

### What CDK Manages

| Resource                  | Purpose                                    |
| ------------------------- | ------------------------------------------ |
| AWS Lambda                | Runs Powertools API handler                |
| API Gateway v2 (HTTP API) | Routes HTTP requests to Lambda             |
| VPC / Security Groups     | Network access from Lambda to RDS          |
| Secrets Manager           | Stores database credentials                |
| IAM Roles                 | Least-privilege execution permissions      |

### Commands

| Command                              | Description                           |
| ------------------------------------ | ------------------------------------- |
| `cdk synth`                          | Generate CloudFormation template      |
| `cdk diff`                           | Preview infrastructure changes        |
| `cdk deploy --context stage=dev`     | Deploy to dev environment             |
| `cdk deploy --context stage=staging` | Deploy to staging environment         |
| `cdk deploy --context stage=prod`    | Deploy to production                  |
| `cdk destroy --context stage=dev`    | Tear down dev environment             |

### Multi-Environment

The `stage` context variable maps directly to the project's branching strategy:

| Branch    | CDK Stage   | AWS Resources Suffix |
| --------- | ----------- | -------------------- |
| `dev`     | `dev`       | `-dev`               |
| `staging` | `staging`   | `-staging`           |
| `main`    | `prod`      | `-prod`              |

---

## Testing

```bash
pytest tests/ -v
```

---

## Commit Conventions

Follow the project's [Branching Strategy](../docs/Branching%20strategy.docx) and use conventional commit prefixes:

| Prefix    | Usage                                  |
| --------- | -------------------------------------- |
| `feat:`   | New feature                            |
| `fix:`    | Bug fix                                |
| `chore:`  | Dependency updates, cleanup, config    |
| `test:`   | Adding or updating tests               |
| `docs:`   | Documentation changes                  |
| `wip:`    | Work in progress (end-of-day pushes)   |

Commit small and often. One logical change per commit.
