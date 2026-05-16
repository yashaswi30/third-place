from __future__ import annotations

import json
from datetime import datetime
from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

from conftest import FakeLambdaContext, build_apigw_v2_event


def test_core_lambda_registers_pedestrian_live_endpoint():
    from main_core import handler

    row = SimpleNamespace(
        sensor_id=101,
        sensor_description="Melbourne Central-Elizabeth St (East)",
        sensor_name="Melbourne Central",
        latitude=Decimal("-37.8101"),
        longitude=Decimal("144.9629"),
        total_count=34,
        crowd_level="Calm",
        colour="Green",
        vs_typical="Quieter",
        window_start=datetime(2026, 5, 15, 0, 15),
        window_end=datetime(2026, 5, 15, 0, 30),
        fetched_at=datetime(2026, 5, 15, 0, 30),
    )
    session = MagicMock()
    session.execute.return_value.mappings.return_value.all.return_value = [row]

    with patch("api.pedestrian_live.SessionLocal", return_value=session):
        result = handler(build_apigw_v2_event(path="/api/pedestrian-live"), FakeLambdaContext())

    assert result["statusCode"] == 200
    assert json.loads(result["body"]) == [
        {
            "sensor_id": 101,
            "sensor_description": "Melbourne Central-Elizabeth St (East)",
            "sensor_name": "Melbourne Central",
            "latitude": -37.8101,
            "longitude": 144.9629,
            "total_count": 34,
            "crowd_level": "Calm",
            "colour": "Green",
            "vs_typical": "Quieter",
            "window_start": "2026-05-15T00:15:00+10:00",
            "window_end": "2026-05-15T00:30:00+10:00",
            "fetched_at": "2026-05-15T00:30:00+10:00",
        }
    ]


def test_pedestrian_live_defaults_missing_live_row_to_stale():
    from main_core import handler

    row = SimpleNamespace(
        sensor_id=102,
        sensor_description="Lonsdale St (South)",
        sensor_name="Lonsdale Street",
        latitude=Decimal("-37.8120"),
        longitude=Decimal("144.9650"),
        total_count=0,
        crowd_level="Stale",
        colour="Grey",
        vs_typical="Unknown",
        window_start=None,
        window_end=None,
        fetched_at=None,
    )
    session = MagicMock()
    session.execute.return_value.mappings.return_value.all.return_value = [row]

    with patch("api.pedestrian_live.SessionLocal", return_value=session):
        result = handler(build_apigw_v2_event(path="/api/pedestrian-live"), FakeLambdaContext())

    body = json.loads(result["body"])
    assert result["statusCode"] == 200
    assert body[0]["total_count"] == 0
    assert body[0]["crowd_level"] == "Stale"
    assert body[0]["colour"] == "Grey"
    assert body[0]["vs_typical"] == "Unknown"
    assert body[0]["window_start"] is None
    assert body[0]["window_end"] is None
    assert body[0]["fetched_at"] is None


def test_pedestrian_live_accepts_location_filter_parameters():
    from main_core import handler

    session = MagicMock()
    session.execute.return_value.mappings.return_value.all.return_value = []

    with patch("api.pedestrian_live.SessionLocal", return_value=session):
        result = handler(
            build_apigw_v2_event(
                path="/api/pedestrian-live",
                query_params={"lat": "-37.8136", "lng": "144.9631", "radius": "1000"},
            ),
            FakeLambdaContext(),
        )

    assert result["statusCode"] == 200
    _, params = session.execute.call_args.args
    assert params == {"lat": -37.8136, "lng": 144.9631, "radius": 1000}


def test_pedestrian_live_rejects_partial_location_filter():
    from main_core import handler

    result = handler(
        build_apigw_v2_event(path="/api/pedestrian-live", query_params={"lat": "-37.8136"}),
        FakeLambdaContext(),
    )

    assert result["statusCode"] == 400


