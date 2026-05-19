"""Scheduled importer for Eventfinda public events."""

from __future__ import annotations

import base64
import html
import json
import random
import re
import socket
import time
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation
from typing import Any, Iterable

from aws_lambda_powertools import Logger, Tracer
from aws_lambda_powertools.utilities.typing import LambdaContext
from sqlalchemy import bindparam, text
from sqlalchemy.engine import Connection

from config import DATABASE_SCHEMA, get_eventfinda_config
from database import engine
from time_utils import MELBOURNE_TZ, melbourne_iso, naive_melbourne


BASE_URL = "https://api.eventfinda.com.au/v2/events.json"
CATEGORIES_URL = "https://api.eventfinda.com.au/v2/categories.json"
LOCATION_ID = 20
ROOT_CATEGORY_ID = 246
TRANSFORM_ID = 35
ROWS_PER_PAGE = 20
CATEGORY_ROWS_PER_PAGE = 20
RATE_LIMIT_SECONDS = 1.0
REQUEST_TIMEOUT_SECONDS = 30
MAX_REQUEST_ATTEMPTS = 3
RETRY_BASE_DELAY_SECONDS = 1.0
RETRY_MAX_DELAY_SECONDS = 8.0
RETRY_JITTER_SECONDS = 0.25
RETRYABLE_HTTP_STATUS_CODES = {429, 500, 502, 503, 504}
DAYS_AHEAD = 30
VENUE_MATCH_METRES = 50
VIRTUAL_TERMS = ("virtual", "online", "virtual location", "online virtual")
DATETIME_FORMATS = (
    "%Y-%m-%d %H:%M:%S",
    "%Y-%m-%dT%H:%M:%S",
    "%d-%m-%Y %H.%M",
    "%d-%m-%Y %H:%M",
    "%d-%m-%Y",
    "%Y-%m-%d",
)

logger = Logger()
tracer = Tracer()


@dataclass(frozen=True)
class VenueRecord:
    source_key: tuple[str, str]
    venue_name: str
    venue_address: str | None
    venue_lat: Decimal
    venue_lng: Decimal


@dataclass(frozen=True)
class PublicEventRecord:
    ef_event_id: int
    venue_source_key: tuple[str, str]
    category_name: str | None
    sub_category_name: str | None
    name: str
    url: str | None
    description: str | None
    datetime_summary: str | None
    is_free: bool
    price_min: Decimal | None
    price_max: Decimal | None
    is_cancelled: bool
    is_sold_out: bool
    restrictions: str | None
    image_url: str | None
    ingested_at: datetime


@dataclass(frozen=True)
class SessionRecord:
    ef_event_id: int
    session_start: datetime
    session_end: datetime | None


@dataclass(frozen=True)
class EventRecords:
    venues: list[VenueRecord] = field(default_factory=list)
    events: list[PublicEventRecord] = field(default_factory=list)
    sessions: list[SessionRecord] = field(default_factory=list)


@dataclass(frozen=True)
class EventfindaCategory:
    id: int
    name: str
    parent_id: int | None


def build_eventfinda_headers(username: str, password: str) -> dict[str, str]:
    token = base64.b64encode(f"{username}:{password}".encode("utf-8")).decode("ascii")
    return {
        "Accept": "application/json",
        "Accept-Encoding": "identity",
        "Authorization": f"Basic {token}",
        "User-Agent": "ThirdPlacePublicEvents/1.0",
    }


def _date_window(now: datetime | None = None, *, days_ahead: int = DAYS_AHEAD) -> tuple[str, str]:
    current = now or datetime.now(MELBOURNE_TZ)
    if current.tzinfo is None:
        current = current.replace(tzinfo=MELBOURNE_TZ)
    melbourne_now = current.astimezone(MELBOURNE_TZ)
    end = melbourne_now + timedelta(days=days_ahead)
    return melbourne_now.strftime("%Y-%m-%d"), end.strftime("%Y-%m-%d")


