"""Route handler for the events endpoint."""

from __future__ import annotations

import csv
import json
import os
import random
import shutil
from collections.abc import Mapping
from datetime import datetime
from decimal import Decimal
from pathlib import Path
from typing import Any

from aws_lambda_powertools import Logger
from aws_lambda_powertools.event_handler import APIGatewayHttpResolver, Response
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError

from database import SessionLocal
from time_utils import naive_melbourne, now_melbourne
from models.events import (
    BookableVenue,
    CommunityEvent,
    EfVenue,
    EventSession as EventSessionModel,
    PlaceVenueMap,
    PublicEvent,
)
from models.locality import Locality
from models.place import Place
from schemas.events import (
    MAX_COMMUNITY_EVENT_PRICE,
    CreateCommunityEventRequest,
    EventItem,
    EventLocationOption,
    EventSession,
    EventVenue,
)

logger = Logger(child=True)

EVENTS_CSV_GLOB = "public_event_*.csv"
SESSIONS_CSV = "event_session_2026-04-27_to_2026-05-27.csv"
VENUES_CSV = "ef_venue.csv"
PLACE_VENUE_MAP_CSV = "place_venue_map.csv"
PLACES_CSV = "cleaned_third_place.csv"
COMMUNITY_EVENTS_CSV = "community_event.csv"
COMMUNITY_EVENTS_WRITABLE_DIR_ENV = "COMMUNITY_EVENTS_WRITABLE_DIR"
COMMUNITY_EVENT_HEADERS = [
    "event_id",
    "venue_id",
    "place_id",
    "category_name",
    "event_title",
    "event_desc",
    "datetime_summary",
    "session_start",
    "session_end",
    "is_free",
    "price",
    "restrictions",
    "image_url",
    "ingested_at",
    "is_cancelled",
    "creator_code",
]

def _parse_int(value: str | None) -> int | None:
    if value is None:
        return None
    raw = value.strip()
    if not raw:
        return None
    try:
        return int(raw)
    except ValueError:
        return None


def _parse_float(value: str | None) -> float | None:
    if value is None:
        return None
    raw = value.strip()
    if not raw:
        return None
    try:
        return float(raw)
    except ValueError:
        return None


def _parse_bool(value: str | None) -> bool | None:
    if value is None:
        return None
    raw = value.strip().lower()
    if raw in {"true", "1", "yes", "y"}:
        return True
    if raw in {"false", "0", "no", "n"}:
        return False
    return None


def _parse_datetime(value: str | None) -> datetime | None:
    if value is None:
        return None
    raw = value.strip()
    if not raw:
        return None
    try:
        return datetime.strptime(raw, "%Y-%m-%d %H:%M:%S")
    except ValueError:
        return None


def _parse_date(value: str | None) -> datetime | None:
    if value is None:
        return None
    raw = value.strip()
    if not raw:
        return None
    try:
        return datetime.strptime(raw, "%Y-%m-%d")
    except ValueError:
        return None


def _parse_time(value: str | None) -> datetime | None:
    if value is None:
        return None
    raw = value.strip()
    if not raw:
        return None
    try:
        return datetime.strptime(raw, "%H:%M")
    except ValueError:
        return None


def _format_summary(session_start: datetime, session_end: datetime) -> str:
    start_part = session_start.strftime("%a %d %b %Y, %I:%M %p")
    end_part = session_end.strftime("%I:%M %p")
    return f"{start_part} - {end_part}"


def _to_float(value: Any) -> float | None:
    if value is None:
        return None
    if isinstance(value, Decimal):
        return float(value)
    if isinstance(value, (int, float)):
        return float(value)
    if isinstance(value, str):
        return _parse_float(value)
    return None


def _to_bool(value: Any) -> bool | None:
    if value is None:
        return None
    if isinstance(value, bool):
        return value
    if isinstance(value, str):
        return _parse_bool(value)
    return bool(value)


def _to_datetime(value: Any) -> datetime | None:
    if value is None:
        return None
    if isinstance(value, datetime):
        return value
    if isinstance(value, str):
        return _parse_datetime(value)
    return None


def _format_db_summary(session_start: datetime | None, session_end: datetime | None) -> str | None:
    if session_start is None:
        return None
    if session_end is None:
        return session_start.strftime("%a %d %b %Y, %I:%M %p")
    return f"{session_start.strftime('%a %d %b %Y, %I:%M %p')} - {session_end.strftime('%I:%M %p')}"


def _log_route_start(route_name: str, app: APIGatewayHttpResolver) -> None:
    query_params = getattr(app.current_event, "query_string_parameters", None) or {}
    logger.info(
        f"{route_name}.start",
        extra={
            "route": route_name,
            "query_params": dict(query_params),
        },
    )


