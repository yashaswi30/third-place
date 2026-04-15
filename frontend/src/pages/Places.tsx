/**
 * Places page — Explore third places with map + filterable sidebar.
 *
 * Data:
 *   - Place list:     TanStack Query → GET /api/places (paginated, filtered)
 *   - Categories:     TanStack Query → GET /api/categories (theme groups)
 *   - Amenities:      TanStack Query → GET /api/nearby-amenities (PostGIS)
 *   - Geocoding:      Nominatim (unchanged)
 *
 * Map: react-leaflet with custom colored pin icons
 * Loading: react-loading-skeleton
 * Notifications: sonner (error toasts)
 */

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import L from "leaflet";
import type { LatLngBoundsExpression, LatLngExpression } from "leaflet";
import L from "leaflet";
import { MapContainer, Marker, Popup, TileLayer, useMap } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import markerIcon2x from "leaflet/dist/images/marker-icon-2x.png";
import markerIcon from "leaflet/dist/images/marker-icon.png";
import markerShadow from "leaflet/dist/images/marker-shadow.png";

// Fix Leaflet default marker icons broken by Vite bundling.
L.Icon.Default.mergeOptions({
  iconUrl: markerIcon,
  iconRetinaUrl: markerIcon2x,
  shadowUrl: markerShadow,
});

import { useQuery } from "@tanstack/react-query";
import Skeleton from "react-loading-skeleton";
import "react-loading-skeleton/dist/skeleton.css";
import { toast } from "sonner";

import {
  categoriesOptions,
  nearbyAmenitiesOptions,
  placesOptions,
} from "@/queries/places";
import type { PlaceSummary, PlacesParams } from "@/types/api";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const MELBOURNE_CBD: [number, number] = [-37.8136, 144.9631];
const DEFAULT_ZOOM = 14;
const AMENITY_RADIUS = 2000; // metres

type NominatimResult = {
  lat: string;
  lon: string;
  display_name: string;
  boundingbox?: [string, string, string, string];
};

// ---------------------------------------------------------------------------
// Custom colored map pins (SVG-based L.divIcon)
// ---------------------------------------------------------------------------

const createPinIcon = (color: string, size: number) =>
  L.divIcon({
    className: "",
    iconSize: [size, size],
    iconAnchor: [size / 2, size],
    popupAnchor: [0, -size],
    html: `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="${color}" xmlns="http://www.w3.org/2000/svg">
      <path d="M12 0C7.03 0 3 4.03 3 9c0 6.75 9 15 9 15s9-8.25 9-15c0-4.97-4.03-9-9-9zm0 12.5a3.5 3.5 0 110-7 3.5 3.5 0 010 7z"/>
    </svg>`,
  });

const placePinIcon = createPinIcon("#1f5b45", 28);
const toiletPinIcon = createPinIcon("#f2994a", 18);
const fountainPinIcon = createPinIcon("#2f80ed", 18);
const seatPinIcon = createPinIcon("#8b5cf6", 16);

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

