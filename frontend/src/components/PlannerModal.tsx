import { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Compass,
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
    | "intent"
    | "atmosphere"
    | "must_haves"
    | "avoidances"
    | "when"
    | "location";
  question: string;
  sub: string;
  multiple?: boolean;
  options: Option[];
};

type PlannerAnswers = {
  intent?: string;
  atmosphere?: string;
  must_haves: string[];
  avoidances: string[];
  when?: string;
  location?: string;
  lat?: number;
  lng?: number;
  radius_m?: number;
  custom_datetime?: string;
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
};

type PlannerModalProps = {
  onClose: () => void;
};

const PLANNER_STEPS: PlannerStep[] = [
    {
    id: "location",
    question: "Where should we start looking?",
    sub: "Choose the area to search around.",
    options: [
      {
        label: "Near me",
        value: "near_me",
        icon: "📍",
        desc: "Use my current location",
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
        desc: "Arts, riverside and events",
      },
      {
        label: "Pick another area",
        value: "custom_area",
        icon: "🔎",
        desc: "Search for another suburb",
      },
    ],
  },
    {
    id: "when",
    question: "When are you thinking of going?",
    sub: "This helps match places and events to your timing.",
    options: [
      {
        label: "Right now",
        value: "right_now",
        icon: "⚡",
        desc: "Find something available soon",
      },
      {
        label: "This afternoon",
        value: "this_afternoon",
        icon: "🌤️",
        desc: "Something for later today",
      },
      {
        label: "Tonight",
        value: "tonight",
        icon: "🌙",
        desc: "Evening options",
      },
      {
        label: "This weekend",
        value: "this_weekend",
        icon: "🗓️",
        desc: "Weekend-friendly options",
      },
      {
        label: "Pick a date/time",
        value: "custom",
        icon: "📅",
        desc: "Choose your own planning time",
      },
    ],
  },
  
  {
    id: "intent",
    question: "What brings you out today?",
    sub: "Choose the reason that fits best.",
    options: [
      {
        label: "Quiet time",
        value: "quiet_time",
        icon: "🤫",
        desc: "I need some quiet time by myself",
      },
      {
        label: "Study or work",
        value: "study_work",
        icon: "📚",
        desc: "I want to read, study, or get work done",
      },
      {
        label: "Catch-up",
        value: "catch_up",
        icon: "☕",
        desc: "I am meeting someone",
      },
      {
        label: "Group outing",
        value: "group_outing",
        icon: "🫂",
        desc: "I am going out with a group",
      },
      {
        label: "Family or kids",
        value: "family_kids",
        icon: "👨‍👩‍👧",
        desc: "I am planning something family-friendly",
      },
      {
        label: "Event or activity",
        value: "event_activity",
        icon: "🎟️",
        desc: "I am looking for something happening",
      },
      {
        label: "Discover somewhere new",
        value: "discover_new",
        icon: "✨",
        desc: "I feel like exploring",
      },
    ],
  },
  {
    id: "atmosphere",
    question: "What kind of place would feel right?",
    sub: "Pick the vibe you want.",
    options: [
      {
        label: "Calm and quiet",
        value: "calm_quiet",
        icon: "🌙",
        desc: "Peaceful, focused, low noise",
      },
      {
        label: "Cosy and relaxed",
        value: "cosy_relaxed",
        icon: "🛋️",
        desc: "Comfortable and easygoing",
      },
      {
        label: "Social and comfortable",
        value: "social_comfortable",
        icon: "🧡",
        desc: "People around, but not intense",
      },
      {
        label: "Busy and lively",
        value: "busy_lively",
        icon: "🎶",
        desc: "Energy, movement, atmosphere",
      },
      {
        label: "Creative or cultural",
        value: "creative_cultural",
        icon: "🎨",
        desc: "Art, culture, exhibitions, ideas",
      },
      {
        label: "Outdoors or open-air",
        value: "outdoors_open",
        icon: "🌿",
        desc: "Fresh air and open space",
      },
    ],
  },
  {
    id: "must_haves",
    question: "What do you definitely need?",
    sub: "Choose any that matter.",
    multiple: true,
    options: [
      {
        label: "Free or low-cost",
        value: "low_cost",
        icon: "💸",
        desc: "Keep the plan affordable",
      },
      {
        label: "Somewhere to sit",
        value: "seating",
        icon: "🪑",
        desc: "Seating matters",
      },
      {
        label: "Toilets nearby",
        value: "toilets",
        icon: "🚻",
        desc: "Basic facilities nearby",
      },
      {
        label: "Suitable for kids",
        value: "kids",
        icon: "🧒",
        desc: "Family-friendly options",
      },
      {
        label: "Easy to move around",
        value: "accessible",
        icon: "♿",
        desc: "Accessible and simple to navigate",
      },
      {
        label: "Nothing specific",
        value: "none",
        icon: "👌",
        desc: "No must-have needs",
      },
    ],
  },
  {
    id: "avoidances",
    question: "What would put you off?",
    sub: "Choose anything you want us to avoid.",
    multiple: true,
    options: [
      {
        label: "Too noisy",
        value: "too_noisy",
        icon: "🔊",
        desc: "Avoid loud places",
      },
      {
        label: "Too crowded",
        value: "too_crowded",
        icon: "👥",
        desc: "Avoid packed spaces",
      },
      {
        label: "Too expensive",
        value: "too_expensive",
        icon: "💳",
        desc: "Avoid costly places",
      },
      {
        label: "Too formal",
        value: "too_formal",
        icon: "🎩",
        desc: "Avoid stiff or formal settings",
      },
      {
        label: "Too much walking",
        value: "too_much_walking",
        icon: "🚶",
        desc: "Keep movement low",
      },
      {
        label: "Nothing really",
        value: "none",
        icon: "👌",
        desc: "No strong avoidances",
      },
    ],
  },

];

