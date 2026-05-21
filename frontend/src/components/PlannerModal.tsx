import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { savePlannerPayload } from "../lib/aiPlannerStorage";
import { api } from "../lib/api";
import type { RecommendationItem } from "@/types/aiPlanner";
import {
  ArrowLeft,
  ArrowRight,
  MapPin,
  Search,
  X,
} from "lucide-react";

type Option = {
  label: string;
  value: string;
  icon: string;
  desc?: string;
};

type PlannerStep = {
  id:
    | "location"
    | "when"
    | "intent"
    | "atmosphere"
    | "must_haves"
    | "avoidances";
  question: string;
  sub: string;
  multiple?: boolean;
  options: Option[];
};

type PlannerAnswers = {
  location?: string;
  location_name?: string;
  when?: string;
  custom_datetime?: string;
  intent?: string;
  atmosphere?: string;
  must_haves: string[];
  avoidances: string[];
  lat?: number;
  lng?: number;
  radius_m?: number;
};

type LocalitySuggestion = {
  locality_id?: number;
  locality_name?: string;
  name?: string;
  suburb?: string;
  lat?: number | string;
  lng?: number | string;
  locality_lat?: number | string;
  locality_lng?: number | string;
    isCustom?: boolean;

};

type SavedPlannerState = {
  answers: PlannerAnswers;
  customDateTime: string;
  selectedSuburb: LocalitySuggestion | null;
  suburbQuery: string;
};

type PlannerModalProps = {
  onClose: () => void;
  redirectState?: {
    afterPlannerRedirect?: "recommendations" | "itinerary";
    pendingAnchor?: {
      type: "place" | "event";
      id: string;
      source?: string;
    };
    pendingSelectedItem?: RecommendationItem;
  };
};

const STORAGE_KEY = "third-place-ai-planner-answers";

