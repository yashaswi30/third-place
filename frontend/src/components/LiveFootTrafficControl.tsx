/**
 * Bottom-left map control: a single toggle button for the live pedestrian
 * traffic layer, with a legend panel that slides out next to the button
 * whenever the layer is on.
 *
 * Placed inside the `<section>` that wraps the MapContainer in Places.tsx —
 * NOT inside `<MapContainer>` itself, so it doesn't need a Leaflet pane.
 */

import { useState } from "react";
import type { Dispatch, SetStateAction } from "react";

const LIVE_FOOT_TRAFFIC_LEGEND: ReadonlyArray<{
  key: string;
  label: string;
  color: string;
  stale?: boolean;
}> = [
  { key: "crowded", label: "Crowded", color: "#e74c3c" },
  { key: "moderate", label: "Moderate", color: "#f39c12" },
  { key: "calm", label: "Calm", color: "#27ae60" },
  { key: "stale", label: "No recent data", color: "#9aa0a6", stale: true },
];

const formatLiveTrafficRelative = (iso: string | null): string => {
  if (!iso) return "Not yet loaded";

  const date = new Date(iso.replace(" ", "T"));
  if (Number.isNaN(date.getTime())) return "Recently";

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

type LiveFootTrafficControlProps = {
  showLiveFootTraffic: boolean;
  setShowLiveFootTraffic: Dispatch<SetStateAction<boolean>>;
  liveFootTrafficLastUpdated: string | null;
  isLiveFootTrafficFetching: boolean;
  onRefreshLiveFootTraffic: () => void;
  /**
   * Number of sensors inside the current map viewport, or `null` when the
   * layer is off / hasn't reported yet. When `0`, the legend swaps to a
   * contextual empty-state message.
   */
  liveFootTrafficVisibleCount: number | null;
};

export function LiveFootTrafficControl({
  showLiveFootTraffic,
  setShowLiveFootTraffic,
  liveFootTrafficLastUpdated,
  isLiveFootTrafficFetching,
  onRefreshLiveFootTraffic,
  liveFootTrafficVisibleCount,
}: LiveFootTrafficControlProps) {
  const emptyArea = showLiveFootTraffic && liveFootTrafficVisibleCount === 0;
  const [legendOpen, setLegendOpen] = useState(true);

  const handleToggleTraffic = () => {
    setShowLiveFootTraffic((current) => !current);
    setLegendOpen(true);
  };

  return (
    <div className="pointer-events-none absolute bottom-4 left-4 z-[1000] flex flex-col-reverse items-start gap-2">
      <button
        type="button"
        onClick={handleToggleTraffic}
        aria-pressed={showLiveFootTraffic}
        className={`pointer-events-auto flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold shadow-md backdrop-blur-md transition ${
          showLiveFootTraffic
            ? "border-[#1f5b45] bg-[#f4f1e7] text-[#1f5b45]"
            : "border-white/80 bg-white/90 text-[#42504b] hover:border-[#1f5b45]/40 hover:text-[#1f5b45]"
        }`}
      >
        <span>🚶</span>
        Show Pedestrian Traffic
      </button>

      {showLiveFootTraffic && legendOpen && (
        <div className="pointer-events-auto w-36 rounded-2xl border border-[#e5e1d4] bg-[#fffdf6] p-3 shadow-xl">
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="text-xs font-bold uppercase tracking-[0.1em] text-[#24463b]">
              Pedestrian Traffic
            </p>
            <button
              type="button"
              onClick={() => setLegendOpen(false)}
              aria-label="Hide legend"
              className="-mr-1 -mt-1 flex h-5 w-5 items-center justify-center rounded-full text-sm leading-none text-[#9a7b52] transition hover:bg-[#e5e1d4]/60 hover:text-[#1f5b45]"
            >
              ×
            </button>
          </div>

          {emptyArea ? (
            <div className="flex flex-col items-center gap-1 py-4 text-center">
              <span className="text-2xl" aria-hidden>
                🌫️
              </span>
              <p className="text-sm font-semibold text-[#3f4745]">
                No live data available
              </p>
              <p className="text-xs text-[#7b816f]">
                Pan or zoom out to find pedestrian sensors.
              </p>
            </div>
          ) : (
            <>
              <div className="space-y-1.5">
                {LIVE_FOOT_TRAFFIC_LEGEND.map((item) => (
                  <div
                    key={item.key}
                    className="flex items-center gap-2 px-1 py-1 text-xs text-[#3f4745]"
                  >
                    <span
                      className={`live-foot-traffic-legend-dot ${
                        item.stale ? "live-foot-traffic-legend-dot--stale" : ""
                      }`}
                      style={
                        item.stale ? undefined : { backgroundColor: item.color }
                      }
                    />
                    <span>{item.label}</span>
                  </div>
                ))}
              </div>

              <p className="mt-3 border-t border-[#e5e1d4] pt-2 text-xs text-[#7b816f]">
                Updated {formatLiveTrafficRelative(liveFootTrafficLastUpdated)}
              </p>
              <button
                type="button"
                onClick={onRefreshLiveFootTraffic}
                disabled={isLiveFootTrafficFetching}
                className="flex items-center gap-1 mt-2 text-xs font-semibold text-[#9a7b52] transition hover:text-[#1f5b45] disabled:cursor-not-allowed disabled:opacity-50"
              >
                Refresh
                <span
                  className={isLiveFootTrafficFetching ? "animate-spin" : ""}
                  aria-hidden
                >
                  ⟳
                </span>
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
