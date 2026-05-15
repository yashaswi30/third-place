"""Pydantic response schemas for live pedestrian sensor data."""

from __future__ import annotations

from datetime import datetime, timezone

from pydantic import BaseModel, field_serializer


class PedestrianLiveSensor(BaseModel):
    """Live crowd status for a pedestrian sensor."""

    sensor_id: int
    sensor_description: str | None = None
    sensor_name: str | None = None
    latitude: float | None = None
    longitude: float | None = None
    total_count: int
    crowd_level: str
    colour: str
    vs_typical: str
    window_start: datetime | None = None
    window_end: datetime | None = None
    fetched_at: datetime | None = None

    @field_serializer("window_start", "window_end", "fetched_at", when_used="json")
    def _format_datetime(self, value: datetime | None) -> str | None:
        if value is None:
            return None
        # The ingestion job stores naive UTC datetimes. Tag them as UTC on the
        # way out so JS `new Date(...)` parses them as UTC instead of falling
        # back to the browser's local timezone (per the ES2017 spec, ISO
        # strings without an offset are treated as local).
        if value.tzinfo is None:
            value = value.replace(tzinfo=timezone.utc)
        return value.isoformat()