const PLANNER_STEPS: PlannerStep[] = [
  {
    id: "location",
    question: "Where should we start looking?",
    sub: "Choose the area where you want recommendations.",
    options: [
      {
        label: "Pick an area",
        value: "custom_area",
        icon: "🗺️",
        desc: "Search for a locality",
      },
      {
        label: "Melbourne CBD",
        value: "melbourne_cbd",
        icon: "🏙️",
        desc: "Central Melbourne",
      },
      {
        label: "Carlton",
        value: "carlton",
        icon: "☕",
        desc: "Libraries, cafes, parks and culture",
      },
      {
        label: "Docklands",
        value: "docklands",
        icon: "🌊",
        desc: "Waterfront and open spaces",
      },
      {
        label: "Southbank",
        value: "southbank",
        icon: "🎭",
        desc: "Arts, river walks and events",
      },
      
    ],
  },
  {
    id: "when",
    question: "When are you thinking of going?",
    sub: "This helps avoid places or events that do not fit your timing.",
    options: [
      { label: "Right now", value: "right_now", icon: "🕒" },
      { label: "This afternoon", value: "this_afternoon", icon: "🌤️" },
      { label: "Tonight", value: "tonight", icon: "🌙" },
      { label: "This weekend", value: "this_weekend", icon: "📅" },
      { label: "Pick a date/time", value: "custom", icon: "✍️" },
    ],
  },
  {
    id: "intent",
    question: "What brings you out today?",
    sub: "Tell us the main reason you are looking for a place.",
    options: [
      {
        label: "I need some quiet time by myself",
        value: "quiet_time",
        icon: "🤫",
      },
      {
        label: "I want to study, read, or get work done",
        value: "study_work",
        icon: "📚",
      },
      {
        label: "I’m meeting someone for a catch-up",
        value: "catch_up",
        icon: "☕",
      },
      {
        label: "I’m going out with a group",
        value: "group_outing",
        icon: "👥",
      },
      {
        label: "I’m planning something with kids or family",
        value: "family_kids",
        icon: "🧒",
      },
      {
        label: "I’m looking for an event or activity",
        value: "event_activity",
        icon: "🎟️",
      },
      {
        label: "I feel like discovering somewhere new",
        value: "discover_new",
        icon: "✨",
      },
    ],
  },
  {
    id: "atmosphere",
    question: "What kind of place would feel right?",
    sub: "Choose the vibe that fits today.",
    options: [
      { label: "Calm and quiet", value: "calm_quiet", icon: "🌿" },
      { label: "Cosy and relaxed", value: "cosy_relaxed", icon: "☕" },
      {
        label: "Social and comfortable",
        value: "social_comfortable",
        icon: "🧡",
      },
      { label: "Busy and lively", value: "busy_lively", icon: "🎶" },
      {
        label: "Creative or cultural",
        value: "creative_cultural",
        icon: "🖼️",
      },
      { label: "Outdoors or open-air", value: "outdoors_open", icon: "🌳" },
    ],
  },
  {
    id: "must_haves",
    question: "What do you definitely need?",
    sub: "Select anything that matters. You can choose more than one.",
    multiple: true,
    options: [
      { label: "Free or low-cost", value: "low_cost", icon: "💸" },
      { label: "Somewhere to sit", value: "seating", icon: "🪑" },
      { label: "Toilets nearby", value: "toilets", icon: "🚻" },
      { label: "Suitable for kids", value: "kids", icon: "🧒" },
      { label: "Easy to move around", value: "accessible", icon: "♿" },
      { label: "Nothing specific", value: "none", icon: "👌" },
    ],
  },
  {
    id: "avoidances",
    question: "What would put you off?",
    sub: "Select anything the planner should avoid.",
    multiple: true,
    options: [
      { label: "Too noisy", value: "too_noisy", icon: "🔊" },
      { label: "Too crowded", value: "too_crowded", icon: "👥" },
      { label: "Too expensive", value: "too_expensive", icon: "💳" },
      { label: "Too formal", value: "too_formal", icon: "🎩" },
      {
        label: "Too much walking around",
        value: "too_much_walking",
        icon: "🚶",
      },
      { label: "Nothing really", value: "none", icon: "👌" },
    ],
  },
];



const defaultAnswers: PlannerAnswers = {
  must_haves: [],
  avoidances: [],
};

