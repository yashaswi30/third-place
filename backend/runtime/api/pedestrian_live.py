"""Route handler for live pedestrian sensor data."""

from __future__ import annotations

import json
from typing import Any

from aws_lambda_powertools import Logger
from aws_lambda_powertools.event_handler import APIGatewayHttpResolver, Response
from aws_lambda_powertools.event_handler.exceptions import BadRequestError, NotFoundError
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from config import DATABASE_SCHEMA
from database import SessionLocal
from schemas.pedestrian_live import PedestrianLiveSensor

logger = Logger(child=True)

DEFAULT_RADIUS_METRES = 1000
MAX_RADIUS_METRES = 5000


def _parse_float(value: str | None, name: str) -> float | None:
    if value is None:
        return None
    try:
        return float(value)
    except ValueError:
        raise BadRequestError(f"{name} must be a valid number")


def _parse_radius(value: str | None) -> int:
    if value is None:
        return DEFAULT_RADIUS_METRES
    try:
        radius = int(value)
    except ValueError:
        raise BadRequestError("radius must be a valid integer")
    return min(max(radius, 1), MAX_RADIUS_METRES)


def _parse_filters(app: APIGatewayHttpResolver) -> dict[str, Any]:
    lat_raw = app.current_event.get_query_string_value("lat")
    lng_raw = app.current_event.get_query_string_value("lng")
    radius_raw = app.current_event.get_query_string_value("radius")

    if (lat_raw is None) != (lng_raw is None):
        raise BadRequestError("lat and lng must be provided together")

    lat = _parse_float(lat_raw, "lat")
    lng = _parse_float(lng_raw, "lng")
    if lat is None or lng is None:
        return {}

    return {"lat": lat, "lng": lng, "radius": _parse_radius(radius_raw)}


def _live_statement(has_location_filter: bool):
    distance_select = ""
    distance_where = ""
    order_by = "s.sensor_id"

    if has_location_filter:
        distance_select = """
            , ST_Distance(
                s.coords,
                ST_SetSRID(ST_MakePoint(:lng, :lat), 4326)::geography
            ) AS distance_m
        """
        distance_where = """
              AND s.coords IS NOT NULL
              AND ST_DWithin(
                  s.coords,
                  ST_SetSRID(ST_MakePoint(:lng, :lat), 4326)::geography,
                  :radius
              )
        """
        order_by = "distance_m, s.sensor_id"

    return text(
        f"""
        SELECT
            s.sensor_id,
            s.sensor_description,
            s.sensor_name,
            s.latitude,
            s.longitude,
            COALESCE(pl.total_count, 0) AS total_count,
            COALESCE(pl.crowd_level, 'Stale') AS crowd_level,
            COALESCE(pl.colour, 'Grey') AS colour,
            COALESCE(pl.vs_typical, 'Unknown') AS vs_typical,
            pl.window_start,
            pl.window_end,
            pl.fetched_at
            {distance_select}
        FROM {DATABASE_SCHEMA}.pedestrian_sensor s
        LEFT JOIN {DATABASE_SCHEMA}.pedestrian_live pl
            ON pl.sensor_id = s.sensor_id
        WHERE s.is_active = TRUE
            {distance_where}
        ORDER BY {order_by};
        """
    )


def _single_live_statement():
    return text(
        f"""
        SELECT
            s.sensor_id,
            s.sensor_description,
            s.sensor_name,
            s.latitude,
            s.longitude,
            COALESCE(pl.total_count, 0) AS total_count,
            COALESCE(pl.crowd_level, 'Stale') AS crowd_level,
            COALESCE(pl.colour, 'Grey') AS colour,
            COALESCE(pl.vs_typical, 'Unknown') AS vs_typical,
            pl.window_start,
            pl.window_end,
            pl.fetched_at
        FROM {DATABASE_SCHEMA}.pedestrian_sensor s
        LEFT JOIN {DATABASE_SCHEMA}.pedestrian_live pl
            ON pl.sensor_id = s.sensor_id
        WHERE s.is_active = TRUE
          AND s.sensor_id = :sensor_id;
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


def _to_sensor(row) -> PedestrianLiveSensor:
    return PedestrianLiveSensor(
        sensor_id=int(_get(row, "sensor_id")),
        sensor_description=_get(row, "sensor_description"),
        sensor_name=_get(row, "sensor_name"),
        latitude=_to_float(_get(row, "latitude")),
        longitude=_to_float(_get(row, "longitude")),
        total_count=int(_get(row, "total_count")),
        crowd_level=_get(row, "crowd_level"),
        colour=_get(row, "colour"),
        vs_typical=_get(row, "vs_typical"),
        window_start=_get(row, "window_start"),
        window_end=_get(row, "window_end"),
        fetched_at=_get(row, "fetched_at"),
    )


def register(app: APIGatewayHttpResolver) -> None:
    """Attach the pedestrian live route to the Powertools resolver."""

    @app.get("/api/pedestrian-live")
    def list_pedestrian_live() -> list[dict] | Response:
        route_name = "pedestrian_live.list"
        filters = _parse_filters(app)
        session = SessionLocal()
        try:
            rows = (
                session.execute(_live_statement(bool(filters)), filters)
                .mappings()
                .all()
            )
            return [
                _to_sensor(row).model_dump(mode="json")
                for row in rows
            ]
        except SQLAlchemyError:
            logger.exception(f"{route_name}.error")
            return Response(
                status_code=500,
                content_type="application/json",
                body=json.dumps({"message": "Unable to load pedestrian live data."}),
            )
        finally:
            session.close()

    @app.get("/api/pedestrian-live/<sensor_id>")
    def get_pedestrian_live_sensor(sensor_id: str) -> dict | Response:
        route_name = "pedestrian_live.get"
        try:
            parsed_sensor_id = int(sensor_id)
        except ValueError:
            return Response(
                status_code=400,
                content_type="application/json",
                body=json.dumps({"message": "sensor_id must be a valid integer"}),
            )

        session = SessionLocal()
        try:
            row = (
                session.execute(
                    _single_live_statement(),
                    {"sensor_id": parsed_sensor_id},
                )
                .mappings()
                .first()
            )
            if row is None:
                raise NotFoundError(f"No active pedestrian sensor found for id {parsed_sensor_id}")
            return _to_sensor(row).model_dump(mode="json")
        except NotFoundError:
            raise
        except SQLAlchemyError:
            logger.exception(f"{route_name}.error")
            return Response(
                status_code=500,
                content_type="application/json",
                body=json.dumps({"message": "Unable to load pedestrian live data."}),
            )
        finally:
            session.close()