def _public_events_statement():
    return (
        select(
            PublicEvent.ef_event_id.label("event_id"),
            PublicEvent.venue_id,
            PublicEvent.category_name,
            PublicEvent.name,
            PublicEvent.url,
            PublicEvent.description,
            PublicEvent.datetime_summary,
            PublicEvent.is_free,
            PublicEvent.price_min,
            PublicEvent.price_max,
            PublicEvent.is_cancelled,
            PublicEvent.is_sold_out,
            PublicEvent.restrictions,
            PublicEvent.image_url,
            EfVenue.venue_name,
            EfVenue.venue_address,
            EfVenue.venue_lat,
            EfVenue.venue_lng,
            EfVenue.locality_id,
            PlaceVenueMap.place_id,
        )
        .select_from(PublicEvent)
        .outerjoin(EfVenue, EfVenue.venue_id == PublicEvent.venue_id)
        .outerjoin(PlaceVenueMap, PlaceVenueMap.venue_id == PublicEvent.venue_id)
        .order_by(PublicEvent.ef_event_id)
    )


def _public_event_sessions_statement():
    return (
        select(
            EventSessionModel.ef_event_id.label("event_id"),
            EventSessionModel.session_start,
            EventSessionModel.session_end,
        )
        .select_from(EventSessionModel)
        .order_by(EventSessionModel.ef_event_id, EventSessionModel.session_start)
    )


def _community_events_statement(event_status: str):
    """List community rows; omits events whose end time is already past in Melbourne."""
    melbourne_now_naive = naive_melbourne(now_melbourne())
    return (
        select(
            CommunityEvent.event_id,
            CommunityEvent.book_venue_id,
            CommunityEvent.place_id,
            CommunityEvent.locality_id,
            CommunityEvent.category_name,
            CommunityEvent.event_title,
            CommunityEvent.event_desc,
            CommunityEvent.datetime_summary,
            CommunityEvent.event_start_time,
            CommunityEvent.event_end_time,
            CommunityEvent.is_free,
            CommunityEvent.price,
            CommunityEvent.restrictions,
            CommunityEvent.max_attendees,
            CommunityEvent.event_status,
            CommunityEvent.created_at,
            CommunityEvent.is_cancelled,
            CommunityEvent.event_image_url,
            Place.place_name,
            Place.place_address,
            Place.place_lat.label("place_lat"),
            Place.place_lng.label("place_lng"),
            BookableVenue.venue_name.label("bookable_venue_name"),
            BookableVenue.lat.label("bookable_venue_lat"),
            BookableVenue.lng.label("bookable_venue_lng"),
            Locality.locality_name,
        )
        .select_from(CommunityEvent)
        .outerjoin(Place, Place.place_id == CommunityEvent.place_id)
        .outerjoin(BookableVenue, BookableVenue.book_venue_id == CommunityEvent.book_venue_id)
        .outerjoin(Locality, Locality.locality_id == CommunityEvent.locality_id)
        .where(CommunityEvent.event_status == event_status)
        .where(CommunityEvent.event_end_time > melbourne_now_naive)
        .order_by(CommunityEvent.event_start_time, CommunityEvent.event_id)
    )


def _place_location_options_statement():
    return (
        select(
            Place.place_id,
            Place.place_name,
            Place.place_address,
        )
        .select_from(Place)
        .where(Place.place_id.is_not(None))
        .where(Place.place_name.is_not(None))
        .order_by(Place.place_name)
    )


def _venue_location_options_statement():
    return (
        select(
            BookableVenue.book_venue_id.label("venue_id"),
            BookableVenue.venue_name,
            Locality.locality_name.label("venue_address"),
        )
        .select_from(BookableVenue)
        .outerjoin(Locality, Locality.locality_id == BookableVenue.locality_id)
        .where(BookableVenue.book_venue_id.is_not(None))
        .where(BookableVenue.venue_name.is_not(None))
        .where(BookableVenue.bookable.is_(True))
        .where(BookableVenue.event_allowed.is_(True))
        .order_by(BookableVenue.venue_name)
    )


def _execute_logged_statement(
    session,
    *,
    route_name: str,
    query_name: str,
    statement,
) -> list[Mapping[str, Any]]:
    compiled = statement.compile(
        bind=session.get_bind(),
        compile_kwargs={"literal_binds": False},
    )
    logger.info(
        f"{route_name}.query.execute",
        extra={
            "route": route_name,
            "query_name": query_name,
            "sql": str(compiled),
            "params": dict(compiled.params),
        },
    )
    rows = session.execute(statement).mappings().all()
    logger.info(
        f"{route_name}.query.success",
        extra={
            "route": route_name,
            "query_name": query_name,
            "row_count": len(rows),
        },
    )
    return rows


def _db_error_response(route_name: str, message: str) -> Response:
    logger.exception(f"{route_name}.error")
    return Response(
        status_code=500,
        content_type="application/json",
        body=json.dumps({"message": message}),
    )


