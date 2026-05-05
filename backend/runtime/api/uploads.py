"""Upload helper endpoints."""

from __future__ import annotations

import hashlib
import json
import time

from aws_lambda_powertools import Logger
from aws_lambda_powertools.event_handler import APIGatewayHttpResolver, Response

from config import get_cloudinary_config

logger = Logger(child=True)

CLOUDINARY_COMMUNITY_EVENTS_FOLDER = "third-places/community-events"


def _cloudinary_signature(params: dict[str, str | int], api_secret: str) -> str:
    """Create a Cloudinary SHA-1 upload signature.

    Cloudinary signs sorted upload params as ``key=value`` pairs joined by ``&``,
    followed by the API secret. The file itself, api_key, cloud_name, and
    resource_type are not part of this signature.
    """
    signing_payload = "&".join(
        f"{key}={value}"
        for key, value in sorted(params.items())
        if value is not None and value != ""
    )
    return hashlib.sha1(f"{signing_payload}{api_secret}".encode("utf-8")).hexdigest()


def register(app: APIGatewayHttpResolver) -> None:
    """Attach upload helper routes to the Powertools resolver."""

    @app.post("/api/uploads/cloudinary-signature")
    def create_cloudinary_signature() -> dict | Response:
        route_name = "uploads.cloudinary_signature.create"
        logger.info(
            f"{route_name}.start",
            extra={
                "route": route_name,
                "folder": CLOUDINARY_COMMUNITY_EVENTS_FOLDER,
            },
        )

        try:
            config = get_cloudinary_config()
        except RuntimeError as exc:
            logger.exception(f"{route_name}.config.error")
            return Response(
                status_code=500,
                content_type="application/json",
                body=json.dumps({"message": str(exc)}),
            )

        timestamp = int(time.time())
        signed_params = {
            "folder": CLOUDINARY_COMMUNITY_EVENTS_FOLDER,
            "timestamp": timestamp,
        }
        signature = _cloudinary_signature(signed_params, config["api_secret"])

        logger.info(
            f"{route_name}.success",
            extra={
                "route": route_name,
                "folder": CLOUDINARY_COMMUNITY_EVENTS_FOLDER,
                "timestamp": timestamp,
            },
        )

        return {
            "cloud_name": config["cloud_name"],
            "api_key": config["api_key"],
            "timestamp": timestamp,
            "signature": signature,
            "folder": CLOUDINARY_COMMUNITY_EVENTS_FOLDER,
            "upload_url": f"https://api.cloudinary.com/v1_1/{config['cloud_name']}/image/upload",
        }
