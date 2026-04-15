"""
Third Places API — FastAPI entry point.

This module bootstraps the FastAPI application, registers middleware,
and exposes the AWS Lambda handler via Mangum.
"""

import csv
from functools import lru_cache
from pathlib import Path
from typing import Any

from fastapi import FastAPI, Query, Query
from fastapi.middleware.cors import CORSMiddleware
from mangum import Mangum
import pandas as pd
import os

app = FastAPI(
    title="Third Places API",
    description="Backend service for the Third Places platform — helping young Melbourne adults discover free community spaces.",
    version="0.1.0",
    docs_url="/docs",
    redoc_url="/redoc",
)

# ---------------------------------------------------------------------------
# Middleware
# ---------------------------------------------------------------------------
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # TODO: restrict to frontend domain in production
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)



# ---------------------------------------------------------------------------
# Health & root
# ---------------------------------------------------------------------------
@app.get("/", tags=["health"])
def root():
    """Root endpoint — confirms the API is reachable."""
    return {"message": "Third Places API is running."}


@app.get("/health", tags=["health"])
def health_check():
    """Lightweight health-check used by load balancers and monitoring."""
    return {"status": "ok"}


# ---------------------------------------------------------------------------
# Mock CSV-backed endpoints (for frontend integration/testing)
# ---------------------------------------------------------------------------
RAW_DATA_DIR = Path(__file__).resolve().parents[1] / "raw_data"


def _read_csv_rows(file_name: str) -> list[dict[str, Any]]:
    """
    Read a CSV file from raw_data and return rows as dictionaries.

    Notes:
    - Uses utf-8-sig to safely handle BOM if present.
    - Returns all values as strings to preserve source fields.
    """
    file_path = RAW_DATA_DIR / file_name
    with file_path.open(mode="r", encoding="utf-8-sig", newline="") as csv_file:
        reader = csv.DictReader(csv_file)
        return list(reader)


@lru_cache(maxsize=1)
def _third_places_rows() -> list[dict[str, Any]]:
    return _read_csv_rows("cleaned_third_place.csv")


@lru_cache(maxsize=1)
def _public_toilets_rows() -> list[dict[str, Any]]:
    return _read_csv_rows("cleaned_public_toilets.csv")


@lru_cache(maxsize=1)
def _drinking_fountains_rows() -> list[dict[str, Any]]:
    rows = _read_csv_rows("cleaned_street_furniture.csv")
    return [
        row
        for row in rows
        if (
            row.get("asset_type", "").strip().lower() == "drinking fountain"
            or "drinking fountain" in row.get("description", "").strip().lower()
        )
    ]


@app.get("/api/mock/third-places", tags=["mock-data"])
def get_all_third_places():
    """Return all rows from cleaned_third_place.csv with all fields."""
    data = _third_places_rows()
    return {"count": len(data), "data": data}


@app.get("/api/mock/amenities", tags=["mock-data"])
def get_public_toilets_and_drinking_fountains():
    """
    Return:
    - all rows from cleaned_public_toilets.csv
    - all drinking-fountain rows from cleaned_street_furniture.csv
    """
    public_toilets = _public_toilets_rows()
    drinking_fountains = _drinking_fountains_rows()
    return {
        "public_toilets": {"count": len(public_toilets), "data": public_toilets},
        "drinking_fountains": {
            "count": len(drinking_fountains),
            "data": drinking_fountains,
        },
    }


@app.get("/api/mock/third-places/filter", tags=["mock-data"])
def get_third_places_by_categories(
    category: list[str] | None = Query(
        default=None,
        description="Category filter(s). Repeat query param for multiple values.",
    ),
):
    """
    Return third places filtered by one or more category values.

    Example:
    /api/mock/third-places/filter?category=park&category=museum
    """
    all_places = _third_places_rows()
    if not category:
        return {"count": len(all_places), "categories": [], "data": all_places}

    requested_categories = {
        item.strip().lower() for item in category if item and item.strip()
    }
    filtered = [
        place
        for place in all_places
        if place.get("category", "").strip().lower() in requested_categories
    ]
    return {
        "count": len(filtered),
        "categories": sorted(requested_categories),
        "data": filtered,
    }


# ---------------------------------------------------------------------------
# AWS Lambda handler (via Mangum)
# ---------------------------------------------------------------------------
handler = Mangum(app, lifespan="off")

csv_path = os.path.join(os.path.dirname(__file__), "data", "Local_statistics.csv")
df = pd.read_csv(csv_path)

@app.get("/api/suburb-stats")
def get_suburb_stats(query: str = Query(...)):
    query = query.strip().lower()

    result = df[
        (df["suburb_name"].astype(str).str.lower() == query) |
        (df["postcode"].astype(str) == query)
    ]

    if result.empty:
        return {"error": "Suburb not found"}

    row = result.iloc[0]

    return {
        "suburb_name": row["suburb_name"],
        "postcode": str(row["postcode"]),
        "amenities": {
            "cafes": int(row.get("cafes_restaurants", 0) or 0),
            "parks": int(row.get("parks_gardens", 0) or 0),
            "libraries": int(row.get("libraries", 0) or 0),
            "seats": int(row.get("total_seats", 0) or 0),
            "fountains": int(row.get("total_fountains", 0) or 0),
            "toilets": int(row.get("total_toilets", 0) or 0),
        }
    }