import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import L from "leaflet";
import type { LatLngBoundsExpression, LatLngExpression } from "leaflet";
import { MapContainer, Marker, Popup, TileLayer, useMap } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import Footer from "../components/Footer";
import Navbar from "../components/Navbar";

const MELBOURNE_CBD: [number, number] = [-37.8136, 144.9631];
const DEFAULT_ZOOM = 14;
const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8000"
).replace(/\/$/, "");
const POPULAR_DEFAULT_CATEGORIES = [
  "park",
  "library",
  "playground",
  "religious place",
];
const ALL_CATEGORIES_OPTION = "__all_categories__";

type NominatimResult = {
  lat: string;
  lon: string;
  display_name: string;
  boundingbox?: [string, string, string, string];
};

type ThirdPlaceRow = Record<string, string>;

type ThirdPlacesResponse = {
  count: number;
  data: ThirdPlaceRow[];
};

type PublicToiletRow = Record<string, string>;
type DrinkingFountainRow = Record<string, string>;

type AmenitiesResponse = {
  public_toilets: { count: number; data: PublicToiletRow[] };
  drinking_fountains: { count: number; data: DrinkingFountainRow[] };
};

type PlaceMarker = {
  key: string;
  name: string;
  category: string;
  position: [number, number];
};

type AmenityMarker = {
  key: string;
  name: string;
  type: "public_toilet" | "drinking_fountain";
  position: [number, number];
};