def test_pedestrian_live_gets_single_sensor_by_id():
    from main_core import handler

    row = SimpleNamespace(
        sensor_id=101,
        sensor_description="Melbourne Central-Elizabeth St (East)",
        sensor_name="Melbourne Central",
        latitude=Decimal("-37.8101"),
        longitude=Decimal("144.9629"),
        total_count=34,
        crowd_level="Calm",
        colour="Green",
        vs_typical="Quieter",
        window_start=datetime(2026, 5, 15, 0, 15),
        window_end=datetime(2026, 5, 15, 0, 30),
        fetched_at=datetime(2026, 5, 15, 0, 30),
    )
    session = MagicMock()
    session.execute.return_value.mappings.return_value.first.return_value = row

    with patch("api.pedestrian_live.SessionLocal", return_value=session):
        result = handler(build_apigw_v2_event(path="/api/pedestrian-live/101"), FakeLambdaContext())

    assert result["statusCode"] == 200
    assert json.loads(result["body"]) == {
        "sensor_id": 101,
        "sensor_description": "Melbourne Central-Elizabeth St (East)",
        "sensor_name": "Melbourne Central",
        "latitude": -37.8101,
        "longitude": 144.9629,
        "total_count": 34,
        "crowd_level": "Calm",
        "colour": "Green",
        "vs_typical": "Quieter",
        "window_start": "2026-05-15T00:15:00+10:00",
        "window_end": "2026-05-15T00:30:00+10:00",
        "fetched_at": "2026-05-15T00:30:00+10:00",
    }
    _, params = session.execute.call_args.args
    assert params == {"sensor_id": 101}


def test_pedestrian_live_single_sensor_defaults_missing_live_row_to_stale():
    from main_core import handler

    row = SimpleNamespace(
        sensor_id=102,
        sensor_description="Lonsdale St (South)",
        sensor_name="Lonsdale Street",
        latitude=Decimal("-37.8120"),
        longitude=Decimal("144.9650"),
        total_count=0,
        crowd_level="Stale",
        colour="Grey",
        vs_typical="Unknown",
        window_start=None,
        window_end=None,
        fetched_at=None,
    )
    session = MagicMock()
    session.execute.return_value.mappings.return_value.first.return_value = row

    with patch("api.pedestrian_live.SessionLocal", return_value=session):
        result = handler(build_apigw_v2_event(path="/api/pedestrian-live/102"), FakeLambdaContext())

    assert result["statusCode"] == 200
    body = json.loads(result["body"])
    assert body["sensor_id"] == 102
    assert body["total_count"] == 0
    assert body["crowd_level"] == "Stale"
    assert body["colour"] == "Grey"
    assert body["vs_typical"] == "Unknown"
    assert body["window_start"] is None
    assert body["window_end"] is None
    assert body["fetched_at"] is None


def test_pedestrian_live_single_sensor_rejects_invalid_sensor_id():
    from main_core import handler

    result = handler(build_apigw_v2_event(path="/api/pedestrian-live/not-a-number"), FakeLambdaContext())

    assert result["statusCode"] == 400
    assert json.loads(result["body"]) == {"message": "sensor_id must be a valid integer"}


def test_pedestrian_live_single_sensor_returns_404_when_sensor_missing():
    from main_core import handler

    session = MagicMock()
    session.execute.return_value.mappings.return_value.first.return_value = None

    with patch("api.pedestrian_live.SessionLocal", return_value=session):
        result = handler(build_apigw_v2_event(path="/api/pedestrian-live/999"), FakeLambdaContext())

    assert result["statusCode"] == 404


def test_backend_stack_exposes_pedestrian_live_route():
    import aws_cdk as cdk
    import aws_cdk.assertions as assertions

    from backend.backend_stack import BackendStack

    app = cdk.App(context={"stage": "test"})
    stack = BackendStack(app, "PedestrianLiveRouteStack")
    template = assertions.Template.from_stack(stack)

    template.has_resource_properties(
        "AWS::ApiGatewayV2::Route",
        {"RouteKey": "GET /api/pedestrian-live"},
    )
    template.has_resource_properties(
        "AWS::ApiGatewayV2::Route",
        {"RouteKey": "GET /api/pedestrian-live/{sensor_id}"},
    )