export default function AiPlanner({ onClose }: PlannerModalProps) {
  const [open, setOpen] = useState(false);

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#f7f6f3] text-[#203f32]">
      <section className="relative flex min-h-[calc(100vh-80px)] items-center justify-center overflow-hidden px-6 text-center">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_25%,#dcefe8_0%,transparent_28%),radial-gradient(circle_at_82%_72%,#fff0c7_0%,transparent_30%)]" />

        <div className="relative z-10 mx-auto max-w-4xl">
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-[#7c837e]">
            Third Place Finder
          </p>

          <h1 className="mt-5 text-5xl font-semibold leading-tight tracking-tight text-[#3f5749] md:text-7xl">
            Not sure where to go?
            <br />
            <span className="text-[#eda423]">Let us figure it out.</span>
          </h1>

          <p className="mx-auto mt-7 max-w-2xl text-lg leading-8 text-[#3f4642] md:text-xl">
            Answer a few quick questions and we’ll recommend places and events
            that match your mood, energy, and needs.
          </p>

          <button
            type="button"
            onClick={() => setOpen(true)}
            className="mt-10 inline-flex items-center gap-3 rounded-xl bg-[#455f4f] px-10 py-4 text-sm font-semibold uppercase tracking-[0.22em] text-white shadow-md transition hover:-translate-y-0.5 hover:bg-[#304a3c]"
          >
            Find my place
            <Compass size={17} />
          </button>
        </div>
      </section>

      {open && <PlannerModal onClose={() => setOpen(false)} />}
    </main>
  );
}

