"""Tests for events endpoint CSV ingestion and category mapping."""

from __future__ import annotations

import json

from conftest import FakeLambdaContext, build_apigw_v2_event


def test_core_lambda_registers_public_events_endpoint():
    from main_core import handler

    event = build_apigw_v2_event(path="/api/public-events")
    result = handler(event, FakeLambdaContext())

    assert result["statusCode"] == 200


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


def test_events_csv_resolver_supports_lambda_packaged_raw_data(tmp_path, monkeypatch):
    from api import events

    packaged_raw_data = tmp_path / "raw_data"
    packaged_raw_data.mkdir()
    csv_file = packaged_raw_data / "sample.csv"
    csv_file.write_text("id,name\n1,Test\n", encoding="utf-8")
    lambda_api_dir = tmp_path / "api"
    lambda_api_dir.mkdir()
    lambda_events_file = lambda_api_dir / "events.py"
    lambda_events_file.write_text("# lambda layout\n", encoding="utf-8")

    monkeypatch.setattr(events, "__file__", str(lambda_events_file))

    assert events._resolve_csv_path("sample.csv") == csv_file


def test_community_event_writes_use_writable_lambda_copy(tmp_path, monkeypatch):
    from api import events

    packaged_raw_data = tmp_path / "raw_data"
    packaged_raw_data.mkdir()
    packaged_csv = packaged_raw_data / events.COMMUNITY_EVENTS_CSV
    packaged_csv.write_text("event_id,event_title\n1,Seed\n", encoding="utf-8")
    lambda_api_dir = tmp_path / "api"
    lambda_api_dir.mkdir()
    lambda_events_file = lambda_api_dir / "events.py"
    lambda_events_file.write_text("# lambda layout\n", encoding="utf-8")
    writable_dir = tmp_path / "writable"

    monkeypatch.setattr(events, "__file__", str(lambda_events_file))
    monkeypatch.setenv("COMMUNITY_EVENTS_WRITABLE_DIR", str(writable_dir))

    writable_csv = events._resolve_writable_community_csv_path()

    assert writable_csv == writable_dir / events.COMMUNITY_EVENTS_CSV
    assert writable_csv.read_text(encoding="utf-8") == packaged_csv.read_text(encoding="utf-8")
