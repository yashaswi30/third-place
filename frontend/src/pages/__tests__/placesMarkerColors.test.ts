import { describe, expect, it } from "vitest";

import {
  CATEGORY_GROUPS,
  DEFAULT_PLACE_MARKER_COLOR,
  getPlaceMarkerBorderColor,
  getPlaceMarkerColor,
} from "../../components/placesMarkerColors";

describe("places marker colors", () => {
  const sidebarCategoryNames = [
    "bakery",
    "bar",
    "cafe",
    "education",
    "entertainment",
    "event_venue",
    "fast_food",
    "government",
    "hotel",
    "landmark",
    "library",
    "museum",
    "night_club",
    "other",
    "park",
    "playground",
    "recreation",
    "religious_place",
    "restaurant",
    "shopping",
  ] as const;

  it("returns mapped category color for known category", () => {
    expect(getPlaceMarkerColor("park")).toBe(CATEGORY_GROUPS.parks_and_recreation.color);
    expect(getPlaceMarkerColor("library")).toBe(CATEGORY_GROUPS.culture_and_learning.color);
  });

  it("covers all current sidebar categories with a category group", () => {
    const groupedCategories = Object.values(CATEGORY_GROUPS).flatMap(
      (group) => group.categories,
    );
    const missing = sidebarCategoryNames.filter((category) => !groupedCategories.includes(category));
    expect(missing).toEqual([]);
  });

  it("falls back to default color for unknown or missing categories", () => {
    expect(getPlaceMarkerColor("unknown_category")).toBe(
      DEFAULT_PLACE_MARKER_COLOR,
    );
    expect(getPlaceMarkerColor(undefined)).toBe(DEFAULT_PLACE_MARKER_COLOR);
    expect(getPlaceMarkerColor(null)).toBe(DEFAULT_PLACE_MARKER_COLOR);
  });

  it("returns mapped border colors for known categories", () => {
    expect(getPlaceMarkerBorderColor("park")).toBe(
      CATEGORY_GROUPS.parks_and_recreation.borderColor,
    );
    expect(getPlaceMarkerBorderColor("library")).toBe(
      CATEGORY_GROUPS.culture_and_learning.borderColor,
    );
  });
});
