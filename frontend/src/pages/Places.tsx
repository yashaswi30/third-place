/**
 * Places page — Explore third places with map + filterable map overlay.
 *
 * Data:
 *   - Place list: TanStack Query → GET /api/places
 *   - Amenities:  TanStack Query → GET /api/nearby-amenities
 *   - Geocoding:  Nominatim
 */
import { useEffect, useMemo, useState, useRef } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { LatLngBoundsExpression, LatLngExpression } from "leaflet";
import L from "leaflet";
import { MapContainer, Marker, Popup, TileLayer, useMap } from "react-leaflet";
import "leaflet/dist/leaflet.css";

import Skeleton from "react-loading-skeleton";
import "react-loading-skeleton/dist/skeleton.css";
import { toast } from "sonner";

import { MapFilterOverlay } from "@/components/MapFilterOverlay";
import { LiveFootTrafficLayer } from "@/components/LiveFootTrafficLayer";
import { LiveFootTrafficControl } from "@/components/LiveFootTrafficControl";

import {
  getPlaceMarkerBorderColor,
  getPlaceMarkerColor,
} from "@/components/placesMarkerColors";

import {
  buildAmenityChips,
  getAmenityTypeIcon,
  getAmenityTypeLabel,
  getAmenityTypeRingColor,
  normalizeAmenityType,
} from "@/components/amenitySelection";

import UnsupportedAreaModal from "@/components/UnsupportedAreaModal";
import { api } from "@/lib/api";
import {
  getGeocodeQueryFromSuggestion,
  resolveLocalityFromInput,
} from "@/lib/localitySearch";
import {
  mapPlacesOptions,
  nearbyAmenitiesOptions,
  placeDetailOption,
  moodTagsOptions,
  liveFootTrafficOptions,
} from "@/queries/places";
import type {
  LocalitySuggestion,
  PlaceDetail,
  PlaceSummary,
  PlacesParams,
  MoodOption,
} from "@/types/api";
// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const MELBOURNE_CBD: [number, number] = [-37.8136, 144.9631];
const DEFAULT_ZOOM = 15;
const SEARCH_ZOOM = DEFAULT_ZOOM;
const AMENITY_RADIUS = 2000;
const POSTCODE_REGEX = /^\d{4}$/;
const MELBOURNE_QUERY_REGEX = /^melbourne(?:\s+cbd)?$/i;
const MELBOURNE_POSTCODE = "3000";
const LIST_PAGE_SIZE = 20;

const DEFAULT_SELECTED_CATEGORIES = [
  "park",
  "playground",
  "library",
  "cafe",
  "shopping",
];

type NominatimResult = {
  lat: string;
  lon: string;
  display_name: string;
  boundingbox?: [string, string, string, string];
};

const DAY_KEYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;

const getTodayHours = (hours: PlaceDetail["hours"]) => {
  if (!hours) return "Opening hours unavailable";

  const todayKey = DAY_KEYS[new Date().getDay()];
  return hours[todayKey] || "Opening hours unavailable";
};

const getPlaceImageUrl = (photoRef?: string | null) => {
  if (!photoRef) return null;

  if (photoRef.startsWith("http://") || photoRef.startsWith("https://")) {
    return photoRef;
  }

  return null;
};

const isPostcodeLike = (value: string) => /^\d+$/.test(value.trim());
// ---------------------------------------------------------------------------
// Map icons
// ---------------------------------------------------------------------------

const placePinIconCache = new Map<string, L.DivIcon>();
const amenityIconCache = new Map<string, L.DivIcon>();

const getPlacePinIcon = (category?: string | null) => {
  const cacheKey = category ?? "default";

  const cachedIcon = placePinIconCache.get(cacheKey);
  if (cachedIcon) return cachedIcon;

  const fillColor = getPlaceMarkerColor(category);
  const borderColor = getPlaceMarkerBorderColor(category);

  const icon = L.divIcon({
    className: "place-marker-wrapper",
    html: `
      <div
        class="place-marker"
        style="--marker-fill: ${fillColor}; --marker-border: ${borderColor};"
      >
        <div class="place-marker-body">
          <span class="place-marker-inner"></span>
        </div>
        <div class="place-marker-tail"></div>
      </div>
    `,
    iconSize: [36, 42],
    iconAnchor: [18, 34],
    popupAnchor: [0, -34],
  });

  placePinIconCache.set(cacheKey, icon);
  return icon;
};

