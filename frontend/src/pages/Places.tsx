/**
 * Places page — Explore third places with map + filterable sidebar.
 *
 * Data:
 *   - Place list:     TanStack Query → GET /api/places
 *   - Categories:     TanStack Query → GET /api/categories
 *   - Amenities:      TanStack Query → GET /api/nearby-amenities (PostGIS)
 *   - Geocoding:      Nominatim
 *
 * Map: react-leaflet with custom colored pin icons
 * Loading: react-loading-skeleton
 * Notifications: sonner (error toasts)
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
  mapPlacesOptions,
  nearbyAmenitiesOptions,
} from "@/queries/places";
import {
  getPlaceMarkerColor,
  getSelectedCategoryLegendItems,
} from "@/pages/placesMarkerColors";
import {
  buildAmenityChips,
  getAmenityTypeIcon,
  getAmenityTypeLabel,
  normalizeAmenityType,
  toggleAmenitySelection,
} from "@/pages/amenitySelection";
import type { PlaceSummary, PlacesParams } from "@/types/api";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const MELBOURNE_CBD: [number, number] = [-37.8136, 144.9631];
const DEFAULT_ZOOM = 15;
const SEARCH_ZOOM = DEFAULT_ZOOM;
const AMENITY_RADIUS = 2000; // metres
const POSTCODE_REGEX = /^\d{4}$/;
const MELBOURNE_QUERY_REGEX = /^melbourne(?:\s+cbd)?$/i;
const MELBOURNE_POSTCODE = "3000";
const LIST_PAGE_SIZE = 20;
const POPULAR_CATEGORY_ORDER = ["park", "playground", "library"] as const;
const TAIL_CATEGORY_ORDER = ["government", "other"] as const;
const DEFAULT_POPULAR_CATEGORIES = [...POPULAR_CATEGORY_ORDER];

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

const placePinIconCache = new Map<string, L.DivIcon>();
const amenityIconCache = new Map<string, L.DivIcon>();

const getPlacePinIcon = (category?: string | null) => {
  const color = getPlaceMarkerColor(category);
  const cachedIcon = placePinIconCache.get(color);
  if (cachedIcon) return cachedIcon;

  const icon = createPinIcon(color, 28);
  placePinIconCache.set(color, icon);
  return icon;
};

const createAmenityGlyphIcon = (glyph: string) =>
  L.divIcon({
    className: "",
    iconSize: [24, 24],
    iconAnchor: [12, 12],
    popupAnchor: [0, -12],
    html: `<div style="
      width:24px;
      height:24px;
      border-radius:9999px;
      background:#f4f1e7;
      border:1px solid #d9d4c7;
      display:flex;
      align-items:center;
      justify-content:center;
      font-size:14px;
      line-height:1;
    ">${glyph}</div>`,
  });

const getAmenityIcon = (type: string) => {
  const glyph = getAmenityTypeIcon(type);
  const cachedIcon = amenityIconCache.get(glyph);
  if (cachedIcon) return cachedIcon;

  const icon = createAmenityGlyphIcon(glyph);
  amenityIconCache.set(glyph, icon);
  return icon;
};

// ---------------------------------------------------------------------------
// Category styling (by theme)
// ---------------------------------------------------------------------------

const THEME_STYLES: Record<
  string,
  { bg: string; text: string; accent: string }
> = {
  "Leisure/Recreation": {
    bg: "bg-[#e8efe8]",
    text: "text-[#4f6a55]",
    accent: "bg-[#66bb6a]",
  },
  "Place Of Assembly": {
    bg: "bg-[#e2ebff]",
    text: "text-[#4063a6]",
    accent: "bg-[#5f9efe]",
  },
  "Community Use": {
    bg: "bg-[#f9ecdf]",
    text: "text-[#b4692f]",
    accent: "bg-[#f39f5a]",
  },
  "Cafes and Restaurants": {
    bg: "bg-[#fff3e0]",
    text: "text-[#e65100]",
    accent: "bg-[#ff9800]",
  },
  Entertainment: {
    bg: "bg-[#fce4ec]",
    text: "text-[#c62828]",
    accent: "bg-[#ef5350]",
  },
  "Place of Worship": {
    bg: "bg-[#f3e5f5]",
    text: "text-[#7b1fa2]",
    accent: "bg-[#ab47bc]",
  },
};

function getThemeStyle(themeName: string | null) {
  if (!themeName) return THEME_STYLES["Leisure/Recreation"];
  return (
    THEME_STYLES[themeName] ?? {
      bg: "bg-[#f4f4f2]",
      text: "text-[#434a48]",
      accent: "bg-gray-400",
    }
  );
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
    // Leaflet can keep stale dimensions after layout changes; force recalculation.
    map.invalidateSize();
    const raf = requestAnimationFrame(() => map.invalidateSize());

    if (bounds) {
      map.fitBounds(bounds, { padding: [32, 32] });
      // Keep searched localities/postcodes slightly closer than the default view.
      if (map.getZoom() < zoom) {
        map.setView(map.getCenter(), zoom);
      }
      return () => cancelAnimationFrame(raf);
    }
    map.setView(center, zoom);
    return () => cancelAnimationFrame(raf);
  }, [map, center, zoom, bounds]);

  useEffect(() => {
    const container = map.getContainer();
    const target = container.parentElement ?? container;

    if (typeof ResizeObserver === "undefined") {
      return;
    }

    const observer = new ResizeObserver(() => {
      map.invalidateSize();
    });

    observer.observe(target);
    return () => observer.disconnect();
  }, [map]);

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
          <Skeleton count={3} baseColor="#e8e5dd" highlightColor="#f0ede5" />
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
    <article className="h-full overflow-hidden rounded-2xl border border-[#dfdfdc] bg-[#f7f7f5]">
      <div className="flex h-full items-stretch">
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
                {place.category_name
                  ? formatCategoryLabel(place.category_name)
                  : "Place"}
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
  const [mapBounds, setMapBounds] = useState<LatLngBoundsExpression | null>(
    null,
  );
  const [searchInput, setSearchInput] = useState(query);
  const [resolvedLocation, setResolvedLocation] = useState("");
  const [statusMessage, setStatusMessage] = useState("");

  // Filter state
  const [selectedCategories, setSelectedCategories] = useState<string[]>(
    DEFAULT_POPULAR_CATEGORIES,
  );
  const [page, setPage] = useState(1);

  const [selectedAmenityTypes, setSelectedAmenityTypes] = useState<string[]>(
    [],
  );

  const locationTitle = query ? `${query}` : "Melbourne CBD";

  // Current map center as numbers (for amenity query)
  const centerLat =
    typeof mapCenter === "object" && Array.isArray(mapCenter)
      ? (mapCenter as [number, number])[0]
      : MELBOURNE_CBD[0];
  const centerLng =
    typeof mapCenter === "object" && Array.isArray(mapCenter)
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

  const categorySections = useMemo(() => {
    const categoryByName = new Map(
      allCategories.map((category) => [category.category_name, category]),
    );

    const popularCategories = POPULAR_CATEGORY_ORDER.map((name) =>
      categoryByName.get(name),
    ).filter((category): category is NonNullable<typeof category> =>
      Boolean(category),
    );

    const tailNames = new Set<string>(TAIL_CATEGORY_ORDER);
    const popularNames = new Set<string>(POPULAR_CATEGORY_ORDER);
    const otherCategories = allCategories.filter(
      (category) =>
        !popularNames.has(category.category_name) &&
        !tailNames.has(category.category_name),
    );

    const tailCategories = TAIL_CATEGORY_ORDER.map((name) =>
      categoryByName.get(name),
    ).filter((category): category is NonNullable<typeof category> =>
      Boolean(category),
    );

    return {
      popular: popularCategories,
      others: [...otherCategories, ...tailCategories],
    };
  }, [allCategories]);

  const allCategoryNames = useMemo(
    () => allCategories.map((category) => category.category_name),
    [allCategories],
  );
  const selectedCategorySet = useMemo(
    () => new Set(selectedCategories),
    [selectedCategories],
  );
  const selectedCategoryLegendItems = useMemo(
    () => getSelectedCategoryLegendItems(selectedCategories),
    [selectedCategories],
  );
  const allCategoriesSelected = useMemo(
    () =>
      allCategoryNames.length > 0 &&
      allCategoryNames.every((name) => selectedCategorySet.has(name)),
    [allCategoryNames, selectedCategorySet],
  );
  const noCategoriesSelected = selectedCategories.length === 0;

  const selectedCategoryParam = useMemo(() => {
    if (selectedCategories.length === 0) return undefined;
    if (allCategoriesSelected) return undefined;
    return [...selectedCategories].sort().join(",");
  }, [selectedCategories, allCategoriesSelected]);

  // Fetch the full filtered result set; pagination is handled client-side.
  const mapFilterParams: PlacesParams = useMemo(
    () => ({
      search: query || undefined,
      category: selectedCategoryParam,
    }),
    [query, selectedCategoryParam],
  );

  // Fetch all matching places for current filters
  const {
    data: filteredPlacesData,
    isPending: placesLoading,
    isError: placesError,
    error,
  } = useQuery({
    ...mapPlacesOptions(mapFilterParams),
    enabled: !noCategoriesSelected,
  });

  const filteredPlaces = useMemo(
    () => (noCategoriesSelected ? [] : (filteredPlacesData ?? [])),
    [noCategoriesSelected, filteredPlacesData],
  );
  const totalPages = Math.ceil(filteredPlaces.length / LIST_PAGE_SIZE);
  const listPlaces = useMemo(() => {
    const start = (page - 1) * LIST_PAGE_SIZE;
    return filteredPlaces.slice(start, start + LIST_PAGE_SIZE);
  }, [filteredPlaces, page]);

  // Fetch amenities for current map center (chip filtering is client-side)
  const { data: amenitiesData } = useQuery(
    nearbyAmenitiesOptions(
      { lat: centerLat, lng: centerLng, radius: AMENITY_RADIUS },
      true,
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
    setSelectedCategories(DEFAULT_POPULAR_CATEGORIES);
  }, [query]);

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
        const rawQuery = query.trim().toLowerCase();
        const normalizedQuery = MELBOURNE_QUERY_REGEX.test(rawQuery)
          ? MELBOURNE_POSTCODE
          : rawQuery;
        const isPostcodeSearch = POSTCODE_REGEX.test(normalizedQuery);
        const geocodeQuery = isPostcodeSearch
          ? `${normalizedQuery} victoria australia`
          : normalizedQuery;
        const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=au&q=${encodeURIComponent(
          geocodeQuery,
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
        setMapZoom(SEARCH_ZOOM);
        setMapBounds(isPostcodeSearch ? null : parseBounds(result.boundingbox));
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

  const toggleCategory = (categoryName: string) => {
    setSelectedCategories((current) => {
      const currentSet = new Set(current);
      const currentlyAllSelected =
        allCategoryNames.length > 0 &&
        allCategoryNames.every((name) => currentSet.has(name));

      if (currentlyAllSelected) {
        return allCategoryNames.filter((name) => name !== categoryName);
      }

      if (currentSet.has(categoryName)) {
        currentSet.delete(categoryName);
      } else {
        currentSet.add(categoryName);
      }

      return Array.from(currentSet);
    });
    setPage(1);
  };

  // Map markers from real place data
  const placeMarkers = useMemo(
    () =>
      filteredPlaces
        .filter((p) => p.place_lat && p.place_lng)
        .map((p) => ({
          id: p.place_id,
          position: [Number(p.place_lat), Number(p.place_lng)] as [
            number,
            number,
          ],
          name: p.place_name ?? "Place",
          category: p.category_name,
        })),
    [filteredPlaces],
  );

  // Amenity markers from PostGIS query
  const amenityMarkers = useMemo(() => {
    if (!amenitiesData) return [];
    const toilets = (amenitiesData.public_toilets ?? [])
      .filter((t) => t.lat != null && t.lng != null)
      .map((t) => ({
        key: `toilet-${t.toilet_id}`,
        name: t.address ?? "Public Toilet",
        type: "public_toilet",
        label: "Public Toilet",
        position: [t.lat!, t.lng!] as [number, number],
      }));
    const furniture = (amenitiesData.street_furniture ?? [])
      .filter((f) => f.lat != null && f.lng != null)
      .map((f) => ({
        key: `furniture-${f.gis_id}`,
        name: f.asset_type ?? "Street Furniture",
        type: normalizeAmenityType(f.asset_type),
        label: getAmenityTypeLabel(
          normalizeAmenityType(f.asset_type),
          f.asset_type ?? undefined,
        ),
        position: [f.lat!, f.lng!] as [number, number],
      }));
    return [...toilets, ...furniture];
  }, [amenitiesData]);

  const amenityChips = useMemo(
    () =>
      buildAmenityChips({
        hasPublicToilets: (amenitiesData?.public_toilets?.length ?? 0) > 0,
        streetFurnitureTypes: (amenitiesData?.street_furniture ?? []).map(
          (item) => item.asset_type,
        ),
      }),
    [amenitiesData],
  );

  const selectedAmenityTypeSet = useMemo(
    () => new Set(selectedAmenityTypes),
    [selectedAmenityTypes],
  );
  const visibleAmenityMarkers = useMemo(
    () =>
      amenityMarkers.filter((marker) =>
        selectedAmenityTypeSet.has(marker.type),
      ),
    [amenityMarkers, selectedAmenityTypeSet],
  );

  return (
    <div className="px-6 pb-16 pt-28 md:px-12 lg:px-16">
      <div className="flex flex-col gap-6 md:flex-row md:items-stretch">
        {/* Sidebar */}
        <section className="rounded-[28px] bg-[#ecece9] p-5 shadow-sm md:w-[380px] md:shrink-0">
          <h1 className="text-4xl font-bold text-[#315047]">{locationTitle}</h1>
          <p className="mt-3 text-xl text-[#5f6f6a]">
            Discover shared spaces in your local neighborhood.
          </p>

          {/* Search form */}
          <form
            onSubmit={handleSearch}
            className="mt-6 flex items-center rounded-full bg-[#dddddc] p-1.5"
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
          {statusMessage && (
            <p className="mt-3 text-sm text-[#8b5a38]">{statusMessage}</p>
          )}
          {resolvedLocation && (
            <p className="mt-2 text-sm text-[#2d6a4f]">
              Map centered on {resolvedLocation}
            </p>
          )}

          {/* Amenity selection */}
          <div className="mt-4">
            <div className="flex items-center gap-3 px-2">
              <div>
                <p className="text-sm font-semibold tracking-[0.22em] text-[#183a32]">
                  SHOW PUBLIC AMENITIES
                </p>
              </div>
            </div>

            {amenityChips.length === 0 ? (
              <p className="mt-3 px-2 text-xs text-[#7f8a86]">
                No amenities found around this map center yet.
              </p>
            ) : (
              <div className="mt-3 flex flex-wrap gap-2 px-2">
                {amenityChips.map((chip) => {
                  const isSelected = selectedAmenityTypeSet.has(chip.type);
                  return (
                    <button
                      key={chip.type}
                      type="button"
                      onClick={() =>
                        setSelectedAmenityTypes((current) =>
                          toggleAmenitySelection(current, chip.type),
                        )
                      }
                      className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-medium shadow-[0_1px_2px_rgba(0,0,0,0.08)] transition hover:shadow-[0_2px_4px_rgba(0,0,0,0.12)] ${
                        isSelected
                          ? "border border-[#1f5b45] bg-[#f4f1e7] text-[#1f5b45]"
                          : "border border-transparent bg-[#f4f1e7] text-[#3f4745]"
                      }`}
                    >
                      <span aria-hidden>{chip.icon}</span>
                      {chip.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Category filter */}
          <section className="mt-7 rounded-3xl border border-[#e8e4d8] bg-[#f4f1e7] p-4">
            <div className="flex items-center justify-between p-2">
              <p className="text-sm font-semibold tracking-[0.22em] text-[#183a32]">
                FILTER BY CATEGORY
              </p>
            </div>

            <div className="mt-4 flex items-center gap-4 px-1 py-1">
              <button
                type="button"
                onClick={() => {
                  setSelectedCategories(allCategoryNames);
                  setPage(1);
                }}
                className={`text-sm font-semibold transition ${
                  allCategoriesSelected
                    ? "text-[#1f5b45]"
                    : "text-[#93734f] hover:text-[#1f5b45]"
                }`}
              >
                Select All
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedCategories([]);
                  setPage(1);
                }}
                className={`text-sm font-medium transition ${
                  noCategoriesSelected
                    ? "text-[#1f5b45]"
                    : "text-[#93734f] hover:text-[#1f5b45]"
                }`}
              >
                Clear
              </button>
            </div>

            {categorySections.popular.length > 0 && (
              <div className="mt-4">
                <p className="mb-2 px-1 text-[11px] font-semibold tracking-[0.2em] text-[#7f8a86]">
                  POPULAR
                </p>
                <div className="flex flex-wrap gap-2">
                  {categorySections.popular.map((cat) => (
                    <button
                      key={cat.category_id}
                      onClick={() => toggleCategory(cat.category_name)}
                      className={`rounded-full px-4 py-2 text-sm font-medium transition ${
                        allCategoriesSelected ||
                        selectedCategorySet.has(cat.category_name)
                          ? "bg-[#1f5b45] text-white shadow"
                          : "bg-[#e9e5da] text-[#3f4745]"
                      }`}
                    >
                      {formatCategoryLabel(cat.category_name)}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-4 border-t border-[#e8e4d8] pt-4">
              <p className="mb-2 px-1 text-[11px] font-semibold tracking-[0.2em] text-[#7f8a86]">
                OTHER CATEGORIES
              </p>
              <div className="flex flex-wrap gap-2">
                {categorySections.others.map((cat) => (
                  <button
                    key={cat.category_id}
                    onClick={() => toggleCategory(cat.category_name)}
                    className={`rounded-full px-4 py-2 text-sm font-medium transition ${
                      allCategoriesSelected ||
                      selectedCategorySet.has(cat.category_name)
                        ? "bg-[#1f5b45] text-white shadow"
                        : "bg-[#e9e5da] text-[#3f4745]"
                    }`}
                  >
                    {formatCategoryLabel(cat.category_name)}
                  </button>
                ))}
              </div>
            </div>
          </section>

          <section className="mt-4 rounded-3xl border border-[#e8e4d8] bg-[#f4f1e7] p-4">
            <p className="px-2 text-sm font-semibold tracking-[0.22em] text-[#183a32]">
              MAP MARKER LEGEND
            </p>
            {selectedCategoryLegendItems.length === 0 ? (
              <p className="mt-3 px-2 text-sm text-[#7f8a86] italic">
                No categories selected.
              </p>
            ) : (
              <div className="mt-3 flex flex-wrap gap-2">
                {selectedCategoryLegendItems.map((item) => (
                  <span
                    key={item.category}
                    className="inline-flex items-center gap-2 rounded-full bg-[#e9e5da] px-3 py-1.5 text-xs font-medium text-[#3f4745]"
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: item.color }}
                      aria-hidden
                    />
                    {formatCategoryLabel(item.category)}
                  </span>
                ))}
              </div>
            )}
          </section>
        </section>

        {/* Map */}
        <div className="relative z-0 h-[70vh] min-h-[520px] overflow-hidden rounded-2xl shadow-md md:h-auto md:min-h-0 md:flex-1">
          <MapContainer
            center={MELBOURNE_CBD}
            zoom={DEFAULT_ZOOM}
            scrollWheelZoom
            className="absolute inset-0 z-0"
            style={{ height: "100%", width: "100%" }}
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
            {/* Place markers — colored by category */}
            {placeMarkers.map((m) => (
              <Marker
                key={m.id}
                position={m.position}
                icon={getPlacePinIcon(m.category)}
              >
                <Popup>
                  <div className="text-sm">
                    <p className="font-semibold">{m.name}</p>
                    {m.category && (
                      <p className="text-gray-500">
                        {formatCategoryLabel(m.category)}
                      </p>
                    )}
                  </div>
                </Popup>
              </Marker>
            ))}
            {/* Amenity markers — icon glyphs filtered by selected types */}
            {visibleAmenityMarkers.map((a) => (
              <Marker
                key={a.key}
                position={a.position}
                icon={getAmenityIcon(a.type)}
              >
                <Popup>
                  <div className="text-sm">
                    <p className="font-semibold">{a.name}</p>
                    <p className="text-gray-500">{a.label}</p>
                  </div>
                </Popup>
              </Marker>
            ))}
          </MapContainer>
        </div>
      </div>

      {/* Places list (horizontal, below map row) */}
      <section className="mt-8 rounded-[28px] bg-[#ecece9] p-5 shadow-sm">
        <div className="flex items-center justify-between">
          <p className="text-xs uppercase font-bold tracking-[0.3em] text-[#c57b4f]">
            {`${filteredPlaces.length} PLACES FOUND`}
          </p>
        </div>

        {placesLoading ? (
          <PlaceListSkeleton />
        ) : listPlaces.length === 0 ? (
          <p className="mt-4 text-sm text-[#7f8a86] italic">
            No places found. Try a different search or category.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto pb-2">
            <div className="flex items-stretch gap-3">
              {listPlaces.map((place) => (
                <div key={place.place_id} className="flex w-[340px] shrink-0">
                  <PlaceCard place={place} />
                </div>
              ))}
            </div>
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
    </div>
  );
};

export default Places;
