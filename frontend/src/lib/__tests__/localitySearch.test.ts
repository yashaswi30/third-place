import { describe, expect, it } from "vitest";
import type { LocalitySuggestion } from "@/types/api";
import {
  getGeocodeQueryFromSuggestion,
  isMelbourneCbdAlias,
  matchesSuggestion,
  normalizeLocalityInput,
} from "@/lib/localitySearch";

const carlton: LocalitySuggestion = {
  locality_id: 1,
  locality_name: "Carlton",
  postcode: "3053",
  label: "Carlton, 3053",
  value: "Carlton",
  place_count: 12,
  covered: true,
  match_type: "locality",
};

const melbourne: LocalitySuggestion = {
  locality_id: 2,
  locality_name: "Melbourne",
  postcode: "3000",
  label: "Melbourne, 3000",
  value: "Melbourne",
  place_count: 40,
  covered: true,
  match_type: "locality",
};

describe("localitySearch", () => {
  it("normalizeLocalityInput trims whitespace", () => {
    expect(normalizeLocalityInput("  Carlton  ")).toBe("Carlton");
  });

  it("isMelbourneCbdAlias accepts melbourne variants", () => {
    expect(isMelbourneCbdAlias("melbourne")).toBe(true);
    expect(isMelbourneCbdAlias("Melbourne CBD")).toBe(true);
    expect(isMelbourneCbdAlias("Carlton")).toBe(false);
  });

  it("matchesSuggestion is case-insensitive on locality name", () => {
    expect(matchesSuggestion("carlton", [carlton])).toEqual(carlton);
    expect(matchesSuggestion("CARLTON", [carlton])).toEqual(carlton);
  });

  it("matchesSuggestion accepts postcode", () => {
    expect(matchesSuggestion("3053", [carlton])).toEqual(carlton);
  });

  it("matchesSuggestion resolves melbourne cbd alias", () => {
    expect(matchesSuggestion("melbourne cbd", [melbourne, carlton])).toEqual(
      melbourne,
    );
  });

  it("matchesSuggestion returns null for unknown input", () => {
    expect(matchesSuggestion("Sydney", [carlton])).toBeNull();
    expect(matchesSuggestion("Carl", [carlton])).toBeNull();
  });

  it("getGeocodeQueryFromSuggestion returns postcode", () => {
    expect(getGeocodeQueryFromSuggestion(carlton)).toBe("3053");
    expect(getGeocodeQueryFromSuggestion(melbourne)).toBe("3000");
  });
});
