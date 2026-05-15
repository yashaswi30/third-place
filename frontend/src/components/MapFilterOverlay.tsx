import { useMemo, useState } from "react";
import type { Dispatch, SetStateAction } from "react";

import {
  CATEGORY_GROUP_ORDER,
  CATEGORY_GROUPS,
  formatCategoryLabel,
  getPlaceMarkerBorderColor,
  getPlaceMarkerColor,
} from "./placesMarkerColors";

import type { AmenityChip } from "./amenitySelection";

import {
  FALLBACK_STREET_FURNITURE_TYPE,
  getAmenityTypeIcon,
  getAmenityTypeLabel,
  getAmenityTypeRingColor,
  toggleAmenitySelection,
} from "./amenitySelection";

type MoodOption = {
  mood_id: number;
  mood_name: string;
};

type OpenDropdown =
  | { type: "category"; group: string }
  | { type: "amenity" }
  | { type: "mood"; group: "moods" }
  | { type: "live_foot_traffic" }
  | null;

type MapFilterOverlayProps = {
  selectedCategories: string[];
  setSelectedCategories: Dispatch<SetStateAction<string[]>>;

  amenityChips: AmenityChip[];
  selectedAmenityTypes: string[];
  setSelectedAmenityTypes: Dispatch<SetStateAction<string[]>>;

  moodOptions: MoodOption[];
  selectedMoodTags: string[];
  setSelectedMoodTags: Dispatch<SetStateAction<string[]>>;

  showLiveFootTraffic: boolean;
  setShowLiveFootTraffic: Dispatch<SetStateAction<boolean>>;
  liveFootTrafficLastUpdated: string | null;
  isLiveFootTrafficFetching: boolean;
  onRefreshLiveFootTraffic: () => void;
  /**
   * Number of sensors inside the current map viewport, or `null` when the
   * traffic layer is off / hasn't reported yet. Used to swap the legend
   * dropdown to a "No live data available in this area" empty state.
   */
  liveFootTrafficVisibleCount: number | null;
};

