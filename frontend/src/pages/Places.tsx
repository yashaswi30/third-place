import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import type { LatLngBoundsExpression, LatLngExpression } from "leaflet";
import { MapContainer, TileLayer, useMap } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import Footer from "../components/Footer";
import Navbar from "../components/Navbar";

const MELBOURNE_CBD: [number, number] = [-37.8136, 144.9631];
const DEFAULT_ZOOM = 14;

type NominatimResult = {
  lat: string;
  lon: string;
  display_name: string;
  boundingbox?: [string, string, string, string];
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
  const [searchParams] = useSearchParams();
  const query = searchParams.get("query")?.trim() ?? "";
  const [mapCenter, setMapCenter] = useState<LatLngExpression>(MELBOURNE_CBD);
  const [mapZoom, setMapZoom] = useState(DEFAULT_ZOOM);
  const [mapBounds, setMapBounds] = useState<LatLngBoundsExpression | null>(
    null
  );
  const [resolvedLocation, setResolvedLocation] = useState("");
  const [statusMessage, setStatusMessage] = useState("");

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

  return (
    <div className="min-h-screen bg-[#f5f2ea]">
      <Navbar />
      <main className="px-6 pb-16 pt-28 md:px-12 lg:px-16">
        <h1 className="text-4xl font-bold text-[#0f3b2f] md:text-5xl">
          Places
        </h1>
        <p className="mt-3 max-w-2xl text-[#46524d]">
          Explore third places across Melbourne. The map below is centered on
          Melbourne CBD.
        </p>
        {query && (
          <p className="mt-2 text-sm text-[#46524d]">
            Showing results for: <span className="font-medium">{query}</span>
          </p>
        )}
        {resolvedLocation && (
          <p className="mt-2 text-sm text-[#2d6a4f]">
            Centered on: <span className="font-medium">{resolvedLocation}</span>
          </p>
        )}
        {statusMessage && (
          <p className="mt-2 text-sm text-[#8b5a38]">{statusMessage}</p>
        )}

        <div className="mt-8 overflow-hidden rounded-2xl shadow-md">
          <MapContainer
            center={MELBOURNE_CBD}
            zoom={DEFAULT_ZOOM}
            scrollWheelZoom
            className="h-[65vh] w-full"
          >
            <MapViewUpdater center={mapCenter} zoom={mapZoom} bounds={mapBounds} />
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
          </MapContainer>
        </div>
      </main>
      <Footer />
    </div>
  );
};

export default Places;
