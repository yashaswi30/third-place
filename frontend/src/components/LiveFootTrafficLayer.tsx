/**
 * Map overlay for the "Show Pedestrian Traffic" toggle.
 *
 * Renders one visual element per sensor inside the current viewport:
 *   - At zoom >= GLOW_MIN_ZOOM: SVG radial-gradient glows (active sensors)
 *     or dashed-outline rings (stale sensors), both sized in real-world
 *     meters via SVGOverlay bounds.
 *   - At zoom <  GLOW_MIN_ZOOM: tiny semi-transparent CircleMarker dots.
 *
 * Performance:
 *   - Sensors outside `map.getBounds().pad(0.15)` are skipped.
 *   - moveend / zoomend trigger a single setState — the React diff keys
 *     sensors by sensor_id so only the delta mounts/unmounts.
 *
 * Blending:
 *   - Two custom Leaflet panes. Active glows live in a pane with
 *     `mix-blend-mode: screen` so overlapping CBD glows brighten into a
 *     soft halo. Stale rings and low-zoom dots live in a no-blend pane
 *     so they stay clearly readable.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import L, { type SVGOverlay as LeafletSVGOverlay } from "leaflet";
import { CircleMarker, SVGOverlay, useMap, useMapEvents } from "react-leaflet";

import type { LiveFootTrafficSensor } from "@/types/api";

const GLOW_MIN_ZOOM = 15;
const GLOW_RADIUS_METERS = 80;
const VIEWPORT_PAD = 0.15;

const LAT_METERS_PER_DEGREE = 111_000;

const GLOW_PANE = "liveFootTrafficGlowPane";
const BASE_PANE = "liveFootTrafficBasePane";

const TRAFFIC_COLORS = {
  Red: "#e74c3c",
  Amber: "#f39c12",
  Green: "#27ae60",
  Grey: "#9aa0a6",
} as const;

type TrafficColor = keyof typeof TRAFFIC_COLORS;

type LiveFootTrafficLayerProps = {
  sensors: LiveFootTrafficSensor[];
  /**
   * Fires whenever the count of sensors inside the (padded) viewport changes.
   * Called with `null` when the layer unmounts so the parent can distinguish
   * "layer is off" from "layer is on but viewport is empty".
   */
  onVisibleCountChange?: (count: number | null) => void;
};

