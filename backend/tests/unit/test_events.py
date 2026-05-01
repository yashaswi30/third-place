"""Tests for events endpoint CSV ingestion and category mapping."""

from __future__ import annotations

import json

from conftest import FakeLambdaContext, build_apigw_v2_event


def test_public_events_endpoint_uses_category_name_from_public_event_csv():
    from main import handler

    event = build_apigw_v2_event(path="/api/public-events")
    result = handler(event, FakeLambdaContext())

    assert result["statusCode"] == 200

    body = json.loads(result["body"])
    assert isinstance(body, list)
    assert len(body) > 0

    target = next((item for item in body if item["event_id"] == 399474), None)
    assert target is not None
    assert target["category_name"] == "Performing Arts"
