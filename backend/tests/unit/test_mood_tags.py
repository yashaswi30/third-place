"""
Tests for the Epic 3 mood tag API.

The endpoint tests mock the database layer and exercise validation,
geolocation gating, aggregation responses, and submission persistence.
"""

from __future__ import annotations

import json
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import pytest

from conftest import (
    FakeLambdaContext,
    build_apigw_v2_event,
    make_mood_tag,
    make_place,
)


@pytest.fixture(autouse=True)
def _patch_db():
    with patch("api.mood_tags.SessionLocal") as mock_factory:
        mock_session = MagicMock()
        mock_factory.return_value = mock_session
        yield mock_session


@pytest.fixture()
def handler():
    from main import handler as h

    return h


def _query_chain(session: MagicMock, *first_results: object | None) -> None:
    queries = []
    for result in first_results:
        query = MagicMock()
        query.filter.return_value = query
        query.first.return_value = result
        queries.append(query)
    session.query.side_effect = queries


class TestMoodTagOptions:
    def test_normalises_database_mood_names_to_frontend_contract(self):
        from api.mood_tags import api_mood_to_db, db_mood_to_api

        assert db_mood_to_api("Quiet") == "quiet"
        assert db_mood_to_api("Cosy") == "cozy"
        assert api_mood_to_db("quiet") == "Quiet"
        assert api_mood_to_db(" cozy ") == "Cosy"
        assert api_mood_to_db("chaotic") is None

    def test_returns_predefined_mood_tag_options(self, _patch_db, handler):
        session = _patch_db
        query = MagicMock()
        session.query.return_value = query
        query.order_by.return_value = query
        query.all.return_value = [
            make_mood_tag(mood_id=1, mood_name="Quiet"),
            make_mood_tag(mood_id=2, mood_name="Cosy"),
        ]

        event = build_apigw_v2_event(path="/api/mood-tags")
        result = handler(event, FakeLambdaContext())

        body = json.loads(result["body"])
        assert result["statusCode"] == 200
        assert body == [
            {"mood_id": 1, "mood_name": "quiet", "mood_emoji": None},
            {"mood_id": 2, "mood_name": "cozy", "mood_emoji": None},
        ]


class TestPlaceMoodTags:
    def test_returns_today_mood_summary_for_place(self, _patch_db, handler):
        session = _patch_db
        _query_chain(session, make_place(place_id="P1"))
        session.execute.return_value.fetchall.return_value = [
            SimpleNamespace(place_id="P1", mood_name="Quiet", count=5),
            SimpleNamespace(place_id="P1", mood_name="Cosy", count=3),
        ]

        event = build_apigw_v2_event(path="/api/places/P1/mood-tags")
        result = handler(event, FakeLambdaContext())

        body = json.loads(result["body"])
        assert result["statusCode"] == 200
        assert body == [
            {"tag_name": "quiet", "mood_emoji": None, "count": 5},
            {"tag_name": "cozy", "mood_emoji": None, "count": 3},
        ]

    def test_returns_404_for_unknown_place(self, _patch_db, handler):
        session = _patch_db
        _query_chain(session, None)

        event = build_apigw_v2_event(path="/api/places/UNKNOWN/mood-tags")
        result = handler(event, FakeLambdaContext())

        assert result["statusCode"] == 404


class TestSubmitMoodTag:
    def test_rejects_invalid_mood_tag(self, _patch_db, handler):
        session = _patch_db
        _query_chain(session, make_place(place_id="P1"), None)

        event = build_apigw_v2_event(
            path="/api/places/P1/mood-tags",
            method="POST",
            body=json.dumps(
                {
                    "tag_name": "chaotic",
                    "confirmed_present": True,
                    "user_lat": -37.81,
                    "user_lng": 144.96,
                }
            ),
        )
        result = handler(event, FakeLambdaContext())

        assert result["statusCode"] == 400

    def test_accepts_submission_without_distance_gate(self, _patch_db, handler):
        session = _patch_db
        _query_chain(session, make_place(place_id="P1"), make_mood_tag(mood_id=1, mood_name="Quiet"))
        aggregate_result = MagicMock()
        aggregate_result.scalar_one.return_value = 7
        session.execute.return_value = aggregate_result

        event = build_apigw_v2_event(
            path="/api/places/P1/mood-tags",
            method="POST",
            body=json.dumps(
                {
                    "tag_name": "quiet",
                    "confirmed_present": True,
                    "user_lat": -37.82,
                    "user_lng": 144.97,
                }
            ),
        )
        result = handler(event, FakeLambdaContext())

        body = json.loads(result["body"])
        assert result["statusCode"] == 200
        assert body["success"] is True
        assert body["tag_name"] == "quiet"
        assert body["count"] == 7
        assert body["distance_m"] is None
        assert session.execute.call_count == 1
        session.commit.assert_called_once()

    def test_updates_daily_aggregate_without_vote_history_table(self, _patch_db, handler):
        session = _patch_db
        _query_chain(session, make_place(place_id="P1"), make_mood_tag(mood_id=2, mood_name="Quiet"))

        aggregate_result = MagicMock()
        aggregate_result.scalar_one.return_value = 6
        session.execute.return_value = aggregate_result

        event = build_apigw_v2_event(
            path="/api/places/P1/mood-tags",
            method="POST",
            body=json.dumps(
                {
                    "tag_name": "Quiet ",
                    "confirmed_present": True,
                    "user_lat": -37.81,
                    "user_lng": 144.96,
                }
            ),
        )
        result = handler(event, FakeLambdaContext())

        body = json.loads(result["body"])
        assert result["statusCode"] == 200
        assert body["success"] is True
        assert body["tag_name"] == "quiet"
        assert body["count"] == 6
        assert body["distance_m"] is None
        assert session.execute.call_count == 1
        executed_sql = "\n".join(str(call.args[0]) for call in session.execute.call_args_list)
        assert "place_mood_vote" not in executed_sql
        session.commit.assert_called_once()

    def test_accepts_frontend_documented_submission_body(self, _patch_db, handler):
        session = _patch_db
        _query_chain(session, make_place(place_id="P1"), make_mood_tag(mood_id=3, mood_name="Cosy"))

        aggregate_result = MagicMock()
        aggregate_result.scalar_one.return_value = 6
        session.execute.return_value = aggregate_result

        event = build_apigw_v2_event(
            path="/api/places/P1/mood-tags",
            method="POST",
            body=json.dumps(
                {
                    "tag_name": "cozy",
                    "user_lat": -37.81,
                    "user_lng": 144.96,
                }
            ),
        )
        result = handler(event, FakeLambdaContext())

        body = json.loads(result["body"])
        assert result["statusCode"] == 200
        assert body["success"] is True
        assert body["tag_name"] == "cozy"
        assert body["count"] == 6
        assert body["distance_m"] is None
        assert session.execute.call_count == 1
        session.commit.assert_called_once()
