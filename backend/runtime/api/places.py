"""
Route handlers for place-related endpoints.

Endpoints:
  GET /api/popular-places   — curated list for homepage carousel
  GET /api/places           — paginated list with multi-filter
  GET /api/places/<place_id> — full detail with hours + nearby amenities
"""

from __future__ import annotations

from aws_lambda_powertools import Logger
from aws_lambda_powertools.event_handler import APIGatewayHttpResolver
from sqlalchemy import func, text

from database import SessionLocal
from models.locality import Locality
from models.place import BusinessStatus, Category, Place, Theme
from schemas.common import PaginatedResponse
from schemas.place import (
    NearbyAmenities,
    NearbyFurniture,
    NearbyToilet,
    PlaceDetail,
    PlaceHours,
    PlaceSummary,
    PopularPlace,
)

logger = Logger(child=True)

# Theme IDs that represent free / public places (not cafes/restaurants).
# Used by the popular-places endpoint to curate results.
FREE_THEME_NAMES = frozenset(
    {
        "Leisure/Recreation",
        "Place Of Assembly",
        "Place of Worship",
        "Community Use",
    }
)


def _place_to_summary(place: Place) -> dict:
    """Convert an ORM Place instance to a dict matching PlaceSummary fields."""
    return {
        "place_id": place.place_id,
        "place_name": place.place_name,
        "category_name": place.category.category_name if place.category else None,
        "theme_name": place.category.theme.theme_name if place.category and place.category.theme else None,
        "place_lat": place.place_lat,
        "place_lng": place.place_lng,
        "place_address": place.place_address,
        "place_rating": place.place_rating,
        "status": place.business_status.status if place.business_status else None,
        "locality_name": place.locality.locality_name if place.locality else None,
        "place_first_photo_ref": place.place_first_photo_ref,
    }