def _json_error_response(
    route_name: str,
    *,
    status_code: int,
    message: str,
    errors: list[dict[str, Any]] | None = None,
    log_level: str = "warning",
    extra: dict[str, Any] | None = None,
) -> Response:
    payload: dict[str, Any] = {"message": message}
    if errors:
        payload["errors"] = errors
    log_extra = {"route": route_name, "status_code": status_code, "message": message}
    if extra:
        log_extra.update(extra)
    getattr(logger, log_level)(f"{route_name}.request.rejected", extra=log_extra)
    return Response(
        status_code=status_code,
        content_type="application/json",
        body=json.dumps(payload),
    )


_VALIDATION_FIELD_LABELS: dict[str, str] = {
    "title": "Event title",
    "location_name": "Location",
    "location_type": "Location",
    "place_id": "Location",
    "venue_id": "Location",
    "category_name": "Category",
    "description": "Description",
    "event_date": "Event date",
    "start_time": "Start time",
    "end_time": "End time",
    "price": "Price",
    "is_free": "Price",
    "restriction_text": "Age restriction",
    "all_ages": "Age restriction",
    "max_attendees": "Maximum attendees",
    "image_url": "Event image",
}


def _validation_field_key(loc: tuple[Any, ...]) -> str:
    if not loc:
        return ""
    parts = [str(part) for part in loc if str(part) not in {"body", "__root__"}]
    return parts[-1] if parts else str(loc[-1])


def _humanize_pydantic_error(field_key: str, item: dict[str, Any]) -> str:
    label = _VALIDATION_FIELD_LABELS.get(
        field_key,
        field_key.replace("_", " ").title() if field_key else "Field",
    )
    error_type = item.get("type", "")
    ctx = item.get("ctx") or {}

    if error_type == "missing":
        return f"{label} is required."
    if error_type == "string_too_long":
        max_len = ctx.get("max_length")
        if max_len is not None:
            return f"{label} must be {max_len} characters or fewer."
    if error_type == "string_too_short":
        min_len = ctx.get("min_length")
        if min_len is not None and int(min_len) > 1:
            return f"{label} must be at least {min_len} characters."
        return f"{label} is required."
    if error_type in {"greater_than_equal", "ge"}:
        ge = ctx.get("ge")
        if ge is not None:
            return f"{label} must be at least {ge}."
    if error_type in {"less_than_equal", "le"}:
        le = ctx.get("le")
        if le is not None:
            if field_key == "price":
                max_price = int(le) if float(le).is_integer() else le
                return (
                    f"Price must be at most ${max_price:,} "
                    f"(use 0 for a free event)."
                )
            return f"{label} must be at most {le}."

    msg = str(item.get("msg", "Invalid value.")).rstrip(".")
    return f"{label}: {msg}."


def _validation_errors(error: ValidationError) -> list[dict[str, Any]]:
    errors: list[dict[str, Any]] = []
    for item in error.errors():
        field_key = _validation_field_key(tuple(item.get("loc", ())))
        errors.append(
            {
                "field": field_key,
                "message": _humanize_pydantic_error(field_key, item),
                "type": item.get("type", "value_error"),
            }
        )
    return errors


def _validation_error_message(error: ValidationError) -> str:
    errors = _validation_errors(error)
    if not errors:
        return "Invalid request payload."
    if len(errors) == 1:
        return errors[0]["message"]
    extra = len(errors) - 1
    suffix = f" (+{extra} more issue{'s' if extra > 1 else ''})"
    return f"{errors[0]['message']}{suffix}"


def _build_session_payload(row: Mapping[str, Any]) -> dict | None:
    session_start = _to_datetime(row.get("session_start"))
    session_end = _to_datetime(row.get("session_end"))
    if session_start is None:
        return None
    try:
        return EventSession(
            session_start=session_start,
            session_end=session_end,
        ).model_dump(mode="json")
    except ValidationError:
        return None


def _build_venue_payload(row: Mapping[str, Any]) -> dict | None:
    venue_id = row.get("venue_id")
    if venue_id is None:
        return None
    try:
        return EventVenue(
            venue_id=int(venue_id),
            venue_name=row.get("venue_name"),
            venue_address=row.get("venue_address"),
            venue_lat=_to_float(row.get("venue_lat")),
            venue_lng=_to_float(row.get("venue_lng")),
            locality_id=int(row["locality_id"]) if row.get("locality_id") is not None else None,
        ).model_dump(mode="json")
    except (TypeError, ValueError, ValidationError):
        return None


def _raw_data_dir() -> Path:
    """Return the raw data directory for local dev or Lambda packaging."""
    current_file = Path(__file__).resolve()
    candidates = [
        current_file.parents[1] / "raw_data",
        current_file.parents[2] / "raw_data",
    ]
    for candidate in candidates:
        if candidate.exists():
            return candidate
    return candidates[0]


