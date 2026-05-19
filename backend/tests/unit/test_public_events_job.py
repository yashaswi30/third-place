from __future__ import annotations

import base64
import json
from datetime import datetime, timezone
from decimal import Decimal
from unittest.mock import MagicMock, Mock

from jobs import public_events


def _sample_event(**overrides):
    event = {
        "id": 400001,
        "name": "<b>Melbourne Test Show</b>",
        "url": "https://example.com/event",
        "description": "A <strong>great</strong> event &amp; meetup",
        "datetime_summary": "Fri 1 May, 7:00 PM",
        "is_free": True,
        "is_cancelled": False,
        "is_sold_out": False,
        "restrictions": "All Ages",
        "price_min": None,
        "price_max": None,
        "ticket_types": {"ticket_types": [{"price": "12.50"}, {"price": "25"}]},
        "category": {"name": "Theatre", "parent": {"name": "Performing Arts"}},
        "location": {"name": "Test Hall"},
        "address": "1 Test Street, Melbourne VIC",
        "point": {"lat": "-37.8136", "lng": "144.9631"},
        "images": {
            "images": [
                {
                    "is_primary": True,
                    "transforms": {
                        "transforms": [
                            {"id": 7, "width": 300, "url": "https://example.com/small.jpg"},
                            {"id": 35, "width": 1200, "url": "https://example.com/full.jpg"},
                        ]
                    },
                }
            ]
        },
        "sessions": {
            "sessions": [
                {
                    "datetime_start": "2026-05-01 19:00:00",
                    "datetime_end": "2026-05-01 21:00:00",
                }
            ]
        },
    }
    event.update(overrides)
    return event


def test_build_basic_auth_header_encodes_eventfinda_credentials():
    headers = public_events.build_eventfinda_headers("thirdplace", "secret")

    expected = base64.b64encode(b"thirdplace:secret").decode("ascii")
    assert headers == {
        "Accept": "application/json",
        "Accept-Encoding": "identity",
        "Authorization": f"Basic {expected}",
        "User-Agent": "ThirdPlacePublicEvents/1.0",
    }


def test_extract_records_normalises_eventfinda_payload():
    records = public_events.extract_records([_sample_event()], ingested_at=datetime(2026, 5, 15, 1, 2, 3, tzinfo=timezone.utc))

    assert records.venues == [
        public_events.VenueRecord(
            source_key=("test hall", "1 test street, melbourne vic"),
            venue_name="Test Hall",
            venue_address="1 Test Street, Melbourne VIC",
            venue_lat=Decimal("-37.8136"),
            venue_lng=Decimal("144.9631"),
        )
    ]
    assert records.events[0].ef_event_id == 400001
    assert records.events[0].category_name == "Performing Arts"
    assert records.events[0].sub_category_name == "Theatre"
    assert records.events[0].description == "A great event & meetup"
    assert records.events[0].price_min == Decimal("12.50")
    assert records.events[0].price_max == Decimal("25")
    assert records.events[0].image_url == "https://example.com/full.jpg"
    assert records.events[0].ingested_at == datetime(2026, 5, 15, 11, 2, 3)
    assert records.sessions == [
        public_events.SessionRecord(
            ef_event_id=400001,
            session_start=datetime(2026, 5, 1, 19, 0),
            session_end=datetime(2026, 5, 1, 21, 0),
        )
    ]


def test_extract_records_uses_eventfinda_parent_id_for_broad_category():
    category_lookup = {
        1: public_events.EventfindaCategory(id=1, name="Performing Arts", parent_id=246),
        48: public_events.EventfindaCategory(id=48, name="Comedy", parent_id=1),
        246: public_events.EventfindaCategory(id=246, name="All Events", parent_id=None),
    }

    records = public_events.extract_records(
        [_sample_event(category={"id": 48, "name": "Comedy", "parent_id": 1})],
        ingested_at=datetime(2026, 5, 15, tzinfo=timezone.utc),
        category_lookup=category_lookup,
    )

    assert records.events[0].category_name == "Performing Arts"
    assert records.events[0].sub_category_name == "Comedy"