const formatRelativeTime = (iso: string | null): string | null => {
  if (!iso) return null;

  const date = new Date(iso.replace(" ", "T"));
  if (Number.isNaN(date.getTime())) return null;

  const diffMs = Date.now() - date.getTime();
  if (diffMs < 0) return "just now";

  const minutes = Math.round(diffMs / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;

  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;

  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
};

const formatVsTypical = (
  vsTypical: LiveFootTrafficSensor["vs_typical"],
): string | null => {
  switch (vsTypical) {
    case "Quieter":
      return "Quieter than typical";
    case "Typical":
      return "Typical for this time";
    case "Busier":
      return "Busier than typical";
    default:
      return null;
  }
};

const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const buildTooltipHtml = (sensor: LiveFootTrafficSensor): string => {
  const descriptionText =
    sensor.sensor_description ??
    sensor.sensor_name ??
    `Sensor ${sensor.sensor_id}`;
  const header =
    `<div class="live-foot-traffic-tooltip__eyebrow">Pedestrian Traffic</div>` +
    `<strong>${escapeHtml(descriptionText)}</strong>`;

  if (sensor.colour === "Grey") {
    return `<div class="live-foot-traffic-tooltip">${header}<div class="live-foot-traffic-tooltip__line">No recent live data</div></div>`;
  }

  const level = escapeHtml(sensor.crowd_level);
  const vsLine = formatVsTypical(sensor.vs_typical);
  const updatedLine = formatRelativeTime(sensor.fetched_at);

  const pillModifier = `live-foot-traffic-tooltip__pill--${sensor.colour.toLowerCase()}`;
  const pillContent = vsLine ? `${level} · ${escapeHtml(vsLine)}` : level;
  const pillHtml = `<div class="live-foot-traffic-tooltip__pill ${pillModifier}">${pillContent}</div>`;
  const dividerHtml = `<hr class="live-foot-traffic-tooltip__divider" />`;
  const countHtml =
    `<div class="live-foot-traffic-tooltip__count">` +
    `<span class="live-foot-traffic-tooltip__count-number">${sensor.total_count}</span>` +
    `<span class="live-foot-traffic-tooltip__count-unit">people / 15 minutes</span>` +
    `</div>`;
  const updatedFragment = updatedLine
    ? `<div class="live-foot-traffic-tooltip__line">Last updated ${escapeHtml(updatedLine)}</div>`
    : "";

  return `<div class="live-foot-traffic-tooltip">${header}${pillHtml}${dividerHtml}${countHtml}${updatedFragment}</div>`;
};

const computeBounds = (
  latitude: number,
  longitude: number,
): L.LatLngBoundsExpression => {
  const lngMetersPerDegree =
    LAT_METERS_PER_DEGREE * Math.cos((latitude * Math.PI) / 180);
  const dLat = GLOW_RADIUS_METERS / LAT_METERS_PER_DEGREE;
  const dLng = GLOW_RADIUS_METERS / lngMetersPerDegree;

  return [
    [latitude - dLat, longitude - dLng],
    [latitude + dLat, longitude + dLng],
  ];
};

const useSensorTooltip = (
  ref: React.RefObject<L.Layer | null>,
  sensor: LiveFootTrafficSensor,
) => {
  useEffect(() => {
    const layer = ref.current;
    if (!layer) return;

    layer.bindTooltip(buildTooltipHtml(sensor), {
      direction: "top",
      sticky: true,
      opacity: 0.95,
      className: "live-foot-traffic-tooltip-wrap",
    });

    return () => {
      layer.unbindTooltip();
    };
  }, [ref, sensor]);
};

type LocatedSensor = LiveFootTrafficSensor & {
  latitude: number;
  longitude: number;
};

type SensorOverlayProps = {
  sensor: LocatedSensor;
};

function SensorGlow({ sensor }: SensorOverlayProps) {
  const overlayRef = useRef<LeafletSVGOverlay | null>(null);
  useSensorTooltip(overlayRef, sensor);

  const bounds = useMemo(
    () => computeBounds(sensor.latitude, sensor.longitude),
    [sensor.latitude, sensor.longitude],
  );

  const colorHex =
    TRAFFIC_COLORS[sensor.colour as TrafficColor] ?? TRAFFIC_COLORS.Grey;
  const gradientId = `live-foot-traffic-glow-${sensor.sensor_id}`;

  return (
    <SVGOverlay
      ref={overlayRef}
      bounds={bounds}
      pane={GLOW_PANE}
      interactive
      attributes={{ viewBox: "0 0 100 100", style: "pointer-events: none;" }}
    >
      <defs>
        <radialGradient id={gradientId} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={colorHex} stopOpacity={0.7} />
          <stop offset="55%" stopColor={colorHex} stopOpacity={0.4} />
          <stop offset="100%" stopColor={colorHex} stopOpacity={0} />
        </radialGradient>
      </defs>
      <circle
        cx="50"
        cy="50"
        r="50"
        fill={`url(#${gradientId})`}
        style={{ pointerEvents: "visiblePainted" }}
      />
    </SVGOverlay>
  );
}

function StaleRing({ sensor }: SensorOverlayProps) {
  const overlayRef = useRef<LeafletSVGOverlay | null>(null);
  useSensorTooltip(overlayRef, sensor);

  const bounds = useMemo(
    () => computeBounds(sensor.latitude, sensor.longitude),
    [sensor.latitude, sensor.longitude],
  );

  return (
    <SVGOverlay
      ref={overlayRef}
      bounds={bounds}
      pane={BASE_PANE}
      interactive
      attributes={{ viewBox: "0 0 100 100", style: "pointer-events: none;" }}
    >
      <circle
        cx="50"
        cy="50"
        r="44"
        fill="none"
        stroke={TRAFFIC_COLORS.Grey}
        strokeWidth={1.5}
        strokeOpacity={0.35}
        strokeDasharray="4 3"
        style={{ pointerEvents: "visiblePainted" }}
      />
    </SVGOverlay>
  );
}

function SensorDot({ sensor }: SensorOverlayProps) {
  const markerRef = useRef<L.CircleMarker | null>(null);
  useSensorTooltip(markerRef, sensor);

  const isStale = sensor.colour === "Grey";
  const colorHex =
    TRAFFIC_COLORS[sensor.colour as TrafficColor] ?? TRAFFIC_COLORS.Grey;

  return (
    <CircleMarker
      ref={markerRef}
      center={[sensor.latitude, sensor.longitude]}
      radius={5}
      pane={BASE_PANE}
      pathOptions={{
        color: colorHex,
        weight: isStale ? 1 : 0.5,
        fillColor: colorHex,
        fillOpacity: isStale ? 0 : 0.6,
        dashArray: isStale ? "3 2" : undefined,
      }}
    />
  );
}

export function LiveFootTrafficLayer({
  sensors,
  onVisibleCountChange,
}: LiveFootTrafficLayerProps) {
  const map = useMap();

  // Create panes synchronously during render (before any <SVGOverlay> child
  // tries to attach itself to the map in its own useEffect). The lazy
  // initializer runs once per mount; the getPane guard keeps it idempotent
  // under React StrictMode and re-mounts.
  useState(() => {
    if (!map.getPane(GLOW_PANE)) {
      const glowPane = map.createPane(GLOW_PANE);
      glowPane.style.zIndex = "300";
      // `multiply` keeps colors vivid against the light Carto Voyager basemap
      // (screen mode washes them toward white), and overlapping glows darken
      // naturally which reads as "denser / busier" in dense CBD clusters.
      glowPane.style.mixBlendMode = "multiply";
      glowPane.style.pointerEvents = "none";
    }

    if (!map.getPane(BASE_PANE)) {
      const basePane = map.createPane(BASE_PANE);
      basePane.style.zIndex = "300";
    }

    return null;
  });

  const [view, setView] = useState(() => ({
    bounds: map.getBounds(),
    zoom: map.getZoom(),
  }));

  useMapEvents({
    moveend: () => setView({ bounds: map.getBounds(), zoom: map.getZoom() }),
    zoomend: () => setView({ bounds: map.getBounds(), zoom: map.getZoom() }),
  });

  const paddedBounds = useMemo(
    () => view.bounds.pad(VIEWPORT_PAD),
    [view.bounds],
  );

  const visibleSensors = useMemo<LocatedSensor[]>(
    () =>
      sensors.filter(
        (sensor): sensor is LocatedSensor =>
          sensor.latitude !== null &&
          sensor.longitude !== null &&
          paddedBounds.contains([sensor.latitude, sensor.longitude]),
      ),
    [sensors, paddedBounds],
  );

  const visibleCount = visibleSensors.length;
  useEffect(() => {
    onVisibleCountChange?.(visibleCount);
  }, [visibleCount, onVisibleCountChange]);

  // Reset to `null` when the layer unmounts so the parent UI can distinguish
  // "off" from "on but empty viewport". Kept in its own effect so it only runs
  // on unmount, not on every visible-count change.
  useEffect(() => {
    return () => {
      onVisibleCountChange?.(null);
    };
  }, [onVisibleCountChange]);

  const useGlow = view.zoom >= GLOW_MIN_ZOOM;

  return (
    <>
      {visibleSensors.map((sensor) => {
        const isStale = sensor.colour === "Grey";

        if (!useGlow) {
          return <SensorDot key={sensor.sensor_id} sensor={sensor} />;
        }

        return isStale ? (
          <StaleRing key={sensor.sensor_id} sensor={sensor} />
        ) : (
          <SensorGlow key={sensor.sensor_id} sensor={sensor} />
        );
      })}
    </>
  );
}
