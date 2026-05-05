import type { EventItem } from "@/types/api";

/** Numeric bounds used for filters and display (same rules as API payloads). */
export const getEventPriceRange = (event: EventItem) => {
  if (event.price !== null && event.price !== undefined) {
    return { min: event.price, max: event.price };
  }
  if (event.price_min !== null && event.price_max !== null) {
    return { min: event.price_min, max: event.price_max };
  }
  if (event.price_min !== null) {
    return { min: event.price_min, max: event.price_min };
  }
  if (event.price_max !== null) {
    return { min: event.price_max, max: event.price_max };
  }
  return { min: null as number | null, max: null as number | null };
};

const formatAud = (amount: number) =>
  new Intl.NumberFormat("en-AU", {
    style: "currency",
    currency: "AUD",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(amount);

/** Card line: Free, $n, or $n – $m (en dash) for community and public events. */
export const formatEventCardPrice = (event: EventItem): string => {
  if (event.is_free === true) return "Free";

  const { min, max } = getEventPriceRange(event);

  if (min === null && max === null) return "—";

  const low = min ?? max;
  const high = max ?? min;
  if (low === null || high === null) return "—";

  if (low === high) {
    if (low === 0) return "Free";
    return formatAud(low);
  }

  const a = Math.min(low, high);
  const b = Math.max(low, high);
  if (a === 0 && b === 0) return "Free";
  if (a === 0) return `Free – ${formatAud(b)}`;
  return `${formatAud(a)} – ${formatAud(b)}`;
};