def fetch_eventfinda_events(
    *,
    username: str,
    password: str,
    date_start: str,
    date_end: str,
    rows_per_page: int = ROWS_PER_PAGE,
    rate_limit_seconds: float = RATE_LIMIT_SECONDS,
    base_url: str = BASE_URL,
) -> list[dict[str, Any]]:
    """Fetch all Eventfinda events for the configured Melbourne window."""
    headers = build_eventfinda_headers(username, password)
    all_events: list[dict[str, Any]] = []
    offset = 0
    total: int | None = None

    while True:
        query = urllib.parse.urlencode(
            {
                "rows": rows_per_page,
                "offset": offset,
                "location": LOCATION_ID,
                "start_date": date_start,
                "end_date": date_end,
                "order": "date",
            }
        )
        request = urllib.request.Request(f"{base_url}?{query}", headers=headers)
        payload = _load_eventfinda_page(request)

        events = payload.get("events") or []
        if total is None:
            total = int((payload.get("@attributes") or {}).get("count") or 0)

        if not events:
            break

        all_events.extend(events)
        offset += len(events)
        if total is not None and offset >= total:
            break
        if len(events) < rows_per_page:
            break
        time.sleep(rate_limit_seconds)

    return all_events


def fetch_eventfinda_categories(
    *,
    username: str,
    password: str,
    rows_per_page: int = CATEGORY_ROWS_PER_PAGE,
    rate_limit_seconds: float = RATE_LIMIT_SECONDS,
    base_url: str = CATEGORIES_URL,
) -> dict[int, EventfindaCategory]:
    """Fetch Eventfinda category metadata used to resolve broad event categories."""
    headers = build_eventfinda_headers(username, password)
    categories: dict[int, EventfindaCategory] = {}
    offset = 0
    total: int | None = None

    while True:
        query = urllib.parse.urlencode({"rows": rows_per_page, "offset": offset})
        request = urllib.request.Request(f"{base_url}?{query}", headers=headers)
        payload = _load_eventfinda_page(request)

        rows = payload.get("categories") or []
        if total is None:
            total = int((payload.get("@attributes") or {}).get("count") or 0)

        if not rows:
            break

        for row in rows:
            category_id = _parse_int(row.get("id"))
            name = _clean_text(row.get("name"))
            if category_id is None or not name:
                continue
            categories[category_id] = EventfindaCategory(
                id=category_id,
                name=name,
                parent_id=_parse_int(row.get("parent_id")),
            )

        offset += len(rows)
        if total is not None and offset >= total:
            break
        if len(rows) < rows_per_page:
            break
        time.sleep(rate_limit_seconds)

    return categories


