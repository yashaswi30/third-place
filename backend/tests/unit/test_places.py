"""
Tests for place-related API endpoints.

Mocks the database layer to test business logic:
- _place_to_summary helper
- popular_places filtering (free themes only)
- list_places pagination and filtering
- get_place 404 handling
"""

from __future__ import annotations

import json
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import pytest

from conftest import (
    FakeLambdaContext,
    build_apigw_v2_event,
    make_business_status,
    make_category,
    make_locality,
    make_place,
    make_theme,
)


@pytest.fixture(autouse=True)
def _patch_db():
    """Prevent any real DB connection during tests."""
    with patch("api.places.SessionLocal") as mock_factory:
        mock_session = MagicMock()
        mock_factory.return_value = mock_session
        yield mock_session


@pytest.fixture()
def handler():
    """Import and return the Lambda handler (after DB is patched)."""
    from main import handler as h
    return h


# =========================================================================
# _place_to_summary
# =========================================================================

class TestPlaceToSummary:
    def test_all_fields_extracted(self):
        from api.places import _place_to_summary

        place = make_place(
            place_id="ChIJ_TEST",
            place_name="State Library",
            place_rating="4.8",
        )
        result = _place_to_summary(place)

        assert result["place_id"] == "ChIJ_TEST"
        assert result["place_name"] == "State Library"
        assert result["category_name"] == "park"
        assert result["theme_name"] == "Leisure/Recreation"
        assert result["status"] == "OPERATIONAL"
        assert result["locality_name"] == "Melbourne"
        assert result["place_rating"] == "4.8"
        assert result["place_description"] is None
        assert result["hours"]["mon"] == "9AM-5PM"
        assert "today_hours" in result
        assert result["mood_tags"] == []

    def test_handles_none_category(self):
        from api.places import _place_to_summary

        place = make_place()
        place.category = None
        result = _place_to_summary(place)

        assert result["category_name"] is None
        assert result["theme_name"] is None

    def test_handles_none_locality(self):
        from api.places import _place_to_summary

        place = make_place()
        place.locality = None
        result = _place_to_summary(place)

        assert result["locality_name"] is None

    def test_handles_none_business_status(self):
        from api.places import _place_to_summary

        place = make_place()
        place.business_status = None
        result = _place_to_summary(place)

        assert result["status"] is None


# =========================================================================
# GET /api/popular-places
# =========================================================================

class TestPopularPlaces:
    def test_returns_list(self, _patch_db, handler):
        session = _patch_db
        mock_query = MagicMock()
        session.query.return_value = mock_query
        mock_query.join.return_value = mock_query
        mock_query.filter.return_value = mock_query
        mock_query.order_by.return_value = mock_query
        mock_query.limit.return_value = mock_query
        mock_query.all.return_value = [
            make_place(place_id="P1", place_name="Park A", place_rating="5"),
            make_place(place_id="P2", place_name="Park B", place_rating="4.9"),
        ]

        event = build_apigw_v2_event(
            path="/api/popular-places",
            query_params={"limit": "2"},
        )
        result = handler(event, FakeLambdaContext())

        body = json.loads(result["body"])
        assert result["statusCode"] == 200
        assert isinstance(body, list)
        assert len(body) == 2
        assert body[0]["place_id"] == "P1"

    def test_default_limit_is_6(self, _patch_db, handler):
        session = _patch_db
        mock_query = MagicMock()
        session.query.return_value = mock_query
        mock_query.join.return_value = mock_query
        mock_query.filter.return_value = mock_query
        mock_query.order_by.return_value = mock_query
        mock_query.limit.return_value = mock_query
        mock_query.all.return_value = []

        event = build_apigw_v2_event(path="/api/popular-places")
        handler(event, FakeLambdaContext())

        # Verify .limit(6) was called
        mock_query.limit.assert_called_with(6)


# =========================================================================
# GET /api/places
# =========================================================================

