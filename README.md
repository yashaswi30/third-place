# Third Places

> Helping young Melbourne adults (18–25) discover free community spaces and feel confidently connected.

Third Places is a web platform that surfaces public "third places" — parks, libraries, community centres, art spaces, and more — using open data from the City of Melbourne and Data Vic. Users can search by suburb, filter by amenities, match places to their mood, and explore local events — all without creating an account or sharing personal information.

## Project Structure

```
.
├── docs/           Documentation & course deliverables
├── frontend/       React + TypeScript web application (Vite)
├── backend/        Lambda Powertools REST API (deployed via AWS CDK)
└── database/       ETL pipeline (AWS RDS PostgreSQL + PostGIS)
```

## Tech Stack

| Layer       | Technology                                          | Deployment          |
| ----------- | --------------------------------------------------- | ------------------- |
| Frontend    | React 19, TypeScript, Vite, TanStack Query, Leaflet | AWS S3 + CloudFront |
| Backend     | Lambda Powertools, Python 3.11, CDK                 | AWS Lambda          |
| Database    | PostgreSQL + PostGIS (SQLAlchemy)                    | AWS RDS             |
| ETL         | Python (pandas)                                     | Scheduled batch     |
| Maps        | react-leaflet + OpenStreetMap                       | Client-side         |
| AI          | LLM API                                             | External API        |

## Quick Start

### Frontend

```bash
cd frontend
npm install
npm run dev          # → http://localhost:5173
```

### Backend

```bash
cd backend
source .venv/bin/activate
pip install -r runtime/requirements.txt
cp .env.example .env   # fill in your database credentials
python local_dev.py    # → http://localhost:8000
```

### Database

```bash
cd database
pip install -r requirements.txt
cp .env.example .env  # fill in your database credentials
alembic upgrade head  # apply migrations
```

## Data Sources

All datasets are published under **Creative Commons Attribution 4.0 (CC BY 4.0)**.

- **City of Melbourne Open Data** — Municipal boundary, postcodes, live music venues, public memorials & sculptures, drinking fountains, public barbecues, playgrounds, public toilets
- **Data Vic** — Outdoor artworks, street furniture, landmarks & places of interest, open space

## Team

| Member    | Role                    |
| --------- | ----------------------- |
| Yashaswi  | UI/UX Design            |
| Isabel    | Frontend & Cloud        |
| Carl      | Software Engineering    |
| Albin     | Data Engineering        |
| Shaoqi    | Data Analysis           |
| Shyam     | DevOps & Project Mgmt   |

**Course:** FIT5120 Industry Experience — Monash University  
**Team:** TE03 Helix
