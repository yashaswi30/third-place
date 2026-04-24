export const FALLBACK_STREET_FURNITURE_TYPE = "street_furniture_other";

const AMENITY_ICON_BY_TYPE: Record<string, string> = {
  public_toilet: "🚻",
  drinking_fountain: "🚰",
  seat: "🪑",
  bench: "🪑",
  bench_seat: "🪑",
};

const AMENITY_RING_COLOR_BY_TYPE: Record<string, string> = {
  public_toilet: "#8b5a2b",
  drinking_fountain: "#1f5fbf",
  seat: "#5b6470",
  bench: "#5b6470",
  bench_seat: "#5b6470",
};

const AMENITY_LABEL_BY_TYPE: Record<string, string> = {
  public_toilet: "Public Toilet",
  drinking_fountain: "Drinking Fountain",
  seat: "Seat",
};

export type AmenityChip = {
  type: string;
  label: string;
  icon: string;
};

export const normalizeAmenityType = (value: string | null | undefined) => {
  const normalized = (value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

  return normalized || FALLBACK_STREET_FURNITURE_TYPE;
};

const formatAmenityLabel = (type: string) =>
  type
    .split("_")
    .map((segment) => segment.charAt(0).toUpperCase() + segment.slice(1))
    .join(" ");

export const getAmenityTypeLabel = (type: string, fallback?: string) => {
  if (AMENITY_LABEL_BY_TYPE[type]) return AMENITY_LABEL_BY_TYPE[type];
  if (fallback?.trim()) return fallback.trim();
  if (type === FALLBACK_STREET_FURNITURE_TYPE) return "Street Furniture";
  return formatAmenityLabel(type);
};

export const getAmenityTypeIcon = (type: string) =>
  AMENITY_ICON_BY_TYPE[type] ?? "📍";

export const getAmenityTypeRingColor = (type: string) =>
  AMENITY_RING_COLOR_BY_TYPE[type] ?? "#4b5563";

export const buildAmenityChips = ({
  hasPublicToilets,
  streetFurnitureTypes,
}: {
  hasPublicToilets: boolean;
  streetFurnitureTypes: Array<string | null | undefined>;
}): AmenityChip[] => {
  const chips: AmenityChip[] = [];
  const seen = new Set<string>();

  if (hasPublicToilets) {
    chips.push({
      type: "public_toilet",
      label: "Public Toilet",
      icon: getAmenityTypeIcon("public_toilet"),
    });
    seen.add("public_toilet");
  }

  streetFurnitureTypes.forEach((assetType) => {
    const type = normalizeAmenityType(assetType);
    if (seen.has(type)) return;

    seen.add(type);
    chips.push({
      type,
      label: getAmenityTypeLabel(type, assetType ?? undefined),
      icon: getAmenityTypeIcon(type),
    });
  });

  return chips;
};

export const toggleAmenitySelection = (
  currentSelection: string[],
  targetType: string,
) => {
  if (currentSelection.includes(targetType)) {
    return currentSelection.filter((type) => type !== targetType);
  }

  return [...currentSelection, targetType];
};
