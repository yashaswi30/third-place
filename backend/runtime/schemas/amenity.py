"""Pydantic response schemas for nearby-amenities endpoint."""

from __future__ import annotations

from pydantic import BaseModel


class ToiletResult(BaseModel):
    """Public toilet within search radius."""

    toilet_id: int
    address: str | None = None
    lat: float | None = None
    lng: float | None = None
    wheelchair: bool | None = None
    baby_facil: bool | None = None
    distance_m: float | None = None


class FurnitureResult(BaseModel):
    """Street furniture within search radius."""

    gis_id: int
    asset_type: str | None = None
    lat: float | None = None
    lng: float | None = None
    distance_m: float | None = None


class NearbyAmenitiesResponse(BaseModel):
    """Top-level response grouping toilets and furniture."""

    public_toilets: list[ToiletResult] = []
    street_furniture: list[FurnitureResult] = []
