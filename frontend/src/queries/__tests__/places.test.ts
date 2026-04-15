/**
 * Tests for TanStack Query option factories.
 */

import { describe, expect, it } from "vitest";
import {
  popularPlacesOptions,
  placesOptions,
  placeDetailOptions,
  localitiesOptions,
  categoriesOptions,
} from "@/queries/places";

describe("popularPlacesOptions", () => {
  it("uses correct query key", () => {
    const opts = popularPlacesOptions(6);
    expect(opts.queryKey).toEqual(["popular-places", 6]);
  });

  it("reflects custom limit in key", () => {
    const opts = popularPlacesOptions(3);
    expect(opts.queryKey).toEqual(["popular-places", 3]);
  });

  it("has a queryFn", () => {
    const opts = popularPlacesOptions();
    expect(typeof opts.queryFn).toBe("function");
  });
});

describe("placesOptions", () => {
  it("includes params in query key", () => {
    const params = { page: 2, size: 10, category: "library" };
    const opts = placesOptions(params);
    expect(opts.queryKey).toEqual(["places", params]);
  });

  it("preserves previous data via placeholderData", () => {
    const opts = placesOptions({ page: 1, size: 20 });
    expect(opts.placeholderData).toBeDefined();
  });
});

describe("placeDetailOptions", () => {
  it("is disabled when id is empty", () => {
    const opts = placeDetailOptions("");
    expect(opts.enabled).toBe(false);
  });

  it("is enabled when id is provided", () => {
    const opts = placeDetailOptions("ChIJ_TEST");
    expect(opts.enabled).toBe(true);
  });
});

describe("localitiesOptions", () => {
  it("has staleTime Infinity for static data", () => {
    const opts = localitiesOptions();
    expect(opts.staleTime).toBe(Infinity);
  });
});

describe("categoriesOptions", () => {
  it("has staleTime Infinity for static data", () => {
    const opts = categoriesOptions();
    expect(opts.staleTime).toBe(Infinity);
  });
});
