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


PARK_ANCHOR = {
    "place_id": "PARK_MAIN",
    "place_name": "Flagstaff Gardens",
    "category_name": "park",
    "theme_name": "Leisure/Recreation",
    "place_lat": "-37.8100",
    "place_lng": "144.9550",
    "place_address": "309 William St",
    "place_rating": "4.7",
}


NEARBY_PARK = {
    "place_id": "PARK_NEARBY",
    "place_name": "Enterprize Park",
    "category_name": "park",
    "theme_name": "Leisure/Recreation",
    "place_lat": "-37.8110",
    "place_lng": "144.9560",
    "place_address": "469 Flinders St",
    "place_rating": "4.8",
}


ITINERARY_CAFE = {
    "place_id": "CAFE_BEFORE",
    "place_name": "Laneway Cafe",
    "category_name": "cafe",
    "theme_name": "Cafes and Restaurants",
    "place_lat": "-37.8120",
    "place_lng": "144.9570",
    "place_address": "10 Cafe Lane",
    "place_rating": "4.2",
}


ITINERARY_RESTAURANT = {
    "place_id": "DINNER_AFTER",
    "place_name": "Casual Dinner Spot",
    "category_name": "restaurant",
    "theme_name": "Cafes and Restaurants",
    "place_lat": "-37.8130",
    "place_lng": "144.9580",
    "place_address": "20 Dinner St",
    "place_rating": "4.1",
}


SECOND_PARK_ANCHOR = {
    "place_id": "PARK_SECOND",
    "place_name": "Birrarung Marr",
    "category_name": "park",
    "theme_name": "Leisure/Recreation",
    "place_lat": "-37.8180",
    "place_lng": "144.9740",
    "place_address": "Melbourne VIC 3000",
    "place_rating": "4.6",
}


ITINERARY_GALLERY = {
    "place_id": "GALLERY_STOP",
    "place_name": "Free Gallery",
    "category_name": "gallery",
    "theme_name": "Place Of Assembly",
    "place_lat": "-37.8140",
    "place_lng": "144.9600",
    "place_address": "30 Gallery St",
    "place_rating": "4.3",
}


