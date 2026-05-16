from __future__ import annotations

import json
<<<<<<< HEAD
from datetime import datetime
from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

from conftest import FakeLambdaContext, build_apigw_v2_event
from sqlalchemy.exc import SQLAlchemyError
=======

from conftest import FakeLambdaContext, build_apigw_v2_event
>>>>>>> 9fe72cd (Feat: historical traffic chart with csv data on place detail page)


def test_historical_traffic_returns_seven_days_for_mapped_place():
    from main_core import handler

<<<<<<< HEAD
    mapping_row = SimpleNamespace(
        sensor_id=101,
        sensor_description="Melbourne Central",
        distance_m=Decimal("112.4"),
        proximity_label="exact",
    )
    hourly_rows = [
        SimpleNamespace(
            day_of_week=0,
            hour_of_day=9,
            avg_count=Decimal("245.5"),
            sample_count=48,
            last_calculated=datetime(2026, 5, 15, 8, 0),
        ),
        SimpleNamespace(
            day_of_week=4,
            hour_of_day=17,
            avg_count=Decimal("301.25"),
            sample_count=52,
            last_calculated=datetime(2026, 5, 15, 8, 0),
        ),
    ]
    session = MagicMock()
    session.execute.side_effect = [
        MagicMock(mappings=MagicMock(return_value=MagicMock(first=MagicMock(return_value=mapping_row)))),
        MagicMock(mappings=MagicMock(return_value=MagicMock(all=MagicMock(return_value=hourly_rows)))),
    ]

    with patch("api.historical_traffic.SessionLocal", return_value=session):
        result = handler(
            build_apigw_v2_event(path="/api/places/ChIJ_TEST/historical-traffic"),
            FakeLambdaContext(),
        )

    assert result["statusCode"] == 200
    body = json.loads(result["body"])
    assert body["sensor_id"] == 101
    assert body["sensor_description"] == "Melbourne Central"
    assert body["distance_m"] == 112.4
    assert body["proximity_label"] == "exact"
    assert len(body["days"]) == 7
    monday = body["days"][0]
    assert monday["day_of_week"] == 0
    assert len(monday["hours"]) == 24
    assert monday["hours"][9] == {
        "hour": 9,
        "avg_count": 245.5,
        "sample_count": 48,
        "last_calculated": "2026-05-15T08:00:00+10:00",
    }
    assert monday["hours"][8] == {
        "hour": 8,
        "avg_count": 0.0,
        "sample_count": 0,
        "last_calculated": None,
    }
=======
    place_id = "ChIJiavqcMpC1moRB0RGxmCrKmA"
    path = f"/api/places/{place_id}/historical-traffic"
    result = handler(build_apigw_v2_event(path=path), FakeLambdaContext())

    assert result["statusCode"] == 200
    body = json.loads(result["body"])
    assert body["sensor_id"] == 1
    assert "Bourke Street Mall" in body["sensor_description"]
    assert body["proximity_label"] == "exact"
    assert len(body["days"]) == 7
    monday = next(d for d in body["days"] if d["day_of_week"] == 0)
    assert len(monday["hours"]) == 24
    h0 = monday["hours"][0]
    assert h0["hour"] == 0
    assert h0["avg_count"] == 49.71
    assert h0["sample_count"] == 75
    assert "2026-05-12" in (h0["last_calculated"] or "")
>>>>>>> 9fe72cd (Feat: historical traffic chart with csv data on place detail page)


def test_historical_traffic_returns_404_when_place_unmapped():
    from main_core import handler

<<<<<<< HEAD
    session = MagicMock()
    session.execute.return_value.mappings.return_value.first.return_value = None

    with patch("api.historical_traffic.SessionLocal", return_value=session):
        result = handler(
            build_apigw_v2_event(path="/api/places/NO_SENSOR/historical-traffic"),
            FakeLambdaContext(),
        )

    assert result["statusCode"] == 404


def test_historical_traffic_database_error_returns_json_response():
    from main_core import handler

    session = MagicMock()
    session.execute.side_effect = SQLAlchemyError("select failed")

    with patch("api.historical_traffic.SessionLocal", return_value=session):
        result = handler(
            build_apigw_v2_event(path="/api/places/ChIJ_TEST/historical-traffic"),
            FakeLambdaContext(),
        )

    assert result["statusCode"] == 500
    assert json.loads(result["body"]) == {"message": "Unable to load historical traffic data."}
=======
    path = "/api/places/ChIJ_UNKNOWN_PLACE_NOT_IN_MAP/historical-traffic"
    result = handler(build_apigw_v2_event(path=path), FakeLambdaContext())

    assert result["statusCode"] == 404
>>>>>>> 9fe72cd (Feat: historical traffic chart with csv data on place detail page)