const formatCategoryLabel = (raw: string) =>
  raw.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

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
          {/* Rating badge */}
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
                {place.category_name ? formatCategoryLabel(place.category_name) : "Place"}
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

  // Map state
  const [mapCenter, setMapCenter] = useState<LatLngExpression>(MELBOURNE_CBD);
  const [mapZoom, setMapZoom] = useState(DEFAULT_ZOOM);
  const [mapBounds, setMapBounds] =
    useState<LatLngBoundsExpression | null>(null);
  const [searchInput, setSearchInput] = useState(query);
  const [selectedVibe, setSelectedVibe] = useState<VibeFilter>("Social");
  const [resolvedLocation, setResolvedLocation] = useState("");
  const [statusMessage, setStatusMessage] = useState("");

  // Filter state
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [page, setPage] = useState(1);

  // Amenity toggle
  const [amenitiesEnabled, setAmenitiesEnabled] = useState(false);

  const locationTitle = query ? `${query} Commons` : "Melbourne CBD Commons";

  // Current map center as numbers (for amenity query)
  const centerLat = typeof mapCenter === "object" && Array.isArray(mapCenter)
    ? (mapCenter as [number, number])[0]
    : MELBOURNE_CBD[0];
  const centerLng = typeof mapCenter === "object" && Array.isArray(mapCenter)
    ? (mapCenter as [number, number])[1]
    : MELBOURNE_CBD[1];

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

  // Fetch amenities (only when toggle is ON)
  const { data: amenitiesData } = useQuery(
    nearbyAmenitiesOptions(
      { lat: centerLat, lng: centerLng, radius: AMENITY_RADIUS },
      amenitiesEnabled,
    ),
  );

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

  useEffect(() => {
    const abortController = new AbortController();
    const loadCategories = async () => {
      try {
        const response = await fetch(`${API_BASE_URL}/api/mock/third-places`, {
          signal: abortController.signal,
        });
        if (!response.ok) {
          throw new Error("Failed to fetch categories");
        }
        const payload: ThirdPlacesResponse = await response.json();
        const categories = Array.from(
          new Set(
            payload.data
              .map((row) => row.category?.trim())
              .filter((value): value is string => Boolean(value)),
          ),
        ).sort((a, b) => a.localeCompare(b));

        setAvailableCategories(categories);
        const defaults = POPULAR_DEFAULT_CATEGORIES.flatMap(
          (popularCategory) => {
            const match = categories.find(
              (category) => normalizeCategory(category) === popularCategory,
            );
            return match ? [match] : [];
          },
        );
        setSelectedCategories(defaults);
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        setDataStatusMessage("Could not load categories from mock API.");
      } finally {
        setCategoriesReady(true);
      }
    };

    loadCategories();
    return () => abortController.abort();
  }, []);

  useEffect(() => {
    if (!categoriesReady) {
      return;
    }
    if (!selectedCategories.length) {
      setPlaceMarkers([]);
      return;
    }

    const abortController = new AbortController();
    const loadFilteredPlaces = async () => {
      try {
        setDataStatusMessage("");
        const params = new URLSearchParams();
        selectedCategories.forEach((category) =>
          params.append("category", category),
        );
        const response = await fetch(
          `${API_BASE_URL}/api/mock/third-places/filter?${params.toString()}`,
          { signal: abortController.signal },
        );
        if (!response.ok) {
          throw new Error("Failed to fetch filtered places");
        }
        const payload: ThirdPlacesResponse = await response.json();
        const markers = payload.data
          .map((row, index) => {
            const position = extractThirdPlaceCoordinate(row);
            if (!position) {
              return null;
            }
            const name =
              row.original_name?.trim() ||
              row.place_name?.trim() ||
              row.formatted_address?.trim() ||
              "Unnamed Place";
            const category = row.category?.trim() || "Unknown";
            return {
              key: `${row.place_id ?? row.google_maps_url ?? name}-${index}`,
              name,
              category,
              position,
            };
          })
          .filter((marker): marker is PlaceMarker => Boolean(marker));
        setPlaceMarkers(markers);
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        setDataStatusMessage("Could not load places for selected categories.");
      }
    };

    loadFilteredPlaces();
    return () => abortController.abort();
  }, [categoriesReady, selectedCategories]);

  useEffect(() => {
    if (!amenitiesEnabled || amenitiesFetched) {
      return;
    }

    const abortController = new AbortController();
    const loadAmenities = async () => {
      try {
        const response = await fetch(`${API_BASE_URL}/api/mock/amenities`, {
          signal: abortController.signal,
        });
        if (!response.ok) {
          throw new Error("Failed to fetch amenities");
        }
        const payload: AmenitiesResponse = await response.json();

        const publicToiletMarkers = payload.public_toilets.data
          .map((row, index) => {
            const lat = Number(row.lat ?? "");
            const lng = Number(row.lon ?? "");
            if (Number.isNaN(lat) || Number.isNaN(lng)) {
              return null;
            }
            return {
              key: `toilet-${row.other_info ?? "unknown"}-${lat}-${lng}-${index}`,
              name: row.other_info || row.address || "Public Toilet",
              type: "public_toilet" as const,
              position: [lat, lng] as [number, number],
            };
          })
          .filter(isDefined);

        const fountainMarkers = payload.drinking_fountains.data
          .map((row, index) => {
            const position = parseCoordinatePair(row.coordinatelocation ?? "");
            if (!position) {
              return null;
            }
            return {
              key: `fountain-${row.gis_id ?? "unknown"}-${position[0]}-${position[1]}-${index}`,
              name: row.description || "Drinking Fountain",
              type: "drinking_fountain" as const,
              position,
            };
          })
          .filter(isDefined);

        setAmenityMarkers([...publicToiletMarkers, ...fountainMarkers]);
        setAmenitiesFetched(true);
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        setDataStatusMessage("Could not load amenities from mock API.");
      }
    };

    loadAmenities();
    return () => abortController.abort();
  }, [amenitiesEnabled, amenitiesFetched]);

  // Nominatim geocoding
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

  const handleClearSearch = () => {
    setSearchInput("");
    setSearchParams({});
  };

  // Map markers from real place data
  const placeMarkers = useMemo(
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

  // Amenity markers from PostGIS query
  const amenityMarkers = useMemo(() => {
    if (!amenitiesData) return [];
    const toilets = (amenitiesData.public_toilets ?? [])
      .filter((t) => t.lat != null && t.lng != null)
      .map((t) => ({
        key: `toilet-${t.toilet_id}`,
        name: t.address ?? "Public Toilet",
        type: "public_toilet" as const,
        position: [t.lat!, t.lng!] as [number, number],
      }));
    const furniture = (amenitiesData.street_furniture ?? [])
      .filter((f) => f.lat != null && f.lng != null)
      .map((f) => ({
        key: `furniture-${f.gis_id}`,
        name: f.asset_type ?? "Street Furniture",
        type: f.asset_type === "Drinking Fountain" ? "drinking_fountain" as const : "seat" as const,
        position: [f.lat!, f.lng!] as [number, number],
      }));
    return [...toilets, ...furniture];
  }, [amenitiesData]);

  const getAmenityIcon = (type: string) => {
    if (type === "public_toilet") return toiletPinIcon;
    if (type === "drinking_fountain") return fountainPinIcon;
    return seatPinIcon;
  };

  const getAmenityLabel = (type: string) => {
    if (type === "public_toilet") return "Public Toilet";
    if (type === "drinking_fountain") return "Drinking Fountain";
    return "Seat";
  };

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

            {/* Search form */}
            <form
              onSubmit={handleSearch}
              className="flex items-center rounded-full bg-[#dddddc] p-1.5"
            >
              <input
                type="text"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="E.g., Carlton"
                className="w-full bg-transparent px-4 py-1.5 text-base text-[#3c4643] outline-none placeholder:text-sm placeholder:text-[#9aa09f]"
              />
              <button
                type="submit"
                className="rounded-full bg-[#1f5b45] px-4 py-1.5 text-base font-semibold text-white transition hover:bg-[#194c3a]"
              >
                Search
              </button>
              {searchInput && (
                <button
                  type="button"
                  onClick={handleClearSearch}
                  className="ml-2 rounded-full bg-[#d7d6d1] px-4 py-2 text-sm font-medium text-[#55605b] transition hover:bg-[#c9c8c2]"
                >
                  Clear
                </button>
              )}
            </form>

            {/* Amenities toggle */}
            <div className="mt-4 flex items-center justify-between">
              <div className="flex items-center gap-3 px-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#cce6d8] text-xs font-medium text-[#245a46]">
                  WC
                </div>
                <p className="text-sm font-semibold text-[#1f312d]">
                  Show Public Amenities
                </p>
              </div>
              <button
                type="button"
                aria-label="Toggle amenities"
                onClick={() => setAmenitiesEnabled((c) => !c)}
                className={`h-6 w-11 rounded-full p-1 transition ${
                  amenitiesEnabled ? "bg-[#1f5b45]" : "bg-[#a7b1ad]"
                }`}
              >
                <span
                  className={`block h-4 w-4 rounded-full bg-white transition ${
                    amenitiesEnabled ? "ml-auto" : "ml-0"
                  }`}
                />
              </button>
            </div>

            {/* Category filter */}
            <section className="mt-5 rounded-3xl border border-[#e8e4d8] bg-[#f4f1e7] p-4">
              <div className="flex items-center justify-between p-2">
                <p className="text-sm font-semibold tracking-[0.22em] text-[#183a32]">
                  FILTER BY CATEGORY
                </p>
                {selectedCategory && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCategory(null);
                      setPage(1);
                    }}
                    className="text-sm font-medium text-[#93734f]"
                  >
                    Clear
                  </button>
                )}
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  onClick={() => {
                    setSelectedCategory(null);
                    setPage(1);
                  }}
                  className={`rounded-full px-4 py-2 text-sm font-medium transition ${
                    selectedCategory === null
                      ? "bg-[#1f5b45] text-white shadow"
                      : "bg-[#e9e5da] text-[#3f4745]"
                  }`}
                >
                  All Categories
                </button>
                {allCategories.map((cat) => (
                  <button
                    key={cat.category_id}
                    onClick={() => {
                      setSelectedCategory(cat.category_name);
                      setPage(1);
                    }}
                    className={`rounded-full px-4 py-2 text-sm font-medium transition ${
                      selectedCategory === cat.category_name
                        ? "bg-[#1f5b45] text-white shadow"
                        : "bg-[#e9e5da] text-[#3f4745]"
                    }`}
                  >
                    {formatCategoryLabel(cat.category_name)}
                  </button>
                ))}
              </div>
            </section>

            {statusMessage && (
              <p className="mt-3 text-sm text-[#8b5a38]">{statusMessage}</p>
            )}
            {resolvedLocation && (
              <p className="mt-2 text-sm text-[#2d6a4f]">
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
              {/* Place markers — custom green pins */}
              {placeMarkers.map((m) => (
                <Marker key={m.id} position={m.position} icon={placePinIcon}>
                  <Popup>
                    <div className="text-sm">
                      <p className="font-semibold">{m.name}</p>
                      {m.category && (
                        <p className="text-gray-500">{formatCategoryLabel(m.category)}</p>
                      )}
                    </div>
                  </Popup>
                </Marker>
              ))}
              {/* Amenity markers — colored by type */}
              {amenitiesEnabled &&
                amenityMarkers.map((a) => (
                  <Marker
                    key={a.key}
                    position={a.position}
                    icon={getAmenityIcon(a.type)}
                  >
                    <Popup>
                      <div className="text-sm">
                        <p className="font-semibold">{a.name}</p>
                        <p className="text-gray-500">{getAmenityLabel(a.type)}</p>
                      </div>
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