class TestListPlaces:
    def test_returns_paginated_response(self, _patch_db, handler):
        session = _patch_db
        mock_query = MagicMock()
        session.query.return_value = mock_query
        mock_query.join.return_value = mock_query
        mock_query.outerjoin.return_value = mock_query
        mock_query.filter.return_value = mock_query
        mock_query.order_by.return_value = mock_query
        mock_query.offset.return_value = mock_query
        mock_query.limit.return_value = mock_query
        mock_query.count.return_value = 1
        mock_query.all.return_value = [
            make_place(place_id="P1", place_name="Library"),
        ]
        session.execute.return_value.fetchall.return_value = []

        event = build_apigw_v2_event(
            path="/api/places",
            query_params={"page": "1", "size": "10"},
        )
        result = handler(event, FakeLambdaContext())

        body = json.loads(result["body"])
        assert result["statusCode"] == 200
        assert body["total"] == 1
        assert body["page"] == 1
        assert body["size"] == 10
        assert len(body["items"]) == 1
        assert "mood_tags" in body["items"][0]
        mock_query.offset.assert_called_with(0)
        mock_query.limit.assert_called_with(10)

    def test_all_true_returns_all_matching_places_without_pagination(self, _patch_db, handler):
        session = _patch_db
        mock_query = MagicMock()
        session.query.return_value = mock_query
        mock_query.join.return_value = mock_query
        mock_query.outerjoin.return_value = mock_query
        mock_query.filter.return_value = mock_query
        mock_query.order_by.return_value = mock_query
        mock_query.count.return_value = 2
        mock_query.all.return_value = [
            make_place(place_id="P1", place_name="Library"),
            make_place(place_id="P2", place_name="Park"),
        ]
        session.execute.return_value.fetchall.return_value = []

        event = build_apigw_v2_event(
            path="/api/places",
            query_params={"all": "true", "page": "3", "size": "1"},
        )
        result = handler(event, FakeLambdaContext())

        body = json.loads(result["body"])
        assert result["statusCode"] == 200
        assert body["total"] == 2
        assert body["page"] == 1
        assert body["size"] == 2
        assert [item["place_id"] for item in body["items"]] == ["P1", "P2"]
        mock_query.offset.assert_not_called()
        mock_query.limit.assert_not_called()

    def test_all_false_keeps_paginated_response(self, _patch_db, handler):
        session = _patch_db
        mock_query = MagicMock()
        session.query.return_value = mock_query
        mock_query.join.return_value = mock_query
        mock_query.outerjoin.return_value = mock_query
        mock_query.filter.return_value = mock_query
        mock_query.order_by.return_value = mock_query
        mock_query.offset.return_value = mock_query
        mock_query.limit.return_value = mock_query
        mock_query.count.return_value = 1
        mock_query.all.return_value = [make_place(place_id="P1")]
        session.execute.return_value.fetchall.return_value = []

        event = build_apigw_v2_event(
            path="/api/places",
            query_params={"all": "false", "page": "2", "size": "10"},
        )
        result = handler(event, FakeLambdaContext())

        body = json.loads(result["body"])
        assert result["statusCode"] == 200
        assert body["page"] == 2
        assert body["size"] == 10
        mock_query.offset.assert_called_with(10)
        mock_query.limit.assert_called_with(10)

    def test_filters_places_by_today_mood(self, _patch_db, handler):
        session = _patch_db
        mock_query = MagicMock()
        session.query.return_value = mock_query
        mock_query.join.return_value = mock_query
        mock_query.outerjoin.return_value = mock_query
        mock_query.filter.return_value = mock_query
        mock_query.distinct.return_value = mock_query
        mock_query.order_by.return_value = mock_query
        mock_query.offset.return_value = mock_query
        mock_query.limit.return_value = mock_query
        mock_query.count.return_value = 1
        mock_query.all.return_value = [make_place(place_id="P1")]
        session.execute.return_value.fetchall.return_value = [
            SimpleNamespace(place_id="P1", mood_name="Cosy", count=2)
        ]

        event = build_apigw_v2_event(
            path="/api/places",
            query_params={"mood": "cozy"},
        )
        result = handler(event, FakeLambdaContext())

        body = json.loads(result["body"])
        assert result["statusCode"] == 200
        assert body["items"][0]["mood_tags"][0]["tag_name"] == "cozy"
        mock_query.distinct.assert_called()

    def test_page_clamped_to_minimum_1(self, _patch_db, handler):
        session = _patch_db
        mock_query = MagicMock()
        session.query.return_value = mock_query
        mock_query.join.return_value = mock_query
        mock_query.outerjoin.return_value = mock_query
        mock_query.filter.return_value = mock_query
        mock_query.order_by.return_value = mock_query
        mock_query.offset.return_value = mock_query
        mock_query.limit.return_value = mock_query
        mock_query.count.return_value = 0
        mock_query.all.return_value = []

        event = build_apigw_v2_event(
            path="/api/places",
            query_params={"page": "0", "size": "20"},
        )
        result = handler(event, FakeLambdaContext())

        body = json.loads(result["body"])
        assert body["page"] == 1

    def test_size_clamped_to_max_100(self, _patch_db, handler):
        session = _patch_db
        mock_query = MagicMock()
        session.query.return_value = mock_query
        mock_query.join.return_value = mock_query
        mock_query.outerjoin.return_value = mock_query
        mock_query.filter.return_value = mock_query
        mock_query.order_by.return_value = mock_query
        mock_query.offset.return_value = mock_query
        mock_query.limit.return_value = mock_query
        mock_query.count.return_value = 0
        mock_query.all.return_value = []

        event = build_apigw_v2_event(
            path="/api/places",
            query_params={"page": "1", "size": "999"},
        )
        result = handler(event, FakeLambdaContext())

        body = json.loads(result["body"])
        assert body["size"] == 100


# =========================================================================
# GET /api/places/<place_id>
# =========================================================================

class TestGetPlace:
    def test_returns_detail(self, _patch_db, handler):
        session = _patch_db
        mock_query = MagicMock()
        session.query.return_value = mock_query
        mock_query.filter.return_value = mock_query
        mock_query.first.return_value = make_place(
            place_id="ChIJ_DETAIL",
            place_name="State Library",
            place_lat=None,  # skip spatial query
            place_lng=None,
        )

        event = build_apigw_v2_event(path="/api/places/ChIJ_DETAIL")
        result = handler(event, FakeLambdaContext())

        body = json.loads(result["body"])
        assert result["statusCode"] == 200
        assert body["place_id"] == "ChIJ_DETAIL"
        assert body["place_name"] == "State Library"
        assert body["hours"]["mon"] == "9AM-5PM"
        assert "mood_tags" in body

    def test_404_when_not_found(self, _patch_db, handler):
        session = _patch_db
        mock_query = MagicMock()
        session.query.return_value = mock_query
        mock_query.filter.return_value = mock_query
        mock_query.first.return_value = None

        event = build_apigw_v2_event(path="/api/places/NONEXISTENT")
        result = handler(event, FakeLambdaContext())

        assert result["statusCode"] == 404
