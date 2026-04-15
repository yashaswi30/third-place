"""
Tests for the localities API endpoint.

Validates:
- Correct aggregation of place counts
- covered flag logic
- Empty locality list handling
"""

from __future__ import annotations

import json
from unittest.mock import MagicMock, patch

import pytest

from conftest import FakeLambdaContext, build_apigw_v2_event


@pytest.fixture(autouse=True)
def _patch_db():
    """Prevent any real DB connection during tests."""
    with patch("api.localities.SessionLocal") as mock_factory:
        mock_session = MagicMock()
        mock_factory.return_value = mock_session
        yield mock_session


@pytest.fixture()
def handler():
    from main import handler as h
    return h


class TestListLocalities:
    def test_returns_localities_with_counts(self, _patch_db, handler):
        from types import SimpleNamespace

        session = _patch_db
        mock_query = MagicMock()
        session.query.return_value = mock_query
        mock_query.outerjoin.return_value = mock_query
        mock_query.group_by.return_value = mock_query
        mock_query.order_by.return_value = mock_query
        mock_query.all.return_value = [
            SimpleNamespace(
                locality_id=1,
                locality_name="Melbourne",
                postcode="3000",
                place_count=929,
            ),
            SimpleNamespace(
                locality_id=14,
                locality_name="Carlton",
                postcode="3053",
                place_count=176,
            ),
        ]

        event = build_apigw_v2_event(path="/api/localities")
        result = handler(event, FakeLambdaContext())

        body = json.loads(result["body"])
        assert result["statusCode"] == 200
        assert len(body) == 2
        assert body[0]["locality_name"] == "Melbourne"
        assert body[0]["place_count"] == 929
        assert body[0]["covered"] is True

    def test_zero_count_marks_uncovered(self, _patch_db, handler):
        from types import SimpleNamespace

        session = _patch_db
        mock_query = MagicMock()
        session.query.return_value = mock_query
        mock_query.outerjoin.return_value = mock_query
        mock_query.group_by.return_value = mock_query
        mock_query.order_by.return_value = mock_query
        mock_query.all.return_value = [
            SimpleNamespace(
                locality_id=99,
                locality_name="Empty Suburb",
                postcode="9999",
                place_count=0,
            ),
        ]

        event = build_apigw_v2_event(path="/api/localities")
        result = handler(event, FakeLambdaContext())

        body = json.loads(result["body"])
        assert body[0]["covered"] is False

    def test_empty_list(self, _patch_db, handler):
        session = _patch_db
        mock_query = MagicMock()
        session.query.return_value = mock_query
        mock_query.outerjoin.return_value = mock_query
        mock_query.group_by.return_value = mock_query
        mock_query.order_by.return_value = mock_query
        mock_query.all.return_value = []

        event = build_apigw_v2_event(path="/api/localities")
        result = handler(event, FakeLambdaContext())

        body = json.loads(result["body"])
        assert body == []
