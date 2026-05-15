"""Pydantic response schemas for live pedestrian sensor data."""

from __future__ import annotations

from datetime import datetime
from zoneinfo import ZoneInfo

from pydantic import BaseModel, field_serializer

# The pedestrian-live ingestion job (see `jobs/pedestrian_live.py`) calls
# `_naive_melbourne(...)` on every window_start / window_end / fetched_at value
# before insert, so the database column holds a *naive Melbourne local* time.
# We tag it with the Melbourne offset on the way out so the wire format is
# unambiguous (e.g. "+10:00" / "+11:00" during DST) and JS `new Date(...)`
# parses it to the correct UTC instant instead of treating the naive string as
# either client-local or UTC.
_MELBOURNE_TZ = ZoneInfo("Australia/Melbourne")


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
        if value.tzinfo is None:
            value = value.replace(tzinfo=_MELBOURNE_TZ)
        return value.isoformat()
