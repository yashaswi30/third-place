# Third Places — Database

Database migrations (Alembic) and ETL pipeline for the Third Places platform.  
Production database: **AWS RDS MySQL 8**.

## Prerequisites

- Python ≥ 3.11
- pip
- Access to a MySQL instance (local or AWS RDS)

## Getting Started

```bash
pip install -r requirements.txt
cp .env.example .env   # fill in your database credentials
```

### Run Migrations

```bash
alembic upgrade head        # apply all migrations
alembic downgrade -1        # rollback last migration
alembic revision --autogenerate -m "description"   # create new migration
alembic history             # view migration history
```

### Run ETL (Data Import)

```bash
# Place CSV files in raw_data/, then:
python etl/run_etl.py
```

## Project Structure

```
database/
├── alembic/              Alembic migration framework (auto-generated)
│   ├── versions/         Individual migration scripts
│   ├── env.py            Alembic environment configuration
│   └── script.py.mako    Migration script template
├── alembic.ini           Alembic configuration file
├── etl/                  ETL pipeline — CSV → MySQL loaders
│   └── .gitkeep
├── raw_data/             Raw CSV datasets (not committed to git)
│   └── .gitkeep
├── requirements.txt
├── .env.example
└── README.md
```

## Data Model

The database follows a **supertype / subtype** pattern:

```
POSTCODE ──1:M──▶ LOCATION ──1:1──▶ THIRD PLACE ──1:1──▶ { Artwork | Open Space | Playground | Landmark | Live Music }
                      │
                      └──1:M──▶ AMENITIES ◀──M:N──▶ THIRD_PLACES_AMENITIES (junction, stores walking distance)
```

### Core Tables

| Table                      | Description                                           |
| -------------------------- | ----------------------------------------------------- |
| `postcode`                 | Postcode boundaries within City of Melbourne          |
| `location`                 | Geographic coordinates linked to postcodes            |
| `third_place`              | Supertype — all map-pinnable community spaces         |
| `artwork`                  | Outdoor artworks, memorials, sculptures               |
| `open_space`               | Parks, gardens, reserves                              |
| `playground`               | Public playgrounds                                    |
| `landmark`                 | Schools, theatres, galleries, museums, places of worship |
| `live_music`               | Live music venues                                     |
| `amenities`                | Street furniture — BBQs, drinking fountains, toilets, seats |
| `third_places_amenities`   | Junction table — links places to nearby amenities with distance |

## Data Sources (12 CSV Datasets)

**City of Melbourne Open Data (CC BY 4.0):**
Municipal boundary, postcodes, live music venues, public memorials & sculptures, drinking fountains, public barbecues, playgrounds, public toilets

**Data Vic (CC BY 4.0):**
Outdoor artworks, street furniture, landmarks & places of interest, open space

## Environment Variables

| Variable        | Description                           | Example                                              |
| --------------- | ------------------------------------- | ---------------------------------------------------- |
| `DATABASE_URL`  | MySQL connection string (SQLAlchemy)  | `mysql+pymysql://user:pass@host:3306/thirdplace`     |