export default function PlannerModal({
  onClose,
  redirectState,
}: PlannerModalProps) {
  const navigate = useNavigate();

  const savedState = getSavedPlannerState();

  const [stepIndex, setStepIndex] = useState(0);
  const [answers, setAnswers] = useState<PlannerAnswers>(
    savedState?.answers ?? defaultAnswers
  );

  const [customDateTime, setCustomDateTime] = useState(
    savedState?.customDateTime ?? ""
  );
  const [suburbQuery, setSuburbQuery] = useState(savedState?.suburbQuery ?? "");
  const [suburbSuggestions, setSuburbSuggestions] = useState<
    LocalitySuggestion[]
  >([]);
  const [selectedSuburb, setSelectedSuburb] =
    useState<LocalitySuggestion | null>(savedState?.selectedSuburb ?? null);
  const [isLoadingSuburbs, setIsLoadingSuburbs] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const currentStep = PLANNER_STEPS[stepIndex];
  const currentAnswer = answers[currentStep.id];

  const totalProgress = PLANNER_STEPS.length;

  useEffect(() => {
    savePlannerState({
      answers,
      customDateTime,
      selectedSuburb,
      suburbQuery,
    });
  }, [answers, customDateTime, selectedSuburb, suburbQuery]);

  const completedProgress = PLANNER_STEPS.filter((step) => {
    const value = answers[step.id];

    if (step.id === "when" && value === "custom") {
      return Boolean(customDateTime);
    }

    if (step.id === "location" && value === "custom_area") {
      return Boolean(selectedSuburb);
    }

    if (Array.isArray(value)) {
      return value.length > 0;
    }

    return Boolean(value);
  }).length;

  const showCustomDateTime =
    currentStep.id === "when" && answers.when === "custom";

  const showSuburbPicker =
    currentStep.id === "location" && answers.location === "custom_area";

  const isSelected = (optionValue: string) => {
    const answer = answers[currentStep.id];

    if (Array.isArray(answer)) {
      return answer.includes(optionValue);
    }

    return answer === optionValue;
  };

  const hasAnswer = () => {
    const answer = answers[currentStep.id];

if (currentStep.id === "when" && answer === "custom") {
  return isFutureOrCurrentDateTime(customDateTime);
}

    if (currentStep.id === "location" && answer === "custom_area") {
      return Boolean(selectedSuburb);
    }

    if (Array.isArray(answer)) {
      return answer.length > 0;
    }

    return Boolean(answer);
  };

  const pickOption = (optionValue: string) => {
    if (currentStep.multiple) {
      setAnswers((previous) => {
        const currentValues = previous[currentStep.id];
        const selectedValues = Array.isArray(currentValues) ? currentValues : [];

        if (optionValue === "none") {
          return {
            ...previous,
            [currentStep.id]: selectedValues.includes("none") ? [] : ["none"],
          };
        }

        const withoutNone = selectedValues.filter((value) => value !== "none");

        const nextValues = withoutNone.includes(optionValue)
          ? withoutNone.filter((value) => value !== optionValue)
          : [...withoutNone, optionValue];

        return {
          ...previous,
          [currentStep.id]: nextValues,
        };
      });

      return;
    }

    setAnswers((previous) => ({
      ...previous,
      [currentStep.id]: optionValue,
    }));

    if (currentStep.id === "location" && optionValue !== "custom_area") {
      setSelectedSuburb(null);
      setSuburbQuery("");
      setSuburbSuggestions([]);
    }

    if (currentStep.id === "when" && optionValue !== "custom") {
      setCustomDateTime("");
    }
  };

  const searchSuburbs = async (query: string) => {
    setSuburbQuery(query);
    setSelectedSuburb(null);

    if (query.trim().length < 2) {
      setSuburbSuggestions([]);
      return;
    }

    try {
      setIsLoadingSuburbs(true);

     const data = await api.localitySuggestions(query);

const maybeData = data as {
  items?: LocalitySuggestion[];
  suggestions?: LocalitySuggestion[];
};

const suggestions = Array.isArray(data)
  ? data
  : maybeData.items ?? maybeData.suggestions ?? [];

      setSuburbSuggestions(suggestions);
    } catch (error) {
      console.error(error);
      setSuburbSuggestions([]);
    } finally {
      setIsLoadingSuburbs(false);
    }
  };

  const back = () => {
    if (stepIndex > 0) {
      setStepIndex((previous) => previous - 1);
    }
  };

  const next = () => {
    if (!hasAnswer()) return;

    if (stepIndex < PLANNER_STEPS.length - 1) {
      setStepIndex((previous) => previous + 1);
      return;
    }

    submitPlanner();
  };

  const clearSavedAnswers = () => {
    sessionStorage.removeItem(STORAGE_KEY);
    setAnswers(defaultAnswers);
    setCustomDateTime("");
    setSuburbQuery("");
    setSuburbSuggestions([]);
    setSelectedSuburb(null);
    setStepIndex(0);
  };

  const submitPlanner = async () => {
    try {
      setIsSubmitting(true);

      let lat: number | undefined;
      let lng: number | undefined;
      let locationName: string | undefined;

      if (answers.location === "near_me") {
        const position = await getBrowserLocation();

        if (position) {
          lat = position.lat;
          lng = position.lng;
          locationName = await getSuburbFromCoordinates(lat, lng);
        }
      }

      if (answers.location === "custom_area" && selectedSuburb) {
        lat = toNumber(selectedSuburb.lat ?? selectedSuburb.locality_lat);
        lng = toNumber(selectedSuburb.lng ?? selectedSuburb.locality_lng);
        locationName = getSuburbName(selectedSuburb);
      }

      if (answers.location && answers.location !== "near_me" && answers.location !== "custom_area") {
        locationName = getLocationLabel(answers.location);
      }

      const plannerPayload = {
        answers: {
          intent: answers.intent,
          atmosphere: answers.atmosphere,
          must_haves: cleanMultiAnswer(answers.must_haves),
          avoidances: cleanMultiAnswer(answers.avoidances),
          when: answers.when,
          custom_datetime:
            answers.when === "custom" ? customDateTime : undefined,
          location: answers.location,
          location_name: locationName,
          lat,
          lng,
          radius_m: 2500,
        },
        top_n: 12,
      };

      savePlannerState({
        answers: plannerPayload.answers,
        customDateTime,
        selectedSuburb,
        suburbQuery,
      });

      savePlannerPayload(plannerPayload);

if (
  redirectState?.afterPlannerRedirect === "itinerary" &&
  redirectState.pendingAnchor
) {
  navigate("/itinerary", {
    state: {
      anchor: redirectState.pendingAnchor,
      plannerAnswers: plannerPayload,
      selectedItem: redirectState.pendingSelectedItem,
    },
  });
  return;
}

navigate("/recommendations", {
  state: {
    plannerAnswers: plannerPayload,
  },
});
      
    } finally {
      setIsSubmitting(false);
    }

    
  };

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/30 px-4 backdrop-blur-md">
      <div className="scale-in w-full max-w-[620px] overflow-hidden rounded-[22px] bg-white shadow-[0_24px_64px_rgba(0,0,0,0.16)]">
        <div className="flex items-center justify-between border-b border-[#f0f0ee] px-[22px] py-[18px]">
          <div className="flex gap-[5px]">
            {Array.from({ length: totalProgress }).map((_, i) => (
              <div
                key={i}
                className={`h-2 rounded-full transition-all duration-300 ${
                  i < completedProgress
                    ? "w-[22px] bg-[#18181b]"
                    : "w-2 bg-[#e4e4df]"
                }`}
              />
            ))}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer border-0 bg-transparent p-0 leading-none text-[#aaa] hover:text-[#0f3b2f]"
            aria-label="Close planner"
          >
            <X size={20} />
          </button>
        </div>

        <div className="max-h-[72vh] overflow-y-auto px-[26px] pb-[22px] pt-2">
          <QuestionStep
            step={currentStep}
            stepIndex={stepIndex}
            totalSteps={PLANNER_STEPS.length}
            isSelected={isSelected}
            onPick={pickOption}
          />

          {showCustomDateTime && (
            <div className="mt-5 rounded-2xl border border-[#e8e8e4] bg-[#fbfaf7] p-4">
              <label className="text-sm font-semibold text-[#203f32]">
                Pick date and time
              </label>

<input
  type="datetime-local"
  value={customDateTime}
  min={getCurrentDateTimeLocal()}
  onChange={(event) => {
    const selected = event.target.value;
    const minimum = getCurrentDateTimeLocal();

    if (selected < minimum) {
      setCustomDateTime(minimum);
      return;
    }

    setCustomDateTime(selected);
  }}
  className="mt-3 w-full rounded-xl border border-[#d8d4ca] bg-white px-4 py-3 text-sm text-[#203f32] outline-none focus:border-[#0f3b2f]"
/>

              <p className="mt-2 text-xs text-[#737b75]">
                This will be saved and sent as your custom planning time.
              </p>
            </div>
          )}

         {showSuburbPicker && (
  <div className="mt-5 rounded-2xl border border-[#e8e8e4] bg-[#fbfaf7] p-4">
    <label className="text-sm font-semibold text-[#203f32]">
      Search for a locality
    </label>

    <div className="relative mt-3">
      <Search
        size={16}
        className="absolute left-4 top-1/2 -translate-y-1/2 text-[#8a8f8b]"
      />

      <input
        type="text"
        value={suburbQuery}
        onChange={(event) => {
          const value = event.target.value;

          setSuburbQuery(value);
          setSelectedSuburb(null);

          if (value.trim().length >= 2) {
            searchSuburbs(value);
          } else {
            setSuburbSuggestions([]);
          }
        }}
        placeholder="Try St Kilda, South Yarra, North Melbourne..."
        className="w-full rounded-xl border border-[#d8d4ca] bg-white py-3 pl-10 pr-4 text-sm text-[#203f32] outline-none focus:border-[#0f3b2f]"
      />
    </div>

    {isLoadingSuburbs && (
      <p className="mt-3 text-sm text-[#737b75]">
        Searching locality...
      </p>
    )}

    {!isLoadingSuburbs && suburbSuggestions.length > 0 && (
      <div className="mt-3 max-h-44 overflow-y-auto rounded-xl border border-[#e8e8e4] bg-white">
        {suburbSuggestions.map((suburb, index) => {
          const name = getSuburbName(suburb);

          return (
            <button
              key={`${name}-${index}`}
              type="button"
              onClick={() => {
                setSelectedSuburb(suburb);
                setSuburbQuery(name);
                setSuburbSuggestions([]);
              }}
              className="block w-full border-b border-[#f0f0ee] px-4 py-3 text-left text-sm text-[#203f32] transition last:border-b-0 hover:bg-[#eef3ef]"
            >
              <span className="inline-flex items-center gap-2">
                <MapPin size={15} className="text-[#7b837e]" />
                {name}
              </span>
            </button>
          );
        })}
      </div>
    )}

    {!isLoadingSuburbs &&
      suburbQuery.trim().length >= 3 &&
      suburbSuggestions.length === 0 &&
      !selectedSuburb && (
        <div className="mt-3 rounded-xl border border-[#e8e8e4] bg-white px-4 py-3 text-sm text-[#5f6b63]">
          <p className="font-medium text-[#203f32]">
            We haven’t reached that locality yet.
          </p>
          <p className="mt-1">
            Try searching near Melbourne city for now.
          </p>
        </div>
      )}

    {selectedSuburb && (
      <p className="mt-3 rounded-xl bg-[#eef3ef] px-4 py-3 text-sm font-medium text-[#203f32]">
        Selected: {getSuburbName(selectedSuburb)}
      </p>
    )}
  </div>
)}

          <div className="mt-[22px] flex items-center justify-between border-t border-[#f0f0ee] pt-[18px]">
            <button
              type="button"
              onClick={back}
              disabled={stepIndex === 0}
              className="flex cursor-pointer items-center gap-1.5 border-0 bg-transparent p-0 text-sm text-[#999] transition hover:text-[#18181b] disabled:cursor-default disabled:opacity-30"
            >
              <ArrowLeft size={14} /> Back
            </button>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={clearSavedAnswers}
                className="text-sm font-medium text-[#999] transition hover:text-[#8c3a22]"
              >
                Clear
              </button>

              <button
                type="button"
                onClick={next}
                disabled={!hasAnswer() || isSubmitting}
                className="inline-flex cursor-pointer items-center gap-2.5 rounded-xl border-0 bg-[#0f3b2f] px-[22px] py-[11px] text-sm font-medium text-white transition hover:-translate-y-0.5 hover:bg-[#333] hover:shadow-[0_8px_24px_rgba(0,0,0,0.18)] disabled:cursor-default disabled:opacity-35 disabled:hover:translate-y-0 disabled:hover:shadow-none"
              >
                {stepIndex === PLANNER_STEPS.length - 1
                  ? isSubmitting
                    ? "Finding matches..."
                    : "Show recommendations"
                  : "Next"}
                <ArrowRight size={14} />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
function getCurrentDateTimeLocal() {
  const now = new Date();

  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  const hours = String(now.getHours()).padStart(2, "0");
  const minutes = String(now.getMinutes()).padStart(2, "0");

  return `${year}-${month}-${day}T${hours}:${minutes}`;
}

function isFutureOrCurrentDateTime(value: string) {
  if (!value) return false;

  const selected = new Date(value);
  const now = new Date();

  return selected.getTime() >= now.getTime();
}

function QuestionStep({
  step,
  stepIndex,
  totalSteps,
  isSelected,
  onPick,
}: {
  step: PlannerStep;
  stepIndex: number;
  totalSteps: number;
  isSelected: (value: string) => boolean;
  onPick: (value: string) => void;
}) {
  return (
    <div className="fade-up">
      <p className="mb-2.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#ccc]">
        {stepIndex + 1} / {totalSteps}
      </p>

      <h2 className="m-0 text-[21px] font-semibold tracking-[-0.02em] text-[#18181b]">
        {step.question}
      </h2>

      <p className="mt-[5px] text-sm text-[#a1a1aa]">{step.sub}</p>

      <div className="mt-[22px] grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        {step.options.map((option) => (
          <button
            key={option.value}
            type="button"
            onClick={() => onPick(option.value)}
            className={`cursor-pointer rounded-[14px] border-[1.5px] p-4 text-left transition hover:-translate-y-px hover:border-[#18181b] ${
              isSelected(option.value)
                ? "border-[#18181b] bg-[#f4f4f2] shadow-[0_0_0_3px_rgba(24,24,27,0.07)]"
                : "border-[#e8e8e4] bg-white"
            }`}
          >
            <div className="mb-2 text-[22px]">{option.icon}</div>

            <p className="m-0 text-sm font-medium text-[#18181b]">
              {option.label}
            </p>

            {option.desc && (
              <p className="mt-[3px] text-xs text-[#a1a1aa]">
                {option.desc}
              </p>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}

function getSavedPlannerState() {
  try {
    const saved = sessionStorage.getItem(STORAGE_KEY);

    if (!saved) {
      return null;
    }

    return JSON.parse(saved) as SavedPlannerState;
  } catch {
    return null;
  }
}

function savePlannerState(state: SavedPlannerState) {
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function cleanMultiAnswer(values: string[]) {
  return values.includes("none") ? [] : values;
}

function toNumber(value: string | number | undefined | null) {
  if (value === undefined || value === null) return undefined;

  const numberValue = Number(value);
  return Number.isNaN(numberValue) ? undefined : numberValue;
}

function getSuburbName(suburb: LocalitySuggestion) {
if (suburb.isCustom) {
    return suburb.name ?? suburb.locality_name ?? suburb.suburb ?? "Custom suburb";
  }

  return (
    suburb.locality_name ??
    suburb.name ??
    suburb.suburb ??
    
    "Unnamed suburb"
    
  );
}

function getLocationLabel(location: string) {
  const labels: Record<string, string> = {
    near_me: "Near me",
    melbourne_cbd: "Melbourne CBD",
    carlton: "Carlton",
    docklands: "Docklands",
    southbank: "Southbank",
    custom_area: "Custom area",
  };

  return labels[location] ?? location;
}

async function getSuburbFromCoordinates(lat: number, lng: number) {
  try {
    const response = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}`
    );

    if (!response.ok) {
      return "Near me";
    }

    const data = await response.json();

    return (
      data.address?.suburb ??
      data.address?.city_district ??
      data.address?.town ??
      data.address?.city ??
      data.address?.municipality ??
      "Near me"
    );
  } catch {
    return "Near me";
  }
}

function getBrowserLocation(): Promise<{ lat: number; lng: number } | null> {
  return new Promise((resolve) => {
    if (!navigator.geolocation) {
      resolve(null);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        });
      },
      () => {
        resolve(null);
      },
      {
        enableHighAccuracy: true,
        timeout: 7000,
      }
    );
  });
}