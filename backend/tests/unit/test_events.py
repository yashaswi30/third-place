"""Tests for events endpoint CSV ingestion and category mapping."""

from __future__ import annotations

import json
from datetime import datetime
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import pytest

from conftest import FakeLambdaContext, build_apigw_v2_event
from sqlalchemy.exc import SQLAlchemyError


def _mock_mapping_result(rows):
    result = MagicMock()
    result.mappings.return_value.all.return_value = rows
    return result


PUBLIC_EVENT_ROW = {
    "event_id": 399474,
    "venue_id": 101,
    "category_name": "Performing Arts",
    "name": "Test Performance",
    "url": "https://example.com/events/399474",
    "description": "A public performance event.",
    "datetime_summary": "Fri 1 May 2026, 7:00 PM",
    "is_free": True,
    "price_min": None,
    "price_max": None,
    "is_cancelled": False,
    "is_sold_out": False,
    "restrictions": "All ages",
    "image_url": "https://example.com/image.jpg",
    "venue_name": "Melbourne Town Hall",
    "venue_address": "90-130 Swanston St, Melbourne VIC 3000",
    "venue_lat": -37.814,
    "venue_lng": 144.966,
    "locality_id": 1,
    "place_id": "ChIJ_TEST_PUBLIC_EVENT",
}

PUBLIC_EVENT_SESSION_ROW = {
    "event_id": 399474,
    "session_start": datetime(2026, 5, 1, 19, 0),
    "session_end": datetime(2026, 5, 1, 21, 0),
}


def _patch_public_events_database():
    mock_session = MagicMock()
    return patch("api.events.SessionLocal", return_value=mock_session), patch(
        "api.events._execute_logged_statement",
        side_effect=[[PUBLIC_EVENT_ROW], [PUBLIC_EVENT_SESSION_ROW]],
    )


def test_core_lambda_registers_public_events_endpoint():
    from main_core import handler

    session_patch, statement_patch = _patch_public_events_database()
    with session_patch, statement_patch:
        event = build_apigw_v2_event(path="/api/public-events")
        result = handler(event, FakeLambdaContext())

    assert result["statusCode"] == 200


def test_public_events_endpoint_uses_category_name_from_database_row():
    from main import handler

    session_patch, statement_patch = _patch_public_events_database()
    with session_patch, statement_patch:
        event = build_apigw_v2_event(path="/api/public-events")
        result = handler(event, FakeLambdaContext())

    assert result["statusCode"] == 200

    body = json.loads(result["body"])
    assert isinstance(body, list)
    assert len(body) > 0

    target = next((item for item in body if item["event_id"] == 399474), None)
    assert target is not None
    assert target["category_name"] == "Performing Arts"
    assert target["sessions"][0]["session_start"] == "2026-05-01T19:00:00+10:00"
    assert target["sessions"][0]["session_end"] == "2026-05-01T21:00:00+10:00"


def _community_event_payload(**overrides):
    payload = {
        "title": "Neighbourhood board games",
        "location_name": "Test Park",
        "location_type": "place",
        "place_id": "ChIJ_TEST_001",
        "category_name": "Social",
        "description": "A relaxed community board game meetup for locals.",
        "event_date": "2026-06-01",
        "start_time": "18:00",
        "end_time": "20:00",
        "is_free": True,
        "all_ages": True,
        "max_attendees": 30,
        "image_url": "https://example.com/event.jpg",
    }
    payload.update(overrides)
    return payload


def test_create_community_event_inserts_database_row_and_returns_event_json():
    from main import handler

    place = SimpleNamespace(
        place_id="ChIJ_TEST_001",
        place_name="Test Park",
        place_address="123 Test St",
        locality_id=1,
    )
    locality = SimpleNamespace(locality_id=1, locality_name="Melbourne")

    with patch("api.events.SessionLocal") as mock_factory:
        session = MagicMock()
        mock_factory.return_value = session
        session.get.side_effect = lambda model, key: {
            ("Place", "ChIJ_TEST_001"): place,
            ("Locality", 1): locality,
        }.get((model.__name__, key))

        def refresh(instance):
            instance.event_id = 1234

        session.refresh.side_effect = refresh

        event = build_apigw_v2_event(
            path="/api/community-events",
            method="POST",
            body=json.dumps(_community_event_payload()),
        )
        result = handler(event, FakeLambdaContext())

    body = json.loads(result["body"])
    assert result["statusCode"] == 200
    assert body["event_id"] == 1234
    assert body["source"] == "community"
    assert body["place_id"] == "ChIJ_TEST_001"
    assert body["category_name"] == "Social"
    assert body["is_free"] is True
    assert body["max_attendees"] == 30
    assert body["sessions"][0]["session_start"] == "2026-06-01T18:00:00+10:00"
    session.add.assert_called_once()
    session.commit.assert_called_once()


