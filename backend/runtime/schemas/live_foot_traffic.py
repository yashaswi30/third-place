"""Pydantic response schemas for the live foot-traffic endpoint."""

from __future__ import annotations

from pydantic import BaseModel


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
    window_start: str | None = None
    window_end: str | None = None
    fetched_at: str | None = None
