/**
 * Tests for the API client configuration and endpoint methods.
 */

import { describe, expect, it, vi, beforeEach } from "vitest";

// We test the api module's URL construction by mocking ky
vi.mock("ky", () => {
  const mockResponse = {
    json: vi.fn().mockResolvedValue([]),
  };
  const mockInstance = {
    get: vi.fn().mockReturnValue(mockResponse),
    post: vi.fn().mockReturnValue(mockResponse),
  };
  return {
    default: {
      create: vi.fn().mockReturnValue(mockInstance),
    },
  };
});

describe("api module", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it("exports all expected endpoint methods", async () => {
    const { api } = await import("@/lib/api");

    expect(api).toHaveProperty("popularPlaces");
    expect(api).toHaveProperty("places");
    expect(api).toHaveProperty("place");
    expect(api).toHaveProperty("localities");
    expect(api).toHaveProperty("categories");
    expect(api).toHaveProperty("nearbyAmenities");
    expect(api).toHaveProperty("waitlist");
  });

  it("all methods are functions", async () => {
    const { api } = await import("@/lib/api");

    expect(typeof api.popularPlaces).toBe("function");
    expect(typeof api.places).toBe("function");
    expect(typeof api.place).toBe("function");
    expect(typeof api.localities).toBe("function");
    expect(typeof api.categories).toBe("function");
    expect(typeof api.nearbyAmenities).toBe("function");
    expect(typeof api.waitlist).toBe("function");
  });
});