const createColoredPinIcon = (color: string, size: number) =>
  L.divIcon({
    className: "",
    html: `<span style="display:block;width:${size}px;height:${size}px;background:${color};border:1.5px solid #ffffff;border-radius:50% 50% 50% 0;transform:rotate(-45deg);box-shadow:0 1px 3px rgba(0,0,0,0.35);"></span>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size],
    popupAnchor: [0, -size],
  });

const placePinIcon = createColoredPinIcon("#1f5b45", 24);
const toiletPinIcon = createColoredPinIcon("#f2994a", 16);
const fountainPinIcon = createColoredPinIcon("#2f80ed", 16);

const normalizeCategory = (value: string) =>
  value.trim().toLowerCase().replace(/[_-]+/g, " ");

const formatCategoryLabel = (value: string) =>
  value
    .replace(/[_-]+/g, " ")
    .split(" ")
    .filter(Boolean)
    .map((part) => part[0].toUpperCase() + part.slice(1).toLowerCase())
    .join(" ");

const isDefined = <T,>(value: T | null | undefined): value is T =>
  value !== null && value !== undefined;

const parseCoordinatePair = (value: string): [number, number] | null => {
  const parts = value.split(",").map((part) => Number(part.trim()));
  if (parts.length !== 2 || parts.some((part) => Number.isNaN(part))) {
    return null;
  }
  return [parts[0], parts[1]];
};

const extractThirdPlaceCoordinate = (
  row: ThirdPlaceRow,
): [number, number] | null => {
  const lat = Number(row.original_lat ?? row.lat ?? "");
  const lng = Number(row.original_lng ?? row.lon ?? row.lng ?? "");
  if (Number.isNaN(lat) || Number.isNaN(lng)) {
    return null;
  }
  return [lat, lng];
};

const parseBounds = (bounds?: [string, string, string, string]) => {
  if (!bounds || bounds.length !== 4) {
    return null;
  }
  const [south, north, west, east] = bounds.map((value) => Number(value));
  if ([south, north, west, east].some((value) => Number.isNaN(value))) {
    return null;
  }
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

const Places = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const query = searchParams.get("query")?.trim() ?? "";
  const [mapCenter, setMapCenter] = useState<LatLngExpression>(MELBOURNE_CBD);
  const [mapZoom, setMapZoom] = useState(DEFAULT_ZOOM);
  const [mapBounds, setMapBounds] = useState<LatLngBoundsExpression | null>(
    null,
  );
  const [searchInput, setSearchInput] = useState(query);
  const [availableCategories, setAvailableCategories] = useState<string[]>([]);
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [categoriesReady, setCategoriesReady] = useState(false);
  const [placeMarkers, setPlaceMarkers] = useState<PlaceMarker[]>([]);
  const [amenitiesEnabled, setAmenitiesEnabled] = useState(false);
  const [amenitiesFetched, setAmenitiesFetched] = useState(false);
  const [amenityMarkers, setAmenityMarkers] = useState<AmenityMarker[]>([]);
  const [resolvedLocation, setResolvedLocation] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [dataStatusMessage, setDataStatusMessage] = useState("");
  const locationTitle = query || "Melbourne CBD";
  const allCategoriesSelected =
    availableCategories.length > 0 &&
    selectedCategories.length === availableCategories.length;
  const orderedCategories = (() => {
    const popular = POPULAR_DEFAULT_CATEGORIES.flatMap((popularCategory) => {
      const match = availableCategories.find(
        (category) => normalizeCategory(category) === popularCategory,
      );
      return match ? [match] : [];
    });

    const popularSet = new Set(popular);
    const otherCategories = availableCategories.filter(
      (category) => normalizeCategory(category) === "other",
    );
    const regularCategories = availableCategories.filter(
      (category) =>
        !popularSet.has(category) && normalizeCategory(category) !== "other",
    );

    return [...popular, ...regularCategories, ...otherCategories];
  })();

  useEffect(() => {
    setSearchInput(query);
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
        setMapZoom(15);
        setMapBounds(parseBounds(result.boundingbox));
        setResolvedLocation(result.display_name);
        setStatusMessage("");
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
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

  return (
    <div className="min-h-screen bg-[#f5f2ea]">
      <Navbar />
      <main className="px-6 pb-16 pt-28 md:px-12 lg:px-16">
        <div className="flex flex-col gap-6 md:flex-row">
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
              <button
                type="button"
                onClick={handleClearSearch}
                className="ml-2 rounded-full bg-[#d7d6d1] px-4 py-2 text-sm font-medium text-[#55605b] transition hover:bg-[#c9c8c2]"
              >
                Clear
              </button>
            </form>

            <div className="mt-1 flex items-center justify-between">
              <div className="flex items-center gap-3 px-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#cce6d8] text-xs font-medium text-[#245a46]">
                  WC
                </div>
                <div>
                  <p className="text-sm font-semibold text-[#1f312d]">
                    Show Public Amenities on Map
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Toggle amenities"
                onClick={() => setAmenitiesEnabled((current) => !current)}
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
            <br />

            <section className="rounded-3xl border border-[#e8e4d8] bg-[#f4f1e7] p-4">
              <div className="flex items-center justify-between p-2">
                <p className="text-sm font-semibold tracking-[0.22em] text-[#183a32]">
                  FILTER BY CATEGORY
                </p>
                <button
                  type="button"
                  onClick={() => setSelectedCategories([])}
                  className="text-sm font-medium text-[#93734f]"
                >
                  Clear
                </button>
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  key={ALL_CATEGORIES_OPTION}
                  type="button"
                  onClick={() =>
                    setSelectedCategories(
                      allCategoriesSelected ? [] : [...availableCategories],
                    )
                  }
                  className={`rounded-full px-4 py-2 text-sm font-medium transition ${
                    allCategoriesSelected
                      ? "bg-[#1f5b45] text-white shadow"
                      : "bg-[#e9e5da] text-[#3f4745]"
                  }`}
                >
                  All Categories
                </button>
                {orderedCategories.map((category) => (
                  <button
                    key={category}
                    type="button"
                    onClick={() =>
                      setSelectedCategories((current) =>
                        current.includes(category)
                          ? current.filter((item) => item !== category)
                          : [...current, category],
                      )
                    }
                    className={`rounded-full px-4 py-2 text-sm font-medium transition ${
                      selectedCategories.includes(category)
                        ? "bg-[#1f5b45] text-white shadow"
                        : "bg-[#e9e5da] text-[#3f4745]"
                    }`}
                  >
                    {formatCategoryLabel(category)}
                  </button>
                ))}
              </div>

              <div className="mt-7 p-2">
                <p className="text-sm font-semibold tracking-[0.22em] text-[#183a32]">
                  ADVANCED FILTERING
                </p>
                <p className="mb-2 py-1 text-sm text-[#6e746b]">
                  Filter for places that have amenities nearby
                </p>
                <label className="mt-4 flex items-center gap-3 text-base text-[#283330]">
                  <input
                    type="checkbox"
                    className="h-6 w-6 appearance-none rounded-md border border-[#cad0cf] bg-[#f4f1e7]"
                  />
                  Public Toilets
                </label>
                <label className="mt-3 flex items-center gap-3 text-base text-[#283330]">
                  <input
                    type="checkbox"
                    className="h-6 w-6 appearance-none rounded-md border border-[#cad0cf] bg-[#f4f1e7]"
                  />
                  Drinking Fountain
                </label>
              </div>

              <button
                type="button"
                className="mt-6 w-full rounded-full bg-[#1f5b45] px-4 py-3 text-base font-semibold text-white"
              >
                Apply Advanced Filters
              </button>
            </section>

            {statusMessage && (
              <p className="text-sm text-[#8b5a38]">{statusMessage}</p>
            )}
            {resolvedLocation && (
              <p className="text-sm text-[#2d6a4f]">
                Map centered on {resolvedLocation}
              </p>
            )}
            {dataStatusMessage && (
              <p className="text-sm text-[#8b5a38]">{dataStatusMessage}</p>
            )}
          </section>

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
              {amenitiesEnabled &&
                amenityMarkers.map((amenity) => (
                  <Marker
                    key={amenity.key}
                    position={amenity.position}
                    icon={
                      amenity.type === "public_toilet"
                        ? toiletPinIcon
                        : fountainPinIcon
                    }
                  >
                    <Popup>
                      <div className="text-sm">
                        <p className="font-semibold">{amenity.name}</p>
                        <p>
                          {amenity.type === "public_toilet"
                            ? "Public Toilet"
                            : "Drinking Fountain"}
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
