"""
Route handler for the localities endpoint.

Endpoint:
  GET /api/localities — list all covered localities with place counts
"""

from __future__ import annotations

from aws_lambda_powertools import Logger
from aws_lambda_powertools.event_handler import APIGatewayHttpResolver
from sqlalchemy import func

from database import SessionLocal
from models.locality import Locality
from models.place import Place
from schemas.locality import LocalityResponse

logger = Logger(child=True)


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
