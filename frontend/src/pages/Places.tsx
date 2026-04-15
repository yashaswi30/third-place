/**
 * Places page — Explore third places with map + filterable sidebar.
 *
 * Data:
 *   - Place list:  TanStack Query → GET /api/places (paginated, filtered)
 *   - Categories:  TanStack Query → GET /api/categories (theme groups)
 *   - Geocoding:   Nominatim (unchanged from original)
 *
 * Map: react-leaflet (unchanged)
 * Loading: react-loading-skeleton
 * Notifications: sonner (error toasts)
 *
 * The "FILTER BY VIBE" concept is replaced with real category/theme
 * filters from the database since vibes don't exist in the schema.
 */

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import type { LatLngBoundsExpression, LatLngExpression } from "leaflet";
import L from "leaflet";
import { MapContainer, Marker, Popup, TileLayer, useMap } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import markerIcon2x from "leaflet/dist/images/marker-icon-2x.png";
import markerIcon from "leaflet/dist/images/marker-icon.png";
import markerShadow from "leaflet/dist/images/marker-shadow.png";

// Fix Leaflet default marker icons broken by Vite bundling.
// Vite rewrites asset URLs, so the built-in icon paths no longer resolve.
L.Icon.Default.mergeOptions({
  iconUrl: markerIcon,
  iconRetinaUrl: markerIcon2x,
  shadowUrl: markerShadow,
});
import { useQuery } from "@tanstack/react-query";
import Skeleton from "react-loading-skeleton";
import "react-loading-skeleton/dist/skeleton.css";
import { toast } from "sonner";


import { categoriesOptions, placesOptions } from "@/queries/places";
import type { PlaceSummary, PlacesParams } from "@/types/api";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const MELBOURNE_CBD: [number, number] = [-37.8136, 144.9631];
const DEFAULT_ZOOM = 14;

type NominatimResult = {
  lat: string;
  lon: string;
  display_name: string;
  boundingbox?: [string, string, string, string];
};

// ---------------------------------------------------------------------------
// Category styling (by theme)
// ---------------------------------------------------------------------------

const THEME_STYLES: Record<string, { bg: string; text: string; accent: string }> = {
  "Leisure/Recreation": { bg: "bg-[#e8efe8]", text: "text-[#4f6a55]", accent: "bg-[#66bb6a]" },
  "Place Of Assembly": { bg: "bg-[#e2ebff]", text: "text-[#4063a6]", accent: "bg-[#5f9efe]" },
  "Community Use": { bg: "bg-[#f9ecdf]", text: "text-[#b4692f]", accent: "bg-[#f39f5a]" },
  "Cafes and Restaurants": { bg: "bg-[#fff3e0]", text: "text-[#e65100]", accent: "bg-[#ff9800]" },
  "Entertainment": { bg: "bg-[#fce4ec]", text: "text-[#c62828]", accent: "bg-[#ef5350]" },
  "Place of Worship": { bg: "bg-[#f3e5f5]", text: "text-[#7b1fa2]", accent: "bg-[#ab47bc]" },
};