def test_extract_records_uses_parents_array_for_broad_category():
    records = public_events.extract_records(
        [
            _sample_event(
                category={
                    "id": 147,
                    "name": "Jazz",
                    "parent_id": 6,
                    "parents": {
                        "categories": [
                            {"id": 246, "name": "All Events"},
                            {"id": 6, "name": "Concerts & Gig Guide"},
                        ]
                    },
                }
            )
        ],
        ingested_at=datetime(2026, 5, 15, tzinfo=timezone.utc),
    )

    assert records.events[0].category_name == "Concerts & Gig Guide"
    assert records.events[0].sub_category_name == "Jazz"


def test_extract_records_skips_virtual_and_coordinate_less_events():
    records = public_events.extract_records(
        [
            _sample_event(id=1, location={"name": "Online"}),
            _sample_event(id=2, point={}),
            _sample_event(id=3),
        ],
        ingested_at=datetime(2026, 5, 15),
    )

    assert [event.ef_event_id for event in records.events] == [3]


def test_fetch_events_uses_pagination_and_rate_limit(monkeypatch):
    opened_urls = []
    slept = []
    payloads = [
        {"@attributes": {"count": 3}, "events": [{"id": 1}, {"id": 2}]},
        {"@attributes": {"count": 3}, "events": [{"id": 3}]},
    ]

    class FakeResponse:
        def __init__(self, payload):
            self.payload = payload
        def __enter__(self):
            return self
        def __exit__(self, exc_type, exc, tb):
            return None
        def read(self):
            return json.dumps(self.payload).encode("utf-8")

    def fake_urlopen(request, timeout):
        opened_urls.append(request.full_url)
        return FakeResponse(payloads.pop(0))

    monkeypatch.setattr(public_events.urllib.request, "urlopen", fake_urlopen)
    monkeypatch.setattr(public_events.time, "sleep", lambda seconds: slept.append(seconds))

    events = public_events.fetch_eventfinda_events(
        username="user",
        password="pass",
        date_start="2026-05-15",
        date_end="2026-06-14",
        rows_per_page=2,
        rate_limit_seconds=0.25,
    )

    assert [event["id"] for event in events] == [1, 2, 3]
    assert "offset=0" in opened_urls[0]
    assert "offset=2" in opened_urls[1]
    assert "location=20" in opened_urls[0]
    assert "location_id=20" not in opened_urls[0]
    assert slept == [0.25]


def test_fetch_events_retries_transient_timeouts(monkeypatch):
    attempts = []
    slept = []
    payload = {"@attributes": {"count": 1}, "events": [{"id": 400001}]}

    class FakeResponse:
        def __enter__(self):
            return self
        def __exit__(self, exc_type, exc, tb):
            return None
        def read(self):
            return json.dumps(payload).encode("utf-8")

    def flaky_urlopen(request, timeout):
        attempts.append(timeout)
        if len(attempts) == 1:
            raise TimeoutError("read timed out")
        return FakeResponse()

    monkeypatch.setattr(public_events.urllib.request, "urlopen", flaky_urlopen)
    monkeypatch.setattr(public_events.random, "uniform", lambda start, end: 0.1)
    monkeypatch.setattr(public_events.time, "sleep", lambda seconds: slept.append(seconds))

    events = public_events.fetch_eventfinda_events(
        username="user",
        password="pass",
        date_start="2026-05-15",
        date_end="2026-06-14",
        rows_per_page=1,
        rate_limit_seconds=0.25,
    )

    assert events == [{"id": 400001}]
    assert attempts == [public_events.REQUEST_TIMEOUT_SECONDS, public_events.REQUEST_TIMEOUT_SECONDS]
    assert slept == [public_events.RETRY_BASE_DELAY_SECONDS + 0.1]


def test_fetch_eventfinda_categories_uses_pagination(monkeypatch):
    opened_urls = []
    slept = []
    payloads = [
        {
            "@attributes": {"count": 3},
            "categories": [
                {"id": 246, "name": "All Events", "parent_id": None},
                {"id": 6, "name": "Concerts & Gig Guide", "parent_id": 246},
            ],
        },
        {
            "@attributes": {"count": 3},
            "categories": [
                {"id": 147, "name": "Jazz", "parent_id": 6},
            ],
        },
    ]

    class FakeResponse:
        def __init__(self, payload):
            self.payload = payload
        def __enter__(self):
            return self
        def __exit__(self, exc_type, exc, tb):
            return None
        def read(self):
            return json.dumps(self.payload).encode("utf-8")

    def fake_urlopen(request, timeout):
        opened_urls.append(request.full_url)
        return FakeResponse(payloads.pop(0))

    monkeypatch.setattr(public_events.urllib.request, "urlopen", fake_urlopen)
    monkeypatch.setattr(public_events.time, "sleep", lambda seconds: slept.append(seconds))

    categories = public_events.fetch_eventfinda_categories(
        username="user",
        password="pass",
        rows_per_page=2,
        rate_limit_seconds=0.25,
    )

    assert categories[147] == public_events.EventfindaCategory(
        id=147,
        name="Jazz",
        parent_id=6,
    )
    assert "offset=0" in opened_urls[0]
    assert "offset=2" in opened_urls[1]
    assert slept == [0.25]


