"""Pydantic schemas for events endpoints."""

from __future__ import annotations

from datetime import datetime

from pydantic import AliasChoices, BaseModel, Field, field_serializer, field_validator

from time_utils import melbourne_iso

# Maximum ticket/entry price for community events (AUD). Matches DB headroom
# (Numeric(10, 2)) but keeps user-facing values realistic.
MAX_COMMUNITY_EVENT_PRICE = 1_000.0


class EventSession(BaseModel):
    """A single scheduled session for an event."""

    session_start: datetime
    session_end: datetime | None = None

    @field_serializer("session_start", when_used="json")
    def _format_session_start(self, value: datetime) -> str:
        return melbourne_iso(value) or ""

    @field_serializer("session_end", when_used="json")
    def _format_session_end(self, value: datetime | None) -> str | None:
        return melbourne_iso(value)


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
    max_attendees: int | None = None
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

    title: str = Field(min_length=1, max_length=180, validation_alias=AliasChoices("title", "event_title"))
    location_name: str = Field(default="", max_length=180)
    location_type: str = Field(default="", max_length=20)
    place_id: str | None = None
    venue_id: int | None = Field(default=None, validation_alias=AliasChoices("venue_id", "book_venue_id"))
    locality_id: int | None = None
    category_name: str = Field(min_length=1, max_length=120)
    description: str = Field(
        min_length=1,
        max_length=2000,
        validation_alias=AliasChoices("description", "event_desc"),
    )
    event_date: str = Field(min_length=10, max_length=10)
    start_time: str = Field(min_length=5, max_length=5)
    end_time: str = Field(min_length=5, max_length=5)
    is_free: bool
    price: float | None = Field(default=None, ge=0, le=MAX_COMMUNITY_EVENT_PRICE)
    all_ages: bool
    restriction_text: str | None = Field(default=None, max_length=180)
    max_attendees: int | None = Field(default=None, ge=1, le=100000)
    image_url: str | None = None

    @field_validator(
        "title",
        "location_name",
        "location_type",
        "category_name",
        "description",
        "event_date",
        "start_time",
        "end_time",
        mode="before",
    )
    @classmethod
    def _strip_required_strings(cls, value: object) -> object:
        if isinstance(value, str):
            return value.strip()
        return value

    @field_validator("place_id", "restriction_text", "image_url", mode="before")
    @classmethod
    def _strip_optional_strings(cls, value: object) -> object:
        if isinstance(value, str):
            stripped = value.strip()
            return stripped or None
        return value


class CreateCommunityEventResponse(BaseModel):
    """Response for successful community event creation."""

    event: EventItem
    creator_code: str


class VerifyCommunityEventCreatorRequest(BaseModel):
    """Payload for checking if creator can modify an event."""

    creator_code: str


class UpdateCommunityEventRequest(BaseModel):
    """Payload for updating an existing community event."""

    creator_code: str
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


class CancelCommunityEventRequest(BaseModel):
    """Payload for cancelling a community event."""

    creator_code: str


class EventLocationOption(BaseModel):
    """Selectable event location option for create-event form."""

    id: str
    label: str
    location_type: str
    place_id: str | None = None
    venue_id: int | None = None
    address: str | None = None