const getAmenityIcon = (type: string) => {
  const cachedIcon = amenityIconCache.get(type);
  if (cachedIcon) return cachedIcon;

  const glyph = getAmenityTypeIcon(type);
  const ringColor = getAmenityTypeRingColor(type);

  const icon = L.divIcon({
    className: "amenity-marker-wrapper",
    html: `
      <div class="amenity-map-pin" style="--ring-color: #fff;">
        <div class="amenity-map-pin-body">
          <span class="amenity-map-pin-glyph">${glyph}</span>
        </div>
        <div class="amenity-map-pin-tail"></div>
      </div>
    `,
    iconSize: [34, 40],
    iconAnchor: [17, 37],
    popupAnchor: [0, -36],
  });

  amenityIconCache.set(type, icon);
  return icon;
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const parseBounds = (bounds?: [string, string, string, string]) => {
  if (!bounds || bounds.length !== 4) return null;

  const [south, north, west, east] = bounds.map((value) => Number(value));

  if ([south, north, west, east].some((value) => Number.isNaN(value))) {
    return null;
  }

  return [
    [south, west],
    [north, east],
  ] as LatLngBoundsExpression;
};

const formatCategoryLabel = (raw: string) =>
  raw.replace(/_/g, " ").replace(/\b\w/g, (char) => char.toUpperCase());

const hexToRgba = (hexColor: string, alpha: number) => {
  const normalized = hexColor.replace("#", "");

  const safeHex =
    normalized.length === 3
      ? normalized
          .split("")
          .map((char) => `${char}${char}`)
          .join("")
      : normalized;

  const red = Number.parseInt(safeHex.slice(0, 2), 16);
  const green = Number.parseInt(safeHex.slice(2, 4), 16);
  const blue = Number.parseInt(safeHex.slice(4, 6), 16);

  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
};

const getPlaceCardColors = (category?: string | null) => {
  const mappedColor = getPlaceMarkerBorderColor(category);

  return {
    accent: mappedColor,
    labelText: mappedColor,
    labelBg: hexToRgba(mappedColor, 0.12),
  };
};

// ---------------------------------------------------------------------------
// Map updater
// ---------------------------------------------------------------------------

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
    map.invalidateSize();
    const raf = requestAnimationFrame(() => map.invalidateSize());

    if (bounds) {
      map.fitBounds(bounds, { padding: [32, 32] });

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

    if (typeof ResizeObserver === "undefined") return;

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
      {Array.from({ length: 4 }).map((_, index) => (
        <div
          key={index}
          className="rounded-2xl border border-[#dfdfdc] bg-[#f7f7f5] p-3.5"
        >
          <Skeleton count={3} baseColor="#e8e5dd" highlightColor="#f0ede5" />
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Place card
// ---------------------------------------------------------------------------

type PlaceCardProps = {
  place: PlaceSummary;
  onPlaceClick: (placeName: string) => void;
};

function PlaceCard({ place, onPlaceClick }: PlaceCardProps) {
  const colors = getPlaceCardColors(place.category_name);

  return (
    <button
      type="button"
      onClick={() => onPlaceClick(place.place_name ?? "")}
      className="block h-full w-full text-left"
      aria-label={`Search for ${place.place_name}`}
    >
      <article className="h-full overflow-hidden rounded-2xl border border-[#dfdfdc] bg-[#f7f7f5] transition hover:-translate-y-0.5 hover:shadow-md">
        <div className="flex h-full items-stretch">
          <div className="w-1.5" style={{ backgroundColor: colors.accent }} />

          <div className="flex w-full gap-3 p-3.5">
            <div className="flex h-16 w-16 shrink-0 flex-col items-center justify-center overflow-hidden rounded-xl bg-[#eceae5]">
              {place.place_first_photo_ref ? (
                <img
                  src={place.place_first_photo_ref}
                  alt={place.place_name ?? "Place photo"}
                  loading="lazy"
                  decoding="async"
                  className="h-full w-full object-cover"
                />
              ) : (
                <span className="text-2xl">📍</span>
              )}
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-3">
                <h2 className="text-lg font-semibold text-[#202523]">
                  {place.place_name}
                </h2>

                <span
                  className="whitespace-nowrap rounded-full px-2 py-1 text-xs font-semibold"
                  style={{
                    backgroundColor: colors.labelBg,
                    color: colors.labelText,
                  }}
                >
                  {place.category_name
                    ? formatCategoryLabel(place.category_name)
                    : "Place"}
                </span>
              </div>

              <p className="mt-1 text-sm leading-snug text-[#4a504f]">
                {place.place_address}
              </p>
            </div>
          </div>
        </div>
      </article>
    </button>
  );
}
function SelectedPlaceCard({
  place,
  isLoading,
  isError,
  onClose,
}: {
  place: PlaceDetail | undefined;
  isLoading: boolean;
  isError: boolean;
  onClose: () => void;
}) {
  if (isLoading) {
    // return (
    //   <div className="absolute bottom-5 left-5 z-[1200] w-[380px] rounded-3xl bg-[#fffdf6] p-5 shadow-2xl ring-1 ring-black/10">
    //     <p className="text-sm font-semibold text-[#1f5b45]">
    //       Loading place details...
    //     </p>
    //   </div>
    // );
  }

  if (isError) {
    return (
      <div className="w-[380px] rounded-3xl bg-[#fffdf6] p-5 shadow-2xl ring-1 ring-black/10">
        <div className="flex items-start justify-between gap-4">
          <p className="text-sm font-semibold text-[#9b3b2f]">
            Could not load this place.
          </p>

          <button
            type="button"
            onClick={onClose}
            className="text-xl font-bold text-[#7f8a86] hover:text-[#1f5b45]"
          >
            ×
          </button>
        </div>
      </div>
    );
  }

  if (!place) return null;

  const imageUrl = getPlaceImageUrl(place.place_first_photo_ref);
  const todayHours = getTodayHours(place.hours);
  const navigate = useNavigate();

  const moodEmojiMap: Record<string, string> = {
    cosy: "🧸",
    creative: "🎨",
    lively: "⚡",
    outdoorsy: "🌿",
    quiet: "🤫",
    relaxed: "😌",
    social: "🫶",
    studious: "📚",
  };

  const getMoodEmoji = (tagName: string) =>
    moodEmojiMap[tagName.toLowerCase()] ?? "🙂";

  return (
    <div className="w-[520px] overflow-hidden rounded-3xl bg-[#fffdf6] shadow-2xl ring-1 ring-black/10">
      <div className="flex min-h-[260px]">
        {/* Left image */}
        <div className="relative w-[190px] shrink-0 bg-[#e9e5da]">
          {imageUrl ? (
            <img
              src={imageUrl}
              alt={place.place_name ?? "Place"}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#dff3e8] to-[#f4f1e7]">
              <span className="text-5xl">📍</span>
            </div>
          )}
        </div>

        {/* Right details */}
        <div className="relative flex min-w-0 flex-col p-4">
          <button
            type="button"
            onClick={onClose}
            className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full bg-[#f4f1e7] text-xl font-bold text-[#24463b] shadow hover:bg-white"
          >
            ×
          </button>

          <div className="pr-9">
            <h2 className="text-lg font-bold leading-tight text-[#24463b]">
              {place.place_name ?? "Unnamed place"}
            </h2>

            {place.category_name && (
              <p className=" text-10 font-semibold text-[#797979]">
                {formatCategoryLabel(place.category_name)}
              </p>
            )}
          </div>
          <div className="">
            {place.mood_tags?.length ? (
              <div className="flex flex-wrap gap-2">
                {place.mood_tags.map((tag) => (
                  <div
                    key={tag.tag_name}
                    className="flex items-center gap-2 rounded-full bg-[#f4f1e7] px-3 py-2 text-sm font-semibold text-[#24463b]"
                  >
                    <span>{getMoodEmoji(tag.tag_name)}</span>
                    <span className="capitalize">{tag.tag_name}</span>
                    <span className="rounded-full bg-[#1f5b45] px-2 py-0.5 text-xs text-white">
                      {tag.count}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-[#7c857f]">No mood tags yet.</p>
            )}
          </div>

          {place.place_description ? (
            <p className="line-clamp-3 text-sm text-[#4a504f]">
              {place.place_description}
            </p>
          ) : (
            <p className=" text-sm italic text-[#7f8a86]">
              No description available for this place yet.
            </p>
          )}

          <div className="space-y-2 text-sm text-[#4a504f]">
            <p>
              <span className="font-semibold text-[#24463b]">Hours:</span>{" "}
              {todayHours}
            </p>

            {place.status && (
              <p>
                <span className="font-semibold text-[#24463b]">Status:</span>{" "}
                {place.status === "OPERATIONAL" ? "Open" : place.status}
              </p>
            )}

            {place.place_address && (
              <p className="line-clamp-2">
                <span className="font-semibold text-[#24463b]">Address:</span>{" "}
                {place.place_address}
              </p>
            )}
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => navigate(`/places/${place.place_id}`)}
              className="px-5 h-10 rounded-full bg-[#1f5b45] text-sm font-semibold text-white transition hover:bg-[#174534]"
            >
              Know more 🡢
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
// ---------------------------------------------------------------------------
// Main page
// ---------------------------------------------------------------------------

const Places = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const query = searchParams.get("query")?.trim() ?? "";

  const [mapCenter, setMapCenter] = useState<LatLngExpression>(MELBOURNE_CBD);
  const [mapZoom, setMapZoom] = useState(DEFAULT_ZOOM);
  const [mapBounds, setMapBounds] = useState<LatLngBoundsExpression | null>(
    null,
  );

  const [selectedMoodTags, setSelectedMoodTags] = useState<string[]>([]);

  const { data: moodOptions = [] } = useQuery(moodTagsOptions());

  const [selectedPlaceId, setSelectedPlaceId] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState(query);
  const [activeLocationName, setActiveLocationName] = useState("");
  const [resolvedLocation, setResolvedLocation] = useState("");
  const [statusMessage, setStatusMessage] = useState("");

  const [selectedCategories, setSelectedCategories] = useState<string[]>(
    DEFAULT_SELECTED_CATEGORIES,
  );

  const [selectedAmenityTypes, setSelectedAmenityTypes] = useState<string[]>(
    [],
  );

  const [showLiveFootTraffic, setShowLiveFootTraffic] = useState(false);
  const [liveFootTrafficVisibleCount, setLiveFootTrafficVisibleCount] =
    useState<number | null>(null);

  const queryClient = useQueryClient();

  const { data: liveFootTrafficData, isFetching: isLiveFootTrafficFetching } =
    useQuery(liveFootTrafficOptions(showLiveFootTraffic));

  const liveFootTrafficLastUpdated = useMemo(() => {
    if (!liveFootTrafficData || liveFootTrafficData.length === 0) return null;
    let latest: string | null = null;
    for (const sensor of liveFootTrafficData) {
      if (!sensor.fetched_at) continue;
      if (!latest || sensor.fetched_at > latest) {
        latest = sensor.fetched_at;
      }
    }
    return latest;
  }, [liveFootTrafficData]);

  const onRefreshLiveFootTraffic = () => {
    queryClient.invalidateQueries({ queryKey: ["pedestrian-live"] });
  };

  const [page, setPage] = useState(1);
  const [hasInitializedAmenitySelection, setHasInitializedAmenitySelection] =
    useState(true);

  const locationTitle = activeLocationName || (query ? query : "Melbourne CBD");

  const centerLat =
    typeof mapCenter === "object" && Array.isArray(mapCenter)
      ? (mapCenter as [number, number])[0]
      : MELBOURNE_CBD[0];

  const centerLng =
    typeof mapCenter === "object" && Array.isArray(mapCenter)
      ? (mapCenter as [number, number])[1]
      : MELBOURNE_CBD[1];

  const noCategoriesSelected = selectedCategories.length === 0;

  const selectedCategoryParam = useMemo(() => {
    if (selectedCategories.length === 0) return undefined;
    return [...selectedCategories].sort().join(",");
  }, [selectedCategories]);

  const mapFilterParams: PlacesParams = useMemo(
    () => ({
      search: query || undefined,
      category: selectedCategoryParam,
      mood: selectedMoodTags.length ? selectedMoodTags.join(",") : undefined,
    }),
    [query, selectedCategoryParam, selectedMoodTags],
  );

  const {
    data: filteredPlacesData,
    isPending: placesLoading,
    isError: placesError,
    error,
  } = useQuery({
    ...mapPlacesOptions(mapFilterParams),
    enabled: !noCategoriesSelected || selectedMoodTags.length > 0,
  });

  const {
    data: selectedPlaceDetail,
    isLoading: selectedPlaceLoading,
    isError: selectedPlaceError,
  } = useQuery(placeDetailOption(selectedPlaceId));

  const filteredPlaces = useMemo(
    () => (noCategoriesSelected ? [] : (filteredPlacesData ?? [])),
    [noCategoriesSelected, filteredPlacesData],
  );

  const totalPages = Math.ceil(filteredPlaces.length / LIST_PAGE_SIZE);

  const listPlaces = useMemo(() => {
    const start = (page - 1) * LIST_PAGE_SIZE;
    return filteredPlaces.slice(start, start + LIST_PAGE_SIZE);
  }, [filteredPlaces, page]);

  const { data: amenitiesData, isLoading: amenitiesLoading } = useQuery(
    nearbyAmenitiesOptions(
      { lat: centerLat, lng: centerLng, radius: AMENITY_RADIUS },
      true,
    ),
  );

  const [suggestions, setSuggestions] = useState<LocalitySuggestion[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [isLoadingSuggestions, setIsLoadingSuggestions] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [showUnsupportedModal, setShowUnsupportedModal] = useState(false);
  const [isValidatingSearch, setIsValidatingSearch] = useState(false);

  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const suppressNextSuggestionOpen = useRef(false);

  useEffect(() => {
    if (placesError && error) {
      toast.error(`Failed to load places: ${error.message}`);
    }
  }, [placesError, error]);

  useEffect(() => {
    if (!query) setActiveLocationName("");
    setPage(1);
    setSelectedCategories(DEFAULT_SELECTED_CATEGORIES);
  }, [query]);

  useEffect(() => {
    setPage(1);
  }, [selectedCategories]);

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
  ? `${normalizedQuery}, Victoria, Australia`
  : `${normalizedQuery}, Melbourne, Victoria, Australia`;

        const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=au&q=${encodeURIComponent(
          geocodeQuery,
        )}`;

        const response = await fetch(url, { signal: abortController.signal });

        if (!response.ok) {
          throw new Error("Nominatim request failed.");
        }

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

  const handleSearch = async (overrideValue?: string) => {
    const nextQuery = (overrideValue ?? searchInput).trim();

    if (!nextQuery) {
      setActiveLocationName("");
      setSearchParams({});
      setShowUnsupportedModal(false);
      return;
    }

    setIsValidatingSearch(true);

    try {
      const match = await resolveLocalityFromInput(nextQuery, suggestions);

      if (!match) {
        setShowUnsupportedModal(true);
        setStatusMessage("");
        return;
      }

      setShowUnsupportedModal(false);
      setActiveLocationName(match.locality_name);
      setSearchInput(match.value);
      setShowSuggestions(false);
      setHighlightedIndex(-1);
      setSearchParams({ query: getGeocodeQueryFromSuggestion(match) });
    } finally {
      setIsValidatingSearch(false);
    }
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void handleSearch();
  };

  const handleClearSearch = () => {
    setActiveLocationName("");
    setSearchInput("");
    setShowSuggestions(false);
    setHighlightedIndex(-1);
    setSearchParams({});
  };

  const handleSelectSuggestion = (item: LocalitySuggestion) => {
    suppressNextSuggestionOpen.current = true;
    setSearchInput(item.value);
    setShowSuggestions(false);
    setHighlightedIndex(-1);
    void handleSearch(item.value);
  };

  const placeMarkers = useMemo(
    () =>
      filteredPlaces
        .filter((place) => place.place_lat && place.place_lng)
        .map((place) => ({
          id: place.place_id,
          position: [Number(place.place_lat), Number(place.place_lng)] as [
            number,
            number,
          ],
          name: place.place_name ?? "Place",
          category: place.category_name,
        })),
    [filteredPlaces],
  );

  const amenityMarkers = useMemo(() => {
    if (!amenitiesData) return [];

    const toilets = (amenitiesData.public_toilets ?? [])
      .filter((toilet) => toilet.lat != null && toilet.lng != null)
      .map((toilet) => ({
        key: `toilet-${toilet.toilet_id}`,
        name: toilet.address ?? "Public Toilet",
        type: "public_toilet",
        label: "Public Toilet",
        position: [toilet.lat!, toilet.lng!] as [number, number],
      }));

    const furniture = (amenitiesData.street_furniture ?? [])
      .filter((item) => item.lat != null && item.lng != null)
      .map((item) => {
        const type = normalizeAmenityType(item.asset_type);

        return {
          key: `furniture-${item.gis_id}`,
          name: item.asset_type ?? "Street Furniture",
          type,
          label: getAmenityTypeLabel(type, item.asset_type ?? undefined),
          position: [item.lat!, item.lng!] as [number, number],
        };
      });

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

  useEffect(() => {
    if (hasInitializedAmenitySelection || amenityChips.length === 0) return;

    setSelectedAmenityTypes(amenityChips.map((chip) => chip.type));
    setHasInitializedAmenitySelection(true);
  }, [amenityChips, hasInitializedAmenitySelection]);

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

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        wrapperRef.current &&
        !wrapperRef.current.contains(event.target as Node)
      ) {
        setShowSuggestions(false);
        setHighlightedIndex(-1);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    const query = searchInput.trim();
    const isPostcodeLike = /^\d+$/.test(query);

    const shouldSearch =
      (isPostcodeLike && query.length >= 1) ||
      (!isPostcodeLike && query.length >= 2);

    if (!shouldSearch) {
      setSuggestions([]);
      setShowSuggestions(false);
      setHighlightedIndex(-1);
      return;
    }

    const timeoutId = window.setTimeout(async () => {
      setIsLoadingSuggestions(true);

      try {
        const data = await api.localitySuggestions(query);
        setSuggestions(data);
        setHighlightedIndex(-1);

        if (suppressNextSuggestionOpen.current) {
          suppressNextSuggestionOpen.current = false;
          setShowSuggestions(false);
        } else {
          setShowSuggestions(true);
        }
      } catch (error) {
        console.error(error);
        setSuggestions([]);
        setShowSuggestions(false);
      } finally {
        setIsLoadingSuggestions(false);
      }
    }, 250);

    return () => window.clearTimeout(timeoutId);
  }, [searchInput]);

  return (
    <div className="px-3 pt-25 md:px-6 lg:px-6">
      <div className="flex flex-col gap-6 md:h-[calc(100vh-8rem)] md:flex-row md:items-stretch">
        <section className="order-2 md:order-1 flex min-h-0 flex-col rounded-[28px] bg-[#ecece9] p-5 shadow-sm md:h-full md:w-[420px] md:shrink-0">
          <h1 className="text-3xl font-bold text-[#315047]">{locationTitle}</h1>

          <p className="mt-3 text-l text-[#5f6f6a]">
            Discover shared spaces in your local neighborhood.
          </p>

          <form onSubmit={handleSubmit}>
            <div className="mt-4 flex items-start gap-2">
              <div ref={wrapperRef} className="relative w-full">
                <div className="flex items-center justify-between rounded-full border border-[#d9d6c9] bg-[#f8f6ef] px-2 py-1">
                  <input
                    type="text"
                    value={searchInput}
                    onChange={(event) => {
                      setSearchInput(event.target.value);
                      setShowSuggestions(true);
                    }}
                    onFocus={() => {
                      if (
                        !suppressNextSuggestionOpen.current &&
                        suggestions.length > 0
                      ) {
                        setShowSuggestions(true);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (!showSuggestions || suggestions.length === 0) {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          void handleSearch();
                        }
                        return;
                      }

                      if (e.key === "ArrowDown") {
                        e.preventDefault();
                        setHighlightedIndex((prev) =>
                          prev < suggestions.length - 1 ? prev + 1 : 0,
                        );
                      }

                      if (e.key === "ArrowUp") {
                        e.preventDefault();
                        setHighlightedIndex((prev) =>
                          prev > 0 ? prev - 1 : suggestions.length - 1,
                        );
                      }

                      if (e.key === "Enter") {
                        e.preventDefault();

                        if (highlightedIndex >= 0) {
                          handleSelectSuggestion(suggestions[highlightedIndex]);
                        } else {
                          void handleSearch();
                        }
                      }

                      if (e.key === "Escape") {
                        setShowSuggestions(false);
                        setHighlightedIndex(-1);
                      }
                    }}
                    placeholder="E.g., Carlton"
                    className="w-full bg-transparent px-4 py-1.5 text-base text-[#3c4643] outline-none placeholder:text-sm placeholder:text-[#9aa09f]"
                  />

                  <button
                    type="button"
                    onClick={() => void handleSearch()}
                    disabled={isValidatingSearch}
                    className="rounded-full bg-[#1f5b45] px-4 py-1.5 text-base font-semibold text-white transition hover:bg-[#194c3a] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {isValidatingSearch ? "..." : "Search"}
                  </button>
                  {searchInput && (
                    <button
                      type="button"
                      onClick={handleClearSearch}
                      className="rounded-full bg-[#d7d6d1] px-4 py-2 ml-2 text-sm font-medium text-[#55605b] transition hover:bg-[#c9c8c2]"
                    >
                      Clear
                    </button>
                  )}
                </div>

                {showSuggestions &&
                  (suggestions.length > 0 || isLoadingSuggestions) && (
                    <div className="absolute left-0 right-0 top-[calc(100%+0.5rem)] z-30 overflow-hidden rounded-2xl border border-[#e5e7eb] bg-white shadow-xl">
                      {isLoadingSuggestions ? (
                        <div className="px-4 py-3 text-sm text-gray-500">
                          Loading...
                        </div>
                      ) : (
                        <ul className="max-h-72 overflow-y-auto py-2">
                          {suggestions.map((item, index) => (
                            <li key={`${item.locality_id}-${item.match_type}`}>
                              <button
                                type="button"
                                onClick={() => handleSelectSuggestion(item)}
                                className={`flex w-full items-start justify-between px-4 py-3 text-left transition ${
                                  highlightedIndex === index
                                    ? "bg-[#f7faf8]"
                                    : "hover:bg-[#f7faf8]"
                                }`}
                              >
                                <div>
                                  <p className="font-medium text-[#163b2d]">
                                    {item.label}
                                  </p>
                                  <p className="text-sm text-gray-500">
                                    {item.place_count} places
                                  </p>
                                </div>
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
              </div>
            </div>
          </form>
          {statusMessage && (
            <p className="mt-3 text-sm text-[#8b5a38]">{statusMessage}</p>
          )}

          {resolvedLocation && (
            <p className="mt-2 text-sm text-[#2d6a4f]">
              Map centered on {resolvedLocation}
            </p>
          )}

          <div className="mt-6 flex min-h-0 flex-1 flex-col rounded-3xl">
            <div className="shrink-0">
              <p className="text-xs font-bold uppercase tracking-[0.3em] text-[#c57b4f]">
                {`${filteredPlaces.length} PLACES FOUND`}
              </p>

              {placesError && (
                <p className="mt-3 text-sm text-[#9b3b2f]">
                  Could not load places. Check the backend.
                </p>
              )}
            </div>

            <div className="mt-4 min-h-0 flex-1 overflow-y-auto pr-1">
              {placesLoading ? (
                <PlaceListSkeleton />
              ) : filteredPlaces.length === 0 ? (
                <p className="text-sm italic text-[#7f8a86]">
                  No places found. Try a different search or category.
                </p>
              ) : (
                <div className="space-y-3">
                  {filteredPlaces.map((place) => (
                    <PlaceCard
                      key={place.place_id}
                      place={place}
                      onPlaceClick={(placeName) => {
                        const nextQuery = placeName.trim();

                        if (!nextQuery) return;

                        setSearchInput(nextQuery);
                        setSearchParams({ query: nextQuery });
                      }}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>

        <section className="order-1 md:order-2 relative z-0 h-[70vh] min-h-[520px] flex-1 overflow-hidden rounded-2xl shadow-md md:h-auto md:min-h-0 flex justify-end">
          <MapFilterOverlay
            selectedCategories={selectedCategories}
            setSelectedCategories={setSelectedCategories}
            amenityChips={amenityChips}
            selectedAmenityTypes={selectedAmenityTypes}
            setSelectedAmenityTypes={setSelectedAmenityTypes}
            moodOptions={moodOptions}
            selectedMoodTags={selectedMoodTags}
            setSelectedMoodTags={setSelectedMoodTags}
          />

          <LiveFootTrafficControl
            showLiveFootTraffic={showLiveFootTraffic}
            setShowLiveFootTraffic={setShowLiveFootTraffic}
            liveFootTrafficLastUpdated={liveFootTrafficLastUpdated}
            isLiveFootTrafficFetching={isLiveFootTrafficFetching}
            onRefreshLiveFootTraffic={onRefreshLiveFootTraffic}
            liveFootTrafficVisibleCount={liveFootTrafficVisibleCount}
          />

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
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/">CARTO</a>'
              url="https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png"
            />

            {placeMarkers.map((marker) => (
              <Marker
                key={marker.id}
                position={marker.position}
                icon={getPlacePinIcon(marker.category)}
                eventHandlers={{
                  click: () => setSelectedPlaceId(marker.id),
                }}
              >
                <Popup closeButton={false} className="place-detail-popup">
                  {selectedPlaceId === marker.id && (
                    <SelectedPlaceCard
                      place={selectedPlaceDetail}
                      isLoading={selectedPlaceLoading}
                      isError={selectedPlaceError}
                      onClose={() => setSelectedPlaceId(null)}
                    />
                  )}
                </Popup>
              </Marker>
            ))}

            {visibleAmenityMarkers.map((amenity) => (
              <Marker
                key={amenity.key}
                position={amenity.position}
                icon={getAmenityIcon(amenity.type)}
              >
                <Popup>
                  <div className="text-sm">
                    <p className="font-semibold">{amenity.name}</p>
                    <p className="text-gray-500">{amenity.label}</p>
                  </div>
                </Popup>
              </Marker>
            ))}

            {showLiveFootTraffic && liveFootTrafficData && (
              <LiveFootTrafficLayer
                sensors={liveFootTrafficData}
                onVisibleCountChange={setLiveFootTrafficVisibleCount}
              />
            )}

            <SelectedPlaceCard
              place={selectedPlaceDetail}
              isLoading={selectedPlaceLoading}
              isError={selectedPlaceError}
              onClose={() => setSelectedPlaceId(null)}
            />
          </MapContainer>
        </section>
      </div>

      <UnsupportedAreaModal
        open={showUnsupportedModal}
        areaName={searchInput.trim() || "this area"}
        onClose={() => setShowUnsupportedModal(false)}
        onPopularAreaClick={(area) => {
          setShowUnsupportedModal(false);
          void handleSearch(area);
        }}
        onRegisterInterest={() => {
          setShowUnsupportedModal(false);
          navigate(
            `/register-interest?suburb=${encodeURIComponent(searchInput.trim())}`,
          );
        }}
      />
    </div>
  );
};

export default Places;
