"""
Route handler for the localities endpoint.

Endpoint:
  GET /api/localities — list all covered localities with place counts
  GET /api/localities/suggestions — suggest localities for search inputs
"""

from __future__ import annotations

from aws_lambda_powertools import Logger
from aws_lambda_powertools.event_handler import APIGatewayHttpResolver
from sqlalchemy import case, func

from database import SessionLocal
from models.locality import Locality
from models.place import Place
from schemas.locality import LocalityResponse, LocalitySuggestionResponse

logger = Logger(child=True)

DEFAULT_SUGGESTION_LIMIT = 8
MAX_SUGGESTION_LIMIT = 20
MIN_LOCALITY_QUERY_LENGTH = 2


def _normalise_suggestion_query(raw_query: str | None) -> str | None:
    """Return a searchable query or None when the input is too small."""
    query = (raw_query or "").strip()
    if not query:
        return None
    if query.isdigit():
        return query
    if len(query) < MIN_LOCALITY_QUERY_LENGTH:
        return None
    return query


def _parse_suggestion_limit(raw_limit: str | None) -> int:
    """Parse and clamp the suggestions limit."""
    try:
        limit = int(raw_limit or DEFAULT_SUGGESTION_LIMIT)
    except (TypeError, ValueError):
        limit = DEFAULT_SUGGESTION_LIMIT
    return min(max(limit, 1), MAX_SUGGESTION_LIMIT)


def _suggestion_match_type(query: str, postcode: str | None) -> str:
    """Classify whether a suggestion matched through postcode or locality name."""
    if query.isdigit() and (postcode or "").startswith(query):
        return "postcode"
    return "locality"


def _suggestion_response(row, query: str) -> dict:
    """Serialise a locality aggregate row as an autocomplete suggestion."""
    place_count = int(row.place_count or 0)
    return LocalitySuggestionResponse(
        locality_id=row.locality_id,
        locality_name=row.locality_name,
        postcode=row.postcode,
        label=f"{row.locality_name}, {row.postcode}",
        value=row.locality_name,
        place_count=place_count,
        covered=place_count > 0,
        match_type=_suggestion_match_type(query, row.postcode),
    ).model_dump()


def register(app: APIGatewayHttpResolver) -> None:
    """Attach the localities route to the Powertools resolver."""

    @app.get("/api/localities")
    def list_localities() -> list[dict]:
        """Return all localities with their place counts."""
        session = SessionLocal()
        try:
            rows = (
                session.query(
                    Locality.locality_id,
                    Locality.locality_name,
                    Locality.postcode,
                    func.count(Place.place_id).label("place_count"),
                )
                .outerjoin(Place, Place.locality_id == Locality.locality_id)
                .group_by(Locality.locality_id, Locality.locality_name, Locality.postcode)
                .order_by(Locality.locality_name)
                .all()
            )
            return [
                LocalityResponse(
                    locality_id=r.locality_id,
                    locality_name=r.locality_name,
                    postcode=r.postcode,
                    place_count=r.place_count,
                    covered=r.place_count > 0,
                ).model_dump()
                for r in rows
            ]
        finally:
            session.close()

    @app.get("/api/localities/suggestions")
    def suggest_localities() -> list[dict]:
        """Return locality and postcode suggestions for search inputs."""
        query = _normalise_suggestion_query(
            app.current_event.get_query_string_value("q")
        )
        if not query:
            return []

        limit = _parse_suggestion_limit(
            app.current_event.get_query_string_value("limit")
        )
        place_count = func.count(Place.place_id).label("place_count")

        if query.isdigit():
            match_filter = Locality.postcode.ilike(f"{query}%")
            match_priority = case(
                (Locality.postcode.ilike(f"{query}%"), 0),
                else_=1,
            )
        else:
            match_filter = Locality.locality_name.ilike(f"%{query}%")
            match_priority = case(
                (Locality.locality_name.ilike(f"{query}%"), 0),
                else_=1,
            )

        session = SessionLocal()
        try:
            rows = (
                session.query(
                    Locality.locality_id,
                    Locality.locality_name,
                    Locality.postcode,
                    place_count,
                )
                .outerjoin(Place, Place.locality_id == Locality.locality_id)
                .group_by(
                    Locality.locality_id,
                    Locality.locality_name,
                    Locality.postcode,
                )
                .filter(match_filter)
                .order_by(
                    match_priority,
                    func.count(Place.place_id).desc(),
                    Locality.locality_name,
                )
                .limit(limit)
                .all()
            )
            return [_suggestion_response(row, query) for row in rows]
        finally:
            session.close()
