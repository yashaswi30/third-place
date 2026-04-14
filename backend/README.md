# Third Places — Backend

FastAPI REST API powering the Third Places platform. Helps young Melbourne adults (18–25) discover free community spaces by surfacing public third places from open datasets.

Deployed to **AWS Lambda** via [Mangum](https://github.com/jordanerr/mangum).

---

## Prerequisites

- Python ≥ 3.11
- pip
- Access to a MySQL instance (local or AWS RDS) — managed by the `database/` module

## Quick Start

```bash
pip install -r requirements.txt
cp .env.example .env          # fill in your database credentials
uvicorn app.main:app --reload # → http://localhost:8000
```

Interactive API docs are available at:

- **Swagger UI** — http://localhost:8000/docs
- **ReDoc** — http://localhost:8000/redoc

---

## Project Structure

```
backend/
├── app/
│   ├── __init__.py
│   ├── main.py              # FastAPI application entry point + Mangum handler
│   ├── config.py            # Settings loaded from environment variables
│   ├── database.py          # SQLAlchemy engine, session factory, Base
│   ├── api/                 # Route handlers (one router per resource)
│   │   ├── __init__.py
│   │   ├── places.py        # GET /api/places, GET /api/places/{id}
│   │   ├── amenities.py     # GET /api/amenities
│   │   ├── suburbs.py       # GET /api/suburbs/{name}
│   │   ├── mood.py          # GET /api/mood/recommend
│   │   └── waitlist.py      # POST /api/waitlist
│   ├── models/              # SQLAlchemy ORM models
│   │   ├── __init__.py
│   │   ├── postcode.py
│   │   ├── location.py
│   │   ├── third_place.py
│   │   ├── artwork.py
│   │   ├── open_space.py
│   │   ├── playground.py
│   │   ├── landmark.py
│   │   ├── live_music.py
│   │   ├── amenity.py
│   │   └── waitlist.py
│   ├── schemas/             # Pydantic request / response schemas
│   │   ├── __init__.py
│   │   ├── place.py
│   │   ├── amenity.py
│   │   ├── suburb.py
│   │   ├── mood.py
│   │   └── waitlist.py
│   └── services/            # Business logic layer
│       ├── __init__.py
│       ├── place_service.py
│       ├── suburb_service.py
│       ├── mood_service.py
│       └── waitlist_service.py
├── tests/                   # Pytest test suite
│   ├── conftest.py
│   ├── test_places.py
│   ├── test_amenities.py
│   ├── test_suburbs.py
│   ├── test_mood.py
│   └── test_waitlist.py
├── requirements.txt
├── .env.example
├── API.md                   # Frontend API handoff document
└── README.md
```

> **Note:** Database schema, migrations (Alembic), and ETL pipelines are maintained separately in the `database/` module. Refer to [`database/README.md`](../database/README.md) for data model details.

---

## Environment Variables

| Variable       | Description                          | Example                                          |
| -------------- | ------------------------------------ | ------------------------------------------------ |
| `DATABASE_URL` | MySQL connection string (SQLAlchemy) | `mysql+pymysql://user:pass@host:3306/thirdplace` |
| `LLM_API_KEY`  | API key for the LLM service          | `sk-...`                                         |
| `ENV`          | Runtime environment                  | `development` / `production`                     |

---

## API Endpoints — Iteration 1

| Method | Path                   | Description                                        |
| ------ | ---------------------- | -------------------------------------------------- |
| GET    | `/`                    | Root — API status message                          |
| GET    | `/health`              | Health check                                       |
| GET    | `/api/places`          | List third places with filtering and pagination    |
| GET    | `/api/places/{id}`     | Get a single place by ID with full details         |
| GET    | `/api/amenities`       | List all amenity types available for filtering     |
| GET    | `/api/suburbs/{name}`  | Get suburb info and coverage status                |
| GET    | `/api/mood/recommend`  | Mood-based place recommendations                   |
| POST   | `/api/waitlist`        | Register interest for an unsupported suburb        |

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

The application runs on **AWS Lambda**. The `handler` object in `app/main.py` is the Lambda entry point:

```python
from mangum import Mangum
handler = Mangum(app, lifespan="off")
```

Configure AWS API Gateway to proxy all requests to this Lambda function.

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
