"""
Route handler for the live foot-traffic mock endpoint.

Endpoint:
  GET /api/live-foot-traffic — list every pedestrian-sensor reading from
  the static `foot_traffic_live.csv` snapshot in backend/raw_data.

The endpoint returns the full list (including stale rows). Filtering and
visual styling decisions are made on the frontend.
"""

from __future__ import annotations

import csv
from pathlib import Path
from typing import Any
from datetime import datetime

from aws_lambda_powertools import Logger
from aws_lambda_powertools.event_handler import APIGatewayHttpResolver, Response
from pydantic import ValidationError

from schemas.live_foot_traffic import LiveFootTrafficSensor

logger = Logger(child=True)

LIVE_FOOT_TRAFFIC_CSV = "foot_traffic_live.csv"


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


def _resolve_csv_path() -> Path:
    csv_path = _raw_data_dir() / LIVE_FOOT_TRAFFIC_CSV
    if csv_path.exists():
        return csv_path
    raise FileNotFoundError(
        f"Could not locate {LIVE_FOOT_TRAFFIC_CSV} in backend/raw_data: {csv_path}"
    )


def _read_csv_rows(path: Path) -> list[dict[str, str]]:
    with path.open("r", encoding="utf-8", newline="") as handle:
        return list(csv.DictReader(handle))


def _clean(value: str | None) -> str | None:
    """Trim whitespace and convert empty strings to None."""
    if value is None:
        return None
    trimmed = value.strip()
    return trimmed or None


def _parse_int(value: str | None) -> int | None:
    cleaned = _clean(value)
    if cleaned is None:
        return None
    try:
        return int(cleaned)
    except ValueError:
        return None


def _parse_float(value: str | None) -> float | None:
    cleaned = _clean(value)
    if cleaned is None:
        return None
    try:
        return float(cleaned)
    except ValueError:
        return None


def _parse_datetime(value: str | None) -> datetime | None:
    cleaned = _clean(value)
    if cleaned is None:
        return None
    try:
        return datetime.fromisoformat(cleaned)
    except ValueError:
        try:
            return datetime.strptime(cleaned, "%Y-%m-%d %H:%M:%S")
        except ValueError:
            return None


def _row_to_sensor(row: dict[str, str]) -> LiveFootTrafficSensor | None:
    """Convert one CSV row to a sensor payload, or None when unusable."""
    sensor_id = _parse_int(row.get("sensor_id"))
    latitude = _parse_float(row.get("latitude"))
    longitude = _parse_float(row.get("longitude"))

    if sensor_id is None or latitude is None or longitude is None:
        return None

    crowd_level = _clean(row.get("crowd_level")) or "Stale"
    colour = _clean(row.get("colour")) or "Grey"
    total_count = _parse_int(row.get("total_count")) or 0

    try:
        return LiveFootTrafficSensor(
            sensor_id=sensor_id,
            sensor_description=_clean(row.get("sensor_description")),
            sensor_name=_clean(row.get("sensor_name")),
            latitude=latitude,
            longitude=longitude,
            total_count=total_count,
            crowd_level=crowd_level,
            colour=colour,
            vs_typical=_clean(row.get("vs_typical")),
            window_start=_parse_datetime(row.get("window_start")),
            window_end=_parse_datetime(row.get("window_end")),
            fetched_at=_parse_datetime(row.get("fetched_at")),
        )
    except ValidationError:
        return None


def register(app: APIGatewayHttpResolver) -> None:
    """Attach the live-foot-traffic route to the Powertools resolver."""

    @app.get("/api/live-foot-traffic")
    def list_live_foot_traffic() -> list[dict[str, Any]] | Response:
        """Return every sensor row parsed from the live foot-traffic CSV."""
        try:
            csv_path = _resolve_csv_path()
            rows = _read_csv_rows(csv_path)
        except FileNotFoundError:
            logger.exception("live_foot_traffic.csv.missing")
            return Response(
                status_code=500,
                content_type="application/json",
                body='{"detail":"Live foot-traffic CSV is unavailable."}',
            )
        except OSError:
            logger.exception("live_foot_traffic.csv.read_error")
            return Response(
                status_code=500,
                content_type="application/json",
                body='{"detail":"Failed to read live foot-traffic CSV."}',
            )

        payload: list[dict[str, Any]] = []
        for row in rows:
            sensor = _row_to_sensor(row)
            if sensor is None:
                logger.warning(
                    "live_foot_traffic.row.skip",
                    extra={"sensor_id": row.get("sensor_id")},
                )
                continue
            payload.append(sensor.model_dump(mode="json"))

        return payload
