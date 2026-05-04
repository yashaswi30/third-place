/** Normalized keys: trim + lowercase for stable lookup. */
const normalizeCategoryKey = (category: string) => category.trim().toLowerCase();

/**
 * Fixed colors for known event categories so chips and badges never collide
 * on the old 8-slot hash palette (which reused similar greens/teals).
 * Chosen for hue spread + white label text on EventCard.
 */
const CATEGORY_COLOR_BY_NAME: Record<string, string> = {
  "concerts & gig guide": "#be123c",
  exhibitions: "#3730a3",
  "festivals & lifestyle": "#c2410c",
  "performing arts": "#6d28d9",
  "sports & outdoors": "#15803d",
  "workshops, conferences & classes": "#0f766e",
  other: "#475569",
};

/** Distinct hues for categories not in the preset map. */
const FALLBACK_CATEGORY_PALETTE = [
  "#b91c1c",
  "#ea580c",
  "#a16207",
  "#65a30d",
  "#15803d",
  "#0f766e",
  "#0369a1",
  "#1d4ed8",
  "#4338ca",
  "#6d28d9",
  "#86198f",
  "#be185d",
  "#92400e",
  "#0f172a",
  "#7c2d12",
  "#166534",
];

const hashCategoryString = (value: string) => {
  let hash = 5381;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 33) ^ value.charCodeAt(index);
    hash |= 0;
  }
  return Math.abs(hash);
};

export const getEventCategoryColor = (category?: string | null) => {
  if (!category?.trim()) return CATEGORY_COLOR_BY_NAME.other;
  const key = normalizeCategoryKey(category);
  const preset = CATEGORY_COLOR_BY_NAME[key];
  if (preset) return preset;
  const index = hashCategoryString(key) % FALLBACK_CATEGORY_PALETTE.length;
  return FALLBACK_CATEGORY_PALETTE[index];
};
