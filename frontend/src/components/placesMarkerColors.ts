export const DEFAULT_PLACE_MARKER_COLOR = "#86efac";
export const DEFAULT_PLACE_MARKER_BORDER = "#166534";

export const CATEGORY_GROUPS = {
  food_and_drink: {
    label: "Food & Drink",
    categories: ["bakery", "bar", "cafe", "fast_food", "night_club", "restaurant"],
    color: "#FDBA74",
    borderColor: "#C2410C",
  },

  parks_and_recreation: {
    label: "Parks & Recreation",
    categories: ["park", "playground", "recreation"],
    color: "#86EFAC",
    borderColor: "#15803D",
  },

  culture_and_learning: {
    label: "Culture & Learning",
    categories: ["library", "education", "museum", "landmark"],
    color: "#93C5FD",
    borderColor: "#1D4ED8",
  },

  events_and_entertainment: {
    label: "Events & Entertainment",
    categories: ["entertainment", "event_venue"],
    color: "#D8B4FE",
    borderColor: "#7E22CE",
  },

  civic_and_community: {
    label: "Civic & Community",
    categories: ["government", "religious_place", "other"],
    color: "#CBD5E1",
    borderColor: "#475569",
  },

  visitor_and_shopping: {
    label: "Visitor & Shopping",
    categories: ["hotel", "shopping"],
    color: "#FDA4AF",
    borderColor: "#BE123C",
  },
} as const;

export type CategoryGroupKey = keyof typeof CATEGORY_GROUPS;

export const CATEGORY_GROUP_ORDER = Object.keys(
  CATEGORY_GROUPS,
) as CategoryGroupKey[];

const CATEGORY_TO_GROUP = CATEGORY_GROUP_ORDER.reduce<Record<string, CategoryGroupKey>>(
  (acc, groupKey) => {
    CATEGORY_GROUPS[groupKey].categories.forEach((category) => {
      acc[category] = groupKey;
    });

    return acc;
  },
  {},
);

const normalizeCategoryKey = (category?: string | null) =>
  category
    ?.trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "") ?? null;

export const getPlaceMarkerGroup = (category?: string | null) => {
  const normalizedCategory = normalizeCategoryKey(category);
  if (!normalizedCategory) return null;

  return CATEGORY_TO_GROUP[normalizedCategory] ?? null;
};

export const getPlaceMarkerColor = (category?: string | null) => {
  const group = getPlaceMarkerGroup(category);
  if (!group) return DEFAULT_PLACE_MARKER_COLOR;

  return CATEGORY_GROUPS[group].color;
};

export const getPlaceMarkerBorderColor = (category?: string | null) => {
  const group = getPlaceMarkerGroup(category);
  if (!group) return DEFAULT_PLACE_MARKER_BORDER;

  return CATEGORY_GROUPS[group].borderColor;
};

export const formatCategoryLabel = (category: string) =>
  category
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");