def _load_eventfinda_page(request: urllib.request.Request, *, timeout: int = REQUEST_TIMEOUT_SECONDS) -> dict[str, Any]:
    last_error: Exception | None = None
    for attempt in range(1, MAX_REQUEST_ATTEMPTS + 1):
        try:
            with urllib.request.urlopen(request, timeout=timeout) as response:
                return json.loads(response.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:
            if exc.code not in RETRYABLE_HTTP_STATUS_CODES:
                raise
            last_error = exc
        except (TimeoutError, socket.timeout, urllib.error.URLError) as exc:
            last_error = exc
        if attempt == MAX_REQUEST_ATTEMPTS:
            break
        delay = _retry_delay_seconds(attempt)
        logger.warning(
            "public_events.fetch.retry",
            extra={"attempt": attempt, "max_attempts": MAX_REQUEST_ATTEMPTS, "delay_seconds": delay},
        )
        time.sleep(delay)
    if last_error is not None:
        raise last_error
    raise RuntimeError("Unable to fetch Eventfinda page.")


def _retry_delay_seconds(attempt: int) -> float:
    backoff = min(RETRY_BASE_DELAY_SECONDS * (2 ** (attempt - 1)), RETRY_MAX_DELAY_SECONDS)
    return backoff + random.uniform(0, RETRY_JITTER_SECONDS)


def _clean_text(value: Any) -> str | None:
    if value is None:
        return None
    text_value = html.unescape(str(value))
    text_value = re.sub(r"<[^>]+>", " ", text_value)
    text_value = text_value.replace("\xa0", " ").replace("\ufffd", " ")
    text_value = text_value.replace("\u2013", "-").replace("\u2014", "-")
    text_value = text_value.replace("\u2018", "'").replace("\u2019", "'")
    text_value = text_value.replace("\u201c", '"').replace("\u201d", '"')
    text_value = re.sub(r"\s+", " ", text_value).strip()
    return text_value or None


def _parse_decimal(value: Any) -> Decimal | None:
    if value is None or value == "":
        return None
    try:
        return Decimal(str(value))
    except (InvalidOperation, ValueError):
        return None


def _parse_int(value: Any) -> int | None:
    if value is None or value == "":
        return None
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def _extract_category_list(value: Any) -> list[dict[str, Any]]:
    if isinstance(value, dict):
        categories = value.get("categories")
        if isinstance(categories, list):
            return [item for item in categories if isinstance(item, dict)]
        return []
    if isinstance(value, list):
        return [item for item in value if isinstance(item, dict)]
    return []


def _resolve_broad_category_name(
    category: dict[str, Any],
    category_lookup: dict[int, EventfindaCategory] | None,
) -> str | None:
    parent = category.get("parent")
    if isinstance(parent, dict):
        parent_name = _clean_text(parent.get("name"))
        if parent_name and _parse_int(parent.get("id")) != ROOT_CATEGORY_ID:
            return parent_name

    parents = _extract_category_list(category.get("parents"))
    for candidate in reversed(parents):
        candidate_id = _parse_int(candidate.get("id"))
        candidate_name = _clean_text(candidate.get("name"))
        if candidate_name and candidate_id != ROOT_CATEGORY_ID:
            return candidate_name

    category_id = _parse_int(category.get("id"))
    if category_id is not None and category_lookup:
        resolved = _top_level_category(category_id, category_lookup)
        if resolved is not None:
            return resolved.name

    return _clean_text(category.get("name"))


def _top_level_category(
    category_id: int,
    category_lookup: dict[int, EventfindaCategory],
) -> EventfindaCategory | None:
    current = category_lookup.get(category_id)
    seen: set[int] = set()
    while current is not None and current.id not in seen:
        seen.add(current.id)
        parent_id = current.parent_id
        if parent_id is None:
            return current
        if parent_id == ROOT_CATEGORY_ID:
            return current
        parent = category_lookup.get(parent_id)
        if parent is None:
            return current
        current = parent
    return None


def _parse_datetime(value: Any) -> datetime | None:
    if value is None or value == "":
        return None
    raw = str(value).strip()
    for fmt in DATETIME_FORMATS:
        try:
            return datetime.strptime(raw, fmt)
        except ValueError:
            continue
    try:
        parsed = datetime.fromisoformat(raw.replace("Z", "+00:00"))
    except ValueError:
        return None
    return parsed.replace(tzinfo=None)


def _is_virtual(event: dict[str, Any]) -> bool:
    location = event.get("location") or {}
    fields = [
        location.get("name") or "",
        event.get("address") or "",
        event.get("location_summary") or "",
        event.get("url") or "",
    ]
    combined = " ".join(str(field).lower() for field in fields)
    return any(term in combined for term in VIRTUAL_TERMS)


def _image_url(event: dict[str, Any]) -> str | None:
    images = ((event.get("images") or {}).get("images")) or []
    if not images:
        return None
    primary = next((image for image in images if image.get("is_primary")), images[0])
    transforms = ((primary.get("transforms") or {}).get("transforms")) or []
    if not transforms:
        return None
    target = next((item for item in transforms if item.get("id") == TRANSFORM_ID), None)
    if target is None:
        target = max(transforms, key=lambda item: int(item.get("width") or 0))
    return target.get("url")


def _price_range(event: dict[str, Any]) -> tuple[Decimal | None, Decimal | None]:
    price_min = _parse_decimal(event.get("price_min"))
    price_max = _parse_decimal(event.get("price_max"))
    if price_min is not None or price_max is not None:
        return price_min, price_max

    ticket_types = ((event.get("ticket_types") or {}).get("ticket_types")) or []
    prices = [
        price
        for price in (_parse_decimal(ticket.get("price")) for ticket in ticket_types)
        if price is not None
    ]
    if not prices:
        return None, None
    return min(prices), max(prices)


def _venue_key(name: str | None, address: str | None) -> tuple[str, str]:
    return ((name or "").strip().lower(), (address or "").strip().lower())


def _dedupe_venues_by_coordinate(
    venues_by_key: dict[tuple[str, str], VenueRecord],
    event_venue_keys: dict[int, tuple[str, str]],
) -> tuple[dict[tuple[str, str], VenueRecord], dict[int, tuple[str, str]]]:
    grouped: dict[tuple[str, str], list[VenueRecord]] = {}
    for venue in venues_by_key.values():
        key = (str(venue.venue_lat.quantize(Decimal("0.0001"))), str(venue.venue_lng.quantize(Decimal("0.0001"))))
        grouped.setdefault(key, []).append(venue)

    canonical_by_key: dict[tuple[str, str], tuple[str, str]] = {}
    canonical_venues: dict[tuple[str, str], VenueRecord] = {}
    for group in grouped.values():
        winner = sorted(group, key=lambda venue: len(venue.venue_name))[0]
        canonical_venues[winner.source_key] = winner
        for venue in group:
            canonical_by_key[venue.source_key] = winner.source_key

    remapped_event_keys = {
        event_id: canonical_by_key.get(source_key, source_key)
        for event_id, source_key in event_venue_keys.items()
    }
    return canonical_venues, remapped_event_keys


def extract_records(
    raw_events: Iterable[dict[str, Any]],
    *,
    ingested_at: datetime,
    category_lookup: dict[int, EventfindaCategory] | None = None,
) -> EventRecords:
    venues_by_key: dict[tuple[str, str], VenueRecord] = {}
    event_rows: list[PublicEventRecord] = []
    session_rows: list[SessionRecord] = []
    event_venue_keys: dict[int, tuple[str, str]] = {}

    for event in raw_events:
        if _is_virtual(event):
            continue

        event_id = _parse_int(event.get("id"))
        location = event.get("location") or {}
        point = event.get("point") or {}
        venue_name = _clean_text(location.get("name"))
        venue_address = _clean_text(event.get("address"))
        lat = _parse_decimal(point.get("lat"))
        lng = _parse_decimal(point.get("lng"))
        event_name = _clean_text(event.get("name"))
        if event_id is None or not event_name or not venue_name or lat is None or lng is None:
            continue

        source_key = _venue_key(venue_name, venue_address)
        venues_by_key.setdefault(
            source_key,
            VenueRecord(
                source_key=source_key,
                venue_name=venue_name,
                venue_address=venue_address,
                venue_lat=lat,
                venue_lng=lng,
            ),
        )
        event_venue_keys[event_id] = source_key

        category = event.get("category") or {}
        price_min, price_max = _price_range(event)
        event_rows.append(
            PublicEventRecord(
                ef_event_id=event_id,
                venue_source_key=source_key,
                category_name=_resolve_broad_category_name(category, category_lookup),
                sub_category_name=_clean_text(category.get("name")),
                name=event_name,
                url=event.get("url"),
                description=_clean_text(event.get("description")),
                datetime_summary=_clean_text(event.get("datetime_summary")),
                is_free=bool(event.get("is_free")),
                price_min=price_min,
                price_max=price_max,
                is_cancelled=bool(event.get("is_cancelled")),
                is_sold_out=bool(event.get("is_sold_out")),
                restrictions=_clean_text(event.get("restrictions")),
                image_url=_image_url(event),
                ingested_at=naive_melbourne(ingested_at),
            )
        )

        sessions = ((event.get("sessions") or {}).get("sessions")) or []
        for session in sessions:
            session_start = _parse_datetime(session.get("datetime_start"))
            if session_start is None:
                continue
            session_rows.append(
                SessionRecord(
                    ef_event_id=event_id,
                    session_start=session_start,
                    session_end=_parse_datetime(session.get("datetime_end")),
                )
            )

    canonical_venues, remapped_event_keys = _dedupe_venues_by_coordinate(venues_by_key, event_venue_keys)
    remapped_events = [
        PublicEventRecord(
            **{
                **event.__dict__,
                "venue_source_key": remapped_event_keys.get(event.ef_event_id, event.venue_source_key),
            }
        )
        for event in event_rows
    ]
    unique_events = {event.ef_event_id: event for event in remapped_events}
    return EventRecords(
        venues=list(canonical_venues.values()),
        events=list(unique_events.values()),
        sessions=session_rows,
    )


def _upsert_venue(connection: Connection, venue: VenueRecord) -> int:
    statement = text(
        f"""
        INSERT INTO {DATABASE_SCHEMA}.ef_venue
            (venue_name, venue_address, venue_lat, venue_lng, locality_id)
        VALUES
            (:venue_name, :venue_address, :venue_lat, :venue_lng,
             (
                SELECT locality_id
                FROM {DATABASE_SCHEMA}.locality
                WHERE boundary IS NOT NULL
                  AND ST_Contains(
                      boundary,
                      ST_SetSRID(ST_MakePoint(:venue_lng, :venue_lat), 4326)
                  )
                ORDER BY locality_id
                LIMIT 1
             ))
        ON CONFLICT (venue_name, venue_address) DO UPDATE SET
            venue_lat = EXCLUDED.venue_lat,
            venue_lng = EXCLUDED.venue_lng,
            locality_id = EXCLUDED.locality_id
        RETURNING venue_id;
        """
    )
    result = connection.execute(
        statement,
        {
            "venue_name": venue.venue_name,
            "venue_address": venue.venue_address,
            "venue_lat": venue.venue_lat,
            "venue_lng": venue.venue_lng,
        },
    )
    return int(result.scalar_one())


def _upsert_public_events(
    connection: Connection,
    records: list[PublicEventRecord],
    venue_ids_by_key: dict[tuple[str, str], int],
) -> None:
    if not records:
        return
    rows = [
        {
            "ef_event_id": event.ef_event_id,
            "venue_id": venue_ids_by_key[event.venue_source_key],
            "category_name": event.category_name,
            "sub_category_name": event.sub_category_name,
            "name": event.name,
            "url": event.url,
            "description": event.description,
            "datetime_summary": event.datetime_summary,
            "is_free": event.is_free,
            "price_min": event.price_min,
            "price_max": event.price_max,
            "is_cancelled": event.is_cancelled,
            "is_sold_out": event.is_sold_out,
            "restrictions": event.restrictions,
            "image_url": event.image_url,
            "ingested_at": event.ingested_at,
        }
        for event in records
    ]
    statement = text(
        f"""
        INSERT INTO {DATABASE_SCHEMA}.public_event
            (ef_event_id, venue_id, category_name, sub_category_name, name, url,
             description, datetime_summary, is_free, price_min, price_max,
             is_cancelled, is_sold_out, restrictions, image_url, ingested_at)
        VALUES
            (:ef_event_id, :venue_id, :category_name, :sub_category_name, :name, :url,
             :description, :datetime_summary, :is_free, :price_min, :price_max,
             :is_cancelled, :is_sold_out, :restrictions, :image_url, :ingested_at)
        ON CONFLICT (ef_event_id) DO UPDATE SET
            venue_id = EXCLUDED.venue_id,
            category_name = EXCLUDED.category_name,
            sub_category_name = EXCLUDED.sub_category_name,
            name = EXCLUDED.name,
            url = EXCLUDED.url,
            description = EXCLUDED.description,
            datetime_summary = EXCLUDED.datetime_summary,
            is_free = EXCLUDED.is_free,
            price_min = EXCLUDED.price_min,
            price_max = EXCLUDED.price_max,
            is_cancelled = EXCLUDED.is_cancelled,
            is_sold_out = EXCLUDED.is_sold_out,
            restrictions = EXCLUDED.restrictions,
            image_url = EXCLUDED.image_url,
            ingested_at = EXCLUDED.ingested_at;
        """
    )
    connection.execute(statement, rows)


def _replace_sessions(connection: Connection, sessions: list[SessionRecord], event_ids: list[int]) -> None:
    if not event_ids:
        return
    delete_statement = (
        text(
            f"""
            DELETE FROM {DATABASE_SCHEMA}.event_session
            WHERE ef_event_id IN :event_ids;
            """
        )
        .bindparams(bindparam("event_ids", expanding=True))
    )
    connection.execute(delete_statement, {"event_ids": event_ids})
    if not sessions:
        return
    insert_statement = text(
        f"""
        INSERT INTO {DATABASE_SCHEMA}.event_session
            (ef_event_id, session_start, session_end)
        VALUES
            (:ef_event_id, :session_start, :session_end);
        """
    )
    connection.execute(insert_statement, [session.__dict__ for session in sessions])


def _refresh_place_venue_map(connection: Connection, venue_ids: list[int]) -> None:
    if not venue_ids:
        return
    statement = (
        text(
            f"""
            INSERT INTO {DATABASE_SCHEMA}.place_venue_map
                (place_id, venue_id, distance_m, match_method)
            SELECT place_id, venue_id, ROUND(distance_m::numeric, 1), 'coordinate'
            FROM (
                SELECT
                    p.place_id,
                    v.venue_id,
                    ST_Distance(
                        ST_SetSRID(ST_MakePoint(p.place_lng::double precision, p.place_lat::double precision), 4326)::geography,
                        ST_SetSRID(ST_MakePoint(v.venue_lng::double precision, v.venue_lat::double precision), 4326)::geography
                    ) AS distance_m,
                    COUNT(*) OVER (PARTITION BY v.venue_id) AS match_count
                FROM {DATABASE_SCHEMA}.ef_venue v
                JOIN {DATABASE_SCHEMA}.place p
                  ON p.place_lat IS NOT NULL
                 AND p.place_lng IS NOT NULL
                 AND ST_DWithin(
                    ST_SetSRID(ST_MakePoint(p.place_lng::double precision, p.place_lat::double precision), 4326)::geography,
                    ST_SetSRID(ST_MakePoint(v.venue_lng::double precision, v.venue_lat::double precision), 4326)::geography,
                    :match_metres
                 )
                WHERE v.venue_id IN :venue_ids
                  AND v.venue_lat IS NOT NULL
                  AND v.venue_lng IS NOT NULL
            ) matches
            WHERE match_count = 1
            ON CONFLICT (place_id, venue_id) DO UPDATE SET
                distance_m = EXCLUDED.distance_m,
                match_method = EXCLUDED.match_method;
            """
        )
        .bindparams(bindparam("venue_ids", expanding=True))
    )
    connection.execute(statement, {"venue_ids": venue_ids, "match_metres": VENUE_MATCH_METRES})


def replace_event_rows(connection: Connection, records: EventRecords) -> dict[str, int]:
    """Upsert Eventfinda venue, event, session, and place bridge rows."""
    venue_ids_by_key: dict[tuple[str, str], int] = {}
    for venue in records.venues:
        venue_ids_by_key[venue.source_key] = _upsert_venue(connection, venue)

    _upsert_public_events(connection, records.events, venue_ids_by_key)
    event_ids = [event.ef_event_id for event in records.events]
    _replace_sessions(connection, records.sessions, event_ids)
    _refresh_place_venue_map(connection, list(venue_ids_by_key.values()))
    return {
        "venues": len(records.venues),
        "events": len(records.events),
        "sessions": len(records.sessions),
    }


def run_update(*, now: datetime | None = None) -> dict[str, Any]:
    fetched_at = now or datetime.now(timezone.utc)
    if fetched_at.tzinfo is None:
        fetched_at = fetched_at.replace(tzinfo=timezone.utc)
    date_start, date_end = _date_window(fetched_at)
    config = get_eventfinda_config()
    raw_events = fetch_eventfinda_events(
        username=config["username"],
        password=config["password"],
        date_start=date_start,
        date_end=date_end,
    )
    if not raw_events:
        logger.warning("public_events.fetch.empty")
        return {
            "status": "skipped",
            "reason": "no_source_events",
            "fetched_at": melbourne_iso(fetched_at),
            "source_events": 0,
        }

    category_lookup = fetch_eventfinda_categories(
        username=config["username"],
        password=config["password"],
    )
    records = extract_records(raw_events, ingested_at=fetched_at, category_lookup=category_lookup)
    if not records.events:
        logger.warning("public_events.transform.empty")
        return {
            "status": "skipped",
            "reason": "no_valid_events",
            "fetched_at": melbourne_iso(fetched_at),
            "source_events": len(raw_events),
        }

    with engine.begin() as connection:
        counts = replace_event_rows(connection, records)

    return {
        "status": "updated",
        "fetched_at": melbourne_iso(fetched_at),
        "date_start": date_start,
        "date_end": date_end,
        "source_events": len(raw_events),
        **counts,
    }


@logger.inject_lambda_context(log_event=True)
@tracer.capture_lambda_handler
def handler(event: dict, context: LambdaContext) -> dict:
    """AWS Lambda entry point for scheduled public event imports."""
    result = run_update()
    logger.info("public_events.update.result", extra=result)
    return {"statusCode": 200, "body": json.dumps(result)}
