/**
 * TanStack Query option factories for all API endpoints.
 *
 * Uses the `queryOptions` helper for type-safe, reusable query definitions.
 * Components consume these via `useQuery(popularPlacesOptions())`.
 */

import { queryOptions } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type {
  AmenityParams,
  LiveFootTrafficSensor,
  MoodOption,
  PlaceSummary,
  PlacesParams,
} from "@/types/api";

const MAP_PAGE_SIZE = 100;

// ---------------------------------------------------------------------------
// Places
// ---------------------------------------------------------------------------

export const moodTagsOptions = () =>
  queryOptions({
    queryKey: ["mood-tags"] as const,
    queryFn: () => api.moodTags(),
    staleTime: Infinity,
  });
export const popularPlacesOptions = (limit = 6) =>
  queryOptions({
    queryKey: ["popular-places", limit] as const,
    queryFn: () => api.popularPlaces(limit),
  });

export const placesOptions = (params: PlacesParams) =>
  queryOptions({
    queryKey: ["places", params] as const,
    queryFn: () => api.places(params),
    placeholderData: (prev) => prev, // Keep previous data while refetching
  });

type MapPlacesFilterParams = Omit<PlacesParams, "page" | "size">;

export const mapPlacesOptions = (params: MapPlacesFilterParams) =>
  queryOptions({
    queryKey: ["places", "map", params] as const,
    queryFn: async (): Promise<PlaceSummary[]> => {
      const firstPage = await api.places({
        ...params,
        page: 1,
        size: MAP_PAGE_SIZE,
      });
      const totalPages = Math.ceil(firstPage.total / firstPage.size);
      if (totalPages <= 1) {
        return firstPage.items;
      }

      const remainingPages = await Promise.all(
        Array.from({ length: totalPages - 1 }, (_, index) =>
          api.places({ ...params, page: index + 2, size: MAP_PAGE_SIZE }),
        ),
      );

      return [
        ...firstPage.items,
        ...remainingPages.flatMap((page) => page.items),
      ];
    },
  });

export const placeDetailOptions = (id: string) =>
  queryOptions({
    queryKey: ["places", "detail", id] as const,
    queryFn: () => api.place(id),
    enabled: !!id,
  });

export const placeHistoricalTrafficOptions = (id: string) =>
  queryOptions({
    queryKey: ["places", "detail", id, "historical-traffic"] as const,
    queryFn: () => api.placeHistoricalTraffic(id),
    enabled: !!id,
    staleTime: Infinity,
  });

export const pedestrianLiveSensorOptions = (sensorId: number) =>
  queryOptions({
    queryKey: ["pedestrian-live", "sensor", sensorId] as const,
    queryFn: () => api.pedestrianLiveSensor(sensorId),
    enabled: Number.isFinite(sensorId) && sensorId > 0,
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
  });

// ---------------------------------------------------------------------------
// Reference data (rarely changes → staleTime: Infinity)
// ---------------------------------------------------------------------------

export const localitiesOptions = () =>
  queryOptions({
    queryKey: ["localities"] as const,
    queryFn: api.localities,
    staleTime: Infinity,
  });

export const categoriesOptions = () =>
  queryOptions({
    queryKey: ["categories"] as const,
    queryFn: api.categories,
    staleTime: Infinity,
  });

// ---------------------------------------------------------------------------
// Amenities + Suburb Stats
// ---------------------------------------------------------------------------

export const nearbyAmenitiesOptions = (params: AmenityParams, enabled = true) =>
  queryOptions({
    queryKey: ["nearby-amenities", params] as const,
    queryFn: () => api.nearbyAmenities(params),
    enabled,
    staleTime: 60_000, // Amenity data stable for 1 minute
  });

export const suburbStatsOptions = (query: string) =>
  queryOptions({
    queryKey: ["suburb-stats", query] as const,
    queryFn: () => api.suburbStats(query),
    enabled: query.length > 0,
    staleTime: 300_000, // Stats stable for 5 minutes
  });

// ---------------------------------------------------------------------------
// Live foot traffic (mock CSV-backed)
// ---------------------------------------------------------------------------

/** Sensor readings shown when "Show Pedestrian Traffic" is toggled on. */
export const liveFootTrafficOptions = (enabled = true) =>
  queryOptions({
    queryKey: ["pedestrian-live"] as const,
    queryFn: (): Promise<LiveFootTrafficSensor[]> => api.liveFootTraffic(),
    enabled,
    staleTime: 900_000, // 15 min — used between mounts / when refetchInterval pauses
    refetchInterval: 5 * 60_000, // Auto-refresh every 5 minutes while the layer is on
  });

import type { PlaceDetail } from "@/types/api";

const API_BASE_URL = import.meta.env.VITE_API_URL ?? "http://localhost:8000";

export const placeDetailOption = (placeId: string | null) => ({
  queryKey: ["place-detail", placeId],
  enabled: Boolean(placeId),
  queryFn: async (): Promise<PlaceDetail> => {
    if (!placeId) {
      throw new Error("Missing place id");
    }

    const response = await fetch(
      `${API_BASE_URL}/api/places/${encodeURIComponent(placeId)}`,
    );

    if (!response.ok) {
      throw new Error(`Failed to load place detail: ${response.status}`);
    }

    return response.json();
  },
});
