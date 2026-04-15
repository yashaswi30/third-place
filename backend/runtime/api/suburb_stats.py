"""
Route handler for the suburb-stats endpoint.

Endpoint:
  GET /api/suburb-stats?query=Carlton

Returns aggregated amenity counts for a locality by joining:
  - place + category  → cafes, parks, libraries (by category_name)
  - public_toilet     → toilet count
  - street_furniture  → seat and drinking fountain counts
"""

from __future__ import annotations

from aws_lambda_powertools import Logger
from aws_lambda_powertools.event_handler import APIGatewayHttpResolver
from aws_lambda_powertools.event_handler.exceptions import BadRequestError, NotFoundError
from sqlalchemy import func, text

from config import DATABASE_SCHEMA
from database import SessionLocal
from models.locality import Locality
from models.place import Category, Place
from schemas.suburb_stats import SuburbAmenities, SuburbStatsResponse

logger = Logger(child=True)

# Map category_name values to the stats fields they contribute to.
# A category can map to multiple stat keys if needed.
CATEGORY_TO_STAT: dict[str, str] = {
    "cafe": "cafes",
    "restaurant": "cafes",       # group with cafes for the stat card
    "bakery": "cafes",
    "bar": "cafes",
    "fast_food": "cafes",
    "park": "parks",
    "playground": "parks",
    "library": "libraries",
}


def register(app: APIGatewayHttpResolver) -> None:
    """Attach the suburb-stats route to the Powertools resolver."""

    @app.get("/api/suburb-stats")
    def suburb_stats() -> dict:
        """Return aggregated amenity counts for a locality."""
        query = app.current_event.get_query_string_value("query")
        if not query or not query.strip():
            raise BadRequestError("query parameter is required")

        query = query.strip()
        session = SessionLocal()

        try:
            # ---------------------------------------------------------------
            # 1. Resolve locality by name or postcode (case-insensitive)
            # ---------------------------------------------------------------
            locality = (
                session.query(Locality)
                .filter(
                    func.lower(Locality.locality_name) == func.lower(query)
                )
                .first()
            )
            if not locality:
                # Try matching by postcode
                locality = (
                    session.query(Locality)
                    .filter(Locality.postcode == query)
                    .first()
                )
            if not locality:
                raise NotFoundError(f"No locality found for '{query}'")

            lid = locality.locality_id
            schema = DATABASE_SCHEMA

            # ---------------------------------------------------------------
            # 2. Count places by category
            # ---------------------------------------------------------------
            category_counts = (
                session.query(Category.category_name, func.count(Place.place_id))
                .join(Place, Place.category_id == Category.category_id)
                .filter(Place.locality_id == lid)
                .group_by(Category.category_name)
                .all()
            )

            stats = SuburbAmenities()
            for category_name, count in category_counts:
                stat_key = CATEGORY_TO_STAT.get(category_name)
                if stat_key:
                    current = getattr(stats, stat_key, 0)
                    setattr(stats, stat_key, current + count)

            # ---------------------------------------------------------------
            # 3. Count public toilets
            # ---------------------------------------------------------------
            toilet_row = session.execute(
                text(f"SELECT COUNT(*) FROM {schema}.public_toilet WHERE locality_id = :lid"),
                {"lid": lid},
            ).scalar()
            stats.toilets = toilet_row or 0

            # ---------------------------------------------------------------
            # 4. Count street furniture (seats + drinking fountains)
            # ---------------------------------------------------------------
            furniture_rows = session.execute(
                text(f"""
                    SELECT asset_type, COUNT(*)
                    FROM {schema}.street_furniture
                    WHERE locality_id = :lid
                      AND asset_type IN ('Seat', 'Drinking Fountain')
                    GROUP BY asset_type
                """),
                {"lid": lid},
            ).fetchall()

            for asset_type, count in furniture_rows:
                if asset_type == "Seat":
                    stats.seats = count
                elif asset_type == "Drinking Fountain":
                    stats.fountains = count

            return SuburbStatsResponse(
                suburb_name=locality.locality_name,
                postcode=locality.postcode,
                amenities=stats,
            ).model_dump()

        finally:
            session.close()
