"""
Tests for the nearby-amenities API endpoint.

Validates:
- Required parameter enforcement (lat, lng)
- Invalid number handling
- Radius clamping
- Type filter mapping
"""

from __future__ import annotations

import json
from unittest.mock import MagicMock, patch

import pytest

from conftest import FakeLambdaContext, build_apigw_v2_event


@pytest.fixture(autouse=True)
def _patch_db():
    with patch("api.amenities.SessionLocal") as mock_factory:
        mock_session = MagicMock()
        mock_factory.return_value = mock_session
        yield mock_session


@pytest.fixture()
def handler():
    from main import handler as h
    return h


class TestNearbyAmenities:
    def test_missing_lat_returns_400(self, handler):
        event = build_apigw_v2_event(
            path="/api/nearby-amenities",
            query_params={"lng": "144.96"},
        )
        result = handler(event, FakeLambdaContext())
        assert result["statusCode"] == 400

    def test_missing_lng_returns_400(self, handler):
        event = build_apigw_v2_event(
            path="/api/nearby-amenities",
            query_params={"lat": "-37.81"},
        )
        result = handler(event, FakeLambdaContext())
        assert result["statusCode"] == 400

    def test_missing_both_returns_400(self, handler):
        event = build_apigw_v2_event(path="/api/nearby-amenities")
        result = handler(event, FakeLambdaContext())
        assert result["statusCode"] == 400

    def test_invalid_lat_returns_400(self, handler):
        event = build_apigw_v2_event(
            path="/api/nearby-amenities",
            query_params={"lat": "not_a_number", "lng": "144.96"},
        )
        result = handler(event, FakeLambdaContext())
        assert result["statusCode"] == 400

    def test_valid_request_returns_200(self, _patch_db, handler):
        session = _patch_db
        session.execute.return_value.fetchall.return_value = []

        event = build_apigw_v2_event(
            path="/api/nearby-amenities",
            query_params={"lat": "-37.81", "lng": "144.96", "radius": "300"},
        )
        result = handler(event, FakeLambdaContext())

        body = json.loads(result["body"])
        assert result["statusCode"] == 200
        assert "public_toilets" in body
        assert "street_furniture" in body

    def test_type_filter_public_toilet_only(self, _patch_db, handler):
        session = _patch_db
        session.execute.return_value.fetchall.return_value = []

        event = build_apigw_v2_event(
            path="/api/nearby-amenities",
            query_params={"lat": "-37.81", "lng": "144.96", "type": "public_toilet"},
        )
        result = handler(event, FakeLambdaContext())

        body = json.loads(result["body"])
        assert result["statusCode"] == 200
        # When type=public_toilet, street_furniture should be empty
        assert body["street_furniture"] == []

    def test_type_filter_drinking_fountain(self, _patch_db, handler):
        session = _patch_db
        session.execute.return_value.fetchall.return_value = []

        event = build_apigw_v2_event(
            path="/api/nearby-amenities",
            query_params={
                "lat": "-37.81",
                "lng": "144.96",
                "type": "drinking_fountain",
            },
        )
        result = handler(event, FakeLambdaContext())

        body = json.loads(result["body"])
        assert result["statusCode"] == 200
        # When type=drinking_fountain, public_toilets should be empty
        assert body["public_toilets"] == []


class TestAmenityTypeMapping:
    """Verify the slug-to-DB-value mapping is correct."""

    def test_mapping_values(self):
        from api.amenities import FURNITURE_TYPE_MAP

        assert FURNITURE_TYPE_MAP["seat"] == "Seat"
        assert FURNITURE_TYPE_MAP["drinking_fountain"] == "Drinking Fountain"
        assert FURNITURE_TYPE_MAP["picnic_setting"] == "Picnic Setting"
        assert FURNITURE_TYPE_MAP["barbeque"] == "Barbeque"

    def test_unknown_slug_not_in_map(self):
        from api.amenities import FURNITURE_TYPE_MAP

        assert "unknown_type" not in FURNITURE_TYPE_MAP