def test_replace_event_rows_writes_tables_in_foreign_key_order():
    connection = Mock()
    records = public_events.EventRecords(
        venues=[
            public_events.VenueRecord(
                source_key=("test hall", "1 test street"),
                venue_name="Test Hall",
                venue_address="1 Test Street",
                venue_lat=Decimal("-37.8"),
                venue_lng=Decimal("144.9"),
            )
        ],
        events=[
            public_events.PublicEventRecord(
                ef_event_id=400001,
                venue_source_key=("test hall", "1 test street"),
                category_name="Performing Arts",
                sub_category_name="Theatre",
                name="Test Show",
                url="https://example.com/event",
                description="Desc",
                datetime_summary="Fri 1 May",
                is_free=True,
                price_min=None,
                price_max=None,
                is_cancelled=False,
                is_sold_out=False,
                restrictions="All Ages",
                image_url=None,
                ingested_at=datetime(2026, 5, 15),
            )
        ],
        sessions=[public_events.SessionRecord(400001, datetime(2026, 5, 1, 19, 0), None)],
    )
    connection.execute.side_effect = [Mock(scalar_one=lambda: 10), Mock(), Mock(), Mock(), Mock()]

    result = public_events.replace_event_rows(connection, records)

    statements = [str(call.args[0]) for call in connection.execute.call_args_list]
    assert "INSERT INTO third_places.ef_venue" in statements[0]
    assert "RETURNING venue_id" in statements[0]
    assert "INSERT INTO third_places.public_event" in statements[1]
    assert "DELETE FROM third_places.event_session" in statements[2]
    assert "INSERT INTO third_places.event_session" in statements[3]
    assert "INSERT INTO third_places.place_venue_map" in statements[4]
    assert result == {"venues": 1, "events": 1, "sessions": 1}


def test_run_update_skips_database_write_when_eventfinda_returns_no_events(monkeypatch):
    begin = Mock()
    monkeypatch.setattr(public_events, "get_eventfinda_config", lambda: {"username": "u", "password": "p"})
    monkeypatch.setattr(public_events, "fetch_eventfinda_events", lambda **kwargs: [])
    monkeypatch.setattr(public_events.engine, "begin", begin)

    result = public_events.run_update(now=datetime(2026, 5, 15, tzinfo=timezone.utc))

    assert result["status"] == "skipped"
    assert result["reason"] == "no_source_events"
    assert result["fetched_at"] == "2026-05-15T10:00:00+10:00"
    begin.assert_not_called()


def test_run_update_resolves_broad_categories_before_database_write(monkeypatch):
    written_records = []
    begin = MagicMock()

    monkeypatch.setattr(public_events, "get_eventfinda_config", lambda: {"username": "u", "password": "p"})
    monkeypatch.setattr(public_events, "fetch_eventfinda_events", lambda **kwargs: [
        _sample_event(category={"id": 147, "name": "Jazz", "parent_id": 6})
    ])
    monkeypatch.setattr(public_events, "fetch_eventfinda_categories", lambda **kwargs: {
        6: public_events.EventfindaCategory(id=6, name="Concerts & Gig Guide", parent_id=246),
        147: public_events.EventfindaCategory(id=147, name="Jazz", parent_id=6),
        246: public_events.EventfindaCategory(id=246, name="All Events", parent_id=None),
    })
    monkeypatch.setattr(
        public_events,
        "replace_event_rows",
        lambda connection, records: written_records.append(records) or {"venues": 1, "events": 1, "sessions": 1},
    )
    monkeypatch.setattr(public_events.engine, "begin", begin)

    result = public_events.run_update(now=datetime(2026, 5, 15, tzinfo=timezone.utc))

    assert result["status"] == "updated"
    assert written_records[0].events[0].category_name == "Concerts & Gig Guide"
    assert written_records[0].events[0].sub_category_name == "Jazz"
