"""Tests for deterministic AI Planner endpoints."""

from __future__ import annotations

import json
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo
from unittest.mock import patch

from conftest import FakeLambdaContext, build_apigw_v2_event


ANSWERS = {
    "intent": "study_work",
    "atmosphere": "calm_quiet",
    "must_haves": ["seating"],
    "avoidances": ["too_noisy"],
    "when": "custom",
    "location": "carlton",
    "lat": -37.8009,
    "lng": 144.9671,
    "radius_m": 2500,
}


PLACE = {
    "place_id": "P1",
    "place_name": "Carlton Library",
    "category_name": "library",
    "theme_name": "Community Use",
    "place_lat": "-37.8010",
    "place_lng": "144.9670",
    "place_address": "123 Test St",
    "place_rating": "4.8",
}


SECOND_PLACE = {
    "place_id": "P2",
    "place_name": "Neighbourhood Cafe",
    "category_name": "cafe",
    "theme_name": "Cafes and Restaurants",
    "place_lat": "-37.8020",
    "place_lng": "144.9680",
    "place_address": "456 Test St",
    "place_rating": "4.4",
}


EVENT = {
    "event_id": 399474,
    "source": "public",
    "category_name": "Performing Arts",
    "name": "Free Gallery Performance",
    "event_title": "Free Gallery Performance",
    "is_free": True,
    "is_cancelled": False,
    "is_sold_out": False,
    "venue": {
        "venue_id": 101,
        "venue_name": "Melbourne Town Hall",
        "venue_lat": -37.8015,
        "venue_lng": 144.9675,
    },
    "sessions": [
        {
            "session_start": (datetime.now() + timedelta(days=7)).strftime("%Y-%m-%d %H:%M:%S"),
            "session_end": (datetime.now() + timedelta(days=7, hours=2)).strftime("%Y-%m-%d %H:%M:%S"),
        }
    ],
}


def _post(path: str, payload: dict | None = None):
    from main_core import handler

    return handler(
        build_apigw_v2_event(
            path=path,
            method="POST",
            body=json.dumps(payload or {}),
        ),
        FakeLambdaContext(),
    )


def test_recommendations_rejects_missing_answers():
    result = _post("/api/ai-planner/recommendations", {})

    assert result["statusCode"] == 400
    assert json.loads(result["body"]) == {"message": "Request body must include an answers object."}


def test_recommendations_returns_counts_and_preserves_original_fields():
    with patch("api.ai_planner._load_planner_data", return_value=([PLACE], [], [])):
        result = _post(
            "/api/ai-planner/recommendations",
            {"answers": ANSWERS, "top_n": 12},
        )

    body = json.loads(result["body"])
    assert result["statusCode"] == 200
    assert body["filter_payload"]["target_types"] == ["place"]
    assert body["counts"]["places_loaded"] == 1
    assert body["counts"]["returned"] == 1
    assert body["items"][0]["place_id"] == "P1"
    assert body["items"][0]["place_name"] == "Carlton Library"
    assert body["items"][0]["candidate_type"] == "place"
    assert body["items"][0]["candidate_id"] == "P1"
    assert isinstance(body["items"][0]["distance_m"], int)
    assert body["items"][0]["reason"]


def test_itinerary_rejects_invalid_anchor():
    result = _post("/api/ai-planner/itinerary", {"answers": ANSWERS})

    assert result["statusCode"] == 400
    assert json.loads(result["body"]) == {"message": "anchor must include type ('place' or 'event') and id."}


def test_itinerary_returns_anchor_as_main_slot():
    with patch("api.ai_planner._load_planner_data", return_value=([PLACE, SECOND_PLACE], [EVENT], [])):
        result = _post(
            "/api/ai-planner/itinerary",
            {"anchor": {"type": "place", "id": "P1"}, "answers": ANSWERS},
        )

    body = json.loads(result["body"])
    assert result["statusCode"] == 200
    main = next(item for item in body["itinerary"] if item["slot"] == "main")
    assert main["item"]["candidate_type"] == "place"
    assert main["item"]["candidate_id"] == "P1"
    assert main["item"]["place_name"] == "Carlton Library"


def test_itinerary_handles_anchor_not_found():
    with patch("api.ai_planner._load_planner_data", return_value=([PLACE], [], [])):
        result = _post(
            "/api/ai-planner/itinerary",
            {"anchor": {"type": "place", "id": "UNKNOWN_ID"}, "answers": ANSWERS},
        )

    body = json.loads(result["body"])
    assert result["statusCode"] == 200
    assert body["anchor"] == {"type": "place", "id": "UNKNOWN_ID", "data": None}
    assert body["itinerary"] == []
    assert body["message"] == "Anchor place/event was not found."


def test_event_filter_uses_melbourne_time_for_iso_offset_sessions():
    from api import ai_planner

    event = {
        **EVENT,
        "sessions": [
            {
                "session_start": "2026-05-15T18:30:00+10:00",
                "session_end": "2026-05-15T20:30:00+10:00",
            }
        ],
    }
    answers = {"when": "tonight"}

    fixed_now = datetime(2026, 5, 15, 16, 0, tzinfo=ZoneInfo("Australia/Melbourne"))
    with patch("api.ai_planner.now_melbourne", return_value=fixed_now):
        assert ai_planner._event_in_time_window(event, answers) is True
