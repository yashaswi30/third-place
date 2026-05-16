import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, ArrowRight, X } from "lucide-react";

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

const PLANNER_STEPS: PlannerStep[] = [
  {
    id: "location",
    question: "Where should we start looking?",
    sub: "Choose the area where you want recommendations.",
    options: [
      { label: "Near me", value: "near_me", icon: "📍" },
      { label: "Melbourne CBD", value: "melbourne_cbd", icon: "🏙️" },
      { label: "Carlton", value: "carlton", icon: "☕" },
      { label: "Docklands", value: "docklands", icon: "🌊" },
      { label: "Southbank", value: "southbank", icon: "🎭" },
      { label: "Pick another area", value: "custom_area", icon: "🗺️" },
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

type PlannerAnswers = {
  location?: string;
  when?: string;
  intent?: string;
  atmosphere?: string;
  must_haves: string[];
  avoidances: string[];
};

export default function PlannerModal({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();

  const [stepIndex, setStepIndex] = useState(0);

  const [answers, setAnswers] = useState<PlannerAnswers>({
    must_haves: [],
    avoidances: [],
  });

  const currentStep = PLANNER_STEPS[stepIndex];

  const totalProgress = PLANNER_STEPS.length;

  const completedProgress = PLANNER_STEPS.filter((step) => {
    const value = answers[step.id];

    if (Array.isArray(value)) {
      return value.length > 0;
    }

    return Boolean(value);
  }).length;

  const isSelected = (optionValue: string) => {
    const answer = answers[currentStep.id];

    if (Array.isArray(answer)) {
      return answer.includes(optionValue);
    }

    return answer === optionValue;
  };

  const hasAnswer = () => {
    const answer = answers[currentStep.id];

    if (Array.isArray(answer)) {
      return answer.length > 0;
    }

    return Boolean(answer);
  };

  const pickOption = (optionValue: string) => {
    if (!currentStep) return;

    if (currentStep.multiple) {
      setAnswers((previous) => {
        const currentValues = previous[currentStep.id];

        const selectedValues = Array.isArray(currentValues)
          ? currentValues
          : [];

        if (optionValue === "none") {
          return {
            ...previous,
            [currentStep.id]: ["none"],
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
  };

  const back = () => {
    if (stepIndex > 0) {
      setStepIndex((previous) => previous - 1);
    }
  };

  const next = () => {
    if (stepIndex < PLANNER_STEPS.length - 1) {
      setStepIndex((previous) => previous + 1);
      return;
    }

    submitPlanner();
  };

  const submitPlanner = async () => {
  let lat: number | undefined;
  let lng: number | undefined;

  if (answers.location === "near_me") {
    const position = await getBrowserLocation();

    if (position) {
      lat = position.lat;
      lng = position.lng;
    }
  }

  const plannerPayload = {
    answers: {
      intent: answers.intent,
      atmosphere: answers.atmosphere,
      must_haves: cleanMultiAnswer(answers.must_haves),
      avoidances: cleanMultiAnswer(answers.avoidances),
      when: answers.when,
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

        <div className="px-[26px] pb-[22px] pt-7">
          <QuestionStep
            step={currentStep}
            stepIndex={stepIndex}
            totalSteps={PLANNER_STEPS.length}
            isSelected={isSelected}
            hasAnswer={hasAnswer()}
            onPick={pickOption}
            onNext={next}
            onBack={back}
          />
        </div>
      </div>
    </div>
  );
}

function QuestionStep({
  step,
  stepIndex,
  totalSteps,
  isSelected,
  hasAnswer,
  onPick,
  onNext,
  onBack,
}: {
  step: PlannerStep;
  stepIndex: number;
  totalSteps: number;
  isSelected: (value: string) => boolean;
  hasAnswer: boolean;
  onPick: (value: string) => void;
  onNext: () => void;
  onBack: () => void;
}) {
  const isLastStep = stepIndex === totalSteps - 1;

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

      <div className="mt-[22px] flex items-center justify-between border-t border-[#f0f0ee] pt-[18px]">
        <button
          type="button"
          onClick={onBack}
          disabled={stepIndex === 0}
          className="flex cursor-pointer items-center gap-1.5 border-0 bg-transparent p-0 text-sm text-[#999] transition hover:text-[#18181b] disabled:cursor-default disabled:opacity-30"
        >
          <ArrowLeft size={14} /> Back
        </button>

        <button
          type="button"
          onClick={onNext}
          disabled={!hasAnswer}
          className="inline-flex cursor-pointer items-center gap-2.5 rounded-xl border-0 bg-[#0f3b2f] px-[22px] py-[11px] text-sm font-medium text-white transition hover:-translate-y-0.5 hover:bg-[#333] hover:shadow-[0_8px_24px_rgba(0,0,0,0.18)] disabled:cursor-default disabled:opacity-35 disabled:hover:translate-y-0 disabled:hover:shadow-none"
        >
          {isLastStep ? "Show recommendations" : "Next"}
          <ArrowRight size={14} />
        </button>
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