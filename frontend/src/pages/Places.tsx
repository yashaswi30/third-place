/**
 * Places page — map view with category filtering and amenity overlay.
 *
 * Data layer:
 *   - Categories:  useQuery(categoriesOptions())       → GET /api/categories
 *   - Places:      useQuery(placesOptions(params))      → GET /api/places
 *   - Amenities:   useQuery(nearbyAmenitiesOptions(...)) → GET /api/nearby-amenities
 *   - Geocoding:   Nominatim (OpenStreetMap)
 *
 * All API calls flow through our typed Ky client (lib/api.ts) and
 * TanStack Query (queries/places.ts). No raw fetch(). No mock endpoints.
 */

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import L from "leaflet";
import type { LatLngBoundsExpression, LatLngExpression } from "leaflet";
import { MapContainer, Marker, Popup, TileLayer, useMap } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import Footer from "../components/Footer";
import Navbar from "../components/Navbar";
import {
  categoriesOptions,
  placesOptions,
  nearbyAmenitiesOptions,
} from "@/queries/places";
import type { PlaceSummary, ToiletResult, FurnitureResult } from "@/types/api";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const MELBOURNE_CBD: [number, number] = [-37.8136, 144.9631];
const DEFAULT_ZOOM = 14;

/** Categories shown first in the pill selector. */
const POPULAR_CATEGORIES = ["park", "library", "playground", "cafe"];

// ---------------------------------------------------------------------------
// Map pin icons (SVG-based, no external images needed)
// ---------------------------------------------------------------------------

