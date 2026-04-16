# Third Places — Backend Data Flow Analysis

> A reference for understanding the system architecture. All data is sourced from real AWS Console resources.

---

## 1. AWS Resource Overview

```mermaid
graph LR
    subgraph User
        B["🌐 Browser"]
    end

    subgraph AWS["AWS ap-southeast-4 (Melbourne)"]
        CF["☁️ CloudFront<br/>d3igjtzjk4jtjy.cloudfront.net"]
        S3["📦 S3<br/>third-places-frontend-prod"]
        APIGW["🔀 API Gateway v2<br/>iudtxtawti.execute-api..."]
        L1["⚡ Lambda Core<br/>third-places-core-prod<br/>512MB / 10s"]
        L2["⚡ Lambda Spatial<br/>third-places-spatial-prod<br/>1024MB / 30s"]
        SM["🔑 Secrets Manager<br/>third-places/database-url-prod"]
        RDS["🗄️ RDS PostgreSQL + PostGIS<br/>db-master-instance-5120"]
    end

    B -->|"HTTPS static assets"| CF --> S3
    B -->|"HTTPS API requests"| APIGW
    APIGW -->|"Path-based routing"| L1
    APIGW -->|"Path-based routing"| L2
    L1 -->|"Read credentials on cold start"| SM
    L2 -->|"Read credentials on cold start"| SM
    L1 -->|"SQL queries"| RDS
    L2 -->|"PostGIS spatial queries"| RDS
```

### Resource Reference Table

| AWS Service | Resource Name | Purpose |
|---|---|---|
| **CloudFront** | `d3igjtzjk4jtjy.cloudfront.net` | CDN for frontend acceleration |
| **S3** | `third-places-frontend-prod` | Hosts frontend HTML/JS/CSS |
| **API Gateway v2** | `iudtxtawti.execute-api.ap-southeast-4.amazonaws.com` | HTTP request routing |
| **Lambda (Core)** | `third-places-core-prod` — 512MB, 10s | Handles places/localities/categories |
| **Lambda (Spatial)** | `third-places-spatial-prod` — 1024MB, 30s | Handles PostGIS spatial queries |
| **Secrets Manager** | `third-places/database-url-prod` | Encrypted database connection string |
| **RDS PostgreSQL** | `db-master-instance-5120` — Port 5432 | Database with PostGIS extension |

---

## 2. How Requests Reach Lambda

### API Gateway Route Table (Live Data)

```
API Gateway (third-places-prod)
│
├── GET  /                        → Core Lambda
├── GET  /health                  → Core Lambda
├── GET  /api/places              → Core Lambda
├── GET  /api/places/{place_id}   → Core Lambda
├── GET  /api/popular-places      → Core Lambda
├── GET  /api/localities          → Core Lambda
├── GET  /api/categories          → Core Lambda
├── POST /api/waitlist            → Core Lambda
│
├── GET  /api/nearby-amenities    → Spatial Lambda
└── GET  /api/suburb-stats        → Spatial Lambda
```

### What Does API Gateway Do?

API Gateway **does not execute any business logic**. It performs exactly three tasks:

1. **Receives HTTPS requests** — handles TLS termination
2. **CORS preflight** — automatically responds to `OPTIONS` requests
3. **Constructs an event JSON** — packages the HTTP request into a JSON object and passes it to Lambda

```
User sends: GET /api/places?search=Carlton&page=1

API Gateway constructs a JSON event:
{
    "version": "2.0",
    "routeKey": "GET /api/places",
    "rawPath": "/api/places",
    "queryStringParameters": {
        "search": "Carlton",
        "page": "1"
    },
    "requestContext": {
        "http": { "method": "GET", "path": "/api/places" }
    }
}

→ Passed to Lambda handler(event, context)
```

---

## 3. How Lambda Processes Requests

### Cold Start vs Warm Start