def _resolve_csv_path(filename: str) -> Path:
    """Resolve CSV files from backend/raw_data."""
    csv_path = _raw_data_dir() / filename
    if csv_path.exists():
        return csv_path
    raise FileNotFoundError(f"Could not locate {filename} in backend/raw_data: {csv_path}")


def _resolve_latest_csv_path(glob_pattern: str) -> Path:
    raw_data_dir = _raw_data_dir()
    matches = sorted(raw_data_dir.glob(glob_pattern))
    if matches:
        return matches[-1]
    raise FileNotFoundError(
        f"Could not locate CSV matching '{glob_pattern}' in backend/raw_data: {raw_data_dir}"
    )


def _resolve_readable_community_csv_path() -> Path:
    writable_path = _writable_community_csv_path()
    if writable_path.exists():
        return writable_path
    return _resolve_csv_path(COMMUNITY_EVENTS_CSV)


def _resolve_writable_community_csv_path() -> Path:
    writable_path = _writable_community_csv_path()
    source_path = _resolve_csv_path(COMMUNITY_EVENTS_CSV)
    writable_path.parent.mkdir(parents=True, exist_ok=True)
    if not writable_path.exists():
        shutil.copy2(source_path, writable_path)
    return writable_path


def _writable_community_csv_path() -> Path:
    writable_dir = os.getenv(COMMUNITY_EVENTS_WRITABLE_DIR_ENV, "/tmp/third-places")
    return Path(writable_dir) / COMMUNITY_EVENTS_CSV


def _read_csv_rows(path: Path) -> list[dict[str, str]]:
    with path.open("r", encoding="utf-8", newline="") as handle:
        return list(csv.DictReader(handle))


def _load_venue_lookup() -> tuple[dict[int, dict], dict[str, int], list[dict]]:
    rows = _read_csv_rows(_resolve_csv_path(VENUES_CSV))
    venues_by_id: dict[int, dict] = {}
    venue_id_by_name: dict[str, int] = {}
    for row in rows:
        venue_id = _parse_int(row.get("venue_id"))
        if venue_id is None:
            logger.warning("Skipping malformed venue row", extra={"row": _row_fragment(row)})
            continue
        venue_payload = EventVenue(
            venue_id=venue_id,
            venue_name=row.get("venue_name"),
            venue_address=row.get("venue_address"),
            venue_lat=_parse_float(row.get("venue_lat")),
            venue_lng=_parse_float(row.get("venue_lng")),
            locality_id=_parse_int(row.get("locality_id")),
        ).model_dump(mode="json")
        venues_by_id[venue_id] = venue_payload
        venue_name = (row.get("venue_name") or "").strip().lower()
        if venue_name:
            venue_id_by_name[venue_name] = venue_id
    return venues_by_id, venue_id_by_name, rows


def _load_place_lookup() -> tuple[dict[str, dict[str, str | None]], list[dict[str, str]]]:
    rows = _read_csv_rows(_resolve_csv_path(PLACES_CSV))
    places_by_id: dict[str, dict[str, str | None]] = {}
    for row in rows:
        place_id = (row.get("place_id") or "").strip()
        if not place_id:
            continue
        places_by_id[place_id] = {
            "name": (row.get("original_name") or "").strip() or None,
            "address": (row.get("formatted_address") or "").strip() or None,
        }
    return places_by_id, rows


def _row_fragment(row: dict[str, str], max_fields: int = 4) -> dict[str, str]:
    fragment: dict[str, str] = {}
    for key in (
        "event_id",
        "ef_event_id",
        "name",
        "venue_id",
        "venue_name",
        "session_start",
        "session_end",
    ):
        value = row.get(key)
        if value is None:
            continue
        trimmed = value.strip()
        if not trimmed:
            continue
        fragment[key] = trimmed
        if len(fragment) >= max_fields:
            break
    return fragment


def _ensure_community_csv(csv_path: Path) -> None:
    if csv_path.exists():
        return
    with csv_path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=COMMUNITY_EVENT_HEADERS)
        writer.writeheader()


def _collect_existing_event_ids(*rows_groups: list[dict[str, str]]) -> set[int]:
    ids: set[int] = set()
    for rows in rows_groups:
        for row in rows:
            event_id = _parse_int(row.get("event_id") or row.get("ef_event_id"))
            if event_id is not None:
                ids.add(event_id)
    return ids


def _generate_unique_event_id(existing_ids: set[int]) -> int:
    for _ in range(200):
        candidate = random.randint(1_000_000, 9_999_999)
        if candidate not in existing_ids:
            return candidate
    raise RuntimeError("Unable to generate unique 7-digit event ID")