const createPinIcon = (color: string, size: number) =>
  L.divIcon({
    className: "",
    html: `<span style="display:block;width:${size}px;height:${size}px;background:${color};border:1.5px solid #ffffff;border-radius:50% 50% 50% 0;transform:rotate(-45deg);box-shadow:0 1px 3px rgba(0,0,0,0.35);"></span>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size],
    popupAnchor: [0, -size],
  });

const placePinIcon = createPinIcon("#1f5b45", 24);
const toiletPinIcon = createPinIcon("#f2994a", 16);
const fountainPinIcon = createPinIcon("#2f80ed", 16);
const seatPinIcon = createPinIcon("#9b51e0", 14);

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

type NominatimResult = {
  lat: string;
  lon: string;
  display_name: string;
  boundingbox?: [string, string, string, string];
};

const formatCategoryLabel = (value: string) =>
  value
    .replace(/[_-]+/g, " ")
    .split(" ")
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase())
    .join(" ");

const parseBounds = (
  bounds?: [string, string, string, string],
): LatLngBoundsExpression | null => {
  if (!bounds || bounds.length !== 4) return null;
  const [south, north, west, east] = bounds.map(Number);
  if ([south, north, west, east].some(Number.isNaN)) return null;
  return [
    [south, west],
    [north, east],
  ] as LatLngBoundsExpression;
};

// ---------------------------------------------------------------------------
// Map view controller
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
    if (bounds) {
      map.fitBounds(bounds, { padding: [32, 32] });
      return;
    }
    map.setView(center, zoom);
  }, [map, center, zoom, bounds]);
  return null;
};

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

const Places = () => {
  // --- URL state -----------------------------------------------------------
  const [searchParams, setSearchParams] = useSearchParams();
  const query = searchParams.get("query")?.trim() ?? "";

  // --- Map state -----------------------------------------------------------
  const [mapCenter, setMapCenter] = useState<LatLngExpression>(MELBOURNE_CBD);
  const [mapZoom, setMapZoom] = useState(DEFAULT_ZOOM);
  const [mapBounds, setMapBounds] = useState<LatLngBoundsExpression | null>(null);

  // --- UI state ------------------------------------------------------------
  const [searchInput, setSearchInput] = useState(query);
  const [selectedCategory, setSelectedCategory] = useState<string | undefined>(undefined);
  const [amenitiesEnabled, setAmenitiesEnabled] = useState(false);
  const [resolvedLocation, setResolvedLocation] = useState("");
  const [statusMessage, setStatusMessage] = useState("");

  // Sync search input with URL param
  useEffect(() => { setSearchInput(query); }, [query]);

  // --- Data queries --------------------------------------------------------

  // 1. Categories (reference data, cached forever)
  const { data: themeGroups } = useQuery(categoriesOptions());

  // Flatten theme groups into a sorted category list
  const allCategories = useMemo(() => {
    if (!themeGroups) return [];
    const cats = themeGroups.flatMap((g) =>
      g.categories.map((c) => c.category_name),
    );
    // Put popular categories first
    const popular = POPULAR_CATEGORIES.filter((p) =>
      cats.some((c) => c.toLowerCase() === p),
    );
    const rest = cats
      .filter((c) => !popular.includes(c.toLowerCase()))
      .sort((a, b) => a.localeCompare(b));
    return [...popular, ...rest];
  }, [themeGroups]);

  // 2. Places (filtered by category, paginated)
  const placesQuery = useQuery(
    placesOptions({
      category: selectedCategory,
      search: query || undefined,
      size: 200, // Load enough markers for the map
    }),
  );

  // Convert PlaceSummary[] to map markers
  const placeMarkers = useMemo(() => {
    if (!placesQuery.data?.items) return [];
    return placesQuery.data.items
      .filter(
        (p: PlaceSummary) =>
          p.place_lat && p.place_lng && !Number.isNaN(Number(p.place_lat)),
      )
      .map((p: PlaceSummary) => ({
        key: p.place_id,
        name: p.place_name ?? "Unnamed",
        category: p.category_name ?? "Unknown",
        position: [Number(p.place_lat), Number(p.place_lng)] as [number, number],
      }));
  }, [placesQuery.data]);

  // 3. Nearby amenities (PostGIS spatial query, only when toggled on)
  const centerCoords = mapCenter as [number, number];
  const amenitiesQuery = useQuery(
    nearbyAmenitiesOptions(
      { lat: centerCoords[0], lng: centerCoords[1], radius: 2000 },
      amenitiesEnabled,
    ),
  );

  // Convert amenity results to map markers
  const amenityMarkers = useMemo(() => {
    if (!amenitiesQuery.data) return [];
    const toilets = (amenitiesQuery.data.public_toilets ?? [])
      .filter((t: ToiletResult) => t.lat != null && t.lng != null)
      .map((t: ToiletResult) => ({
        key: `toilet-${t.toilet_id}`,
        name: t.address || "Public Toilet",
        type: "public_toilet" as const,
        position: [t.lat!, t.lng!] as [number, number],
      }));
    const furniture = (amenitiesQuery.data.street_furniture ?? [])
      .filter((f: FurnitureResult) => f.lat != null && f.lng != null)
      .map((f: FurnitureResult) => ({
        key: `furniture-${f.gis_id}`,
        name: f.asset_type || "Street Furniture",
        type: f.asset_type === "Drinking Fountain" ? ("drinking_fountain" as const) : ("seat" as const),
        position: [f.lat!, f.lng!] as [number, number],
      }));
    return [...toilets, ...furniture];
  }, [amenitiesQuery.data]);

  // --- Geocoding -----------------------------------------------------------

  useEffect(() => {
    if (!query) {
      setMapCenter(MELBOURNE_CBD);
      setMapZoom(DEFAULT_ZOOM);
      setMapBounds(null);
      setResolvedLocation("");
      setStatusMessage("");
      return;
    }

    const controller = new AbortController();
    const geocode = async () => {
      setStatusMessage(`Searching for "${query}"...`);
      try {
        const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=au&q=${encodeURIComponent(query)}`;
        const res = await fetch(url, { signal: controller.signal });
        if (!res.ok) throw new Error("Geocoding failed");
        const results: NominatimResult[] = await res.json();
        if (!results.length) {
          setStatusMessage(`No location found for "${query}".`);
          setResolvedLocation("");
          return;
        }
        const r = results[0];
        const lat = Number(r.lat);
        const lng = Number(r.lon);
        if (Number.isNaN(lat) || Number.isNaN(lng)) throw new Error("Bad coords");
        setMapCenter([lat, lng]);
        setMapZoom(15);
        setMapBounds(parseBounds(r.boundingbox));
        setResolvedLocation(r.display_name);
        setStatusMessage("");
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setStatusMessage(`Could not locate "${query}". Please try again.`);
        setResolvedLocation("");
      }
    };
    geocode();
    return () => controller.abort();
  }, [query]);

  // --- Event handlers ------------------------------------------------------

  const handleSearch = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const q = searchInput.trim();
    if (!q) { setSearchParams({}); return; }
    setSearchParams({ query: q });
  };

  const handleClearSearch = () => {
    setSearchInput("");
    setSearchParams({});
  };

  const locationTitle = query || "Melbourne CBD";

  // --- Render --------------------------------------------------------------

  return (
    <div className="min-h-screen bg-[#f5f2ea]">
      <Navbar />
      <main className="px-6 pb-16 pt-28 md:px-12 lg:px-16">
        <div className="flex flex-col gap-6 md:flex-row">
          {/* ---- Sidebar ------------------------------------------------- */}
          <section className="space-y-5 rounded-[28px] bg-[#ecece9] p-5 shadow-sm md:w-[380px] md:shrink-0">
            <h1 className="text-4xl font-bold text-[#18463b]">
              {locationTitle}
            </h1>

            <p className="mb-2 px-2 text-sm text-[#6e746b]">
              Enter a suburb, postcode, or a place name
            </p>
            <form
              onSubmit={handleSearch}
              className="flex items-center rounded-full bg-[#dddddc] p-1.5"
            >
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="E.g., Carlton"
                className="w-full bg-transparent px-4 py-1.5 text-base text-[#3c4643] outline-none placeholder:text-sm placeholder:text-[#9aa09f]"
              />
              <button
                type="submit"
                className="rounded-full bg-[#1f5b45] px-4 py-1.5 text-base font-semibold text-white transition hover:bg-[#194c3a]"
              >
                Search
              </button>
              <button
                type="button"
                onClick={handleClearSearch}
                className="ml-2 rounded-full bg-[#d7d6d1] px-4 py-2 text-sm font-medium text-[#55605b] transition hover:bg-[#c9c8c2]"
              >
                Clear
              </button>
            </form>

            {/* Amenity toggle */}
            <div className="mt-1 flex items-center justify-between">
              <div className="flex items-center gap-3 px-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#cce6d8] text-xs font-medium text-[#245a46]">
                  WC
                </div>
                <p className="text-sm font-semibold text-[#1f312d]">
                  Show Public Amenities on Map
                </p>
              </div>
              <button
                type="button"
                aria-label="Toggle amenities"
                onClick={() => setAmenitiesEnabled((v) => !v)}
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

            {/* Category filter pills */}
            <section className="rounded-3xl border border-[#e8e4d8] bg-[#f4f1e7] p-4">
              <div className="flex items-center justify-between p-2">
                <p className="text-sm font-semibold tracking-[0.22em] text-[#183a32]">
                  FILTER BY CATEGORY
                </p>
                <button
                  type="button"
                  onClick={() => setSelectedCategory(undefined)}
                  className="text-sm font-medium text-[#93734f]"
                >
                  Clear
                </button>
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedCategory(undefined)}
                  className={`rounded-full px-4 py-2 text-sm font-medium transition ${
                    selectedCategory === undefined
                      ? "bg-[#1f5b45] text-white shadow"
                      : "bg-[#e9e5da] text-[#3f4745]"
                  }`}
                >
                  All Categories
                </button>
                {allCategories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() =>
                      setSelectedCategory(
                        selectedCategory === cat ? undefined : cat,
                      )
                    }
                    className={`rounded-full px-4 py-2 text-sm font-medium transition ${
                      selectedCategory === cat
                        ? "bg-[#1f5b45] text-white shadow"
                        : "bg-[#e9e5da] text-[#3f4745]"
                    }`}
                  >
                    {formatCategoryLabel(cat)}
                  </button>
                ))}
              </div>

              {/* Place count */}
              {placesQuery.data && (
                <p className="mt-4 px-2 text-xs text-[#6e746b]">
                  Showing {placeMarkers.length} of {placesQuery.data.total} places
                </p>
              )}
            </section>

            {/* Status messages */}
            {statusMessage && (
              <p className="text-sm text-[#8b5a38]">{statusMessage}</p>
            )}
            {resolvedLocation && (
              <p className="text-sm text-[#2d6a4f]">
                Map centered on {resolvedLocation}
              </p>
            )}
            {placesQuery.isFetching && (
              <p className="text-sm text-[#6e746b]">Loading places...</p>
            )}
          </section>

          {/* ---- Map ----------------------------------------------------- */}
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

              {/* Place markers */}
              {placeMarkers.map((place) => (
                <Marker
                  key={place.key}
                  position={place.position}
                  icon={placePinIcon}
                >
                  <Popup>
                    <div className="text-sm">
                      <p className="font-semibold">{place.name}</p>
                      <p>{formatCategoryLabel(place.category)}</p>
                    </div>
                  </Popup>
                </Marker>
              ))}

              {/* Amenity markers */}
              {amenitiesEnabled &&
                amenityMarkers.map((a) => (
                  <Marker
                    key={a.key}
                    position={a.position}
                    icon={
                      a.type === "public_toilet"
                        ? toiletPinIcon
                        : a.type === "drinking_fountain"
                          ? fountainPinIcon
                          : seatPinIcon
                    }
                  >
                    <Popup>
                      <div className="text-sm">
                        <p className="font-semibold">{a.name}</p>
                        <p>
                          {a.type === "public_toilet"
                            ? "Public Toilet"
                            : a.type === "drinking_fountain"
                              ? "Drinking Fountain"
                              : "Seat"}
                        </p>
                      </div>
                    </Popup>
                  </Marker>
                ))}
            </MapContainer>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
};

export default Places;