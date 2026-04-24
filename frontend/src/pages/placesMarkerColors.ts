export const DEFAULT_PLACE_MARKER_COLOR = "#1f5b45";

export const CATEGORY_MARKER_COLORS: Record<string, string> = {
  bakery: "#f97316",
  bar: "#7c3aed",
  park: "#2f855a",
  playground: "#f59e0b",
  library: "#2563eb",
  education: "#0ea5e9",
  entertainment: "#14b8a6",
  event_venue: "#a855f7",
  fast_food: "#ef4444",
  government: "#6b7280",
  hotel: "#0891b2",
  landmark: "#6366f1",
  museum: "#8b5cf6",
  night_club: "#d946ef",
  other: "#7c3aed",
  recreation: "#22c55e",
  religious_place: "#9333ea",
  shopping: "#e11d48",
  cafe: "#dc2626",
  restaurant: "#ea580c",
};

export const getPlaceMarkerColor = (category?: string | null) => {
  if (!category) return DEFAULT_PLACE_MARKER_COLOR;
  return CATEGORY_MARKER_COLORS[category] ?? DEFAULT_PLACE_MARKER_COLOR;
};

export type CategoryLegendItem = {
  category: string;
  color: string;
};

export const getSelectedCategoryLegendItems = (selectedCategories: string[]) => {
  const uniqueCategories = Array.from(new Set(selectedCategories));
  return uniqueCategories.map((category) => ({
    category,
    color: getPlaceMarkerColor(category),
  }));
};

const hexToRgba = (hexColor: string, alpha: number) => {
  const normalized = hexColor.replace("#", "");
  const safeHex =
    normalized.length === 3
      ? normalized
          .split("")
          .map((char) => `${char}${char}`)
          .join("")
      : normalized;

  const red = Number.parseInt(safeHex.slice(0, 2), 16);
  const green = Number.parseInt(safeHex.slice(2, 4), 16);
  const blue = Number.parseInt(safeHex.slice(4, 6), 16);

  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
};

export const getPlaceCardColors = (category?: string | null) => {
  const mappedColor = getPlaceMarkerColor(category);
  return {
    accent: mappedColor,
    labelText: mappedColor,
    labelBg: hexToRgba(mappedColor, 0.14),
  };
};
