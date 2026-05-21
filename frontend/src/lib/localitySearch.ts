import { api } from "@/lib/api";
import type { LocalitySuggestion } from "@/types/api";

export const MELBOURNE_QUERY_REGEX = /^melbourne(?:\s+cbd)?$/i;
export const MELBOURNE_POSTCODE = "3000";

export const DEFAULT_POPULAR_LOCALITIES = [
  "West Melbourne",
  "Melbourne",
  "St Kilda Road",
] as const;

export function normalizeLocalityInput(value: string): string {
  return value.trim();
}

export function isMelbourneCbdAlias(input: string): boolean {
  return MELBOURNE_QUERY_REGEX.test(normalizeLocalityInput(input));
}

/** Case-insensitive match against suggestion value, name, or postcode. */
export function matchesSuggestion(
  input: string,
  suggestions: LocalitySuggestion[],
): LocalitySuggestion | null {
  const normalized = normalizeLocalityInput(input).toLowerCase();
  if (!normalized) return null;

  if (isMelbourneCbdAlias(input)) {
    const melbourne = suggestions.find(
      (item) => item.locality_name.trim().toLowerCase() === "melbourne",
    );
    if (melbourne) return melbourne;
  }

  for (const item of suggestions) {
    if (item.value.trim().toLowerCase() === normalized) return item;
    if (item.locality_name.trim().toLowerCase() === normalized) return item;
    if (item.postcode?.trim().toLowerCase() === normalized) return item;
  }

  return null;
}

/** Postcode used for Nominatim / URL query when a suggestion is selected. */
export function getGeocodeQueryFromSuggestion(
  suggestion: LocalitySuggestion,
): string {
  const postcode = suggestion.postcode?.trim();
  if (postcode) return postcode;
  return suggestion.value.trim();
}

/** Resolve input to a known locality via cache, then a one-shot suggestions fetch. */
export async function resolveLocalityFromInput(
  input: string,
  cachedSuggestions: LocalitySuggestion[] = [],
): Promise<LocalitySuggestion | null> {
  const trimmed = normalizeLocalityInput(input);
  if (!trimmed) return null;

  const cachedMatch = matchesSuggestion(trimmed, cachedSuggestions);
  if (cachedMatch) return cachedMatch;

  const fetchQuery = isMelbourneCbdAlias(trimmed)
    ? "melbourne"
    : /^\d+$/.test(trimmed)
      ? trimmed
      : trimmed;

  try {
    const suggestions = await api.localitySuggestions(fetchQuery);
    return matchesSuggestion(trimmed, suggestions);
  } catch {
    return null;
  }
}
