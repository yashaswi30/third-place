"""Pydantic schemas for events endpoints."""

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
    """Event payload returned by public/community events APIs."""

    event_id: int
    place_id: str | None = None
    source: str | None = None

    category_name: str | None = None
    name: str
    event_title: str | None = None
    event_location: str | None = None
    url: str | None = None
    description: str | None = None
    datetime_summary: str | None = None

    is_free: bool | None = None
    price: float | None = None
    is_all_ages: bool | None = None
    price_min: float | None = None
    price_max: float | None = None
    is_cancelled: bool | None = None
    is_sold_out: bool | None = None

    restrictions: str | None = None
    image_url: str | None = None

    venue: EventVenue | None = None
    sessions: list[EventSession] = Field(default_factory=list)


class CreateCommunityEventRequest(BaseModel):
    """Payload for creating a community event."""

    title: str
    location_name: str
    location_type: str
    place_id: str | None = None
    venue_id: int | None = None
    category_name: str
    description: str
    event_date: str
    start_time: str
    end_time: str
    is_free: bool
    price: float | None = None
    all_ages: bool
    restriction_text: str | None = None
    image_url: str | None = None


class EventLocationOption(BaseModel):
    """Selectable event location option for create-event form."""

    id: str
    label: str
    location_type: str
    place_id: str | None = None
    venue_id: int | None = None
    address: str | None = None
