import type { LiveFootTrafficSensor } from "@/types/api";

export const formatRelativeTime = (iso: string | null): string | null => {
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

export const formatVsTypical = (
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

/** Same text as the map tooltip pill (`LiveFootTrafficLayer` line 116). */
export const liveTrafficPillText = (sensor: LiveFootTrafficSensor): string => {
  const level = sensor.crowd_level;
  const vsLine = formatVsTypical(sensor.vs_typical);
  return vsLine ? `${level} · ${vsLine}` : level;
};