const LIVE_FOOT_TRAFFIC_LEGEND: ReadonlyArray<{
  key: string;
  label: string;
  color: string;
  stale?: boolean;
}> = [
  { key: "crowded", label: "Crowded", color: "#e74c3c" },
  { key: "moderate", label: "Moderate", color: "#f39c12" },
  { key: "calm", label: "Calm", color: "#27ae60" },
  { key: "stale", label: "No recent live data", color: "#9aa0a6", stale: true },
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

const AMENITY_GROUPS = {
  essentials: {
    label: "Essentials",
    types: ["public_toilet", "drinking_fountain"],
  },
  seating: {
    label: "Seating",
    types: ["seat", "bench", "bench_seat"],
  },
  street_furniture: {
    label: "Street Furniture",
    types: [FALLBACK_STREET_FURNITURE_TYPE],
  },
  other: {
    label: "Other Amenities",
    types: [],
  },
} as const;

const AMENITY_GROUP_ORDER = [
  "essentials",
  "seating",
  "street_furniture",
  "other",
] as const;

type AmenityGroupKey = (typeof AMENITY_GROUP_ORDER)[number];

const getAmenityGroupKey = (type: string): AmenityGroupKey => {
  if ((AMENITY_GROUPS.essentials.types as readonly string[]).includes(type)) {
    return "essentials";
  }

  if ((AMENITY_GROUPS.seating.types as readonly string[]).includes(type)) {
    return "seating";
  }

  if (
    (AMENITY_GROUPS.street_furniture.types as readonly string[]).includes(type)
  ) {
    return "street_furniture";
  }

  return "other";
};

const toggleCategorySelection = (
  currentSelection: string[],
  targetCategory: string,
) => {
  if (currentSelection.includes(targetCategory)) {
    return currentSelection.filter((category) => category !== targetCategory);
  }

  return [...currentSelection, targetCategory];
};

const toggleMoodSelection = (
  currentSelection: string[],
  targetMood: string,
) => {
  if (currentSelection.includes(targetMood)) {
    return currentSelection.filter((mood) => mood !== targetMood);
  }

  return [...currentSelection, targetMood];
};

export function MapFilterOverlay({
  selectedCategories,
  setSelectedCategories,
  amenityChips,
  selectedAmenityTypes,
  setSelectedAmenityTypes,
  moodOptions,
  selectedMoodTags,
  setSelectedMoodTags,
  showLiveFootTraffic,
  setShowLiveFootTraffic,
  liveFootTrafficLastUpdated,
  isLiveFootTrafficFetching,
  onRefreshLiveFootTraffic,
  liveFootTrafficVisibleCount,
}: MapFilterOverlayProps) {
  const [openDropdown, setOpenDropdown] = useState<OpenDropdown>(null);

  const selectedCategorySet = useMemo(
    () => new Set(selectedCategories),
    [selectedCategories],
  );

  const selectedAmenityTypeSet = useMemo(
    () => new Set(selectedAmenityTypes),
    [selectedAmenityTypes],
  );

  const selectedMoodTagSet = useMemo(
    () => new Set(selectedMoodTags),
    [selectedMoodTags],
  );

  const moodEmojiMap: Record<string, string> = {
    cosy: "🧸",
    creative: "🎨",
    lively: "⚡",
    outdoorsy: "🌿",
    quiet: "🤫",
    relaxed: "😌",
    social: "🫶",
    studious: "📚",
  };

  const groupedAmenities = useMemo(() => {
    return amenityChips.reduce<Record<string, AmenityChip[]>>((acc, chip) => {
      const groupKey = getAmenityGroupKey(chip.type);

      if (!acc[groupKey]) acc[groupKey] = [];
      acc[groupKey].push(chip);

      return acc;
    }, {});
  }, [amenityChips]);

  return (
    <div className="pointer-events-none absolute left-4 right-4 top-4 z-[1000]">
      <div className="pointer-events-auto flex max-w-full flex-wrap justify-end gap-2">
        {CATEGORY_GROUP_ORDER.map((groupKey) => {
          const group = CATEGORY_GROUPS[groupKey];
          const groupCategories = group.categories as readonly string[];

          const selectedCount = groupCategories.filter((category) =>
            selectedCategorySet.has(category),
          ).length;

          const isOpen =
            openDropdown?.type === "category" &&
            openDropdown.group === groupKey;

          return (
            <div key={groupKey} className=" relative flex justify-end">
              <button
                type="button"
                onClick={() =>
                  setOpenDropdown(
                    isOpen ? null : { type: "category", group: groupKey },
                  )
                }
                className={`flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold shadow-md backdrop-blur-md transition ${
                  selectedCount > 0
                    ? "border-[#1f5b45] bg-white text-[#1f5b45]"
                    : "border-white/80 bg-white/90 text-[#42504b] hover:border-[#1f5b45]/40 hover:text-[#1f5b45]"
                }`}
              >
                <span
                  className="h-3 w-3 rounded-full border-2 shadow-sm"
                  style={{
                    backgroundColor: group.color,
                    borderColor: group.borderColor,
                  }}
                />

                {group.label}

                {selectedCount > 0 && (
                  <span className="rounded-full bg-[#1f5b45] px-1.5 py-0.5 text-[10px] text-white">
                    {selectedCount}
                  </span>
                )}

                <span className="text-xs">▾</span>
              </button>

              {isOpen && (
                <div className="absolute top-12 z-[1100] w-64 rounded-2xl border border-[#e5e1d4] bg-[#fffdf6] p-3 shadow-xl">
                  <div className="mb-2 flex items-center justify-between">
                    <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#24463b]">
                      {group.label}
                    </p>

                    <button
                      type="button"
                      onClick={() =>
                        setSelectedCategories((current) =>
                          current.filter(
                            (category) => !groupCategories.includes(category),
                          ),
                        )
                      }
                      className="text-xs font-semibold text-[#9a7b52] hover:text-[#1f5b45]"
                    >
                      Clear
                    </button>
                  </div>

                  <div className="space-y-1">
                    {group.categories.map((category) => {
                      const checked = selectedCategorySet.has(category);

                      return (
                        <button
                          key={category}
                          type="button"
                          onClick={() =>
                            setSelectedCategories((current) =>
                              toggleCategorySelection(current, category),
                            )
                          }
                          className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm transition ${
                            checked
                              ? "bg-[#eef7f1] text-[#1f5b45]"
                              : "text-[#3f4745] hover:bg-[#f4f1e7]"
                          }`}
                        >
                          <span className="flex items-center gap-2">
                            <span
                              className="h-3 w-3 rounded-full border-2 shadow-sm"
                              style={{
                                backgroundColor: getPlaceMarkerColor(category),
                                borderColor:
                                  getPlaceMarkerBorderColor(category),
                              }}
                            />

                            {formatCategoryLabel(category)}
                          </span>

                          {checked && (
                            <span className="text-xs font-bold">✓</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          );
        })}

        <div className="relative">
          <button
            type="button"
            onClick={() =>
              setOpenDropdown(
                openDropdown?.type === "mood"
                  ? null
                  : { type: "mood", group: "moods" },
              )
            }
            className={`flex items-center  gap-2 rounded-full border px-4 py-2 text-sm font-semibold shadow-md backdrop-blur-md transition ${
              selectedMoodTags.length > 0
                ? "border-[#1f5b45] bg-[#f4f1e7] text-[#1f5b45]"
                : "border-white/80 bg-white/90 text-[#42504b] hover:border-[#1f5b45]/40 hover:text-[#1f5b45]"
            }`}
          >
            <span>🙂</span>
            Moods
            {selectedMoodTags.length > 0 && (
              <span className="rounded-full bg-[#1f5b45] px-1.5 py-0.5 text-[10px] text-white">
                {selectedMoodTags.length}
              </span>
            )}
            <span className="text-xs">▾</span>
          </button>

          {openDropdown?.type === "mood" && (
            <div className="absolute left-0 top-12 z-[1100] w-64 rounded-2xl border border-[#e5e1d4] bg-[#fffdf6] p-3 shadow-xl">
              <div className="mb-2 flex items-center justify-between">
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#24463b]">
                  Moods
                </p>

                <button
                  type="button"
                  onClick={() => setSelectedMoodTags([])}
                  className="text-xs font-semibold text-[#9a7b52] hover:text-[#1f5b45]"
                >
                  Clear
                </button>
              </div>

              <div className="space-y-1">
                {moodOptions.map((mood) => {
                  const checked = selectedMoodTagSet.has(mood.mood_name);

                  return (
                    <button
                      key={mood.mood_id}
                      type="button"
                      onClick={() =>
                        setSelectedMoodTags((current) =>
                          toggleMoodSelection(current, mood.mood_name),
                        )
                      }
                      className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm transition ${
                        checked
                          ? "bg-[#eef7f1] text-[#1f5b45]"
                          : "text-[#3f4745] hover:bg-[#f4f1e7]"
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <span>
                          {moodEmojiMap[mood.mood_name.toLowerCase()] ?? "🙂"}
                        </span>
                        <span className="capitalize">{mood.mood_name}</span>
                      </span>

                      {checked && <span className="text-xs font-bold">✓</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="relative">
          <button
            type="button"
            onClick={() =>
              setOpenDropdown(
                openDropdown?.type === "amenity" ? null : { type: "amenity" },
              )
            }
            className={`flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold shadow-md backdrop-blur-md transition ${
              selectedAmenityTypes.length > 0
                ? "border-[#1f5b45] bg-[#f4f1e7] text-[#1f5b45]"
                : "border-white/80 bg-white/90 text-[#42504b] hover:border-[#1f5b45]/40 hover:text-[#1f5b45]"
            }`}
          >
            <span>🪑</span>
            Amenities
            {selectedAmenityTypes.length > 0 && (
              <span className="rounded-full bg-[#1f5b45] px-1.5 py-0.5 text-[10px] text-white">
                {selectedAmenityTypes.length}
              </span>
            )}
            <span className="text-xs">▾</span>
          </button>

          {openDropdown?.type === "amenity" && (
            <div className="absolute right-0 top-12 z-[1100] max-h-[28rem] w-80 overflow-y-auto rounded-2xl border border-[#e5e1d4] bg-[#fffdf6] p-3 shadow-xl">
              <div className="mb-3 flex items-center justify-between">
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#24463b]">
                  Amenities
                </p>

                <button
                  type="button"
                  onClick={() => setSelectedAmenityTypes([])}
                  className="text-xs font-semibold text-[#9a7b52] hover:text-[#1f5b45]"
                >
                  Clear
                </button>
              </div>

              <div className="space-y-4">
                {AMENITY_GROUP_ORDER.map((groupKey) => {
                  const group = AMENITY_GROUPS[groupKey];
                  const chips = groupedAmenities[groupKey] ?? [];

                  if (chips.length === 0) return null;

                  return (
                    <div key={groupKey}>
                      <p className="mb-2 text-xs font-bold uppercase tracking-[0.12em] text-[#7b816f]">
                        {group.label}
                      </p>

                      <div className="space-y-1">
                        {chips.map((chip) => {
                          const checked = selectedAmenityTypeSet.has(chip.type);

                          return (
                            <button
                              key={chip.type}
                              type="button"
                              onClick={() =>
                                setSelectedAmenityTypes((current) =>
                                  current.includes(chip.type)
                                    ? current.filter(
                                        (type) => type !== chip.type,
                                      )
                                    : [...current, chip.type],
                                )
                              }
                              className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm transition ${
                                checked
                                  ? "bg-[#eef7f1] text-[#1f5b45]"
                                  : "text-[#3f4745] hover:bg-[#f4f1e7]"
                              }`}
                            >
                              <span className="flex items-center gap-2">
                                <span>{chip.icon ?? "✨"}</span>
                                <span>{chip.label}</span>
                              </span>

                              {checked && (
                                <span className="text-xs font-bold">✓</span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="relative">
          <div
            className={`flex items-stretch overflow-hidden rounded-full border shadow-md backdrop-blur-md transition ${
              showLiveFootTraffic
                ? "border-[#1f5b45] bg-[#f4f1e7] text-[#1f5b45]"
                : "border-white/80 bg-white/90 text-[#42504b] hover:border-[#1f5b45]/40 hover:text-[#1f5b45]"
            }`}
          >
            <button
              type="button"
              onClick={() => setShowLiveFootTraffic((current) => !current)}
              className="flex items-center gap-2 px-4 py-2 text-sm font-semibold"
              aria-pressed={showLiveFootTraffic}
            >
              <span>🚶</span>
              Show Pedestrian Traffic
            </button>

            <button
              type="button"
              onClick={() =>
                setOpenDropdown(
                  openDropdown?.type === "live_foot_traffic"
                    ? null
                    : { type: "live_foot_traffic" },
                )
              }
              className="flex items-center border-l border-black/5 px-3 text-xs hover:bg-black/5"
              aria-label="Show legend"
            >
              ▾
            </button>
          </div>

          {openDropdown?.type === "live_foot_traffic" && (
            <div className="absolute right-0 top-12 z-[1100] w-64 rounded-2xl border border-[#e5e1d4] bg-[#fffdf6] p-3 shadow-xl">
              <div className="mb-2 flex items-center justify-between">
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#24463b]">
                  Pedestrian Traffic
                </p>

                <button
                  type="button"
                  onClick={onRefreshLiveFootTraffic}
                  disabled={!showLiveFootTraffic || isLiveFootTrafficFetching}
                  className="flex items-center gap-1 text-xs font-semibold text-[#9a7b52] transition hover:text-[#1f5b45] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <span
                    className={isLiveFootTrafficFetching ? "animate-spin" : ""}
                    aria-hidden
                  >
                    ⟳
                  </span>
                  Refresh
                </button>
              </div>

              {showLiveFootTraffic && liveFootTrafficVisibleCount === 0 ? (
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
                        className="flex items-center gap-2 px-1 py-1 text-sm text-[#3f4745]"
                      >
                        <span
                          className={`live-foot-traffic-legend-dot ${
                            item.stale ? "live-foot-traffic-legend-dot--stale" : ""
                          }`}
                          style={
                            item.stale
                              ? undefined
                              : { backgroundColor: item.color }
                          }
                        />
                        <span>{item.label}</span>
                      </div>
                    ))}
                  </div>

                  <p className="mt-3 border-t border-[#e5e1d4] pt-2 text-xs text-[#7b816f]">
                    {showLiveFootTraffic
                      ? `Updated ${formatLiveTrafficRelative(liveFootTrafficLastUpdated)}`
                      : "Toggle on to load live data"}
                  </p>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
