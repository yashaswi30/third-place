/** Helpers using Australia/Melbourne — aligned with backend busyness / historical traffic. */

const MELBOURNE_TZ = "Australia/Melbourne";

/** Python `weekday()` convention: Monday = 0 … Sunday = 6. */
export function getMelbourneWeekdayMonday0(date = new Date()): number {
  const short = new Intl.DateTimeFormat("en-AU", {
    timeZone: MELBOURNE_TZ,
    weekday: "short",
  }).format(date);
  const map: Record<string, number> = {
    Mon: 0,
    Tue: 1,
    Wed: 2,
    Thu: 3,
    Fri: 4,
    Sat: 5,
    Sun: 6,
  };
  return map[short] ?? 0;
}

/** `YYYY-MM-DD` for `<input type="date">` in Australia/Melbourne. */
export function getMelbourneDateInputValue(date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: MELBOURNE_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/** `HH:MM` (24h) for time comparisons in Australia/Melbourne. */
export function getMelbourneTimeInputValue(date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-AU", {
    timeZone: MELBOURNE_TZ,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    hourCycle: "h23",
  }).formatToParts(date);
  const hour = parts.find((part) => part.type === "hour")?.value ?? "00";
  const minute = parts.find((part) => part.type === "minute")?.value ?? "00";
  return `${hour.padStart(2, "0")}:${minute.padStart(2, "0")}`;
}

/** Current hour 0–23 in Melbourne (24h clock). */
export function getMelbourneHourH23(date = new Date()): number {
  const parts = new Intl.DateTimeFormat("en-AU", {
    timeZone: MELBOURNE_TZ,
    hour: "numeric",
    hour12: false,
    hourCycle: "h23",
  }).formatToParts(date);
  const hourPart = parts.find((p) => p.type === "hour");
  return hourPart ? parseInt(hourPart.value, 10) : 0;
}
