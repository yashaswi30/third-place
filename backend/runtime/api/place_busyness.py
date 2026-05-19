"""Route handler for place-level busyness data."""

from __future__ import annotations

import json
from datetime import datetime
from zoneinfo import ZoneInfo

from aws_lambda_powertools import Logger
from aws_lambda_powertools.event_handler import APIGatewayHttpResolver, Response
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from config import DATABASE_SCHEMA
from database import SessionLocal
from schemas.busyness import (
    HistoricalBusyness,
    LiveBusyness,
    PlaceBusynessAvailable,
    PlaceBusynessUnavailable,
)

logger = Logger(child=True)
MELBOURNE_TZ = ZoneInfo("Australia/Melbourne")
RELIABLE_SAMPLE_MIN = 10


def _melbourne_day_hour(now: datetime | None = None) -> tuple[int, int]:
    current = now or datetime.now(MELBOURNE_TZ)
    if current.tzinfo is None:
        current = current.replace(tzinfo=MELBOURNE_TZ)
    melbourne_now = current.astimezone(MELBOURNE_TZ)
    return melbourne_now.weekday(), melbourne_now.hour


def _busyness_statement():
    return text(
        f"""
        SELECT
            m.sensor_id,
            m.sensor_description,
            m.distance_m,
            m.proximity_label,
            h.avg_count,
            h.sample_count,
            pl.total_count AS live_count,
            pl.crowd_level,
            pl.colour,
            pl.vs_typical,
            pl.fetched_at
        FROM {DATABASE_SCHEMA}.my_place_sensor_map m
        LEFT JOIN {DATABASE_SCHEMA}.pedestrian_hourly_avg h
            ON h.sensor_id = m.sensor_id
           AND h.day_of_week = :day_of_week
           AND h.hour_of_day = :hour_of_day
        LEFT JOIN {DATABASE_SCHEMA}.pedestrian_live pl
            ON pl.sensor_id = m.sensor_id
        WHERE m.place_id = :place_id;
        """
    )


def _to_float(value) -> float | None:
    if value is None:
        return None
    return float(value)


def _to_int(value) -> int | None:
    if value is None:
        return None
    return int(value)


def _get(row, key: str):
    if hasattr(row, "get"):
        return row.get(key)
    return getattr(row, key)


def _response_from_row(row) -> dict:
    if row is None:
        return PlaceBusynessUnavailable().model_dump(by_alias=True)

    sample_count = _to_int(_get(row, "sample_count"))
    payload = PlaceBusynessAvailable(
        sensor_description=_get(row, "sensor_description"),
        distance_m=_to_float(_get(row, "distance_m")),
        proximity_label=_get(row, "proximity_label"),
        historical=HistoricalBusyness(
            avg_count=_to_float(_get(row, "avg_count")),
            sample_count=sample_count,
            is_reliable=sample_count is not None and sample_count >= RELIABLE_SAMPLE_MIN,
        ),
        live=LiveBusyness(
            total_count=_to_int(_get(row, "live_count")),
            crowd_level=_get(row, "crowd_level"),
            colour=_get(row, "colour"),
            vs_typical=_get(row, "vs_typical"),
            fetched_at=_get(row, "fetched_at"),
        ),
    )
    return payload.model_dump(mode="json", by_alias=True)


def register(app: APIGatewayHttpResolver) -> None:
    """Attach place busyness route to the Powertools resolver."""

    @app.get("/api/places/<place_id>/busyness")
    def get_place_busyness(place_id: str) -> dict | Response:
        route_name = "places.busyness.get"
        day_of_week, hour_of_day = _melbourne_day_hour()
        session = SessionLocal()
        try:
            row = (
                session.execute(
                    _busyness_statement(),
                    {
                        "place_id": place_id,
                        "day_of_week": day_of_week,
                        "hour_of_day": hour_of_day,
                    },
                )
                .mappings()
                .first()
            )
            return _response_from_row(row)
        except SQLAlchemyError:
            logger.exception(f"{route_name}.error")
            return Response(
                status_code=500,
                content_type="application/json",
                body=json.dumps({"message": "Unable to load place busyness data."}),
            )
        finally:
            session.close()
