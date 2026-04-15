/**
 * TanStack Query option factories for all API endpoints.
 *
 * Uses the `queryOptions` helper for type-safe, reusable query definitions.
 * Components consume these via `useQuery(popularPlacesOptions())`.
 */

import { queryOptions } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { PlacesParams } from "@/types/api";

// ---------------------------------------------------------------------------
// Places
// ---------------------------------------------------------------------------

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

export const placeDetailOptions = (id: string) =>
  queryOptions({
    queryKey: ["places", "detail", id] as const,
    queryFn: () => api.place(id),
    enabled: !!id,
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