def _map_community_row_to_event_item(
    row: dict[str, str],
    venues_by_id: dict[int, dict],
    places_by_id: dict[str, dict[str, str | None]],
) -> dict | None:
    event_id = _parse_int(row.get("event_id"))
    if event_id is None:
        return None

    title = (row.get("event_title") or "").strip()
    if not title:
        return None

    session_start_dt = _parse_datetime(row.get("session_start"))
    session_end_dt = _parse_datetime(row.get("session_end"))
    if session_start_dt is None:
        return None

    price = _parse_float(row.get("price"))
    is_free = _parse_bool(row.get("is_free"))
    restrictions = (row.get("restrictions") or "").strip() or None
    is_all_ages = restrictions == "All ages"

    raw_place_id = (row.get("place_id") or "").strip()
    venue_id = _parse_int(row.get("venue_id"))
    mapped_place = places_by_id.get(raw_place_id) if raw_place_id else None
    mapped_venue = venues_by_id.get(venue_id) if venue_id is not None else None
    location_label = (
        (mapped_place or {}).get("name")
        or (mapped_venue or {}).get("venue_name")
        or (row.get("location_name") or "").strip()
        or None
    )
    location_address = (
        (mapped_place or {}).get("address")
        or (mapped_venue or {}).get("venue_address")
        or None
    )
    venue_payload = None
    if mapped_venue:
        venue_payload = mapped_venue
    elif location_label:
        venue_payload = EventVenue(venue_id=0, venue_name=location_label, venue_address=location_address).model_dump(
            mode="json"
        )

    try:
        return EventItem(
            event_id=event_id,
            source="community",
            place_id=raw_place_id or None,
            category_name=(row.get("category_name") or "").strip() or None,
            name=title,
            event_title=title,
            event_location=location_label,
            description=(row.get("event_desc") or "").strip() or None,
            datetime_summary=(row.get("datetime_summary") or "").strip() or None,
            is_free=is_free,
            price=price,
            is_all_ages=is_all_ages,
            restrictions=restrictions if restrictions != "All ages" else None,
            image_url=(row.get("image_url") or "").strip() or None,
            venue=venue_payload,
            sessions=[
                EventSession(
                    session_start=session_start_dt,
                    session_end=session_end_dt,
                )
            ],
        ).model_dump(mode="json")
    except ValidationError:
        return None


