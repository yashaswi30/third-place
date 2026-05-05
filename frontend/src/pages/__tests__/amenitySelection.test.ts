import { describe, expect, it } from "vitest";

import {
  buildAmenityChips,
  getAmenityTypeRingColor,
  normalizeAmenityType,
  toggleAmenitySelection,
} from "../../components/amenitySelection";

describe("amenity selection helpers", () => {
  it("normalizes street furniture types into stable keys", () => {
    expect(normalizeAmenityType("Drinking Fountain")).toBe("drinking_fountain");
    expect(normalizeAmenityType("  Bench Seat  ")).toBe("bench_seat");
    expect(normalizeAmenityType("")).toBe("street_furniture_other");
    expect(normalizeAmenityType(null)).toBe("street_furniture_other");
  });

  it("builds dynamic chip list from backend amenities", () => {
    const chips = buildAmenityChips({
      hasPublicToilets: true,
      streetFurnitureTypes: [
        "Drinking Fountain",
        "Bench Seat",
        "Drinking Fountain",
      ],
    });

    expect(chips.map((chip) => chip.type)).toEqual([
      "public_toilet",
      "drinking_fountain",
      "bench_seat",
    ]);
    expect(chips[0].label).toBe("Public Toilet");
  });

  it("toggles amenity selections with multi-select semantics", () => {
    expect(toggleAmenitySelection([], "public_toilet")).toEqual([
      "public_toilet",
    ]);
    expect(toggleAmenitySelection(["public_toilet"], "public_toilet")).toEqual(
      [],
    );
    expect(toggleAmenitySelection(["public_toilet"], "drinking_fountain")).toEqual(
      ["public_toilet", "drinking_fountain"],
    );
  });

  it("provides high-contrast ring colors for known and fallback amenity types", () => {
    expect(getAmenityTypeRingColor("public_toilet")).toBe("#8b5a2b");
    expect(getAmenityTypeRingColor("drinking_fountain")).toBe("#1f5fbf");
    expect(getAmenityTypeRingColor("unknown_type")).toBe("#4b5563");
  });
});
