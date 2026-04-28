"""Route handler for the events endpoint."""

from __future__ import annotations

import csv
import json
from datetime import datetime
from pathlib import Path

from aws_lambda_powertools import Logger
from aws_lambda_powertools.event_handler import APIGatewayHttpResolver, Response
from pydantic import ValidationError

from schemas.events import EventItem, EventSession, EventVenue

logger = Logger(child=True)

EVENTS_CSV = "public_event_2026-04-27_to_2026-05-27.csv"
SESSIONS_CSV = "event_session_2026-04-27_to_2026-05-27.csv"
VENUES_CSV = "ef_venue.csv"
PLACE_VENUE_MAP_CSV = "place_venue_map.csv"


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


def _resolve_csv_path(filename: str) -> Path:
    """Resolve CSV files from this repository's backend/raw_data."""
    csv_path = Path(__file__).resolve().parents[2] / "raw_data" / filename
    if csv_path.exists():
        return csv_path
    raise FileNotFoundError(f"Could not locate {filename} in backend/raw_data: {csv_path}")


def _read_csv_rows(path: Path) -> list[dict[str, str]]:
    with path.open("r", encoding="utf-8", newline="") as handle:
        return list(csv.DictReader(handle))


def _row_fragment(row: dict[str, str], max_fields: int = 4) -> dict[str, str]:
    fragment: dict[str, str] = {}
    for key in ("event_id", "name", "venue_id", "session_start", "session_end"):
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


def register(app: APIGatewayHttpResolver) -> None:
    """Attach the events route to the Powertools resolver."""

    @app.get("/api/events")
    def list_events() -> list[dict] | Response:
        try:
            events_rows = _read_csv_rows(_resolve_csv_path(EVENTS_CSV))
            sessions_rows = _read_csv_rows(_resolve_csv_path(SESSIONS_CSV))
            venues_rows = _read_csv_rows(_resolve_csv_path(VENUES_CSV))
            place_map_rows = _read_csv_rows(_resolve_csv_path(PLACE_VENUE_MAP_CSV))
        except (FileNotFoundError, OSError, UnicodeDecodeError, csv.Error):
            logger.exception("Failed to load events data from CSV files")
            return Response(
                status_code=500,
                content_type="application/json",
                body=json.dumps({"message": "Unable to load events data."}),
            )

        venues_by_id: dict[int, dict] = {}
        for row in venues_rows:
            venue_id = _parse_int(row.get("venue_id"))
            if venue_id is None:
                logger.warning(
                    "Skipping malformed venue row",
                    extra={"row": _row_fragment(row)},
                )
                continue
            venues_by_id[venue_id] = EventVenue(
                venue_id=venue_id,
                venue_name=row.get("venue_name"),
                venue_address=row.get("venue_address"),
                venue_lat=_parse_float(row.get("venue_lat")),
                venue_lng=_parse_float(row.get("venue_lng")),
                locality_id=_parse_int(row.get("locality_id")),
            ).model_dump(mode="json")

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
            raw_event_id = (row.get("event_id") or "").strip()
            event_id = _parse_int(row.get("event_id"))
            if event_id is None:
                logger.warning(
                    "Skipping malformed event row: invalid event_id",
                    extra={"event_id": raw_event_id or None, "row": _row_fragment(row)},
                )
                continue

            venue_id = _parse_int(row.get("venue_id"))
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
                        place_id=(
                            place_id_by_venue_id.get(venue_id)
                            if venue_id is not None
                            else None
                        ),
                        category_name=row.get("category_name"),
                        name=name,
                        url=row.get("url"),
                        description=row.get("description"),
                        datetime_summary=row.get("datetime_summary"),
                        is_free=_parse_bool(row.get("is_free")),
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
