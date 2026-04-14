import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import type { LatLngBoundsExpression, LatLngExpression } from "leaflet";
import { MapContainer, TileLayer, useMap } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import Footer from "../components/Footer";
import Navbar from "../components/Navbar";

const MELBOURNE_CBD: [number, number] = [-37.8136, 144.9631];
const DEFAULT_ZOOM = 14;
const VIBE_FILTERS = ["Quiet", "Social", "Accessible", "Free WiFi"] as const;

type VibeFilter = (typeof VIBE_FILTERS)[number];

type NominatimResult = {
  lat: string;
  lon: string;
  display_name: string;
  boundingbox?: [string, string, string, string];
};

type MockPlace = {
  id: string;
  name: string;
  description: string;
  status: string;
  distance: string;
  category: "PARK" | "LIBRARY" | "COMMUNITY";
  vibes: VibeFilter[];
};

const MOCK_PLACES: MockPlace[] = [
  {
    id: "1",
    name: "Exhibition Gardens",
    description: "Heritage-listed gardens perfect for quiet reading under trees.",
    status: "Open now",
    distance: "400m away",
    category: "PARK",
    vibes: ["Quiet", "Accessible"],
  },
  {
    id: "2",
    name: "Carlton Library",
    description: "Community-focused space with work tables and free internet.",
    status: "Closing soon",
    distance: "1.2km away",
    category: "LIBRARY",
    vibes: ["Quiet", "Free WiFi", "Accessible"],
  },
  {
    id: "3",
    name: "Kathleen Syme Centre",
    description: "Refurbished hall hosting workshops and social meetups.",
    status: "Open now",
    distance: "850m away",
    category: "COMMUNITY",
    vibes: ["Social", "Accessible"],
  },
];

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
    null
  );
  const [searchInput, setSearchInput] = useState(query);
  const [selectedVibe, setSelectedVibe] = useState<VibeFilter>("Social");
  const [resolvedLocation, setResolvedLocation] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const locationTitle = query ? `${query} Commons` : "Melbourne CBD Commons";

  const visiblePlaces = useMemo(
    () => MOCK_PLACES.filter((place) => place.vibes.includes(selectedVibe)),
    [selectedVibe]
  );

  useEffect(() => {
    setSearchInput(query);
  }, [query]);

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
          query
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

  const categoryStyles: Record<MockPlace["category"], string> = {
    PARK: "bg-[#e8efe8] text-[#4f6a55]",
    LIBRARY: "bg-[#e2ebff] text-[#4063a6]",
    COMMUNITY: "bg-[#f9ecdf] text-[#b4692f]",
  };

  return (
    <div className="min-h-screen bg-[#f5f2ea]">
      <Navbar />
      <main className="px-6 pb-16 pt-28 md:px-12 lg:px-16">
        <div className="flex flex-col gap-6 md:flex-row">
          <section className="rounded-[28px] bg-[#ecece9] p-5 shadow-sm md:w-[380px] md:shrink-0">
            <h1 className="text-4xl font-bold text-[#315047]">{locationTitle}</h1>
            <p className="mt-3 text-xl text-[#5f6f6a]">
              Discover shared spaces in your local neighborhood.
            </p>

            <p className="mt-8 text-xs font-semibold tracking-[0.22em] text-[#7f8a86]">
              FILTER BY VIBE
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {VIBE_FILTERS.map((vibe) => (
                <button
                  key={vibe}
                  onClick={() => setSelectedVibe(vibe)}
                  className={`rounded-full border px-3 py-1.5 text-sm font-medium transition ${
                    selectedVibe === vibe
                      ? "border-[#eea777] bg-[#eea777] text-[#6d3f21]"
                      : "border-[#e1e1de] bg-[#f4f4f2] text-[#434a48]"
                  }`}
                >
                  {vibe}
                </button>
              ))}
            </div>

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

            <p className="mt-9 text-xs font-semibold tracking-[0.22em] text-[#7f8a86]">
              NEARBY TODAY
            </p>
            <div className="mt-4 space-y-3">
              {visiblePlaces.map((place) => (
                <article
                  key={place.id}
                  className="overflow-hidden rounded-2xl border border-[#dfdfdc] bg-[#f7f7f5]"
                >
                  <div className="flex items-stretch">
                    <div
                      className={`w-1.5 ${
                        place.category === "LIBRARY"
                          ? "bg-[#5f9efe]"
                          : place.category === "COMMUNITY"
                            ? "bg-[#f39f5a]"
                            : "bg-transparent"
                      }`}
                    />
                    <div className="flex w-full gap-3 p-3.5">
                      <div className="h-16 w-16 shrink-0 rounded bg-[#cecece]" />
                      <div className="min-w-0">
                        <div className="flex items-start justify-between gap-3">
                          <h2 className="text-lg font-semibold text-[#202523]">
                            {place.name}
                          </h2>
                          <span
                            className={`rounded-full px-2 py-1 text-xs font-semibold ${categoryStyles[place.category]}`}
                          >
                            {place.category}
                          </span>
                        </div>
                        <p className="mt-1 text-sm leading-snug text-[#4a504f]">
                          {place.description}
                        </p>
                        <p className="mt-2 text-sm text-[#705f4f]">
                          {place.status} - {place.distance}
                        </p>
                      </div>
                    </div>
                  </div>
                </article>
              ))}
            </div>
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
            </MapContainer>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
};

export default Places;
