"""Scheduled updater for live pedestrian sensor data."""

from __future__ import annotations

import json
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from typing import Any, Iterable
from zoneinfo import ZoneInfo

from aws_lambda_powertools import Logger, Tracer
from aws_lambda_powertools.utilities.typing import LambdaContext
from sqlalchemy import bindparam, text
from sqlalchemy.engine import Connection

from config import DATABASE_SCHEMA
from database import engine


CALM_MAX = 40
MODERATE_MAX = 200
BUSIER_RATIO = Decimal("1.3")
QUIETER_RATIO = Decimal("0.7")
MIN_SAMPLES = 10

DATASET = "pedestrian-counting-system-past-hour-counts-per-minute"
BASE_URL = (
    "https://data.melbourne.vic.gov.au/api/explore/v2.1/catalog/datasets/"
    + DATASET
    + "/records"
)
PAGE_SIZE = 100
MAX_PAGES = 300
AGGREGATE_PAGE_SIZE = 20000
SOURCE_STALE_AFTER_MINUTES = 90
MELBOURNE_TZ = ZoneInfo("Australia/Melbourne")

logger = Logger()
tracer = Tracer()


@dataclass(frozen=True)
class SensorWindow:
    """Aggregated sensor readings for the live and stale-detection windows."""

    sensor_15min: dict[int, int]
    sensor_60min: set[int]
    window_start: datetime
    window_end: datetime


def parse_sensing_datetime(value: str | None) -> datetime | None:
    """Parse City of Melbourne timestamps and return timezone-aware UTC."""
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(value.strip().replace("Z", "+00:00"))
    except ValueError:
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(timezone.utc)


def _parse_int(value: Any) -> int | None:
    if value is None:
        return None
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def _first_present(row: dict[str, Any], *keys: str) -> Any:
    for key in keys:
        if key in row:
            return row[key]
    return None


def _naive_melbourne(value: datetime) -> datetime:
    if value.tzinfo is None:
        value = value.replace(tzinfo=MELBOURNE_TZ)
    return value.astimezone(MELBOURNE_TZ).replace(tzinfo=None)


def _melbourne_iso(value: datetime) -> str:
    if value.tzinfo is None:
        value = value.replace(tzinfo=MELBOURNE_TZ)
    return value.astimezone(MELBOURNE_TZ).isoformat()


def _city_api_get(params: dict[str, Any], *, base_url: str = BASE_URL) -> dict[str, Any]:
    query = urllib.parse.urlencode(params)
    request = urllib.request.Request(
        f"{base_url}?{query}",
        headers={"Accept": "application/json"},
    )
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            return json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        error_body = exc.read().decode("utf-8", errors="replace")
        logger.error(
            "pedestrian_live.city_api.error",
            extra={"status_code": exc.code, "body": error_body[:1000]},
        )
        raise


def _ods_datetime(value: datetime) -> str:
    return value.astimezone(MELBOURNE_TZ).replace(microsecond=0).isoformat()


def fetch_latest_sensing_datetime(*, base_url: str = BASE_URL) -> datetime | None:
    payload = _city_api_get(
        {
            "limit": 1,
            "select": "max(sensing_datetime) as latest_sensing_datetime",
            "timezone": "Australia/Melbourne",
        },
        base_url=base_url,
    )
    rows = payload.get("results") or []
    if not rows:
        return None
    return parse_sensing_datetime(rows[0].get("latest_sensing_datetime"))


def _fetch_sensor_totals(
    *,
    window_start: datetime,
    window_end: datetime,
    base_url: str = BASE_URL,
) -> dict[int, int]:
    where = (
        f"sensing_datetime >= '{_ods_datetime(window_start)}' "
        f"and sensing_datetime <= '{_ods_datetime(window_end)}'"
    )
    payload = _city_api_get(
        {
            "limit": AGGREGATE_PAGE_SIZE,
            "select": (
                "location_id,"
                "sum(total_of_directions) as total_count,"
                "max(sensing_datetime) as latest_sensing_datetime,"
                "min(sensing_datetime) as earliest_sensing_datetime,"
                "count(*) as sample_count"
            ),
            "where": where,
            "group_by": "location_id",
            "order_by": "location_id",
            "timezone": "Australia/Melbourne",
        },
        base_url=base_url,
    )

    totals: dict[int, int] = {}
    for row in payload.get("results") or []:
        sensor_id = _parse_int(_first_present(row, "location_id", "Location_ID"))
        total = _parse_int(_first_present(row, "total_count", "Total_Count"))
        if sensor_id is None or total is None:
            continue
        totals[sensor_id] = total
    return totals


def fetch_sensor_window(
    *,
    now: datetime | None = None,
    base_url: str = BASE_URL,
) -> SensorWindow | None:
    latest_source_at = fetch_latest_sensing_datetime(base_url=base_url)
    if latest_source_at is None:
        return None

    window_end = latest_source_at
    window_start = window_end - timedelta(minutes=15)
    cutoff_60min = window_end - timedelta(minutes=60)

    sensor_15min = _fetch_sensor_totals(
        window_start=window_start,
        window_end=window_end,
        base_url=base_url,
    )
    sensor_60min = set(
        _fetch_sensor_totals(
            window_start=cutoff_60min,
            window_end=window_end,
            base_url=base_url,
        )
    )

    return SensorWindow(
        sensor_15min=sensor_15min,
        sensor_60min=sensor_60min,
        window_start=window_start,
        window_end=window_end,
    )