def register(app: APIGatewayHttpResolver) -> None:
    """Attach all place routes to the Powertools resolver."""

    @app.get("/api/popular-places")
    def popular_places() -> list[dict]:
        """Return a short list of highly-rated free public places."""
        limit = int(app.current_event.get_query_string_value("limit", default_value="6"))
        limit = min(max(limit, 1), 20)

        session = SessionLocal()
        try:
            query = (
                session.query(Place)
                .join(Place.category)
                .join(Category.theme)
                .join(Place.business_status)
                .filter(Theme.theme_name.in_(FREE_THEME_NAMES))
                .filter(BusinessStatus.status == "OPERATIONAL")
                .filter(Place.place_rating.is_not(None))
                .order_by(Place.place_rating.desc())
                .limit(limit)
            )
            results = query.all()
            return [
                PopularPlace(
                    place_id=p.place_id,
                    place_name=p.place_name,
                    category_name=p.category.category_name if p.category else None,
                    theme_name=p.category.theme.theme_name if p.category and p.category.theme else None,
                    place_lat=p.place_lat,
                    place_lng=p.place_lng,
                    place_address=p.place_address,
                    place_rating=p.place_rating,
                    place_first_photo_ref=p.place_first_photo_ref,
                    locality_name=p.locality.locality_name if p.locality else None,
                ).model_dump()
                for p in results
            ]
        finally:
            session.close()

    @app.get("/api/places")
    def list_places() -> dict:
        """List places with optional locality/category/theme/search filters."""
        locality = app.current_event.get_query_string_value("locality")
        category = app.current_event.get_query_string_value("category")
        theme = app.current_event.get_query_string_value("theme")
        status = app.current_event.get_query_string_value("status")
        search = app.current_event.get_query_string_value("search")
        page = int(app.current_event.get_query_string_value("page", default_value="1"))
        size = int(app.current_event.get_query_string_value("size", default_value="20"))
        page = max(page, 1)
        size = min(max(size, 1), 100)
        offset = (page - 1) * size

        session = SessionLocal()
        try:
            query = (
                session.query(Place)
                .join(Place.category)
                .join(Category.theme)
                .join(Place.business_status)
                .outerjoin(Place.locality)
            )

            if locality:
                query = query.filter(Locality.locality_name.ilike(locality))
            if category:
                query = query.filter(Category.category_name == category)
            if theme:
                query = query.filter(Theme.theme_name == theme)
            if status:
                query = query.filter(BusinessStatus.status == status)
            if search:
                query = query.filter(Place.place_name.ilike(f"%{search}%"))

            total = query.count()
            places = query.order_by(Place.place_name).offset(offset).limit(size).all()

            return PaginatedResponse[PlaceSummary](
                items=[PlaceSummary(**_place_to_summary(p)) for p in places],
                total=total,
                page=page,
                size=size,
            ).model_dump()
        finally:
            session.close()

    @app.get("/api/places/<place_id>")
    def get_place(place_id: str) -> dict:
        """Return full details for a single place including hours and nearby amenities."""
        session = SessionLocal()
        try:
            place = (
                session.query(Place)
                .filter(Place.place_id == place_id)
                .first()
            )
            if not place:
                from aws_lambda_powertools.event_handler.exceptions import NotFoundError
                raise NotFoundError(f"Place with id {place_id} not found")

            # Build hours
            hours = PlaceHours(
                mon=place.place_hours_mon,
                tue=place.place_hours_tue,
                wed=place.place_hours_wed,
                thu=place.place_hours_thu,
                fri=place.place_hours_fri,
                sat=place.place_hours_sat,
                sun=place.place_hours_sun,
            )

            # Spatial query for nearby amenities (500m radius)
            nearby = NearbyAmenities()
            if place.place_lat and place.place_lng:
                lat = float(place.place_lat)
                lng = float(place.place_lng)

                # Nearby public toilets
                toilet_sql = text("""
                    SELECT toilet_id, address,
                           ST_Y(coords::geometry) AS lat,
                           ST_X(coords::geometry) AS lng,
                           wheelchair, baby_facil,
                           ST_Distance(coords, ST_SetSRID(ST_MakePoint(:lng, :lat), 4326)::geography) AS distance_m
                    FROM third_places.public_toilet
                    WHERE coords IS NOT NULL
                      AND ST_DWithin(coords, ST_SetSRID(ST_MakePoint(:lng, :lat), 4326)::geography, 500)
                    ORDER BY distance_m
                    LIMIT 10
                """)
                toilet_rows = session.execute(toilet_sql, {"lat": lat, "lng": lng}).fetchall()
                nearby.public_toilets = [
                    NearbyToilet(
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

                # Nearby street furniture (exclude seats for brevity, too many)
                furniture_sql = text("""
                    SELECT gis_id, asset_type,
                           ST_Y(coords::geometry) AS lat,
                           ST_X(coords::geometry) AS lng,
                           ST_Distance(coords, ST_SetSRID(ST_MakePoint(:lng, :lat), 4326)::geography) AS distance_m
                    FROM third_places.street_furniture
                    WHERE coords IS NOT NULL
                      AND asset_type != 'Seat'
                      AND ST_DWithin(coords, ST_SetSRID(ST_MakePoint(:lng, :lat), 4326)::geography, 500)
                    ORDER BY distance_m
                    LIMIT 20
                """)
                furniture_rows = session.execute(furniture_sql, {"lat": lat, "lng": lng}).fetchall()
                nearby.street_furniture = [
                    NearbyFurniture(
                        gis_id=r.gis_id,
                        asset_type=r.asset_type,
                        lat=round(r.lat, 6) if r.lat else None,
                        lng=round(r.lng, 6) if r.lng else None,
                        distance_m=round(r.distance_m, 1) if r.distance_m else None,
                    )
                    for r in furniture_rows
                ]

            detail = PlaceDetail(
                place_id=place.place_id,
                place_name=place.place_name,
                place_address=place.place_address,
                place_lat=place.place_lat,
                place_lng=place.place_lng,
                place_rating=place.place_rating,
                place_total_reviews=place.place_total_reviews,
                place_phone=place.place_phone,
                place_website=place.place_website,
                place_description=place.place_description,
                place_google_maps_url=place.place_google_maps_url,
                place_first_photo_ref=place.place_first_photo_ref,
                category_name=place.category.category_name if place.category else None,
                theme_name=place.category.theme.theme_name if place.category and place.category.theme else None,
                status=place.business_status.status if place.business_status else None,
                locality_name=place.locality.locality_name if place.locality else None,
                postcode=place.locality.postcode if place.locality else None,
                hours=hours,
                nearby_amenities=nearby,
            )
            return detail.model_dump()
        finally:
            session.close()
