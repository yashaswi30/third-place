"""Pydantic schemas for the waitlist endpoint."""

from __future__ import annotations

from pydantic import BaseModel, Field


class WaitlistRequest(BaseModel):
    """Payload for POST /api/waitlist."""

    suburb: str = Field(min_length=1, description="Suburb name")
    postcode: str = Field(min_length=4, max_length=4, description="4-digit Australian postcode")
    email: str | None = Field(default=None, description="Optional contact email")


class WaitlistResponse(BaseModel):
    """Confirmation returned after successful registration."""

    success: bool = True
    message: str