def fetch_past_hour_rows(
    *,
    base_url: str = BASE_URL,
    page_size: int = PAGE_SIZE,
    max_pages: int = MAX_PAGES,
) -> list[dict[str, Any]]:
    """Fetch all available past-hour rows from the City of Melbourne API."""
    rows: list[dict[str, Any]] = []
    offset = 0

    for _ in range(max_pages):
        payload = _city_api_get(
            {
                "limit": page_size,
                "offset": offset,
                "select": "location_id,sensing_datetime,total_of_directions",
                "order_by": "sensing_datetime desc",
                "timezone": "Australia/Melbourne",
            },
            base_url=base_url,
        )

        page_rows = payload.get("results") or []
        if not page_rows:
            break

        rows.extend(page_rows)
        total_count = payload.get("total_count")
        offset += len(page_rows)

        if len(page_rows) < page_size:
            break
        if total_count is not None and offset >= int(total_count):
            break
    else:
        logger.warning(
            "pedestrian_live.fetch.max_pages_reached",
            extra={"row_count": len(rows), "max_pages": max_pages},
        )

    return rows


def aggregate_sensor_windows(
    raw_rows: Iterable[dict[str, Any]],
    *,
    now: datetime | None = None,
) -> SensorWindow:
    """Aggregate raw rows into current 15-minute counts and 60-minute presence."""
    window_end = now or datetime.now(timezone.utc)
    if window_end.tzinfo is None:
        window_end = window_end.replace(tzinfo=timezone.utc)
    window_end = window_end.astimezone(timezone.utc)

    cutoff_15min = window_end - timedelta(minutes=15)
    cutoff_60min = window_end - timedelta(minutes=60)
    sensor_15min: dict[int, int] = {}
    sensor_60min: set[int] = set()

    for row in raw_rows:
        sensed_at = parse_sensing_datetime(_first_present(row, "sensing_datetime", "Sensing_DateTime"))
        if sensed_at is None:
            continue
        if sensed_at < cutoff_60min or sensed_at > window_end + timedelta(minutes=1):
            continue

        sensor_id = _parse_int(_first_present(row, "location_id", "Location_ID"))
        total = _parse_int(_first_present(row, "total_of_directions", "Total_of_Directions"))
        if sensor_id is None or total is None:
            continue

        sensor_60min.add(sensor_id)
        if sensed_at >= cutoff_15min:
            sensor_15min[sensor_id] = sensor_15min.get(sensor_id, 0) + total

    return SensorWindow(
        sensor_15min=sensor_15min,
        sensor_60min=sensor_60min,
        window_start=cutoff_15min,
        window_end=window_end,
    )


def classify_crowd(count: int) -> tuple[str, str]:
    if count <= CALM_MAX:
        return "Calm", "Green"
    if count <= MODERATE_MAX:
        return "Moderate", "Amber"
    return "Crowded", "Red"


def classify_vs_typical(
    current_count: int,
    historical_avg_hourly: Decimal | float | int | None,
    sample_count: int | None,
) -> str:
    if sample_count is None or sample_count < MIN_SAMPLES or historical_avg_hourly is None:
        return "Unknown"

    hourly_avg = Decimal(str(historical_avg_hourly))
    avg_15min = hourly_avg / Decimal(4)
    if avg_15min < Decimal(1):
        return "Unknown"

    ratio = Decimal(current_count) / avg_15min
    if ratio > BUSIER_RATIO:
        return "Busier"
    if ratio < QUIETER_RATIO:
        return "Quieter"
    return "Typical"


def _melbourne_day_hour(now: datetime) -> tuple[int, int]:
    melbourne_now = now.astimezone(MELBOURNE_TZ)
    return melbourne_now.weekday(), melbourne_now.hour


def fetch_active_sensor_ids(connection: Connection) -> list[int]:
    statement = text(
        f"""
        SELECT sensor_id
        FROM {DATABASE_SCHEMA}.pedestrian_sensor
        WHERE is_active = TRUE
        ORDER BY sensor_id;
        """
    )
    return [int(row[0]) for row in connection.execute(statement)]


def fetch_historical_avgs(
    connection: Connection,
    sensor_ids: Iterable[int],
    *,
    day_of_week: int,
    hour_of_day: int,
) -> dict[int, tuple[Decimal, int]]:
    ids = list(sensor_ids)
    if not ids:
        return {}

    statement = (
        text(
            f"""
            SELECT sensor_id, avg_count, sample_count
            FROM {DATABASE_SCHEMA}.pedestrian_hourly_avg
            WHERE sensor_id IN :sensor_ids
              AND day_of_week = :day_of_week
              AND hour_of_day = :hour_of_day;
            """
        )
        .bindparams(bindparam("sensor_ids", expanding=True))
    )
    rows = connection.execute(
        statement,
        {
            "sensor_ids": ids,
            "day_of_week": day_of_week,
            "hour_of_day": hour_of_day,
        },
    )
    return {int(row.sensor_id): (row.avg_count, int(row.sample_count)) for row in rows}


