"""
Route handler for the nearby-amenities endpoint.

Endpoint:
  GET /api/nearby-amenities?lat=...&lng=...&radius=500&type=...

Uses PostGIS ST_DWithin for efficient spatial lookups.
"""

from __future__ import annotations

from aws_lambda_powertools import Logger
from aws_lambda_powertools.event_handler import APIGatewayHttpResolver
from aws_lambda_powertools.event_handler.exceptions import BadRequestError
from sqlalchemy import text

from config import DATABASE_SCHEMA
from database import SessionLocal
from schemas.amenity import FurnitureResult, NearbyAmenitiesResponse, ToiletResult

logger = Logger(child=True)

# Canonical DB values for the asset_type column.
# The keys are URL-friendly slugs; the values are exact DB strings.
FURNITURE_TYPE_MAP: dict[str, str] = {
    "seat": "Seat",
    "drinking_fountain": "Drinking Fountain",
    "picnic_setting": "Picnic Setting",
    "barbeque": "Barbeque",
}


def register(app: APIGatewayHttpResolver) -> None:
    """Attach the nearby-amenities route to the Powertools resolver."""

    @app.get("/api/nearby-amenities")
    def nearby_amenities() -> dict:
        """Return public toilets and street furniture within a radius of a point."""
        lat_str = app.current_event.get_query_string_value("lat")
        lng_str = app.current_event.get_query_string_value("lng")
        if not lat_str or not lng_str:
            raise BadRequestError("lat and lng query parameters are required")

        try:
            lat = float(lat_str)
            lng = float(lng_str)
        except ValueError:
            raise BadRequestError("lat and lng must be valid numbers")

        try:
            radius = int(app.current_event.get_query_string_value("radius", default_value="500"))
        except ValueError:
            raise BadRequestError("radius must be a valid integer")
        radius = min(max(radius, 1), 2000)

        amenity_type = app.current_event.get_query_string_value("type")

        session = SessionLocal()
        try:
            result = NearbyAmenitiesResponse()
            schema = DATABASE_SCHEMA

            # ------------------------------------------------------------------
            # Public toilets
            # ------------------------------------------------------------------
            if not amenity_type or amenity_type == "public_toilet":
                toilet_sql = text(f"""
                    SELECT toilet_id, address,
                           ST_Y(coords::geometry) AS lat,
                           ST_X(coords::geometry) AS lng,
                           wheelchair, baby_facil,
                           ST_Distance(
                               coords,
                               ST_SetSRID(ST_MakePoint(:lng, :lat), 4326)::geography
                           ) AS distance_m
                    FROM {schema}.public_toilet
                    WHERE coords IS NOT NULL
                      AND ST_DWithin(
                              coords,
                              ST_SetSRID(ST_MakePoint(:lng, :lat), 4326)::geography,
                              :radius
                          )
                    ORDER BY distance_m
                    LIMIT 50
                """)
                toilet_rows = session.execute(
                    toilet_sql, {"lat": lat, "lng": lng, "radius": radius}
                ).fetchall()
                result.public_toilets = [
                    ToiletResult(
                        toilet_id=r.toilet_id,
                        address=r.address,
                        lat=round(r.lat, 6) if r.lat else None,
                        lng=round(r.lng, 6) if r.lng else None,
                        wheelchair=r.wheelchair,
                        baby_facil=r.baby_facil,
                        distance_m=round(r.distance_m, 1) if r.distance_m else None,
                    )
                    for r in toilet_rows
                ]

            # ------------------------------------------------------------------
            # Street furniture
            # ------------------------------------------------------------------
            if not amenity_type or amenity_type != "public_toilet":
                # Build parameterised filter — never concatenate user input.
                params: dict = {"lat": lat, "lng": lng, "radius": radius}
                asset_type_clause = ""

                if amenity_type and amenity_type != "public_toilet":
                    db_type = FURNITURE_TYPE_MAP.get(amenity_type)
                    if db_type is not None:
                        asset_type_clause = "AND asset_type = :asset_type"
                        params["asset_type"] = db_type
                    # If the slug is unknown, skip the filter (return all types).

                furniture_sql = text(f"""
                    SELECT gis_id, asset_type,
                           ST_Y(coords::geometry) AS lat,
                           ST_X(coords::geometry) AS lng,
                           ST_Distance(
                               coords,
                               ST_SetSRID(ST_MakePoint(:lng, :lat), 4326)::geography
                           ) AS distance_m
                    FROM {schema}.street_furniture
                    WHERE coords IS NOT NULL
                      {asset_type_clause}
                      AND ST_DWithin(
                              coords,
                              ST_SetSRID(ST_MakePoint(:lng, :lat), 4326)::geography,
                              :radius
                          )
                    ORDER BY distance_m
                    LIMIT 100
                """)
                furniture_rows = session.execute(furniture_sql, params).fetchall()
                result.street_furniture = [
                    FurnitureResult(
                        gis_id=r.gis_id,
                        asset_type=r.asset_type,
                        lat=round(r.lat, 6) if r.lat else None,
                        lng=round(r.lng, 6) if r.lng else None,
                        distance_m=round(r.distance_m, 1) if r.distance_m else None,
                    )
                    for r in furniture_rows
                ]

            return result.model_dump()
        finally:
            session.close()