function PlannerModal({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();

  const [stepIndex, setStepIndex] = useState(0);
  const [answers, setAnswers] = useState<PlannerAnswers>({
    must_haves: [],
    avoidances: [],
  });

  const [customDateTime, setCustomDateTime] = useState("");
  const [suburbQuery, setSuburbQuery] = useState("");
  const [suburbSuggestions, setSuburbSuggestions] = useState<
    LocalitySuggestion[]
  >([]);
  const [selectedSuburb, setSelectedSuburb] =
    useState<LocalitySuggestion | null>(null);
  const [isLoadingSuburbs, setIsLoadingSuburbs] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const currentStep = PLANNER_STEPS[stepIndex];
  const currentAnswer = answers[currentStep.id];

  const showCustomDateTime =
    currentStep.id === "when" && answers.when === "custom";

  const showSuburbPicker =
    currentStep.id === "location" && answers.location === "custom_area";

  const hasAnswer = () => {
    const answer = answers[currentStep.id];

    if (currentStep.id === "when" && answer === "custom") {
      return Boolean(customDateTime);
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
      const currentValues = Array.isArray(currentAnswer)
        ? currentAnswer
        : [];

      let nextValues: string[];

      if (optionValue === "none") {
        nextValues = currentValues.includes("none") ? [] : ["none"];
      } else {
        const withoutNone = currentValues.filter((value) => value !== "none");

        nextValues = withoutNone.includes(optionValue)
          ? withoutNone.filter((value) => value !== optionValue)
          : [...withoutNone, optionValue];
      }

      setAnswers((previous) => ({
        ...previous,
        [currentStep.id]: nextValues,
      }));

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

      const response = await fetch(
        `http://localhost:8000/api/localities/suggestions?q=${encodeURIComponent(
          query
        )}`
      );

      if (!response.ok) {
        throw new Error(`Failed to load suburb suggestions: ${response.status}`);
      }

      const data = await response.json();

      const suggestions = Array.isArray(data)
        ? data
        : data.items ?? data.suggestions ?? [];

      setSuburbSuggestions(suggestions);
    } catch (error) {
      console.error(error);
      setSuburbSuggestions([]);
    } finally {
      setIsLoadingSuburbs(false);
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

  const back = () => {
    if (stepIndex > 0) {
      setStepIndex((previous) => previous - 1);
    }
  };

  const submitPlanner = async () => {
    try {
      setIsSubmitting(true);

      let lat: number | undefined;
      let lng: number | undefined;

      if (answers.location === "near_me") {
        const position = await getBrowserLocation();

        if (position) {
          lat = position.lat;
          lng = position.lng;
        }
      }

      if (answers.location === "custom_area" && selectedSuburb) {
        lat = toNumber(selectedSuburb.lat ?? selectedSuburb.locality_lat);
        lng = toNumber(selectedSuburb.lng ?? selectedSuburb.locality_lng);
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
          lat,
          lng,
          radius_m: 2500,
        },
        top_n: 12,
      };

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
      <div className="w-full max-w-3xl overflow-hidden rounded-[22px] bg-white shadow-[0_24px_64px_rgba(0,0,0,0.16)]">
        <div className="flex items-center justify-between border-b border-[#f0f0ee] px-6 py-5">
          <div className="flex gap-2">
            {PLANNER_STEPS.map((_, index) => (
              <div
                key={index}
                className={`h-2 rounded-full transition-all duration-300 ${
                  index <= stepIndex
                    ? "w-8 bg-[#0f3b2f]"
                    : "w-2 bg-[#e4e4df]"
                }`}
              />
            ))}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="text-[#9ca19d] transition hover:text-[#203f32]"
            aria-label="Close planner"
          >
            <X size={21} />
          </button>
        </div>

        <div className="max-h-[75vh] overflow-y-auto px-6 py-7">
          <p className="mb-2.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#a3a39f]">
            {stepIndex + 1} / {PLANNER_STEPS.length}
          </p>

          <h2 className="text-2xl font-semibold tracking-[-0.02em] text-[#18181b]">
            {currentStep.question}
          </h2>

          <p className="mt-2 text-sm leading-6 text-[#747b76]">
            {currentStep.sub}
          </p>

          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            {currentStep.options.map((option) => {
              const selected = currentStep.multiple
                ? Array.isArray(currentAnswer) &&
                  currentAnswer.includes(option.value)
                : currentAnswer === option.value;

              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => pickOption(option.value)}
                  className={`rounded-2xl border-[1.5px] p-4 text-left transition hover:-translate-y-px hover:border-[#0f3b2f] ${
                    selected
                      ? "border-[#0f3b2f] bg-[#eef6f1] shadow-[0_0_0_3px_rgba(15,59,47,0.08)]"
                      : "border-[#e8e8e4] bg-white"
                  }`}
                >
                  <div className="mb-2 text-2xl">{option.icon}</div>
                  <p className="text-sm font-semibold text-[#203f32]">
                    {option.label}
                  </p>
                  {option.desc && (
                    <p className="mt-1 text-xs leading-5 text-[#7a817d]">
                      {option.desc}
                    </p>
                  )}
                </button>
              );
            })}
          </div>

          {showCustomDateTime && (
            <div className="mt-5 rounded-2xl border border-[#e8e8e4] bg-[#fbfaf7] p-4">
              <label className="text-sm font-semibold text-[#203f32]">
                Pick date and time
              </label>

              <input
                type="datetime-local"
                value={customDateTime}
                onChange={(event) => setCustomDateTime(event.target.value)}
                className="mt-3 w-full rounded-xl border border-[#d8d4ca] bg-white px-4 py-3 text-sm text-[#203f32] outline-none focus:border-[#0f3b2f]"
              />

              <p className="mt-2 text-xs text-[#737b75]">
                This will be sent as your custom planning time.
              </p>
            </div>
          )}

          {showSuburbPicker && (
            <div className="mt-5 rounded-2xl border border-[#e8e8e4] bg-[#fbfaf7] p-4">
              <label className="text-sm font-semibold text-[#203f32]">
                Search for a suburb
              </label>

              <div className="relative mt-3">
                <Search
                  size={16}
                  className="absolute left-4 top-1/2 -translate-y-1/2 text-[#8a8f8b]"
                />
                <input
                  type="text"
                  value={suburbQuery}
                  onChange={(event) => searchSuburbs(event.target.value)}
                  placeholder="Try Brunswick, Richmond, Footscray..."
                  className="w-full rounded-xl border border-[#d8d4ca] bg-white py-3 pl-10 pr-4 text-sm text-[#203f32] outline-none focus:border-[#0f3b2f]"
                />
              </div>

              {isLoadingSuburbs && (
                <p className="mt-3 text-sm text-[#737b75]">
                  Searching suburbs...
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

              {selectedSuburb && (
                <p className="mt-3 rounded-xl bg-[#eef3ef] px-4 py-3 text-sm font-medium text-[#203f32]">
                  Selected: {getSuburbName(selectedSuburb)}
                </p>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-[#f0f0ee] px-6 py-5">
          <button
            type="button"
            onClick={back}
            disabled={stepIndex === 0}
            className="inline-flex items-center gap-2 text-sm font-medium text-[#777] transition hover:text-[#203f32] disabled:cursor-not-allowed disabled:opacity-30"
          >
            <ArrowLeft size={15} />
            Back
          </button>

          <button
            type="button"
            onClick={next}
            disabled={!hasAnswer() || isSubmitting}
            className="inline-flex items-center gap-2 rounded-xl bg-[#0f3b2f] px-6 py-3 text-sm font-semibold text-white transition hover:-translate-y-0.5 hover:bg-[#0a2d24] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:translate-y-0"
          >
            {stepIndex === PLANNER_STEPS.length - 1
              ? isSubmitting
                ? "Finding matches..."
                : "Show recommendations"
              : "Next"}

            <ArrowRight size={15} />
          </button>
        </div>
      </div>
    </div>
  );
}

function cleanMultiAnswer(values: string[]) {
  if (values.includes("none")) {
    return [];
  }

  return values;
}

function toNumber(value: string | number | undefined | null) {
  if (value === undefined || value === null) return undefined;

  const numberValue = Number(value);

  return Number.isNaN(numberValue) ? undefined : numberValue;
}

function getSuburbName(suburb: LocalitySuggestion) {
  return (
    suburb.locality_name ??
    suburb.name ??
    suburb.suburb ??
    "Unnamed suburb"
  );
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