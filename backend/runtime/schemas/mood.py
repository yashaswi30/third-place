"""Pydantic schemas for Epic 3 mood tag endpoints."""

from __future__ import annotations

from pydantic import BaseModel, Field, field_validator


class MoodTagOption(BaseModel):
    """A predefined mood tag option shown to users."""

    mood_id: int
    mood_name: str
    mood_emoji: str | None = None

    model_config = {"from_attributes": True}


class MoodTagSummary(BaseModel):
    """Aggregated mood tag count for a place."""

    tag_name: str
    mood_emoji: str | None = None
    count: int = Field(ge=0)


class MoodTagSubmitRequest(BaseModel):
    """Request body for submitting a place mood tag."""

    tag_name: str = Field(min_length=1, max_length=40)
    confirmed_present: bool = True
    user_lat: float = Field(ge=-90, le=90)
    user_lng: float = Field(ge=-180, le=180)

    @field_validator("tag_name")
    @classmethod
    def normalise_tag_name(cls, value: str) -> str:
        return value.strip().lower()

    @field_validator("confirmed_present")
    @classmethod
    def require_presence_confirmation(cls, value: bool) -> bool:
        if not value:
            raise ValueError("confirmed_present must be true")
        return value


class MoodTagSubmitResponse(BaseModel):
    """Response returned after a successful mood tag submission."""

    success: bool
    message: str
    place_id: str
    tag_name: str
    count: int
    distance_m: float | None = None
