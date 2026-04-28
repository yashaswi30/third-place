# Third Places — Database

Database migrations (Alembic) and ETL pipeline for the Third Places platform.
Production database: **AWS RDS PostgreSQL + PostGIS** (ap-southeast-4, Melbourne region).

---

## Prerequisites

- Python ≥ 3.11
- pip
- Access to the PostgreSQL instance (AWS RDS)

---

## Getting Started

```bash
pip install -r requirements.txt
cp .env.example .env   # fill in your database credentials
```

### Run Migrations

```bash
alembic upgrade head                              # apply all migrations
alembic downgrade -1                              # rollback last migration
alembic revision --autogenerate -m "description"  # create new migration
alembic history                                   # view migration history
```

### Run ETL (Data Import)

```bash
# Place CSV files in raw_data/, then:
python etl/run_etl.py
```

---

## Project Structure

```
database/
├── alembic/              Alembic migration framework
│   ├── versions/         Individual migration scripts
│   ├── env.py            Alembic environment configuration
│   └── script.py.mako    Migration script template
├── alembic.ini           Alembic configuration file
├── etl/                  ETL pipeline — CSV → PostgreSQL loaders
│   └── .gitkeep
├── raw_data/             Raw CSV datasets (not committed to git)
│   └── .gitkeep
├── requirements.txt      Python dependencies
├── .env.example          Environment variable template
└── README.md
```

---

## Database Connection

| Property   | Value                                                                   |
| ---------- | ----------------------------------------------------------------------- |
| Engine     | PostgreSQL (with PostGIS extension)                                     |
| Host       | `db-master-instance-5120.cnck62mcif5j.ap-southeast-4.rds.amazonaws.com` |
| Port       | `5432`                                                                  |
| Database   | `postgres`                                                              |
| Schema     | `third_places`                                                          |
| Region     | `ap-southeast-4` (Melbourne)                                            |

> **Credentials** are in the `.env` file (see `.env.example`). Never commit credentials to git.

---

## Data Model

Schema: `third_places`

### Core Tables (Backend ORM)

```
theme ──1:M──▶ category ──1:M──▶ place
                                   │
municipality ──1:M──▶ locality ────┘
                         │
                         ├──1:M──▶ street_furniture ──M:1──▶ furniture_model
                         └──1:M──▶ public_toilet

business_status ──1:M──▶ place

waitlist (standalone — user demand signals)

mood_tag ──1:M──▶ place_mood ◀──M:1── place
       └──1:M──▶ place_mood_vote ◀──M:1── place
```

### Table Reference

| Table              | Primary Key    | Description                                           |
| ------------------ | -------------- | ----------------------------------------------------- |
| `theme`            | `theme_id`     | Top-level grouping (e.g., Leisure/Recreation)         |
| `category`         | `category_id`  | Place category within a theme (e.g., park, library)   |
| `business_status`  | `status_id`    | Operational status (OPERATIONAL, CLOSED, etc.)        |
| `municipality`     | `municipality_id` | Municipal council area                             |
| `locality`         | `locality_id`  | Suburb/locality within a municipality                 |
| `place`            | `place_id` (str) | Individual third place with coordinates + metadata |
| `mood_tag`         | `mood_id`      | Predefined Epic 3 mood options                       |
| `place_mood`       | `place_mood_id` | Current Melbourne-day mood aggregate per place/tag  |
| `place_mood_vote`  | `vote_id`      | Immutable mood submission history                    |
| `furniture_model`  | `model_id`     | Catalogue entry for street furniture types            |
| `street_furniture` | `gis_id`       | Individual furniture item (seat, BBQ, fountain, etc.) |
| `public_toilet`    | `toilet_id`    | Public toilet with accessibility metadata             |
| `waitlist`         | `id`           | User-submitted demand signal for unsupported suburbs  |

### Spatial Columns

The following tables contain PostGIS `geometry` columns for spatial queries:

| Table              | Column   | Usage                                      |
| ------------------ | -------- | ------------------------------------------ |
| `street_furniture` | `coords` | ST_DWithin radius search for nearby items  |
| `public_toilet`    | `coords` | ST_DWithin radius search for nearby items  |

> These columns are **not** mapped to ORM attributes. Spatial lookups are handled via raw SQL with `ST_DWithin`, `ST_X`, `ST_Y`, and `ST_Transform`.

### Epic 3 Mood Tables

Mood tags use the existing `third_places.mood_tag` and `third_places.place_mood` tables, plus the additive `third_places.place_mood_vote` history table.

- `mood_tag` stores predefined options such as `quiet`, `lively`, `cozy`, `studious`, `social`, and `relaxing`.
- `place_mood` stores the current Melbourne-day aggregate count for each `(place_id, mood_id)` pair. The `mood_date` column is required and defaults to the current `Australia/Melbourne` calendar date.
- `place_mood_vote` stores every accepted submission with user coordinates, calculated distance, Melbourne calendar date, and timestamp.

Apply the additive schema update with:

```bash
psql "$DATABASE_URL" -f database/scripts/iteration2_epic3_mood.sql
```

---

## Themes & Categories

| Theme                  | Categories                                              |
| ---------------------- | ------------------------------------------------------- |
| Cafes and Restaurants  | cafe, restaurant, bar, fast_food, bakery, night_club    |
| Entertainment          | entertainment, hotel                                    |
| Leisure/Recreation     | park, playground, recreation, event_venue, landmark     |
| Place Of Assembly      | museum, library, education                              |
| Place of Worship       | religious_place                                         |
| Community Use          | government, other, shopping                             |

---

## Data Sources (12 CSV Datasets)

All datasets are published under **Creative Commons Attribution 4.0 (CC BY 4.0)**.

**City of Melbourne Open Data:**
Municipal boundary, postcodes, live music venues, public memorials & sculptures, drinking fountains, public barbecues, playgrounds, public toilets

**Data Vic:**
Outdoor artworks, street furniture, landmarks & places of interest, open space

---

## Environment Variables

| Variable        | Description                                | Example                                                                           |
| --------------- | ------------------------------------------ | --------------------------------------------------------------------------------- |
| `DATABASE_URL`  | PostgreSQL connection string (SQLAlchemy)   | `postgresql+psycopg2://user:pass@host:5432/postgres`                              |

---

## Dependencies

| Package       | Purpose                    |
| ------------- | -------------------------- |
| sqlalchemy    | ORM & database abstraction |
| alembic       | Database migrations        |
| psycopg2      | PostgreSQL driver          |
| pandas        | ETL data processing        |
| openpyxl      | Excel file reading         |
| python-dotenv | Environment variable loading |
