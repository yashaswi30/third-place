"""Pydantic response schemas for place-related endpoints."""

from __future__ import annotations

from pydantic import BaseModel, Field

from schemas.mood import MoodTagSummary


class PlaceHours(BaseModel):
    """Opening hours for each day of the week."""

    mon: str | None = None
    tue: str | None = None
    wed: str | None = None
    thu: str | None = None
    fri: str | None = None
    sat: str | None = None
    sun: str | None = None


class PlaceSummary(BaseModel):
    """Compact place representation used in list views and map markers."""

    place_id: str
    place_name: str | None = None
    category_name: str | None = None
    theme_name: str | None = None
    place_lat: str | None = None
    place_lng: str | None = None
    place_address: str | None = None
    place_rating: str | None = None
    status: str | None = None
    locality_name: str | None = None
    place_first_photo_ref: str | None = None
    place_description: str | None = None
    hours: PlaceHours | None = None
    today_hours: str | None = None
    mood_tags: list[MoodTagSummary] = Field(default_factory=list)

    model_config = {"from_attributes": True}


class PopularPlace(BaseModel):
    """Place shown on the homepage carousel — no status/rating clutter."""

    place_id: str
    place_name: str | None = None
    category_name: str | None = None
    theme_name: str | None = None
    place_lat: str | None = None
    place_lng: str | None = None
    place_address: str | None = None
    place_rating: str | None = None
    place_first_photo_ref: str | None = None
    locality_name: str | None = None

    model_config = {"from_attributes": True}


class NearbyToilet(BaseModel):
    """Public toilet returned inside a place detail response."""

    toilet_id: int
    address: str | None = None
    lat: float | None = None
    lng: float | None = None
    wheelchair: bool | None = None
    baby_facil: bool | None = None
    distance_m: float | None = None


class NearbyFurniture(BaseModel):
    """Street furniture item returned inside a place detail response."""

    gis_id: int
    asset_type: str | None = None
    lat: float | None = None
    lng: float | None = None
    distance_m: float | None = None


class NearbyAmenities(BaseModel):
    """Grouped nearby amenities embedded in place detail."""

    public_toilets: list[NearbyToilet] = []
    street_furniture: list[NearbyFurniture] = []


class PlaceDetail(BaseModel):
    """Full place representation returned by the detail endpoint."""

    place_id: str
    place_name: str | None = None
    place_address: str | None = None
    place_lat: str | None = None
    place_lng: str | None = None
    place_rating: str | None = None
    place_total_reviews: str | None = None
    place_phone: str | None = None
    place_website: str | None = None
    place_description: str | None = None
    place_google_maps_url: str | None = None
    place_first_photo_ref: str | None = None
    category_name: str | None = None
    theme_name: str | None = None
    status: str | None = None
    locality_name: str | None = None
    postcode: str | None = None
    hours: PlaceHours | None = None
    nearby_amenities: NearbyAmenities | None = None
    mood_tags: list[MoodTagSummary] = Field(default_factory=list)

    model_config = {"from_attributes": True}
