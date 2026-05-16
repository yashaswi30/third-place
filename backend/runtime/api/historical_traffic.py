"""Route handler for place-level historical pedestrian traffic data."""

from __future__ import annotations

import json
from typing import Any
from urllib.parse import unquote

from aws_lambda_powertools import Logger
from aws_lambda_powertools.event_handler import APIGatewayHttpResolver, Response
from aws_lambda_powertools.event_handler.exceptions import NotFoundError
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from config import DATABASE_SCHEMA
from database import SessionLocal
from schemas.historical_traffic import (
    HistoricalTrafficDay,
    HistoricalTrafficHour,
    HistoricalTrafficResponse,
)

logger = Logger(child=True)


def _mapping_statement():
    return text(
        f"""
        SELECT
            sensor_id,
            sensor_description,
            distance_m,
            proximity_label
        FROM {DATABASE_SCHEMA}.my_place_sensor_map
        WHERE place_id = :place_id;
        """
    )


def _hourly_statement():
    return text(
        f"""
        SELECT
            day_of_week,
            hour_of_day,
            avg_count,
            sample_count,
            last_calculated
        FROM {DATABASE_SCHEMA}.pedestrian_hourly_avg
        WHERE sensor_id = :sensor_id
        ORDER BY day_of_week, hour_of_day;
        """
    )


def _to_float(value: Any) -> float | None:
    if value is None:
        return None
    return float(value)


def _get(row, key: str):
    if hasattr(row, "get"):
        return row.get(key)
    return getattr(row, key)


def _response_from_rows(mapping_row, hourly_rows) -> HistoricalTrafficResponse:
    sensor_id = int(_get(mapping_row, "sensor_id"))
    hourly_by_key = {
        (int(_get(row, "day_of_week")), int(_get(row, "hour_of_day"))): row
        for row in hourly_rows
    }

    days: list[HistoricalTrafficDay] = []
    for day_of_week in range(7):
        hours: list[HistoricalTrafficHour] = []
        for hour in range(24):
            row = hourly_by_key.get((day_of_week, hour))
            if row is None:
                hours.append(
                    HistoricalTrafficHour(
                        hour=hour,
                        avg_count=0.0,
                        sample_count=0,
                        last_calculated=None,
                    )
                )
                continue
            hours.append(
                HistoricalTrafficHour(
                    hour=hour,
                    avg_count=float(_get(row, "avg_count")),
                    sample_count=int(_get(row, "sample_count")),
                    last_calculated=_get(row, "last_calculated"),
                )
            )
        days.append(HistoricalTrafficDay(day_of_week=day_of_week, hours=hours))

    return HistoricalTrafficResponse(
        sensor_id=sensor_id,
        sensor_description=_get(mapping_row, "sensor_description"),
        distance_m=_to_float(_get(mapping_row, "distance_m")),
        proximity_label=_get(mapping_row, "proximity_label"),
        days=days,
    )


def register(app: APIGatewayHttpResolver) -> None:
    """Attach historical traffic route to the Powertools resolver."""

    @app.get("/api/places/<place_id>/historical-traffic")
    def get_place_historical_traffic(place_id: str) -> dict | Response:
        route_name = "places.historical_traffic.get"
        decoded_place_id = unquote(place_id)
        session = SessionLocal()
        try:
            mapping_row = (
                session.execute(
                    _mapping_statement(),
                    {"place_id": decoded_place_id},
                )
                .mappings()
                .first()
            )
            if mapping_row is None:
                raise NotFoundError(f"No historical traffic mapping for place {decoded_place_id}")

            hourly_rows = (
                session.execute(
                    _hourly_statement(),
                    {"sensor_id": int(_get(mapping_row, "sensor_id"))},
                )
                .mappings()
                .all()
            )
            return _response_from_rows(mapping_row, hourly_rows).model_dump(mode="json")
        except NotFoundError:
            raise
        except SQLAlchemyError:
            logger.exception(f"{route_name}.error")
            return Response(
                status_code=500,
                content_type="application/json",
                body=json.dumps({"message": "Unable to load historical traffic data."}),
            )
        finally:
            session.close()
