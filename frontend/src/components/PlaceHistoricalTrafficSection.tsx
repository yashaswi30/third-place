import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Bar,
  BarChart,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { HelpCircle } from "lucide-react";
import {
  formatRelativeTime,
  liveTrafficPillText,
} from "@/lib/liveFootTrafficFormat";
import {
  pedestrianLiveSensorOptions,
  placeHistoricalTrafficOptions,
} from "@/queries/places";
import type { HistoricalTrafficHour } from "@/types/api";
import {
  getMelbourneHourH23,
  getMelbourneWeekdayMonday0,
} from "@/lib/melbourneDateTime";

const DOW_LABELS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
] as const;

/** Hours must be ascending to match bar order. */
const X_TICK_HOURS = [0, 3, 6, 9, 12, 15, 18, 21];

function formatHourAxisLabel(hour: number): string {
  if (hour === 0) return "12am";
  if (hour < 12) return `${hour}am`;
  if (hour === 12) return "12pm";
  return `${hour - 12}pm`;
}

function formatAvgCount(value: number): string {
  if (Number.isInteger(value)) return String(value);
  return value.toFixed(0);
}

type ChartRow = HistoricalTrafficHour & { isNow: boolean };

function TrafficUnavailableMessage() {
  return (
    <div className="rounded-[1.75rem] bg-[#f1f4ee] p-4">
      <p className="px-2 text-sm text-[#6b7a72]">
        Pedestrian traffic data is not available in this area.
      </p>
    </div>
  );
}

