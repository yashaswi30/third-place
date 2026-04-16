"""
AWS Lambda entry point for the Spatial API.

Handles CPU-intensive PostGIS queries requiring higher memory:
  - GET /api/nearby-amenities   (ST_DWithin radius search)
  - GET /api/suburb-stats       (locality aggregation)
  - GET /health                 (shallow health check)

Core endpoints (places, localities, categories, waitlist) are served
by a separate Lambda with lower memory allocation. See main_core.py.
"""

from __future__ import annotations

from aws_lambda_powertools import Logger, Tracer
from aws_lambda_powertools.event_handler import APIGatewayHttpResolver, CORSConfig
from aws_lambda_powertools.utilities.typing import LambdaContext

from api import amenities, suburb_stats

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

amenities.register(app)
suburb_stats.register(app)


# ---------------------------------------------------------------------------
# Health route
# ---------------------------------------------------------------------------


@app.get("/health")
def health() -> dict:
    """Shallow health check — confirms the Lambda is reachable."""
    return {"status": "ok", "service": "spatial"}


# ---------------------------------------------------------------------------
# Lambda handler
# ---------------------------------------------------------------------------


@logger.inject_lambda_context(log_event=True)
@tracer.capture_lambda_handler
def handler(event: dict, context: LambdaContext) -> dict:
    """AWS Lambda entry point — resolves the incoming API Gateway event."""
    return app.resolve(event, context)
