"""Pydantic response schemas for the live foot-traffic endpoint."""

from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, field_serializer

from time_utils import melbourne_iso


class LiveFootTrafficSensor(BaseModel):
    """A single pedestrian-traffic sensor reading from the mock live CSV."""

    sensor_id: int
    sensor_description: str | None = None
    sensor_name: str | None = None
    latitude: float
    longitude: float
    total_count: int = 0
    crowd_level: str
    colour: str
    vs_typical: str | None = None
    window_start: datetime | None = None
    window_end: datetime | None = None
    fetched_at: datetime | None = None

    @field_serializer("window_start", "window_end", "fetched_at", when_used="json")
    def _format_datetime(self, value: datetime | None) -> str | None:
        return melbourne_iso(value)
