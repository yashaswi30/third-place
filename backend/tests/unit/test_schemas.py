"""
Tests for Pydantic response schemas.

Validates serialisation round-trips, optional fields, and input validation
constraints (e.g. postcode length on WaitlistRequest).
"""

from __future__ import annotations

import pytest

from conftest import make_place, make_category, make_theme, make_locality

# Import schemas under test
from schemas.place import (
    NearbyAmenities,
    NearbyFurniture,
    NearbyToilet,
    PlaceDetail,
    PlaceHours,
    PlaceSummary,
    PopularPlace,
)
from schemas.mood import MoodTagOption, MoodTagSubmitRequest, MoodTagSummary
from schemas.locality import LocalityResponse, LocalitySuggestionResponse
from schemas.category import CategoryItem, ThemeGroup
from schemas.amenity import FurnitureResult, NearbyAmenitiesResponse, ToiletResult
from schemas.waitlist import WaitlistRequest, WaitlistResponse
from schemas.common import PaginatedResponse


# =========================================================================
# PlaceSummary
# =========================================================================

class TestPlaceSummary:
    def test_all_fields_populated(self):
        data = {
            "place_id": "ChIJ_001",
            "place_name": "Test Park",
            "category_name": "park",
            "theme_name": "Leisure/Recreation",
            "place_lat": "-37.81",
            "place_lng": "144.96",
            "place_address": "123 Test St",
            "place_rating": "4.5",
            "status": "OPERATIONAL",
            "locality_name": "Melbourne",
            "place_first_photo_ref": "photo_ref_123",
            "place_description": "A quiet public library.",
            "today_hours": "9AM-5PM",
            "mood_tags": [{"tag_name": "quiet", "mood_emoji": None, "count": 2}],
        }
        summary = PlaceSummary(**data)
        assert summary.place_id == "ChIJ_001"
        assert summary.place_rating == "4.5"
        assert summary.place_description == "A quiet public library."
        assert summary.today_hours == "9AM-5PM"
        assert summary.mood_tags[0].tag_name == "quiet"

    def test_optional_fields_default_to_none(self):
        summary = PlaceSummary(place_id="ChIJ_002")
        assert summary.place_name is None
        assert summary.category_name is None
        assert summary.place_rating is None

    def test_serialisation_round_trip(self):
        summary = PlaceSummary(place_id="ChIJ_003", place_name="Library")
        d = summary.model_dump()
        restored = PlaceSummary(**d)
        assert restored.place_id == "ChIJ_003"
        assert restored.place_name == "Library"


# =========================================================================
# PlaceDetail
# =========================================================================

class TestPlaceDetail:
    def test_hours_embedded(self):
        hours = PlaceHours(mon="9AM-5PM", tue="9AM-5PM")
        detail = PlaceDetail(
            place_id="ChIJ_004",
            hours=hours,
        )
        assert detail.hours.mon == "9AM-5PM"
        assert detail.hours.wed is None

    def test_nearby_amenities_embedded(self):
        nearby = NearbyAmenities(
            public_toilets=[
                NearbyToilet(toilet_id=1, address="Test St", distance_m=50.0)
            ],
            street_furniture=[
                NearbyFurniture(gis_id=100, asset_type="Seat", distance_m=30.0)
            ],
        )
        detail = PlaceDetail(place_id="ChIJ_005", nearby_amenities=nearby)
        dumped = detail.model_dump()
        assert len(dumped["nearby_amenities"]["public_toilets"]) == 1
        assert dumped["nearby_amenities"]["street_furniture"][0]["asset_type"] == "Seat"

    def test_all_none_still_serialises(self):
        detail = PlaceDetail(place_id="ChIJ_006")
        d = detail.model_dump()
        assert d["place_id"] == "ChIJ_006"
        assert d["place_name"] is None
        assert d["hours"] is None
        assert d["mood_tags"] == []


# =========================================================================
# Mood schemas
# =========================================================================

class TestMoodSchemas:
    def test_mood_tag_option_serialises(self):
        option = MoodTagOption(mood_id=1, mood_name="quiet", mood_emoji=None)
        assert option.model_dump() == {
            "mood_id": 1,
            "mood_name": "quiet",
            "mood_emoji": None,
        }

    def test_submit_request_normalises_tag_name(self):
        req = MoodTagSubmitRequest(
            tag_name=" Quiet ",
            confirmed_present=True,
            user_lat=-37.81,
            user_lng=144.96,
        )
        assert req.tag_name == "quiet"

    def test_submit_request_defaults_presence_confirmation(self):
        req = MoodTagSubmitRequest(
            tag_name="quiet",
            user_lat=-37.81,
            user_lng=144.96,
        )
        assert req.confirmed_present is True

    def test_submit_request_requires_presence_confirmation(self):
        with pytest.raises(Exception):
            MoodTagSubmitRequest(
                tag_name="quiet",
                confirmed_present=False,
                user_lat=-37.81,
                user_lng=144.96,
            )

    def test_mood_summary_uses_positive_count(self):
        summary = MoodTagSummary(tag_name="social", count=3)
        assert summary.count == 3

    def test_mood_summary_rejects_negative_count(self):
        with pytest.raises(Exception):
            MoodTagSummary(tag_name="social", count=-1)