ITINERARY_MARKET = {
    "place_id": "MARKET_STOP",
    "place_name": "Night Market",
    "category_name": "market",
    "theme_name": "Retail",
    "place_lat": "-37.8150",
    "place_lng": "144.9610",
    "place_address": "40 Market St",
    "place_rating": "4.2",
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
    assert isinstance(body["items"][0]["planner_score"], int)
    assert body["items"][0]["semantic_score"] is None
    assert body["items"][0]["confidence"] == body["items"][0]["planner_score"]
    assert body["items"][0]["reason"]


def test_recommendations_uses_semantic_reranking_when_enabled():
    def fake_rerank(candidates, answers, config):
        for candidate in candidates:
            candidate["planner_score"] = 80 if candidate["candidate_id"] == "P1" else 70
            candidate["semantic_score"] = 60 if candidate["candidate_id"] == "P1" else 95
            candidate["confidence"] = 70 if candidate["candidate_id"] == "P1" else 83
        return sorted(candidates, key=lambda item: -item["confidence"])

    with (
        patch.dict("os.environ", {"AI_PLANNER_SEMANTIC_ENABLED": "true"}, clear=False),
        patch("api.ai_planner._load_planner_data", return_value=([PLACE, SECOND_PLACE], [], [])),
        patch("api.ai_planner.rerank_candidates", side_effect=fake_rerank),
    ):
        result = _post(
            "/api/ai-planner/recommendations",
            {"answers": ANSWERS, "top_n": 12},
        )

    body = json.loads(result["body"])
    assert result["statusCode"] == 200
    assert body["items"][0]["candidate_id"] == "P2"
    assert body["items"][0]["planner_score"] == 70
    assert body["items"][0]["semantic_score"] == 95
    assert body["items"][0]["confidence"] == 83


def test_recommendations_uses_remote_semantic_scores_when_function_configured():
    def fake_remote_scores(candidates, answers, config):
        assert [candidate["candidate_id"] for candidate in candidates] == ["P1", "P2"]
        return {"P1": 60, "P2": 100}

    with (
        patch.dict(
            "os.environ",
            {
                "AI_PLANNER_SEMANTIC_ENABLED": "true",
                "AI_PLANNER_SEMANTIC_FUNCTION_NAME": "semantic-test-function",
            },
            clear=False,
        ),
        patch("api.ai_planner._load_planner_data", return_value=([PLACE, SECOND_PLACE], [], [])),
        patch("api.ai_planner.score_with_remote_semantic_lambda", side_effect=fake_remote_scores),
    ):
        result = _post(
            "/api/ai-planner/recommendations",
            {"answers": ANSWERS, "top_n": 12},
        )

    body = json.loads(result["body"])
    assert result["statusCode"] == 200
    assert body["items"][0]["candidate_id"] == "P2"
    assert body["items"][0]["semantic_score"] == 100
    assert body["items"][0]["confidence"] > body["items"][1]["confidence"]
    assert body["items"][1]["candidate_id"] == "P1"
    assert body["items"][1]["semantic_score"] == 60


def test_recommendations_falls_back_when_semantic_reranking_fails():
    with (
        patch.dict("os.environ", {"AI_PLANNER_SEMANTIC_ENABLED": "true"}, clear=False),
        patch("api.ai_planner._load_planner_data", return_value=([PLACE], [], [])),
        patch("api.ai_planner.rerank_candidates", side_effect=RuntimeError("model unavailable")),
    ):
        result = _post(
            "/api/ai-planner/recommendations",
            {"answers": ANSWERS, "top_n": 12},
        )

    body = json.loads(result["body"])
    assert result["statusCode"] == 200
    assert body["items"][0]["candidate_id"] == "P1"
    assert isinstance(body["items"][0]["planner_score"], int)
    assert body["items"][0]["semantic_score"] is None
    assert body["items"][0]["confidence"] == body["items"][0]["planner_score"]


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
    assert isinstance(main["item"]["planner_score"], int)
    assert main["item"]["semantic_score"] is None
    assert main["item"]["confidence"] == main["item"]["planner_score"]


def test_itinerary_prefers_complementary_stops_around_park_anchor():
    answers = {
        **ANSWERS,
        "intent": "family_kids",
        "atmosphere": "outdoors_open",
        "must_haves": ["low_cost"],
        "avoidances": [],
        "when": "tonight",
        "lat": -37.8100,
        "lng": 144.9550,
        "radius_m": 2500,
    }
    with (
        patch.dict("os.environ", {"AI_PLANNER_SEMANTIC_ENABLED": "false"}, clear=False),
        patch(
            "api.ai_planner._load_planner_data",
            return_value=([PARK_ANCHOR, NEARBY_PARK, ITINERARY_CAFE, ITINERARY_RESTAURANT], [], []),
        ),
    ):
        result = _post(
            "/api/ai-planner/itinerary",
            {"anchor": {"type": "place", "id": "PARK_MAIN"}, "answers": answers},
        )

    body = json.loads(result["body"])
    assert result["statusCode"] == 200
    surrounding_items = [item["item"] for item in body["itinerary"] if item["slot"] in {"before", "after"}]
    assert surrounding_items
    assert all(item["category_name"] != "park" for item in surrounding_items)
    assert {item["category_name"] for item in surrounding_items} <= {"cafe", "restaurant"}


def test_itinerary_rotates_good_complementary_options_for_nearby_anchors():
    answers = {
        **ANSWERS,
        "intent": "family_kids",
        "atmosphere": "outdoors_open",
        "must_haves": ["low_cost"],
        "avoidances": [],
        "when": "tonight",
        "lat": -37.8136,
        "lng": 144.9631,
        "radius_m": 2500,
    }
    places = [
        PARK_ANCHOR,
        SECOND_PARK_ANCHOR,
        NEARBY_PARK,
        ITINERARY_CAFE,
        ITINERARY_RESTAURANT,
        ITINERARY_GALLERY,
        ITINERARY_MARKET,
    ]
    with (
        patch.dict("os.environ", {"AI_PLANNER_SEMANTIC_ENABLED": "false"}, clear=False),
        patch("api.ai_planner._load_planner_data", return_value=(places, [], [])),
    ):
        first_result = _post(
            "/api/ai-planner/itinerary",
            {"anchor": {"type": "place", "id": "PARK_MAIN"}, "answers": answers},
        )
        second_result = _post(
            "/api/ai-planner/itinerary",
            {"anchor": {"type": "place", "id": "PARK_SECOND"}, "answers": answers},
        )

    first_body = json.loads(first_result["body"])
    second_body = json.loads(second_result["body"])
    first_extras = [item["item"]["candidate_id"] for item in first_body["itinerary"] if item["slot"] in {"before", "after"}]
    second_extras = [item["item"]["candidate_id"] for item in second_body["itinerary"] if item["slot"] in {"before", "after"}]

    assert first_result["statusCode"] == 200
    assert second_result["statusCode"] == 200
    assert first_extras != second_extras
    assert all(candidate_id not in {"PARK_MAIN", "PARK_SECOND", "PARK_NEARBY"} for candidate_id in first_extras)
    assert all(candidate_id not in {"PARK_MAIN", "PARK_SECOND", "PARK_NEARBY"} for candidate_id in second_extras)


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