def register(app: APIGatewayHttpResolver) -> None:
    """Attach the events route to the Powertools resolver."""

    @app.get("/api/public-events")
    def list_public_events() -> list[dict] | Response:
        route_name = "events.public.list"
        _log_route_start(route_name, app)
        logger.info(f"{route_name}.db.session.start", extra={"route": route_name})

        session = SessionLocal()
        try:
            event_rows = _execute_logged_statement(
                session,
                route_name=route_name,
                query_name="public_events",
                statement=_public_events_statement(),
            )
            session_rows = _execute_logged_statement(
                session,
                route_name=route_name,
                query_name="public_event_sessions",
                statement=_public_event_sessions_statement(),
            )
        except SQLAlchemyError:
            return _db_error_response(route_name, "Unable to load events data.")
        finally:
            session.close()
            logger.info(f"{route_name}.db.session.end", extra={"route": route_name})

        sessions_by_event_id: dict[int, list[dict]] = {}
        for row in session_rows:
            event_id = row.get("event_id")
            session_payload = _build_session_payload(row)
            if event_id is None or session_payload is None:
                logger.warning(
                    f"{route_name}.row.skip",
                    extra={"route": route_name, "reason": "invalid_session_row"},
                )
                continue
            sessions_by_event_id.setdefault(int(event_id), []).append(session_payload)

        payload: list[dict] = []
        seen_event_ids: set[int] = set()
        for row in event_rows:
            raw_event_id = row.get("event_id")
            if raw_event_id is None:
                logger.warning(
                    f"{route_name}.row.skip",
                    extra={"route": route_name, "reason": "missing_event_id"},
                )
                continue

            event_id = int(raw_event_id)
            if event_id in seen_event_ids:
                continue
            seen_event_ids.add(event_id)

            name = (row.get("name") or "").strip()
            if not name:
                logger.warning(
                    f"{route_name}.row.skip",
                    extra={"route": route_name, "event_id": event_id, "reason": "missing_name"},
                )
                continue

            restrictions = row.get("restrictions")
            venue_payload = _build_venue_payload(row)
            try:
                payload.append(
                    EventItem(
                        event_id=event_id,
                        source="public",
                        place_id=row.get("place_id"),
                        category_name=(row.get("category_name") or "").strip() or None,
                        name=name,
                        event_title=name,
                        event_location=(row.get("venue_name") or "").strip() or None,
                        url=row.get("url"),
                        description=row.get("description"),
                        datetime_summary=row.get("datetime_summary"),
                        is_free=_to_bool(row.get("is_free")),
                        price=None,
                        is_all_ages=(restrictions or "").strip().lower() == "all ages",
                        price_min=_to_float(row.get("price_min")),
                        price_max=_to_float(row.get("price_max")),
                        is_cancelled=_to_bool(row.get("is_cancelled")),
                        is_sold_out=_to_bool(row.get("is_sold_out")),
                        restrictions=restrictions,
                        image_url=row.get("image_url"),
                        venue=venue_payload,
                        sessions=sessions_by_event_id.get(event_id, []),
                    ).model_dump(mode="json")
                )
            except (TypeError, ValueError, ValidationError):
                logger.warning(
                    f"{route_name}.row.skip",
                    extra={"route": route_name, "event_id": event_id, "reason": "schema_validation_failed"},
                )
                continue

        logger.info(
            f"{route_name}.response.ready",
            extra={"route": route_name, "result_count": len(payload)},
        )
        return payload

    @app.get("/api/community-events")
    def list_community_events() -> list[dict] | Response:
        route_name = "events.community.list"
        _log_route_start(route_name, app)
        logger.info(f"{route_name}.db.session.start", extra={"route": route_name})

        session = SessionLocal()
        try:
            community_rows = _execute_logged_statement(
                session,
                route_name=route_name,
                query_name="community_events",
                statement=_community_events_statement("active"),
            )
        except SQLAlchemyError:
            return _db_error_response(route_name, "Unable to load community events.")
        finally:
            session.close()
            logger.info(f"{route_name}.db.session.end", extra={"route": route_name})

        payload: list[dict] = []
        for row in community_rows:
            event_id = row.get("event_id")
            title = (row.get("event_title") or "").strip()
            session_start = _to_datetime(row.get("event_start_time"))
            session_end = _to_datetime(row.get("event_end_time"))
            if event_id is None or not title or session_start is None:
                logger.warning(
                    f"{route_name}.row.skip",
                    extra={"route": route_name, "event_id": event_id, "reason": "missing_required_field"},
                )
                continue

            place_name = (row.get("place_name") or "").strip() or None
            bookable_name = (row.get("bookable_venue_name") or "").strip() or None
            location_label = place_name or bookable_name or row.get("locality_name")
            venue_payload = None
            if row.get("book_venue_id") is not None or bookable_name:
                try:
                    venue_payload = EventVenue(
                        venue_id=int(row.get("book_venue_id") or 0),
                        venue_name=bookable_name or location_label,
                        venue_address=None,
                        venue_lat=_to_float(row.get("bookable_venue_lat")),
                        venue_lng=_to_float(row.get("bookable_venue_lng")),
                        locality_id=int(row["locality_id"]) if row.get("locality_id") is not None else None,
                    ).model_dump(mode="json")
                except (TypeError, ValueError, ValidationError):
                    venue_payload = None

            try:
                payload.append(
                    EventItem(
                        event_id=int(event_id),
                        source="community",
                        place_id=(row.get("place_id") or "").strip() or None,
                        category_name=(row.get("category_name") or "").strip() or None,
                        name=title,
                        event_title=title,
                        event_location=location_label,
                        description=(row.get("event_desc") or "").strip() or None,
                        datetime_summary=(
                            (row.get("datetime_summary") or "").strip()
                            or _format_db_summary(session_start, session_end)
                        ),
                        is_free=_to_bool(row.get("is_free")),
                        price=_to_float(row.get("price")),
                        is_all_ages=None,
                        is_cancelled=_to_bool(row.get("is_cancelled")),
                        max_attendees=(
                            int(row["max_attendees"]) if row.get("max_attendees") is not None else None
                        ),
                        restrictions=(row.get("restrictions") or "").strip() or None,
                        image_url=(row.get("event_image_url") or "").strip() or None,
                        venue=venue_payload,
                        sessions=[
                            EventSession(
                                session_start=session_start,
                                session_end=session_end,
                            )
                        ],
                    ).model_dump(mode="json")
                )
            except (TypeError, ValueError, ValidationError):
                logger.warning(
                    f"{route_name}.row.skip",
                    extra={"route": route_name, "event_id": event_id, "reason": "schema_validation_failed"},
                )
                continue

        logger.info(
            f"{route_name}.response.ready",
            extra={"route": route_name, "result_count": len(payload)},
        )
        return payload

    @app.get("/api/event-location-options")
    def list_event_location_options() -> list[dict] | Response:
        route_name = "events.locations.list"
        _log_route_start(route_name, app)
        logger.info(f"{route_name}.db.session.start", extra={"route": route_name})

        session = SessionLocal()
        try:
            place_rows = _execute_logged_statement(
                session,
                route_name=route_name,
                query_name="place_location_options",
                statement=_place_location_options_statement(),
            )
            venue_rows = _execute_logged_statement(
                session,
                route_name=route_name,
                query_name="venue_location_options",
                statement=_venue_location_options_statement(),
            )
        except SQLAlchemyError:
            return _db_error_response(route_name, "Unable to load event locations.")
        finally:
            session.close()
            logger.info(f"{route_name}.db.session.end", extra={"route": route_name})

        options: list[dict] = []
        for row in place_rows:
            place_id = (row.get("place_id") or "").strip()
            place_name = (row.get("place_name") or "").strip()
            if not place_id or not place_name:
                logger.warning(
                    f"{route_name}.row.skip",
                    extra={"route": route_name, "source": "place", "reason": "missing_required_field"},
                )
                continue
            try:
                options.append(
                    EventLocationOption(
                        id=f"place:{place_id}",
                        label=place_name,
                        location_type="place",
                        place_id=place_id,
                        address=(row.get("place_address") or "").strip() or None,
                    ).model_dump(mode="json")
                )
            except ValidationError:
                logger.warning(
                    f"{route_name}.row.skip",
                    extra={"route": route_name, "source": "place", "reason": "schema_validation_failed"},
                )

        for row in venue_rows:
            venue_id = row.get("venue_id")
            if venue_id is None:
                logger.warning(
                    f"{route_name}.row.skip",
                    extra={"route": route_name, "source": "venue", "reason": "missing_venue_id"},
                )
                continue
            venue_name = (row.get("venue_name") or "").strip()
            if not venue_name:
                logger.warning(
                    f"{route_name}.row.skip",
                    extra={"route": route_name, "source": "venue", "reason": "missing_venue_name"},
                )
                continue
            try:
                options.append(
                    EventLocationOption(
                        id=f"venue:{int(venue_id)}",
                        label=venue_name,
                        location_type="venue",
                        venue_id=int(venue_id),
                        address=(row.get("venue_address") or "").strip() or None,
                    ).model_dump(mode="json")
                )
            except (TypeError, ValueError, ValidationError):
                logger.warning(
                    f"{route_name}.row.skip",
                    extra={"route": route_name, "source": "venue", "reason": "schema_validation_failed"},
                )

        options.sort(key=lambda option: ((option.get("label") or "").lower(), option.get("location_type") or ""))
        logger.info(
            f"{route_name}.response.ready",
            extra={"route": route_name, "result_count": len(options)},
        )
        return options

    @app.post("/api/community-events")
    def create_community_event() -> dict | Response:
        route_name = "events.community.create"
        _log_route_start(route_name, app)
        try:
            request = CreateCommunityEventRequest.model_validate(app.current_event.json_body or {})
        except ValidationError as error:
            return _json_error_response(
                route_name,
                status_code=400,
                message=_validation_error_message(error),
                errors=_validation_errors(error),
            )

        location_type = request.location_type.strip().lower()
        if not location_type:
            location_type = "place" if request.place_id else "venue" if request.venue_id is not None else ""
        if location_type not in {"place", "venue"}:
            return _json_error_response(
                route_name,
                status_code=400,
                message="location_type must be either 'place' or 'venue'.",
            )
        if location_type == "place" and not (request.place_id or "").strip():
            return _json_error_response(
                route_name,
                status_code=400,
                message="place_id is required for place locations.",
            )
        if location_type == "venue" and request.venue_id is None:
            return _json_error_response(
                route_name,
                status_code=400,
                message="venue_id is required for venue locations.",
            )

        if request.is_free and request.price is not None:
            return _json_error_response(
                route_name,
                status_code=400,
                message="Price must be empty when event is free.",
            )
        if not request.is_free and (request.price is None or request.price <= 0):
            return _json_error_response(
                route_name,
                status_code=400,
                message="Price must be provided for paid events.",
            )
        if (
            not request.is_free
            and request.price is not None
            and request.price > MAX_COMMUNITY_EVENT_PRICE
        ):
            max_label = f"${int(MAX_COMMUNITY_EVENT_PRICE):,}"
            return _json_error_response(
                route_name,
                status_code=400,
                message=f"Price must be at most {max_label} (use 0 for a free event).",
            )

        normalized_description = request.description.strip()
        if not normalized_description:
            return _json_error_response(
                route_name,
                status_code=400,
                message="Event description is required.",
            )
        normalized_restriction = (request.restriction_text or "").strip()
        if request.all_ages and normalized_restriction:
            return _json_error_response(
                route_name,
                status_code=400,
                message="Restriction text must be empty for all-ages events.",
            )
        if not request.all_ages and not normalized_restriction:
            return _json_error_response(
                route_name,
                status_code=400,
                message="Restriction text is required when not all ages.",
            )

        event_date = _parse_date(request.event_date)
        start_time = _parse_time(request.start_time)
        end_time = _parse_time(request.end_time)
        if event_date is None or start_time is None or end_time is None:
            return _json_error_response(
                route_name,
                status_code=400,
                message="Invalid event date or time format. Use YYYY-MM-DD for event_date and HH:MM for times.",
            )

        session_start_dt = datetime.combine(event_date.date(), start_time.time())
        session_end_dt = datetime.combine(event_date.date(), end_time.time())
        if session_end_dt <= session_start_dt:
            return _json_error_response(
                route_name,
                status_code=400,
                message="End time must be after start time.",
            )

        logger.info(f"{route_name}.db.session.start", extra={"route": route_name})
        session = SessionLocal()
        try:
            place = None
            bookable_venue = None
            locality_id = request.locality_id
            location_label = request.location_name.strip() or None

            if location_type == "place":
                place = session.get(Place, request.place_id)
                if place is None:
                    return _json_error_response(
                        route_name,
                        status_code=404,
                        message="Selected place was not found.",
                        extra={"place_id": request.place_id},
                    )
                locality_id = place.locality_id
                location_label = location_label or place.place_name
            else:
                bookable_venue = session.get(BookableVenue, request.venue_id)
                if bookable_venue is None:
                    return _json_error_response(
                        route_name,
                        status_code=404,
                        message="Selected venue was not found.",
                        extra={"venue_id": request.venue_id},
                    )
                if not bookable_venue.bookable or not bookable_venue.event_allowed:
                    return _json_error_response(
                        route_name,
                        status_code=400,
                        message="Selected venue is not available for community events.",
                        extra={"venue_id": request.venue_id},
                    )
                locality_id = bookable_venue.locality_id
                location_label = location_label or bookable_venue.venue_name

            if locality_id is None:
                return _json_error_response(
                    route_name,
                    status_code=400,
                    message="Unable to determine locality for the selected location.",
                )

            locality = session.get(Locality, locality_id)
            if locality is None:
                return _json_error_response(
                    route_name,
                    status_code=404,
                    message="Selected locality was not found.",
                    extra={"locality_id": locality_id},
                )

            community_event = CommunityEvent(
                place_id=place.place_id if place is not None else None,
                book_venue_id=bookable_venue.book_venue_id if bookable_venue is not None else None,
                locality_id=locality_id,
                category_name=request.category_name.strip(),
                event_title=request.title.strip(),
                event_desc=normalized_description,
                datetime_summary=_format_summary(session_start_dt, session_end_dt),
                event_start_time=session_start_dt,
                event_end_time=session_end_dt,
                is_free=request.is_free,
                price=None if request.is_free else request.price,
                restrictions="All ages" if request.all_ages else normalized_restriction,
                max_attendees=request.max_attendees,
                event_status="active",
                is_cancelled=False,
                event_image_url=request.image_url,
            )
            session.add(community_event)
            session.commit()
            session.refresh(community_event)
            logger.info(
                f"{route_name}.db.insert.success",
                extra={"route": route_name, "event_id": community_event.event_id},
            )
        except SQLAlchemyError:
            session.rollback()
            return _db_error_response(route_name, "Unable to save community event.")
        finally:
            session.close()
            logger.info(f"{route_name}.db.session.end", extra={"route": route_name})

        venue_payload = None
        if bookable_venue is not None:
            venue_payload = EventVenue(
                venue_id=bookable_venue.book_venue_id,
                venue_name=bookable_venue.venue_name,
                venue_address=None,
                venue_lat=_to_float(bookable_venue.lat),
                venue_lng=_to_float(bookable_venue.lng),
                locality_id=bookable_venue.locality_id,
            ).model_dump(mode="json")

        try:
            return EventItem(
                event_id=community_event.event_id,
                source="community",
                place_id=community_event.place_id,
                category_name=community_event.category_name,
                name=community_event.event_title,
                event_title=community_event.event_title,
                event_location=location_label or locality.locality_name,
                description=community_event.event_desc,
                datetime_summary=community_event.datetime_summary,
                is_free=community_event.is_free,
                price=_to_float(community_event.price),
                is_all_ages=community_event.restrictions == "All ages",
                is_cancelled=community_event.is_cancelled,
                max_attendees=community_event.max_attendees,
                restrictions=None if community_event.restrictions == "All ages" else community_event.restrictions,
                image_url=community_event.event_image_url,
                venue=venue_payload,
                sessions=[
                    EventSession(
                        session_start=community_event.event_start_time,
                        session_end=community_event.event_end_time,
                    )
                ],
            ).model_dump(mode="json")
        except ValidationError:
            logger.exception(
                f"{route_name}.response.validation_failed",
                extra={"route": route_name, "event_id": community_event.event_id},
            )
            return _json_error_response(
                route_name,
                status_code=500,
                message="Community event created but could not be mapped.",
                log_level="error",
            )
