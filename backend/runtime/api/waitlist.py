"""
Route handler for the waitlist endpoint.

Endpoint:
  POST /api/waitlist — register interest for an unsupported suburb
"""

from __future__ import annotations

from aws_lambda_powertools import Logger
from aws_lambda_powertools.event_handler import APIGatewayHttpResolver

from database import SessionLocal
from models.waitlist import Waitlist
from schemas.waitlist import WaitlistRequest, WaitlistResponse

logger = Logger(child=True)


def register(app: APIGatewayHttpResolver) -> None:
    """Attach the waitlist route to the Powertools resolver."""

    @app.post("/api/waitlist")
    def register_waitlist() -> dict:
        """Record a user's interest in an unsupported suburb."""
        body = app.current_event.json_body
        req = WaitlistRequest(**body)

        session = SessionLocal()
        try:
            entry = Waitlist(
                suburb=req.suburb,
                postcode=req.postcode,
                email=req.email,
            )
            session.add(entry)
            session.commit()

            logger.info("Waitlist entry created", extra={"suburb": req.suburb, "postcode": req.postcode})

            return WaitlistResponse(
                success=True,
                message=(
                    f"Your interest in {req.suburb} has been registered. "
                    "We'll notify you when coverage expands to your area."
                ),
            ).model_dump()
        except Exception:
            session.rollback()
            raise
        finally:
            session.close()
