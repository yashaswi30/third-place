"""Pydantic response schema for the suburb-stats endpoint."""

from __future__ import annotations

from pydantic import BaseModel


class SuburbAmenities(BaseModel):
    """Aggregated amenity counts for a locality."""

    cafes: int = 0
    parks: int = 0
    libraries: int = 0
    seats: int = 0
    fountains: int = 0
    toilets: int = 0


class SuburbStatsResponse(BaseModel):
    """Statistics snapshot for a single suburb/locality."""

    suburb_name: str
    postcode: str
    amenities: SuburbAmenities
