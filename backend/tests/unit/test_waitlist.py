"""
Tests for the waitlist API endpoint.

Validates:
- Successful registration
- Pydantic validation failures (bad postcode, empty suburb)
- Database commit and rollback behaviour
"""

from __future__ import annotations

import json
from unittest.mock import MagicMock, patch

import pytest

from conftest import FakeLambdaContext, build_apigw_v2_event


@pytest.fixture(autouse=True)
def _patch_db():
    with patch("api.waitlist.SessionLocal") as mock_factory:
        mock_session = MagicMock()
        mock_factory.return_value = mock_session
        yield mock_session


@pytest.fixture()
def handler():
    from main import handler as h
    return h


class TestRegisterWaitlist:
    def test_successful_registration(self, _patch_db, handler):
        event = build_apigw_v2_event(
            path="/api/waitlist",
            method="POST",
            body=json.dumps({
                "suburb": "Geelong",
                "postcode": "3220",
                "email": "user@example.com",
            }),
        )
        result = handler(event, FakeLambdaContext())

        body = json.loads(result["body"])
        assert result["statusCode"] == 200
        assert body["success"] is True
        assert "Geelong" in body["message"]

        # Verify DB interactions
        session = _patch_db
        session.add.assert_called_once()
        session.commit.assert_called_once()

    def test_registration_without_email(self, _patch_db, handler):
        event = build_apigw_v2_event(
            path="/api/waitlist",
            method="POST",
            body=json.dumps({
                "suburb": "Ballarat",
                "postcode": "3350",
            }),
        )
        result = handler(event, FakeLambdaContext())

        body = json.loads(result["body"])
        assert result["statusCode"] == 200
        assert body["success"] is True

    def test_invalid_postcode_too_short(self, handler):
        event = build_apigw_v2_event(
            path="/api/waitlist",
            method="POST",
            body=json.dumps({
                "suburb": "Test",
                "postcode": "30",
            }),
        )
        result = handler(event, FakeLambdaContext())
        # Pydantic validation should fail
        assert result["statusCode"] == 422 or result["statusCode"] == 500

    def test_empty_suburb(self, handler):
        event = build_apigw_v2_event(
            path="/api/waitlist",
            method="POST",
            body=json.dumps({
                "suburb": "",
                "postcode": "3000",
            }),
        )
        result = handler(event, FakeLambdaContext())
        assert result["statusCode"] == 422 or result["statusCode"] == 500

    def test_db_error_triggers_rollback(self, _patch_db, handler):
        session = _patch_db
        session.commit.side_effect = Exception("DB write failed")

        event = build_apigw_v2_event(
            path="/api/waitlist",
            method="POST",
            body=json.dumps({
                "suburb": "Geelong",
                "postcode": "3220",
            }),
        )
        result = handler(event, FakeLambdaContext())

        assert result["statusCode"] == 500
        session.rollback.assert_called_once()