def test_create_community_event_validation_error_returns_json_response():
    from main import handler

    event = build_apigw_v2_event(
        path="/api/community-events",
        method="POST",
        body=json.dumps(_community_event_payload(end_time="17:00")),
    )
    result = handler(event, FakeLambdaContext())

    body = json.loads(result["body"])
    assert result["statusCode"] == 400
    assert body == {"message": "End time must be after start time."}


def test_create_community_event_database_error_rolls_back_and_returns_json():
    from main import handler

    place = SimpleNamespace(
        place_id="ChIJ_TEST_001",
        place_name="Test Park",
        place_address="123 Test St",
        locality_id=1,
    )
    locality = SimpleNamespace(locality_id=1, locality_name="Melbourne")

    with patch("api.events.SessionLocal") as mock_factory:
        session = MagicMock()
        mock_factory.return_value = session
        session.get.side_effect = lambda model, key: {
            ("Place", "ChIJ_TEST_001"): place,
            ("Locality", 1): locality,
        }.get((model.__name__, key))
        session.commit.side_effect = SQLAlchemyError("insert failed")

        event = build_apigw_v2_event(
            path="/api/community-events",
            method="POST",
            body=json.dumps(_community_event_payload()),
        )
        result = handler(event, FakeLambdaContext())

    body = json.loads(result["body"])
    assert result["statusCode"] == 500
    assert body == {"message": "Unable to save community event."}
    session.rollback.assert_called_once()


def test_list_community_events_database_error_returns_json_response():
    from main import handler

    with patch("api.events.SessionLocal") as mock_factory:
        session = MagicMock()
        mock_factory.return_value = session
        session.execute.side_effect = SQLAlchemyError("select failed")

        event = build_apigw_v2_event(path="/api/community-events")
        result = handler(event, FakeLambdaContext())

    body = json.loads(result["body"])
    assert result["statusCode"] == 500
    assert body == {"message": "Unable to load community events."}


def test_create_community_event_rejects_price_above_max():
    from main import handler

    event = build_apigw_v2_event(
        path="/api/community-events",
        method="POST",
        body=json.dumps(
            _community_event_payload(is_free=False, price=1_001),
        ),
    )
    result = handler(event, FakeLambdaContext())

    body = json.loads(result["body"])
    assert result["statusCode"] == 400
    assert "1,000" in body["message"]
    assert body["errors"][0]["field"] == "price"


def test_create_community_event_pydantic_validation_returns_clear_message():
    from main import handler

    event = build_apigw_v2_event(
        path="/api/community-events",
        method="POST",
        body=json.dumps(_community_event_payload(title="a" * 181)),
    )
    result = handler(event, FakeLambdaContext())

    body = json.loads(result["body"])
    assert result["statusCode"] == 400
    assert body["message"] == "Event title must be 180 characters or fewer."
    assert body["errors"][0]["field"] == "title"
    assert body["errors"][0]["message"] == "Event title must be 180 characters or fewer."


def test_create_community_event_request_rejects_title_over_180_characters():
    from pydantic import ValidationError

    from schemas.events import CreateCommunityEventRequest

    base = {
        "title": "a" * 180,
        "location_name": "Park",
        "location_type": "place",
        "place_id": "ChIJ_TEST_001",
        "category_name": "Social",
        "description": "Short description for the event.",
        "event_date": "2026-06-01",
        "start_time": "18:00",
        "end_time": "20:00",
        "is_free": True,
        "all_ages": True,
    }
    CreateCommunityEventRequest.model_validate(base)
    with pytest.raises(ValidationError):
        CreateCommunityEventRequest.model_validate({**base, "title": "a" * 181})
