"""Pydantic response schemas for locality endpoints."""

from __future__ import annotations

from pydantic import BaseModel


class LocalityResponse(BaseModel):
    """Locality with place count and coverage flag."""

    locality_id: int
    locality_name: str
    postcode: str
    place_count: int = 0
    covered: bool = True

    model_config = {"from_attributes": True}
