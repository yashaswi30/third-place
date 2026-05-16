<<<<<<< HEAD
"""Pydantic response schemas for historical pedestrian traffic data."""

from __future__ import annotations

from datetime import datetime
from zoneinfo import ZoneInfo

from pydantic import BaseModel, Field, field_serializer

_MELBOURNE_TZ = ZoneInfo("Australia/Melbourne")
=======
"""Pydantic models for CSV-backed historical pedestrian traffic by place."""

from __future__ import annotations

from pydantic import BaseModel, Field
>>>>>>> 9fe72cd (Feat: historical traffic chart with csv data on place detail page)


class HistoricalTrafficHour(BaseModel):
    hour: int = Field(ge=0, le=23)
    avg_count: float
    sample_count: int
<<<<<<< HEAD
    last_calculated: datetime | None = None

    @field_serializer("last_calculated", when_used="json")
    def _format_last_calculated(self, value: datetime | None) -> str | None:
        if value is None:
            return None
        if value.tzinfo is None:
            value = value.replace(tzinfo=_MELBOURNE_TZ)
        return value.isoformat()
=======
    last_calculated: str | None = None
>>>>>>> 9fe72cd (Feat: historical traffic chart with csv data on place detail page)


class HistoricalTrafficDay(BaseModel):
    day_of_week: int = Field(ge=0, le=6)
    hours: list[HistoricalTrafficHour]


class HistoricalTrafficResponse(BaseModel):
    sensor_id: int
<<<<<<< HEAD
    sensor_description: str | None = None
    distance_m: float | None = None
    proximity_label: str | None = None
=======
    sensor_description: str
    distance_m: float
    proximity_label: str
>>>>>>> 9fe72cd (Feat: historical traffic chart with csv data on place detail page)
    days: list[HistoricalTrafficDay]