export function PlaceHistoricalTrafficSection({
  placeId,
}: {
  placeId: string;
}) {
  const { data, isLoading, isError } = useQuery(
    placeHistoricalTrafficOptions(placeId),
  );
  const sensorId = data?.sensor_id ?? 0;
  const {
    data: liveSensor,
    isLoading: liveLoading,
    isError: liveError,
  } = useQuery(pedestrianLiveSensorOptions(sensorId));
  const [selectedDow, setSelectedDow] = useState(() =>
    getMelbourneWeekdayMonday0(),
  );

  const melbourneDow = getMelbourneWeekdayMonday0();
  const melbourneHour = getMelbourneHourH23();

  const chartData: ChartRow[] = useMemo(() => {
    if (!data) return [];
    const day = data.days.find((d) => d.day_of_week === selectedDow);
    if (!day) return [];
    const showNow = selectedDow === melbourneDow;
    return day.hours.map((h) => ({
      ...h,
      isNow: showNow && h.hour === melbourneHour,
    }));
  }, [data, selectedDow, melbourneDow, melbourneHour]);

  if (isLoading || data === undefined) {
    return null;
  }
  if (isError) {
    return null;
  }
  if (data === null) {
    return <TrafficUnavailableMessage />;
  }

  return (
    <div className="rounded-[1.75rem] bg-[#f1f4ee] p-5">
      <div>
        <h3 className="text-2xl font-semibold text-[#18261f]">
          Popular Times in This Area
        </h3>
      </div>
      <div className="flex flex-col gap-3 border-b border-dashed border-[#b8c4b0] py-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex shrink-0 items-center gap-2 self-end sm:self-start">
          <label className="sr-only" htmlFor="historical-traffic-day">
            Day of week
          </label>
          <select
            id="historical-traffic-day"
            value={selectedDow}
            onChange={(e) =>
              setSelectedDow(Number.parseInt(e.target.value, 10))
            }
            className="rounded-lg border border-[#c5d4c0] bg-white px-3 py-2 text-sm font-medium text-[#163b2d] shadow-sm"
          >
            {DOW_LABELS.map((label, i) => (
              <option key={label} value={i}>
                {label}
              </option>
            ))}
          </select>
          <div className="group relative">
            <button
              type="button"
              className="flex h-4 w-4 items-center justify-center rounded-full border border-[#c5d4c0] bg-white text-[#5f6a65] shadow-sm transition hover:bg-[#f7f9f5]"
              aria-describedby="historical-traffic-help-tooltip"
              aria-label="Where this traffic data comes from"
            >
              <HelpCircle className="h-4 w-4" aria-hidden />
            </button>
            <div
              id="historical-traffic-help-tooltip"
              role="tooltip"
              className="pointer-events-none invisible absolute right-0 top-[calc(100%+0.5rem)] z-20 w-[min(18rem,calc(100vw-2rem))] rounded-lg border border-[#c5d4c0] bg-white p-3 text-left text-xs leading-snug text-[#6b7a72] opacity-0 shadow-lg transition-opacity duration-150 group-hover:pointer-events-auto group-hover:visible group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:visible group-focus-within:opacity-100"
            >
              Average pedestrian counts near{" "}
              {data.sensor_description ?? "the nearest sensor"}
              {data.distance_m != null
                ? ` · ${Math.round(data.distance_m)} metres from here`
                : null}
            </div>
          </div>
        </div>
      </div>

      <div className="mt-4 h-[220px] w-full min-w-0">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={chartData}
            margin={{ top: 8, right: 4, left: 0, bottom: 20 }}
            barCategoryGap="12%"
          >
            <XAxis
              type="category"
              dataKey="hour"
              ticks={X_TICK_HOURS}
              tickFormatter={formatHourAxisLabel}
              tick={{ fill: "#5f6a65", fontSize: 11 }}
              axisLine={{ stroke: "#c5d4c0" }}
              tickLine={{ stroke: "#c5d4c0" }}
            />
            <YAxis hide domain={[0, "dataMax"]} />
            <Tooltip
              cursor={{ fill: "rgba(14, 90, 67, 0.06)" }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const row = payload[0].payload as ChartRow;
                return (
                  <div className="rounded-lg border border-[#dce8cf] bg-white px-3 py-2 text-sm text-[#163b2d] shadow-md">
                    <span className="font-semibold">
                      {formatAvgCount(row.avg_count)}
                    </span>{" "}
                    pedestrians at {formatHourAxisLabel(row.hour)}
                  </div>
                );
              }}
            />
            <Bar
              dataKey="avg_count"
              maxBarSize={14}
              radius={[6, 6, 0, 0]}
              isAnimationActive={false}
            >
              {chartData.map((entry, index) => (
                <Cell
                  key={`bar-${entry.hour}-${index}`}
                  fill={entry.isNow ? "#0e5a43" : "#5eb89a"}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="mt-6 border-t border-dashed border-[#b8c4b0] pt-5">
        <div className="place-historical-traffic__live-row mb-3 flex flex-wrap items-center gap-2">
          <div className="live-foot-traffic-tooltip__pill live-foot-traffic-tooltip__pill--live shrink-0">
            Live
          </div>
          {liveLoading ? (
            <p className="text-sm font-medium text-[#6b7a72]">
              Loading live traffic…
            </p>
          ) : liveError ? (
            <p className="text-sm font-medium text-[#8b4a43]">
              Could not load live traffic for this sensor.
            </p>
          ) : liveSensor != null ? (
            liveSensor.colour === "Grey" ? (
              <div className="live-foot-traffic-tooltip__line">
                No recent live data
              </div>
            ) : (
              <div
                className={`live-foot-traffic-tooltip__pill live-foot-traffic-tooltip__pill--${liveSensor.colour.toLowerCase()}`}
              >
                {liveTrafficPillText(liveSensor)}
              </div>
            )
          ) : !liveLoading && sensorId > 0 ? (
            <p className="text-sm font-medium text-[#6b7a72]">
              Live traffic is not available for this sensor right now.
            </p>
          ) : null}
        </div>
        {liveSensor != null && liveSensor.colour !== "Grey" ? (
          <div className="live-foot-traffic-tooltip text-[#42504b]">
            <div className="live-foot-traffic-tooltip__count">
              <span className="live-foot-traffic-tooltip__count-number">
                {liveSensor.total_count}
              </span>
              <span className="live-foot-traffic-tooltip__count-unit">
                people / 15 minutes
              </span>
            </div>
            {formatRelativeTime(liveSensor.fetched_at) ? (
              <div className="live-foot-traffic-tooltip__line mt-1">
                Last updated {formatRelativeTime(liveSensor.fetched_at)}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
