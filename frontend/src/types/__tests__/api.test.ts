/**
 * Tests for TypeScript API types.
 *
 * Validates that the type definitions are structurally correct
 * by creating typed objects — TypeScript compilation is the test.
 */

import { describe, expect, it } from "vitest";
import type {
  PlaceSummary,
  PlaceDetail,
  PlaceHours,
  PopularPlace,
  LocalityResponse,
  ThemeGroup,
  CategoryItem,
  WaitlistRequest,
  WaitlistResponse,
  PaginatedResponse,
  PlacesParams,
  AmenityParams,
  NearbyAmenitiesResponse,
} from "@/types/api";

describe("API types", () => {
  it("PlaceSummary allows null fields", () => {
    const place: PlaceSummary = {
      place_id: "test",
      place_name: null,
      category_name: null,
      theme_name: null,
      place_lat: null,
      place_lng: null,
      place_address: null,
      place_rating: null,
      status: null,
      locality_name: null,
      place_first_photo_ref: null,
    };
    expect(place.place_id).toBe("test");
  });

  it("PaginatedResponse wraps items", () => {
    const response: PaginatedResponse<PlaceSummary> = {
      items: [],
      total: 0,
      page: 1,
      size: 20,
    };
    expect(response.items).toHaveLength(0);
  });

  it("ThemeGroup contains categories", () => {
    const group: ThemeGroup = {
      theme_name: "Leisure",
      categories: [{ category_id: 1, category_name: "park" }],
    };
    expect(group.categories).toHaveLength(1);
  });

  it("WaitlistRequest has required fields", () => {
    const req: WaitlistRequest = {
      suburb: "Geelong",
      postcode: "3220",
    };
    expect(req.email).toBeUndefined();
  });

  it("PlacesParams allows optional filters", () => {
    const params: PlacesParams = { page: 1 };
    expect(params.category).toBeUndefined();
  });

  it("AmenityParams requires lat and lng", () => {
    const params: AmenityParams = { lat: -37.81, lng: 144.96 };
    expect(params.radius).toBeUndefined();
  });

  it("PlaceDetail includes hours and amenities", () => {
    const hours: PlaceHours = {
      mon: "9AM-5PM",
      tue: null,
      wed: null,
      thu: null,
      fri: null,
      sat: null,
      sun: null,
    };
    const detail: PlaceDetail = {
      place_id: "test",
      place_name: "Library",
      place_address: null,
      place_lat: null,
      place_lng: null,
      place_rating: "4.5",
      place_total_reviews: "100",
      place_phone: null,
      place_website: null,
      place_description: null,
      place_google_maps_url: null,
      place_first_photo_ref: null,
      category_name: "library",
      theme_name: "Assembly",
      status: "OPERATIONAL",
      locality_name: "Melbourne",
      postcode: "3000",
      hours,
      nearby_amenities: null,
      mood_tags: [],
    };
    expect(detail.hours?.mon).toBe("9AM-5PM");
  });

  it("PopularPlace has photo ref field", () => {
    const p: PopularPlace = {
      place_id: "test",
      place_name: null,
      category_name: null,
      theme_name: null,
      place_lat: null,
      place_lng: null,
      place_address: null,
      place_rating: null,
      place_first_photo_ref: "ref_123",
      locality_name: null,
    };
    expect(p.place_first_photo_ref).toBe("ref_123");
  });

  it("LocalityResponse has coverage flag", () => {
    const loc: LocalityResponse = {
      locality_id: 1,
      locality_name: "Melbourne",
      postcode: "3000",
      place_count: 929,
      covered: true,
    };
    expect(loc.covered).toBe(true);
  });

  it("NearbyAmenitiesResponse has both lists", () => {
    const resp: NearbyAmenitiesResponse = {
      public_toilets: [],
      street_furniture: [],
    };
    expect(resp.public_toilets).toHaveLength(0);
  });

  it("WaitlistResponse has success flag", () => {
    const resp: WaitlistResponse = {
      success: true,
      message: "Registered",
    };
    expect(resp.success).toBe(true);
  });

  it("CategoryItem has id and name", () => {
    const cat: CategoryItem = { category_id: 9, category_name: "park" };
    expect(cat.category_name).toBe("park");
  });
});