def build_live_rows(
    *,
    window: SensorWindow,
    active_sensor_ids: Iterable[int],
    historical_avgs: dict[int, tuple[Decimal, int]],
    fetched_at: datetime,
) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for sensor_id in active_sensor_ids:
        if sensor_id in window.sensor_15min:
            total_count = window.sensor_15min[sensor_id]
            crowd_level, colour = classify_crowd(total_count)
            historical = historical_avgs.get(sensor_id)
            if historical:
                avg_count, sample_count = historical
                vs_typical = classify_vs_typical(total_count, avg_count, sample_count)
            else:
                vs_typical = "Unknown"
        elif sensor_id in window.sensor_60min:
            total_count = 0
            crowd_level = "Calm"
            colour = "Green"
            vs_typical = "Quieter"
        else:
            total_count = 0
            crowd_level = "Stale"
            colour = "Grey"
            vs_typical = "Unknown"

        rows.append(
            {
                "sensor_id": sensor_id,
                "window_start": _naive_melbourne(window.window_start),
                "window_end": _naive_melbourne(window.window_end),
                "total_count": total_count,
                "crowd_level": crowd_level,
                "colour": colour,
                "vs_typical": vs_typical,
                "fetched_at": _naive_melbourne(fetched_at),
            }
        )
    return rows


def replace_live_rows(connection: Connection, rows: list[dict[str, Any]]) -> int:
    """Replace the live table only when a complete row set is available."""
    if not rows:
        logger.warning("pedestrian_live.update.skipped_empty_rows")
        return 0

    connection.execute(text(f"TRUNCATE TABLE {DATABASE_SCHEMA}.pedestrian_live;"))
    insert_statement = text(
        f"""
        INSERT INTO {DATABASE_SCHEMA}.pedestrian_live
            (sensor_id, window_start, window_end, total_count,
             crowd_level, colour, vs_typical, fetched_at)
        VALUES
            (:sensor_id, :window_start, :window_end, :total_count,
             :crowd_level, :colour, :vs_typical, :fetched_at);
        """
    )
    connection.execute(insert_statement, rows)
    return len(rows)


def run_update(*, now: datetime | None = None) -> dict[str, Any]:
    fetched_at = now or datetime.now(timezone.utc)
    if fetched_at.tzinfo is None:
        fetched_at = fetched_at.replace(tzinfo=timezone.utc)
    fetched_at = fetched_at.astimezone(timezone.utc)

    latest_source_at = fetch_latest_sensing_datetime()
    if latest_source_at is None:
        return {
            "status": "skipped",
            "reason": "no_source_rows",
            "fetched_at": _melbourne_iso(fetched_at),
            "latest_source_at": None,
            "sensors_updated": 0,
        }

    if fetched_at - latest_source_at > timedelta(minutes=SOURCE_STALE_AFTER_MINUTES):
        logger.warning(
            "pedestrian_live.source.stale",
            extra={
                "latest_source_at": _melbourne_iso(latest_source_at),
                "fetched_at": _melbourne_iso(fetched_at),
            },
        )
        return {
            "status": "skipped",
            "reason": "source_stale",
            "fetched_at": _melbourne_iso(fetched_at),
            "latest_source_at": _melbourne_iso(latest_source_at),
            "sensors_updated": 0,
        }

    window = fetch_sensor_window(now=fetched_at)
    if window is None:
        return {
            "status": "skipped",
            "reason": "no_source_rows",
            "fetched_at": _melbourne_iso(fetched_at),
            "latest_source_at": _melbourne_iso(latest_source_at),
            "sensors_updated": 0,
        }
    day_of_week, hour_of_day = _melbourne_day_hour(window.window_end)

    with engine.begin() as connection:
        active_sensor_ids = fetch_active_sensor_ids(connection)
        historical_avgs = fetch_historical_avgs(
            connection,
            active_sensor_ids,
            day_of_week=day_of_week,
            hour_of_day=hour_of_day,
        )
        rows = build_live_rows(
            window=window,
            active_sensor_ids=active_sensor_ids,
            historical_avgs=historical_avgs,
            fetched_at=fetched_at,
        )
        inserted = replace_live_rows(connection, rows)

    return {
        "status": "updated" if inserted else "skipped",
        "fetched_at": _melbourne_iso(fetched_at),
        "latest_source_at": _melbourne_iso(window.window_end),
        "active_sensors": len(rows),
        "sensors_with_15min_data": len(window.sensor_15min),
        "sensors_with_60min_data": len(window.sensor_60min),
        "sensors_updated": inserted,
    }


@logger.inject_lambda_context(log_event=True)
@tracer.capture_lambda_handler
def handler(event: dict, context: LambdaContext) -> dict:
    """AWS Lambda entry point for the EventBridge schedule."""
    result = run_update()
    logger.info("pedestrian_live.update.result", extra=result)
    return {"statusCode": 200, "body": json.dumps(result)}
