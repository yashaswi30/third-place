"""Pydantic response schemas for historical pedestrian traffic data."""

from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, Field, field_serializer

from time_utils import melbourne_iso


class HistoricalTrafficHour(BaseModel):
    hour: int = Field(ge=0, le=23)
    avg_count: float
    sample_count: int
    last_calculated: datetime | None = None

    @field_serializer("last_calculated", when_used="json")
    def _format_last_calculated(self, value: datetime | None) -> str | None:
        return melbourne_iso(value)


class HistoricalTrafficDay(BaseModel):
    day_of_week: int = Field(ge=0, le=6)
    hours: list[HistoricalTrafficHour]


class HistoricalTrafficResponse(BaseModel):
    sensor_id: int
    sensor_description: str | None = None
    distance_m: float | None = None
    proximity_label: str | None = None
    days: list[HistoricalTrafficDay]
