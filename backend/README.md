# Third Places — Backend

FastAPI REST API powering the Third Places platform. Deployed to **AWS Lambda** via [Mangum](https://github.com/jordanerr/mangum).

## Prerequisites

- Python ≥ 3.11
- pip

## Getting Started

```bash
pip install -r requirements.txt
cp .env.example .env   # fill in your database credentials
uvicorn app.main:app --reload   # → http://localhost:8000
```

Once running, interactive API docs are available at:

- **Swagger UI** — http://localhost:8000/docs
- **ReDoc** — http://localhost:8000/redoc

## Project Structure

```
backend/
├── app/
│   ├── __init__.py
│   ├── main.py          FastAPI application entry point + Mangum handler
│   ├── config.py         Settings loaded from environment variables
│   ├── api/              Route handlers (one file per resource)
│   ├── models/           SQLAlchemy ORM models
│   ├── schemas/          Pydantic request / response schemas
│   └── services/         Business logic layer
├── tests/                Pytest test suite
├── requirements.txt
├── .env.example
└── README.md
```

## API Endpoints (Planned)

| Method | Path                    | Description                                 |
| ------ | ----------------------- | ------------------------------------------- |
| GET    | `/`                     | Root — API status message                    |
| GET    | `/health`               | Health check                                 |
| GET    | `/api/places`           | List third places (with filters)             |
| GET    | `/api/places/{id}`      | Get a single place by ID                     |
| GET    | `/api/suburbs/{name}`   | Get suburb info & available places           |
| GET    | `/api/mood/recommend`   | Mood-based place recommendations             |
| GET    | `/api/events`           | List community events                        |
| POST   | `/api/events`           | Create a community event                     |
| POST   | `/api/ai/plan`          | AI-powered place & event planner             |

## Environment Variables

| Variable        | Description                           | Example                                              |
| --------------- | ------------------------------------- | ---------------------------------------------------- |
| `DATABASE_URL`  | MySQL connection string (SQLAlchemy)  | `mysql+pymysql://user:pass@host:3306/thirdplace`     |
| `LLM_API_KEY`   | API key for the LLM service           | `sk-...`                                             |
| `ENV`           | Runtime environment                   | `development` / `production`                         |

## Deployment

The application runs on AWS Lambda. The `handler` object in `app/main.py` is the Lambda entry point:

```python
from mangum import Mangum
handler = Mangum(app, lifespan="off")
```

Configure AWS API Gateway to route all requests to this Lambda function.

## Testing

```bash
pytest tests/ -v
```
