from __future__ import annotations

import json
from datetime import datetime
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

from conftest import FakeLambdaContext, build_apigw_v2_event
from sqlalchemy.exc import SQLAlchemyError


def test_core_lambda_registers_place_busyness_endpoint():
    from main_core import handler

    row = SimpleNamespace(
        sensor_id=101,
        sensor_description="Melbourne Central",
        distance_m=112.4,
        proximity_label="exact",
        avg_count=245.5,
        sample_count=48,
        live_count=34,
        crowd_level="Calm",
        colour="Green",
        vs_typical="Quieter",
        fetched_at=datetime(2026, 5, 15, 0, 30),
    )
    session = MagicMock()
    session.execute.return_value.mappings.return_value.first.return_value = row

    with patch("api.place_busyness.SessionLocal", return_value=session), patch(
        "api.place_busyness._melbourne_day_hour", return_value=(4, 10)
    ):
        result = handler(build_apigw_v2_event(path="/api/places/ChIJ_TEST/busyness"), FakeLambdaContext())

    body = json.loads(result["body"])
    assert result["statusCode"] == 200
    assert body == {
        "hasBusynessData": True,
        "sensorDescription": "Melbourne Central",
        "distanceM": 112.4,
        "proximityLabel": "exact",
        "historical": {"avgCount": 245.5, "sampleCount": 48, "isReliable": True},
        "live": {
            "totalCount": 34,
            "crowdLevel": "Calm",
            "colour": "Green",
            "vsTypical": "Quieter",
            "fetchedAt": "2026-05-15T00:30:00+10:00",
        },
    }


def test_place_busyness_returns_false_when_no_sensor_mapping_exists():
    from main_core import handler

    session = MagicMock()
    session.execute.return_value.mappings.return_value.first.return_value = None

    with patch("api.place_busyness.SessionLocal", return_value=session), patch(
        "api.place_busyness._melbourne_day_hour", return_value=(4, 10)
    ):
        result = handler(build_apigw_v2_event(path="/api/places/NO_SENSOR/busyness"), FakeLambdaContext())

    assert result["statusCode"] == 200
    assert json.loads(result["body"]) == {"hasBusynessData": False}


def test_place_busyness_allows_missing_live_row():
    from main_core import handler

    row = SimpleNamespace(
        sensor_id=101,
        sensor_description="Melbourne Central",
        distance_m=112,
        proximity_label="nearby",
        avg_count=245.5,
        sample_count=8,
        live_count=None,
        crowd_level=None,
        colour=None,
        vs_typical=None,
        fetched_at=None,
    )
    session = MagicMock()
    session.execute.return_value.mappings.return_value.first.return_value = row

    with patch("api.place_busyness.SessionLocal", return_value=session), patch(
        "api.place_busyness._melbourne_day_hour", return_value=(4, 10)
    ):
        result = handler(build_apigw_v2_event(path="/api/places/ChIJ_TEST/busyness"), FakeLambdaContext())

    body = json.loads(result["body"])
    assert body["hasBusynessData"] is True
    assert body["historical"] == {"avgCount": 245.5, "sampleCount": 8, "isReliable": False}
    assert body["live"] == {
        "totalCount": None,
        "crowdLevel": None,
        "colour": None,
        "vsTypical": None,
        "fetchedAt": None,
    }


def test_place_busyness_database_error_returns_json_response():
    from main_core import handler

    session = MagicMock()
    session.execute.side_effect = SQLAlchemyError("select failed")

    with patch("api.place_busyness.SessionLocal", return_value=session):
        result = handler(build_apigw_v2_event(path="/api/places/ChIJ_TEST/busyness"), FakeLambdaContext())

    assert result["statusCode"] == 500
    assert json.loads(result["body"]) == {"message": "Unable to load place busyness data."}