function getThemeStyle(themeName: string | null) {
  if (!themeName) return THEME_STYLES["Leisure/Recreation"];
  return THEME_STYLES[themeName] ?? { bg: "bg-[#f4f4f2]", text: "text-[#434a48]", accent: "bg-gray-400" };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const parseBounds = (bounds?: [string, string, string, string]) => {
  if (!bounds || bounds.length !== 4) return null;
  const [south, north, west, east] = bounds.map((value) => Number(value));
  if ([south, north, west, east].some((value) => Number.isNaN(value)))
    return null;
  return [
    [south, west],
    [north, east],
  ] as LatLngBoundsExpression;
};

const MapViewUpdater = ({
  center,
  zoom,
  bounds,
}: {
  center: LatLngExpression;
  zoom: number;
  bounds: LatLngBoundsExpression | null;
}) => {
  const map = useMap();

  useEffect(() => {
    if (bounds) {
      map.fitBounds(bounds, { padding: [32, 32] });
      return;
    }
    map.setView(center, zoom);
  }, [map, center, zoom, bounds]);

  return null;
};

// ---------------------------------------------------------------------------
// Skeleton loader
// ---------------------------------------------------------------------------

function PlaceListSkeleton() {
  return (
    <div className="mt-4 space-y-3">
      {Array.from({ length: 4 }).map((_, i) => (
        <div
          key={i}
          className="rounded-2xl border border-[#dfdfdc] bg-[#f7f7f5] p-3.5"
        >
          <Skeleton
            count={3}
            baseColor="#e8e5dd"
            highlightColor="#f0ede5"
          />
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Place card component
// ---------------------------------------------------------------------------

function PlaceCard({ place }: { place: PlaceSummary }) {
  const style = getThemeStyle(place.theme_name);

  return (
    <article className="overflow-hidden rounded-2xl border border-[#dfdfdc] bg-[#f7f7f5]">
      <div className="flex items-stretch">
        <div className={`w-1.5 ${style.accent}`} />
        <div className="flex w-full gap-3 p-3.5">
          {/* Rating badge instead of grey placeholder */}
          <div className="h-16 w-16 shrink-0 rounded-xl bg-[#eceae5] flex flex-col items-center justify-center">
            {place.place_rating ? (
              <>
                <span className="text-lg font-bold text-[#0f3b2f]">
                  {place.place_rating}
                </span>
                <span className="text-[9px] text-[#7f8a86] uppercase tracking-wider">
                  rating
                </span>
              </>
            ) : (
              <span className="text-2xl">📍</span>
            )}
          </div>
          <div className="min-w-0">
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-lg font-semibold text-[#202523]">
                {place.place_name}
              </h2>
              <span
                className={`rounded-full px-2 py-1 text-xs font-semibold whitespace-nowrap ${style.bg} ${style.text}`}
              >
                {place.category_name ?? "Place"}
              </span>
            </div>
            <p className="mt-1 text-sm leading-snug text-[#4a504f]">
              {place.place_address}
            </p>
            <p className="mt-2 text-sm text-[#705f4f]">
              {place.status === "OPERATIONAL" ? "Open" : place.status}
              {place.locality_name ? ` · ${place.locality_name}` : ""}
            </p>
          </div>
        </div>
      </div>
    </article>
  );
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

const Places = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const query = searchParams.get("query")?.trim() ?? "";

  // Map state (unchanged from original)
  const [mapCenter, setMapCenter] = useState<LatLngExpression>(MELBOURNE_CBD);
  const [mapZoom, setMapZoom] = useState(DEFAULT_ZOOM);
  const [mapBounds, setMapBounds] =
    useState<LatLngBoundsExpression | null>(null);
  const [searchInput, setSearchInput] = useState(query);
  const [resolvedLocation, setResolvedLocation] = useState("");
  const [statusMessage, setStatusMessage] = useState("");

  // Filter state
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [page, setPage] = useState(1);

  const locationTitle = query ? `${query} Commons` : "Melbourne CBD Commons";

  // Fetch categories for sidebar filter
  const { data: themes } = useQuery(categoriesOptions());

  // All unique categories flattened for filter pills
  const allCategories = useMemo(() => {
    if (!themes) return [];
    return themes.flatMap((t) =>
      t.categories.map((c) => ({
        ...c,
        theme_name: t.theme_name,
      })),
    );
  }, [themes]);

  // Build query params for the places endpoint
  const placesParams: PlacesParams = useMemo(
    () => ({
      page,
      size: 20,
      search: query || undefined,
      category: selectedCategory ?? undefined,
    }),
    [page, query, selectedCategory],
  );

  // Fetch places
  const {
    data: placesData,
    isPending: placesLoading,
    isError: placesError,
    error,
  } = useQuery(placesOptions(placesParams));

  const places = placesData?.items ?? [];
  const totalPages = placesData ? Math.ceil(placesData.total / placesData.size) : 0;

  // Error toast
  useEffect(() => {
    if (placesError && error) {
      toast.error(`Failed to load places: ${error.message}`);
    }
  }, [placesError, error]);

  // Sync search input with URL query param
  useEffect(() => {
    setSearchInput(query);
    setPage(1);
  }, [query]);

  // Nominatim geocoding (unchanged logic from original)
  useEffect(() => {
    if (!query) {
      setMapCenter(MELBOURNE_CBD);
      setMapZoom(DEFAULT_ZOOM);
      setMapBounds(null);
      setResolvedLocation("");
      setStatusMessage("");
      return;
    }

    const abortController = new AbortController();
    const searchLocation = async () => {
      setStatusMessage(`Searching for "${query}"...`);
      try {
        const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=au&q=${encodeURIComponent(
          query,
        )}`;
        const response = await fetch(url, { signal: abortController.signal });
        if (!response.ok) throw new Error("Nominatim request failed.");

        const results: NominatimResult[] = await response.json();
        if (!results.length) {
          setStatusMessage(`No location found for "${query}".`);
          setResolvedLocation("");
          return;
        }

        const result = results[0];
        const nextCenter: LatLngExpression = [
          Number(result.lat),
          Number(result.lon),
        ];
        if (
          Number.isNaN((nextCenter as [number, number])[0]) ||
          Number.isNaN((nextCenter as [number, number])[1])
        ) {
          throw new Error("Invalid coordinates from geocoding.");
        }

        setMapCenter(nextCenter);
        setMapZoom(15);
        setMapBounds(parseBounds(result.boundingbox));
        setResolvedLocation(result.display_name);
        setStatusMessage("");
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setStatusMessage(`Could not locate "${query}". Please try again.`);
        setResolvedLocation("");
      }
    };

    searchLocation();
    return () => abortController.abort();
  }, [query]);

  const handleSearch = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextQuery = searchInput.trim();
    if (!nextQuery) {
      setSearchParams({});
      return;
    }
    setSearchParams({ query: nextQuery });
  };

  // Map markers from real place data
  const markers = useMemo(
    () =>
      places
        .filter((p) => p.place_lat && p.place_lng)
        .map((p) => ({
          id: p.place_id,
          position: [
            Number(p.place_lat),
            Number(p.place_lng),
          ] as [number, number],
          name: p.place_name ?? "Place",
          category: p.category_name,
        })),
    [places],
  );

  return (
    <div className="px-6 pb-16 pt-28 md:px-12 lg:px-16">
      <div className="flex flex-col gap-6 md:flex-row">
          {/* Sidebar */}
          <section className="rounded-[28px] bg-[#ecece9] p-5 shadow-sm md:w-[380px] md:shrink-0">
            <h1 className="text-4xl font-bold text-[#315047]">
              {locationTitle}
            </h1>
            <p className="mt-3 text-xl text-[#5f6f6a]">
              Discover shared spaces in your local neighborhood.
            </p>

            {/* Category filter (replaces vibes) */}
            <p className="mt-8 text-xs font-semibold tracking-[0.22em] text-[#7f8a86]">
              FILTER BY CATEGORY
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                onClick={() => {
                  setSelectedCategory(null);
                  setPage(1);
                }}
                className={`rounded-full border px-3 py-1.5 text-sm font-medium transition ${
                  selectedCategory === null
                    ? "border-[#eea777] bg-[#eea777] text-[#6d3f21]"
                    : "border-[#e1e1de] bg-[#f4f4f2] text-[#434a48]"
                }`}
              >
                All
              </button>
              {allCategories.slice(0, 8).map((cat) => (
                <button
                  key={cat.category_id}
                  onClick={() => {
                    setSelectedCategory(cat.category_name);
                    setPage(1);
                  }}
                  className={`rounded-full border px-3 py-1.5 text-sm font-medium transition ${
                    selectedCategory === cat.category_name
                      ? "border-[#eea777] bg-[#eea777] text-[#6d3f21]"
                      : "border-[#e1e1de] bg-[#f4f4f2] text-[#434a48]"
                  }`}
                >
                  {cat.category_name}
                </button>
              ))}
            </div>

            {/* Search form */}
            <form
              onSubmit={handleSearch}
              className="mt-6 flex items-center rounded-full bg-[#dddddc] p-1.5"
            >
              <input
                type="text"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Enter a name..."
                className="w-full bg-transparent px-4 py-2 text-base text-[#3c4643] outline-none placeholder:text-[#9aa09f]"
              />
              <button
                type="submit"
                className="rounded-full bg-[#365f4a] px-6 py-2.5 text-base font-semibold text-white transition hover:bg-[#2f5240]"
              >
                Search
              </button>
            </form>

            {statusMessage && (
              <p className="mt-3 text-base text-[#8b5a38]">{statusMessage}</p>
            )}
            {resolvedLocation && (
              <p className="mt-2 text-base text-[#2d6a4f]">
                Map centered on {resolvedLocation}
              </p>
            )}

            {/* Place list */}
            <div className="mt-6 flex items-center justify-between">
              <p className="text-xs font-semibold tracking-[0.22em] text-[#7f8a86]">
                {placesData
                  ? `${placesData.total} PLACES FOUND`
                  : "NEARBY TODAY"}
              </p>
            </div>

            {placesLoading ? (
              <PlaceListSkeleton />
            ) : (
              <div className="mt-4 space-y-3">
                {places.length === 0 && (
                  <p className="text-sm text-[#7f8a86] italic">
                    No places found. Try a different search or category.
                  </p>
                )}
                {places.map((place) => (
                  <PlaceCard key={place.place_id} place={place} />
                ))}
              </div>
            )}

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="mt-6 flex items-center justify-center gap-3">
                <button
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page <= 1}
                  className="rounded-full border border-[#d9d4c7] bg-white px-4 py-2 text-sm disabled:opacity-40"
                >
                  ← Prev
                </button>
                <span className="text-sm text-[#7f8a86]">
                  {page} / {totalPages}
                </span>
                <button
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={page >= totalPages}
                  className="rounded-full border border-[#d9d4c7] bg-white px-4 py-2 text-sm disabled:opacity-40"
                >
                  Next →
                </button>
              </div>
            )}
          </section>

          {/* Map */}
          <div className="relative z-0 overflow-hidden rounded-2xl shadow-md md:flex-1">
            <MapContainer
              center={MELBOURNE_CBD}
              zoom={DEFAULT_ZOOM}
              scrollWheelZoom
              className="z-0 h-[85vh] min-h-[680px] w-full"
            >
              <MapViewUpdater
                center={mapCenter}
                zoom={mapZoom}
                bounds={mapBounds}
              />
              <TileLayer
                attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              />
              {markers.map((m) => (
                <Marker key={m.id} position={m.position}>
                  <Popup>
                    <strong>{m.name}</strong>
                    {m.category && (
                      <span className="block text-xs text-gray-500">
                        {m.category}
                      </span>
                    )}
                  </Popup>
                </Marker>
              ))}
            </MapContainer>
          </div>
        </div>
    </div>
  );
};

export default Places;
