import { describe, expect, it } from "vitest";

import {
  CATEGORY_MARKER_COLORS,
  DEFAULT_PLACE_MARKER_COLOR,
  getPlaceCardColors,
  getSelectedCategoryLegendItems,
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
    expect(getPlaceMarkerColor("park")).toBe(CATEGORY_MARKER_COLORS.park);
    expect(getPlaceMarkerColor("library")).toBe(CATEGORY_MARKER_COLORS.library);
  });

  it("covers all current sidebar categories with explicit color keys", () => {
    const missing = sidebarCategoryNames.filter(
      (category) => !(category in CATEGORY_MARKER_COLORS),
    );
    expect(missing).toEqual([]);
  });

  it("falls back to default color for unknown or missing categories", () => {
    expect(getPlaceMarkerColor("unknown_category")).toBe(
      DEFAULT_PLACE_MARKER_COLOR,
    );
    expect(getPlaceMarkerColor(undefined)).toBe(DEFAULT_PLACE_MARKER_COLOR);
    expect(getPlaceMarkerColor(null)).toBe(DEFAULT_PLACE_MARKER_COLOR);
  });

  it("builds legend items from selected categories with deduplicated order", () => {
    expect(
      getSelectedCategoryLegendItems([
        "park",
        "library",
        "park",
        "unknown_category",
      ]),
    ).toEqual([
      { category: "park", color: CATEGORY_MARKER_COLORS.park },
      { category: "library", color: CATEGORY_MARKER_COLORS.library },
      { category: "unknown_category", color: DEFAULT_PLACE_MARKER_COLOR },
    ]);
  });

  it("uses the same mapped category color for card accent and label text", () => {
    const colors = getPlaceCardColors("park");
    expect(colors.accent).toBe(CATEGORY_MARKER_COLORS.park);
    expect(colors.labelText).toBe(CATEGORY_MARKER_COLORS.park);
  });
});
