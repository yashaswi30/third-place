"""Route handler for the events endpoint."""

from __future__ import annotations

import csv
import json
import os
import random
import shutil
from datetime import datetime
from pathlib import Path

from aws_lambda_powertools import Logger
from aws_lambda_powertools.event_handler import APIGatewayHttpResolver, Response
from pydantic import ValidationError

from schemas.events import (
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
    start_part = session_start.strftime("%a %-d %b %Y, %-I:%M %p")
    end_part = session_end.strftime("%-I:%M %p")
    return f"{start_part} - {end_part}"


def _word_count(value: str) -> int:
    return len([part for part in value.strip().split() if part])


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
        try:
            events_rows = _read_csv_rows(_resolve_latest_csv_path(EVENTS_CSV_GLOB))
            sessions_rows = _read_csv_rows(_resolve_csv_path(SESSIONS_CSV))
            place_map_rows = _read_csv_rows(_resolve_csv_path(PLACE_VENUE_MAP_CSV))
            venues_by_id, venue_id_by_name, _ = _load_venue_lookup()
        except (FileNotFoundError, OSError, UnicodeDecodeError, csv.Error):
            logger.exception("Failed to load events data from CSV files")
            return Response(
                status_code=500,
                content_type="application/json",
                body=json.dumps({"message": "Unable to load events data."}),
            )

        place_id_by_venue_id: dict[int, str] = {}
        for row in place_map_rows:
            venue_id = _parse_int(row.get("venue_id"))
            place_id = (row.get("place_id") or "").strip()
            if venue_id is None or not place_id:
                continue
            place_id_by_venue_id[venue_id] = place_id

        sessions_by_event_id: dict[int, list[dict]] = {}
        for row in sessions_rows:
            raw_event_id = (row.get("event_id") or "").strip()
            event_id = _parse_int(row.get("event_id"))
            if event_id is None:
                logger.warning(
                    "Skipping malformed session row: invalid event_id",
                    extra={"event_id": raw_event_id or None, "row": _row_fragment(row)},
                )
                continue

            session_start_dt = _parse_datetime(row.get("session_start"))
            session_end_dt = _parse_datetime(row.get("session_end"))
            raw_session_start = (row.get("session_start") or "").strip()
            raw_session_end = (row.get("session_end") or "").strip()
            if session_start_dt is None:
                logger.warning(
                    "Skipping malformed session row: missing or invalid session_start",
                    extra={"event_id": event_id, "row": _row_fragment(row)},
                )
                continue

            if raw_session_end and session_end_dt is None:
                logger.warning(
                    "Skipping malformed session row: invalid session_end",
                    extra={"event_id": event_id, "row": _row_fragment(row)},
                )
                continue

            try:
                session = EventSession(
                    session_start=session_start_dt,
                    session_end=session_end_dt,
                ).model_dump(mode="json")
            except ValidationError:
                logger.warning(
                    "Skipping malformed session row: schema validation failed",
                    extra={"event_id": event_id, "row": _row_fragment(row)},
                )
                continue
            sessions_by_event_id.setdefault(event_id, []).append(session)

        for event_id in sessions_by_event_id:
            sessions_by_event_id[event_id].sort(
                key=lambda s: (
                    _parse_datetime(s.get("session_start")) is None,
                    _parse_datetime(s.get("session_start")),
                )
            )

        payload: list[dict] = []
        for row in events_rows:
            raw_event_id = (row.get("event_id") or row.get("ef_event_id") or "").strip()
            event_id = _parse_int(row.get("event_id") or row.get("ef_event_id"))
            if event_id is None:
                logger.warning(
                    "Skipping malformed event row: invalid event_id",
                    extra={"event_id": raw_event_id or None, "row": _row_fragment(row)},
                )
                continue

            venue_id = _parse_int(row.get("venue_id"))
            if venue_id is None:
                venue_name_key = (row.get("venue_name") or "").strip().lower()
                venue_id = venue_id_by_name.get(venue_name_key)
            name = (row.get("name") or "").strip()
            if not name:
                logger.warning(
                    "Skipping malformed event row: missing name",
                    extra={"event_id": event_id, "row": _row_fragment(row)},
                )
                continue

            try:
                payload.append(
                    EventItem(
                        event_id=event_id,
                        source="public",
                        place_id=(
                            place_id_by_venue_id.get(venue_id)
                            if venue_id is not None
                            else None
                        ),
                        category_name=(row.get("category_name") or "").strip() or None,
                        name=name,
                        event_title=name,
                        event_location=(row.get("venue_name") or "").strip() or None,
                        url=row.get("url"),
                        description=row.get("description"),
                        datetime_summary=row.get("datetime_summary"),
                        is_free=_parse_bool(row.get("is_free")),
                        price=None,
                        is_all_ages=(row.get("restrictions") or "").strip().lower() == "all ages",
                        price_min=_parse_float(row.get("price_min")),
                        price_max=_parse_float(row.get("price_max")),
                        is_cancelled=_parse_bool(row.get("is_cancelled")),
                        is_sold_out=_parse_bool(row.get("is_sold_out")),
                        restrictions=row.get("restrictions"),
                        image_url=row.get("image_url"),
                        venue=venues_by_id.get(venue_id) if venue_id is not None else None,
                        sessions=sessions_by_event_id.get(event_id, []),
                    ).model_dump(mode="json")
                )
            except ValidationError:
                logger.warning(
                    "Skipping malformed event row: schema validation failed",
                    extra={"event_id": event_id, "row": _row_fragment(row)},
                )
                continue

        return payload

    @app.get("/api/community-events")
    def list_community_events() -> list[dict] | Response:
        try:
            csv_path = _resolve_readable_community_csv_path()
            community_rows = _read_csv_rows(csv_path)
            venues_by_id, _, _ = _load_venue_lookup()
            places_by_id, _ = _load_place_lookup()
        except FileNotFoundError:
            return []
        except (OSError, UnicodeDecodeError, csv.Error):
            logger.exception("Failed to load community events CSV")
            return Response(
                status_code=500,
                content_type="application/json",
                body=json.dumps({"message": "Unable to load community events."}),
            )

        payload: list[dict] = []
        for row in community_rows:
            mapped = _map_community_row_to_event_item(row, venues_by_id, places_by_id)
            if mapped is not None:
                payload.append(mapped)
        return payload

    @app.get("/api/event-location-options")
    def list_event_location_options() -> list[dict] | Response:
        try:
            venues_by_id, _, venue_rows = _load_venue_lookup()
            places_by_id, place_rows = _load_place_lookup()
        except (FileNotFoundError, OSError, UnicodeDecodeError, csv.Error):
            logger.exception("Failed to load location options")
            return Response(
                status_code=500,
                content_type="application/json",
                body=json.dumps({"message": "Unable to load event locations."}),
            )

        options: list[dict] = []
        for row in place_rows:
            place_id = (row.get("place_id") or "").strip()
            place_name = (row.get("original_name") or "").strip()
            if not place_id or not place_name:
                continue
            options.append(
                EventLocationOption(
                    id=f"place:{place_id}",
                    label=place_name,
                    location_type="place",
                    place_id=place_id,
                    address=(row.get("formatted_address") or "").strip() or None,
                ).model_dump(mode="json")
            )

        for row in venue_rows:
            venue_id = _parse_int(row.get("venue_id"))
            if venue_id is None:
                continue
            venue_name = venues_by_id.get(venue_id, {}).get("venue_name") or ""
            if not venue_name:
                continue
            options.append(
                EventLocationOption(
                    id=f"venue:{venue_id}",
                    label=str(venue_name),
                    location_type="venue",
                    venue_id=venue_id,
                    address=venues_by_id.get(venue_id, {}).get("venue_address"),
                ).model_dump(mode="json")
            )

        options.sort(key=lambda option: ((option.get("label") or "").lower(), option.get("location_type") or ""))
        return options

    @app.post("/api/community-events")
    def create_community_event() -> dict | Response:
        try:
            request = CreateCommunityEventRequest.model_validate(app.current_event.json_body or {})
        except ValidationError as error:
            return Response(
                status_code=400,
                content_type="application/json",
                body=json.dumps({"message": "Invalid request payload.", "errors": error.errors()}),
            )

        if request.location_type not in {"place", "venue"}:
            return Response(
                status_code=400,
                content_type="application/json",
                body=json.dumps({"message": "Invalid location type."}),
            )
        if not request.location_name.strip():
            return Response(
                status_code=400,
                content_type="application/json",
                body=json.dumps({"message": "location_name is required."}),
            )
        if request.location_type == "place" and not (request.place_id or "").strip():
            return Response(
                status_code=400,
                content_type="application/json",
                body=json.dumps({"message": "place_id is required for place locations."}),
            )
        if request.location_type == "venue" and request.venue_id is None:
            return Response(
                status_code=400,
                content_type="application/json",
                body=json.dumps({"message": "venue_id is required for venue locations."}),
            )

        if request.is_free and request.price is not None:
            return Response(
                status_code=400,
                content_type="application/json",
                body=json.dumps({"message": "Price must be empty when event is free."}),
            )
        if not request.is_free and (request.price is None or request.price <= 0):
            return Response(
                status_code=400,
                content_type="application/json",
                body=json.dumps({"message": "Price must be provided for paid events."}),
            )

        normalized_description = request.description.strip()
        if not normalized_description:
            return Response(
                status_code=400,
                content_type="application/json",
                body=json.dumps({"message": "Event description is required."}),
            )
        if _word_count(normalized_description) > 200:
            return Response(
                status_code=400,
                content_type="application/json",
                body=json.dumps({"message": "Event description must be 200 words or fewer."}),
            )

        normalized_restriction = (request.restriction_text or "").strip()
        if request.all_ages and normalized_restriction:
            return Response(
                status_code=400,
                content_type="application/json",
                body=json.dumps({"message": "Restriction text must be empty for all-ages events."}),
            )
        if not request.all_ages and not normalized_restriction:
            return Response(
                status_code=400,
                content_type="application/json",
                body=json.dumps({"message": "Restriction text is required when not all ages."}),
            )

        event_date = _parse_date(request.event_date)
        start_time = _parse_time(request.start_time)
        end_time = _parse_time(request.end_time)
        if event_date is None or start_time is None or end_time is None:
            return Response(
                status_code=400,
                content_type="application/json",
                body=json.dumps({"message": "Invalid event date or time format."}),
            )

        session_start_dt = datetime.combine(event_date.date(), start_time.time())
        session_end_dt = datetime.combine(event_date.date(), end_time.time())
        if session_end_dt <= session_start_dt:
            return Response(
                status_code=400,
                content_type="application/json",
                body=json.dumps({"message": "End time must be after start time."}),
            )

        try:
            public_rows = _read_csv_rows(_resolve_latest_csv_path(EVENTS_CSV_GLOB))
        except (FileNotFoundError, OSError, UnicodeDecodeError, csv.Error):
            public_rows = []

        csv_path = _resolve_writable_community_csv_path()
        _ensure_community_csv(csv_path)
        try:
            community_rows = _read_csv_rows(csv_path)
        except (OSError, UnicodeDecodeError, csv.Error):
            logger.exception("Failed to read community events CSV before write")
            return Response(
                status_code=500,
                content_type="application/json",
                body=json.dumps({"message": "Unable to save community event."}),
            )

        existing_ids = _collect_existing_event_ids(public_rows, community_rows)
        try:
            event_id = _generate_unique_event_id(existing_ids)
        except RuntimeError:
            return Response(
                status_code=500,
                content_type="application/json",
                body=json.dumps({"message": "Unable to generate unique event ID."}),
            )

        created_row = {
            "event_id": str(event_id),
            "venue_id": str(request.venue_id) if request.location_type == "venue" else "",
            "place_id": (request.place_id or "").strip() if request.location_type == "place" else "",
            "category_name": request.category_name.strip(),
            "event_title": request.title.strip(),
            "event_desc": normalized_description,
            "datetime_summary": _format_summary(session_start_dt, session_end_dt),
            "session_start": session_start_dt.strftime("%Y-%m-%d %H:%M:%S"),
            "session_end": session_end_dt.strftime("%Y-%m-%d %H:%M:%S"),
            "is_free": "True" if request.is_free else "False",
            "price": "" if request.is_free else str(request.price),
            "restrictions": "All ages" if request.all_ages else normalized_restriction,
            "image_url": (request.image_url or "").strip(),
            "ingested_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        }

        try:
            with csv_path.open("a", encoding="utf-8", newline="") as handle:
                writer = csv.DictWriter(handle, fieldnames=COMMUNITY_EVENT_HEADERS)
                if handle.tell() == 0:
                    writer.writeheader()
                writer.writerow(created_row)
        except OSError:
            logger.exception("Failed to append community event CSV")
            return Response(
                status_code=500,
                content_type="application/json",
                body=json.dumps({"message": "Unable to save community event."}),
            )

        try:
            venues_by_id, _, _ = _load_venue_lookup()
            places_by_id, _ = _load_place_lookup()
        except (FileNotFoundError, OSError, UnicodeDecodeError, csv.Error):
            venues_by_id = {}
            places_by_id = {}
        created_row["location_name"] = request.location_name.strip()
        mapped = _map_community_row_to_event_item(created_row, venues_by_id, places_by_id)
        if mapped is None:
            return Response(
                status_code=500,
                content_type="application/json",
                body=json.dumps({"message": "Community event created but could not be mapped."}),
            )
        return mapped