```mermaid
graph TB
    subgraph ColdStart["❄️ Cold Start (First Request)"]
        direction TB
        C1["1. AWS provisions execution environment"]
        C2["2. Load Python runtime"]
        C3["3. Import all modules"]
        C4["4. Fetch credentials from Secrets Manager"]
        C5["5. SQLAlchemy creates Engine"]
        C6["6. Execute handler()"]
        C1 --> C2 --> C3 --> C4 --> C5 --> C6
    end

    subgraph WarmStart["🔥 Warm Start (Subsequent Requests)"]
        direction TB
        H1["Execute handler() directly"]
    end
```

> **Key insight**: Credentials are fetched from Secrets Manager only once during cold start, then cached in memory for all subsequent invocations.

### Request Processing Pipeline (5 Steps)

```
Event JSON arrives
    ↓
① handler(event, context)          ← main_core.py or main_spatial.py
    ↓
② APIGatewayHttpResolver          ← Powertools framework matches URL path
    ↓
③ Route Handler function           ← e.g. list_places() in api/places.py
    ↓
④ SQLAlchemy ORM query             ← session.query(Place).filter(...)
    ↓
⑤ Pydantic Schema serialisation    ← PlaceSummary(...).model_dump()
    ↓
Returns { statusCode: 200, body: "JSON..." }
```

---

## 4. How Lambda Connects to the Database

```mermaid
sequenceDiagram
    participant L as Lambda
    participant SM as Secrets Manager
    participant RDS as RDS PostgreSQL

    Note over L: Cold Start
    L->>SM: GetSecretValue("third-places/database-url-prod")
    SM-->>L: "postgresql+psycopg2://postgres:***@db-master...rds.amazonaws.com:5432/postgres"
    L->>L: SQLAlchemy create_engine(url, poolclass=NullPool)

    Note over L: Processing Request
    L->>RDS: SQL: SELECT * FROM third_places.place WHERE ...
    RDS-->>L: Returns row data
    L->>L: ORM object → Pydantic Schema → JSON
    L-->>L: Close session (NullPool = no persistent connections)
```

### Why NullPool?

Each Lambda invocation may run in a different execution environment. A standard ConnectionPool would cause:
- **Connection leaks** — connections are not released when Lambda freezes between invocations
- **Connection explosion** — 1,000 concurrent requests = 1,000 pooled connections

**NullPool** solves this: each request opens a fresh connection and closes it immediately after use.

---

## 5. End-to-End Request Trace

### Example: User Searches for "Carlton" Places

```mermaid
sequenceDiagram
    participant User as 🌐 Browser
    participant CF as ☁️ CloudFront
    participant APIGW as 🔀 API Gateway
    participant Core as ⚡ Core Lambda
    participant RDS as 🗄️ PostgreSQL

    User->>CF: GET https://d3igjtzjk4jtjy.cloudfront.net
    CF->>User: Returns index.html + JS bundle

    Note over User: JavaScript executes, initiates API request

    User->>APIGW: GET /api/places?search=Carlton&page=1&size=20
    APIGW->>APIGW: Route match "GET /api/places" → Core Lambda
    APIGW->>Core: Lambda Proxy Event (JSON)

    Core->>Core: Powertools resolves → api/places.py → list_places()
    Core->>RDS: SELECT place.*, category.*, theme.*, locality.*<br/>FROM third_places.place<br/>JOIN category, theme, locality<br/>WHERE place_name ILIKE '%Carlton%'<br/>LIMIT 20 OFFSET 0
    RDS-->>Core: 20 rows returned

    Core->>Core: Each row → PlaceSummary(place_id, place_name, ...)<br/>Wrap → PaginatedResponse(items, total, page, size)<br/>Serialise → .model_dump() → JSON dict

    Core-->>APIGW: { statusCode: 200, body: '{"items":[...],"total":176}' }
    APIGW-->>User: HTTP 200 + JSON body
```

### Example: Map Displays Nearby Toilets

