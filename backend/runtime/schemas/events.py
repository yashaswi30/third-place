"""Pydantic response schemas for the events endpoint."""

from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, Field, field_serializer


class EventSession(BaseModel):
    """A single scheduled session for an event."""

    session_start: datetime
    session_end: datetime | None = None

    @field_serializer("session_start", when_used="json")
    def _format_session_start(self, value: datetime) -> str:
        return value.strftime("%Y-%m-%d %H:%M:%S")

    @field_serializer("session_end", when_used="json")
    def _format_session_end(self, value: datetime | None) -> str | None:
        if value is None:
            return None
        return value.strftime("%Y-%m-%d %H:%M:%S")


class EventVenue(BaseModel):
    """Venue details attached to an event."""

    venue_id: int
    venue_name: str | None = None
    venue_address: str | None = None
    venue_lat: float | None = None
    venue_lng: float | None = None
    locality_id: int | None = None


class EventItem(BaseModel):
    """Joined event payload returned by GET /api/events."""

    event_id: int
    place_id: str | None = None

    category_name: str | None = None
    name: str
    url: str | None = None
    description: str | None = None
    datetime_summary: str | None = None

    is_free: bool | None = None
    price_min: float | None = None
    price_max: float | None = None
    is_cancelled: bool | None = None
    is_sold_out: bool | None = None

    restrictions: str | None = None
    image_url: str | None = None

    venue: EventVenue | None = None
    sessions: list[EventSession] = Field(default_factory=list)