# =========================================================================
# LocalityResponse
# =========================================================================

class TestLocalityResponse:
    def test_covered_flag(self):
        loc = LocalityResponse(
            locality_id=1,
            locality_name="Melbourne",
            postcode="3000",
            place_count=929,
            covered=True,
        )
        assert loc.covered is True

    def test_zero_places_uncovered(self):
        loc = LocalityResponse(
            locality_id=99,
            locality_name="Geelong",
            postcode="3220",
            place_count=0,
            covered=False,
        )
        assert loc.covered is False
        assert loc.place_count == 0

    def test_locality_suggestion_serialises_search_fields(self):
        suggestion = LocalitySuggestionResponse(
            locality_id=14,
            locality_name="Carlton",
            postcode="3053",
            label="Carlton, 3053",
            value="Carlton",
            place_count=176,
            covered=True,
            match_type="locality",
        )

        assert suggestion.model_dump() == {
            "locality_id": 14,
            "locality_name": "Carlton",
            "postcode": "3053",
            "label": "Carlton, 3053",
            "value": "Carlton",
            "place_count": 176,
            "covered": True,
            "match_type": "locality",
        }


# =========================================================================
# CategoryItem / ThemeGroup
# =========================================================================

class TestThemeGroup:
    def test_categories_list(self):
        group = ThemeGroup(
            theme_name="Leisure/Recreation",
            categories=[
                CategoryItem(category_id=9, category_name="park"),
                CategoryItem(category_id=10, category_name="playground"),
            ],
        )
        assert len(group.categories) == 2
        assert group.categories[0].category_name == "park"

    def test_empty_categories(self):
        group = ThemeGroup(theme_name="Empty Theme", categories=[])
        assert group.categories == []


# =========================================================================
# WaitlistRequest validation
# =========================================================================

class TestWaitlistRequest:
    def test_valid_request(self):
        req = WaitlistRequest(suburb="Geelong", postcode="3220", email="a@b.com")
        assert req.suburb == "Geelong"
        assert req.email == "a@b.com"

    def test_email_optional(self):
        req = WaitlistRequest(suburb="Ballarat", postcode="3350")
        assert req.email is None

    def test_postcode_too_short(self):
        with pytest.raises(Exception):  # Pydantic ValidationError
            WaitlistRequest(suburb="Test", postcode="30")

    def test_postcode_too_long(self):
        with pytest.raises(Exception):
            WaitlistRequest(suburb="Test", postcode="30001")

    def test_suburb_empty(self):
        with pytest.raises(Exception):
            WaitlistRequest(suburb="", postcode="3000")


class TestWaitlistResponse:
    def test_success_message(self):
        resp = WaitlistResponse(success=True, message="Registered")
        assert resp.success is True
        assert resp.message == "Registered"


# =========================================================================
# PaginatedResponse
# =========================================================================

class TestPaginatedResponse:
    def test_generic_with_place_summary(self):
        items = [PlaceSummary(place_id="A"), PlaceSummary(place_id="B")]
        paginated = PaginatedResponse[PlaceSummary](
            items=items, total=50, page=1, size=2
        )
        d = paginated.model_dump()
        assert d["total"] == 50
        assert len(d["items"]) == 2
        assert d["items"][0]["place_id"] == "A"

    def test_empty_page(self):
        paginated = PaginatedResponse[PlaceSummary](
            items=[], total=0, page=1, size=20
        )
        assert paginated.items == []
        assert paginated.total == 0


# =========================================================================
# Amenity schemas
# =========================================================================

class TestAmenitySchemas:
    def test_toilet_result(self):
        t = ToiletResult(toilet_id=1, wheelchair=True, baby_facil=False, distance_m=100.5)
        assert t.wheelchair is True
        assert t.distance_m == 100.5

    def test_furniture_result(self):
        f = FurnitureResult(gis_id=42, asset_type="Drinking Fountain", distance_m=55.3)
        assert f.asset_type == "Drinking Fountain"

    def test_nearby_response_defaults_empty(self):
        resp = NearbyAmenitiesResponse()
        assert resp.public_toilets == []
        assert resp.street_furniture == []
