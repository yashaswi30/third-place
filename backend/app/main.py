"""
Third Places API — FastAPI entry point.

This module bootstraps the FastAPI application, registers middleware,
and exposes the AWS Lambda handler via Mangum.
"""

from fastapi import FastAPI, Query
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