```mermaid
sequenceDiagram
    participant User as 🌐 Browser
    participant APIGW as 🔀 API Gateway
    participant Spatial as ⚡ Spatial Lambda
    participant RDS as 🗄️ PostgreSQL + PostGIS

    User->>APIGW: GET /api/nearby-amenities?lat=-37.81&lng=144.96&radius=2000
    APIGW->>Spatial: Lambda Proxy Event

    Spatial->>RDS: SELECT toilet_id, address,<br/>ST_Y(coords) AS lat, ST_X(coords) AS lng,<br/>ST_Distance(coords, ST_MakePoint(144.96,-37.81)) AS distance_m<br/>FROM third_places.public_toilet<br/>WHERE ST_DWithin(coords, point, 2000)<br/>ORDER BY distance_m LIMIT 50
    RDS-->>Spatial: Spatial query results

    Spatial->>Spatial: Each row → ToiletResult(toilet_id, lat, lng, distance_m)
    Spatial-->>APIGW: { public_toilets: [...], street_furniture: [...] }
    APIGW-->>User: HTTP 200 + JSON
```

---

## 6. Why Two Separate Lambda Functions

| Dimension | Core Lambda | Spatial Lambda |
|---|---|---|
| **Query Type** | Standard SQL (JOIN + WHERE) | PostGIS spatial functions (ST_DWithin) |
| **CPU Usage** | Low | High (geospatial computation) |
| **Memory** | 512 MB is sufficient | Requires 1024 MB |
| **Timeout** | 10 seconds | 30 seconds (large-radius queries are slow) |
| **Timeout Scenario** | Almost never | 2km radius in data-dense areas |
| **Scaling** | Independently scales to 1,000 concurrent | Independently scales to 1,000 concurrent |
| **Isolation** | Spatial slowdowns do not affect Core | Core high-concurrency does not starve Spatial |

---

## 7. Frequently Asked Questions

### Q1: Why Lambda instead of EC2?
> Lambda is pay-per-request ($0 when idle) and scales automatically. EC2 requires 24/7 uptime and manual scaling configuration.

### Q2: What is the role of API Gateway?
> It is an HTTP router: it receives HTTPS requests, handles CORS, and dispatches requests to different Lambda functions based on the URL path. It does not run any business logic.

### Q3: How are database credentials managed?
> They are stored in AWS Secrets Manager (encrypted at rest). Lambda fetches the credentials via the SDK during cold start — no plaintext passwords in code or environment variables.

### Q4: What happens if 1,000 users access simultaneously?
> Lambda automatically spins up 1,000 instances, each handling one request. API Gateway supports 10,000 req/s by default. No configuration required.

### Q5: Do the two Lambdas sharing a database cause conflicts?
> No. Each request opens an independent session with NullPool (connection closed after use). PostgreSQL natively supports hundreds of concurrent connections.

### Q6: How does the frontend know which Lambda to call?
> It doesn't, and it doesn't need to. The frontend only knows a single URL (the API Gateway endpoint). API Gateway handles path-based routing behind the scenes.

### Q7: What is PostGIS?
> A spatial extension for PostgreSQL. It enables the database to store geographic coordinates and perform spatial queries such as "find all toilets within 2km" using `ST_DWithin`.

### Q8: Why not use DynamoDB?
> The data has complex relational structures (place → category → theme, place → locality → municipality) that require JOINs. DynamoDB is a NoSQL store and does not support JOINs. Additionally, PostGIS spatial queries are required.

### Q9: What is CDK?
> AWS Cloud Development Kit. It allows you to define infrastructure (Lambda, API Gateway, Secrets Manager) as Python code. A single `cdk deploy` command creates or updates all AWS resources — orders of magnitude faster than manual console configuration.

### Q10: Is the code identical between local development and production?
> Yes. `local_dev.py` constructs a synthetic API Gateway event and passes it to the exact same `handler()` function that runs on Lambda. This guarantees behavioural parity between local testing and production.
