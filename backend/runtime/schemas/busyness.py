"""Pydantic response schemas for place busyness data."""

from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, Field, field_serializer


class HistoricalBusyness(BaseModel):
    avg_count: float | None = Field(serialization_alias="avgCount")
    sample_count: int | None = Field(serialization_alias="sampleCount")
    is_reliable: bool = Field(serialization_alias="isReliable")


class LiveBusyness(BaseModel):
    total_count: int | None = Field(serialization_alias="totalCount")
    crowd_level: str | None = Field(serialization_alias="crowdLevel")
    colour: str | None = None
    vs_typical: str | None = Field(serialization_alias="vsTypical")
    fetched_at: datetime | None = Field(serialization_alias="fetchedAt")

    @field_serializer("fetched_at", when_used="json")
    def _format_fetched_at(self, value: datetime | None) -> str | None:
        if value is None:
            return None
        return value.isoformat()


class PlaceBusynessAvailable(BaseModel):
    has_busyness_data: bool = Field(default=True, serialization_alias="hasBusynessData")
    sensor_description: str | None = Field(serialization_alias="sensorDescription")
    distance_m: float | None = Field(serialization_alias="distanceM")
    proximity_label: str | None = Field(serialization_alias="proximityLabel")
    historical: HistoricalBusyness
    live: LiveBusyness


class PlaceBusynessUnavailable(BaseModel):
    has_busyness_data: bool = Field(default=False, serialization_alias="hasBusynessData")
