"""
Shared fixtures and factories for the Third Places test suite.

All tests run WITHOUT a database connection.  The database layer is
mocked via ``mock_session`` so that route handlers exercise their
business logic (filtering, pagination, serialisation) against
in-memory Python objects.
"""

from __future__ import annotations

import os
import sys
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import pytest

# ---------------------------------------------------------------------------
# Path setup — make the runtime package importable.
# ---------------------------------------------------------------------------
RUNTIME_DIR = os.path.join(os.path.dirname(__file__), "..", "runtime")
sys.path.insert(0, RUNTIME_DIR)

# Set required env vars BEFORE importing any runtime modules.
os.environ.setdefault("DATABASE_URL", "postgresql+psycopg2://test:test@localhost:5432/test")
os.environ.setdefault("DATABASE_SCHEMA", "third_places")
os.environ.setdefault("POWERTOOLS_SERVICE_NAME", "test")
os.environ.setdefault("POWERTOOLS_LOG_LEVEL", "CRITICAL")
os.environ.setdefault("POWERTOOLS_TRACE_DISABLED", "true")
os.environ.setdefault("ENV", "test")


# ---------------------------------------------------------------------------
# ORM object factories
# ---------------------------------------------------------------------------

def make_theme(theme_id: int = 3, theme_name: str = "Leisure/Recreation"):
    return SimpleNamespace(
        theme_id=theme_id,
        theme_name=theme_name,
        categories=[],
    )


def make_category(
    category_id: int = 9,
    category_name: str = "park",
    theme: object | None = None,
):
    t = theme or make_theme()
    return SimpleNamespace(
        category_id=category_id,
        category_name=category_name,
        theme_id=t.theme_id,
        theme=t,
    )


def make_business_status(status_id: int = 1, status: str = "OPERATIONAL"):
    return SimpleNamespace(status_id=status_id, status=status)


def make_locality(
    locality_id: int = 1,
    locality_name: str = "Melbourne",
    postcode: str = "3000",
):
    return SimpleNamespace(
        locality_id=locality_id,
        locality_name=locality_name,
        postcode=postcode,
        municipality_id=1,
    )


def make_place(
    place_id: str = "ChIJ_TEST_001",
    place_name: str = "Test Park",
    place_lat: str = "-37.81",
    place_lng: str = "144.96",
    place_rating: str = "4.5",
    category: object | None = None,
    locality: object | None = None,
    business_status: object | None = None,
    **overrides,
):
    return SimpleNamespace(
        place_id=place_id,
        place_name=place_name,
        place_address=overrides.get("place_address", "123 Test St"),
        place_lat=place_lat,
        place_lng=place_lng,
        place_rating=place_rating,
        place_total_reviews=overrides.get("place_total_reviews", "100"),
        place_phone=overrides.get("place_phone"),
        place_website=overrides.get("place_website"),
        place_description=overrides.get("place_description"),
        place_google_maps_url=overrides.get("place_google_maps_url"),
        place_first_photo_ref=overrides.get("place_first_photo_ref"),
        place_hours_mon=overrides.get("place_hours_mon", "9AM-5PM"),
        place_hours_tue=overrides.get("place_hours_tue", "9AM-5PM"),
        place_hours_wed=overrides.get("place_hours_wed", "9AM-5PM"),
        place_hours_thu=overrides.get("place_hours_thu", "9AM-5PM"),
        place_hours_fri=overrides.get("place_hours_fri", "9AM-5PM"),
        place_hours_sat=overrides.get("place_hours_sat"),
        place_hours_sun=overrides.get("place_hours_sun"),
        locality_id=1,
        category_id=9,
        status_id=1,
        category=category or make_category(),
        locality=locality or make_locality(),
        business_status=business_status or make_business_status(),
    )


def make_mood_tag(
    mood_id: int = 1,
    mood_name: str = "quiet",
    mood_emoji: str | None = None,
):
    return SimpleNamespace(
        mood_id=mood_id,
        mood_name=mood_name,
        mood_emoji=mood_emoji,
    )


# ---------------------------------------------------------------------------
# Powertools event helpers
# ---------------------------------------------------------------------------

class FakeEvent:
    """Minimal stand-in for a Powertools resolved event."""

    def __init__(self, query_params: dict | None = None, body: dict | None = None, method: str = "GET"):
        self._query = query_params or {}
        self._body = body
        self._method = method

    def get_query_string_value(self, name: str, default_value: str | None = None) -> str | None:
        return self._query.get(name, default_value)

    @property
    def json_body(self) -> dict | None:
        return self._body


def build_apigw_v2_event(
    path: str = "/",
    method: str = "GET",
    query_params: dict | None = None,
    body: str | None = None,
) -> dict:
    """Build a synthetic API Gateway v2 event dict for handler testing."""
    qs_parts = []
    if query_params:
        for k, v in query_params.items():
            qs_parts.append(f"{k}={v}")
    raw_qs = "&".join(qs_parts)

    return {
        "version": "2.0",
        "routeKey": f"{method} {path}",
        "rawPath": path,
        "rawQueryString": raw_qs,
        "headers": {"content-type": "application/json"},
        "queryStringParameters": query_params,
        "body": body,
        "isBase64Encoded": False,
        "requestContext": {
            "http": {
                "method": method,
                "path": path,
                "protocol": "HTTP/1.1",
                "sourceIp": "127.0.0.1",
            },
            "stage": "$default",
            "requestId": "test-request-id",
        },
    }


class FakeLambdaContext:
    """Minimal LambdaContext stub."""
    function_name = "test"
    memory_limit_in_mb = 128
    invoked_function_arn = "arn:aws:lambda:ap-southeast-4:000000000000:function:test"
    aws_request_id = "test-request-id"

    @staticmethod
    def get_remaining_time_in_millis() -> int:
        return 300_000
