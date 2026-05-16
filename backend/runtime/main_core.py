"""
AWS Lambda entry point for the Core API.

Handles high-traffic, lightweight ORM queries:
  - GET  /api/popular-places
  - GET  /api/places
  - GET  /api/places/<place_id>
  - GET  /api/places/<place_id>/busyness
  - GET  /api/places/<place_id>/historical-traffic
  - GET  /api/pedestrian-live
  - GET  /api/pedestrian-live/<sensor_id>
  - GET  /api/places/<place_id>/historical-traffic
  - GET  /api/localities
  - GET  /api/categories
  - GET  /api/public-events
  - GET  /api/community-events
  - POST /api/community-events
  - GET  /api/event-location-options
  - POST /api/uploads/cloudinary-signature
  - POST /api/waitlist
  - GET  /           (root status)
  - GET  /health     (shallow health check)

Spatial endpoints (nearby-amenities, suburb-stats) are served by a
separate Lambda with higher memory allocation. See main_spatial.py.
"""

from __future__ import annotations

from aws_lambda_powertools import Logger, Tracer
from aws_lambda_powertools.event_handler import APIGatewayHttpResolver, CORSConfig
from aws_lambda_powertools.utilities.typing import LambdaContext

<<<<<<< HEAD
from api import ai_planner, categories, events, historical_traffic, localities, mood_tags, pedestrian_live, place_busyness, places, uploads, waitlist
=======
from api import (
    categories,
    events,
    historical_traffic,
    localities,
    mood_tags,
    pedestrian_live,
    place_busyness,
    places,
    uploads,
    waitlist,
)
>>>>>>> 9fe72cd (Feat: historical traffic chart with csv data on place detail page)

# ---------------------------------------------------------------------------
# Resolver setup
# ---------------------------------------------------------------------------

cors_config = CORSConfig(
    allow_origin="*",
    allow_headers=["Content-Type", "Authorization"],
    max_age=3600,
)

app = APIGatewayHttpResolver(cors=cors_config)
logger = Logger()
tracer = Tracer()

# ---------------------------------------------------------------------------
# Route registration
# ---------------------------------------------------------------------------

places.register(app)
localities.register(app)
categories.register(app)
mood_tags.register(app)
place_busyness.register(app)
historical_traffic.register(app)
pedestrian_live.register(app)
waitlist.register(app)
events.register(app)
uploads.register(app)
ai_planner.register(app)


# ---------------------------------------------------------------------------
# Root / health routes
# ---------------------------------------------------------------------------


@app.get("/")
def root() -> dict:
    """API status message."""
    return {"message": "Third Places Core API is running.", "version": "1.0.0"}


@app.get("/health")
def health() -> dict:
    """Shallow health check — confirms the Lambda is reachable."""
    return {"status": "ok", "service": "core"}


# ---------------------------------------------------------------------------
# Lambda handler
# ---------------------------------------------------------------------------


@logger.inject_lambda_context(log_event=True)
@tracer.capture_lambda_handler
def handler(event: dict, context: LambdaContext) -> dict:
    """AWS Lambda entry point — resolves the incoming API Gateway event."""
    return app.resolve(event, context)
