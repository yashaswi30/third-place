import { useState } from "react";
import { useNavigate } from "react-router-dom";

import { Compass, ArrowRight, ArrowLeft, X, MapPin } from "lucide-react";

const COMPULSORY_STEPS = [
  {
    id: "mood",
    question: "What kind of day are you having?",
    sub: "This helps us understand how you are feeling right now.",
    options: [
      {
        label: "I feel drained",
        icon: "🌙",
        desc: "Relaxed, cosy and quiet places",
        mapsTo: ["relaxed", "cosy", "quiet"],
      },
      {
        label: "I feel restless",
        icon: "🌀",
        desc: "Fresh air, movement and open spaces",
        mapsTo: ["outdoorsy", "nearby", "open space"],
      },
      {
        label: "I feel overwhelmed",
        icon: "☁️",
        desc: "Quiet, calm and low-crowd places",
        mapsTo: ["quiet", "relaxed", "low-crowd"],
      },
      {
        label: "I feel social",
        icon: "✨",
        desc: "Social and lively places",
        mapsTo: ["social", "lively"],
      },
      {
        label: "I need to concentrate",
        icon: "🎯",
        desc: "Study-friendly and quiet places",
        mapsTo: ["studious", "quiet", "library"],
      },
      {
        label: "I want a change of scenery",
        icon: "🎨",
        desc: "Creative, interesting or landmark places",
        mapsTo: ["creative", "landmark", "museum", "gallery", "park"],
      },
    ],
  },
  {
    id: "atmosphere",
    question: "What kind of atmosphere would help you most right now?",
    sub: "Think about the feeling of the place, not the category.",
    options: [
      {
        label: "Peaceful and quiet",
        icon: "🤫",
        desc: "Quiet and relaxed",
        mapsTo: ["quiet", "relaxed"],
      },
      {
        label: "Calm but not empty",
        icon: "☕",
        desc: "Relaxed, gentle and low-pressure",
        mapsTo: ["relaxed", "social", "low-pressure"],
      },
      {
        label: "A little lively",
        icon: "🌤️",
        desc: "Some energy, but not too much",
        mapsTo: ["lively", "social"],
      },
      {
        label: "Social and active",
        icon: "🧡",
        desc: "People, energy and activity",
        mapsTo: ["social", "lively", "place of assembly"],
      },
      {
        label: "Creative and interesting",
        icon: "🖼️",
        desc: "Inspiring places with character",
        mapsTo: ["creative", "museum", "gallery", "landmark", "library"],
      },
      {
        label: "Open and refreshing",
        icon: "🌿",
        desc: "Fresh air, parks and open spaces",
        mapsTo: ["outdoorsy", "park", "garden", "open space"],
      },
      {
        label: "Focus-friendly",
        icon: "📚",
        desc: "Good for studying or deep work",
        mapsTo: ["studious", "quiet", "library"],
      },
    ],
  },
  {
    id: "travelEffort",
    question: "How much effort are you willing to make to get there?",
    sub: "This helps us balance convenience with better matches.",
    options: [
      {
        label: "Close and easy",
        icon: "📍",
        desc: "Prioritise nearby places",
        mapsTo: ["distance-first", "nearby"],
      },
      {
        label: "A short walk is fine",
        icon: "🚶",
        desc: "Walking-distance places",
        mapsTo: ["walking-distance"],
      },
      {
        label: "I can travel a little",
        icon: "🚋",
        desc: "Use a broader search area",
        mapsTo: ["broader-radius"],
      },
      {
        label: "Best match matters more than distance",
        icon: "⭐",
        desc: "Prioritise vibe match first",
        mapsTo: ["mood-score-first", "distance-second"],
      },
    ],
  },
  {
    id: "duration",
    question: "How long do you want the place to support you?",
    sub: "This helps us avoid places that do not fit your visit length.",
    options: [
      {
        label: "Quick reset",
        icon: "⚡",
        desc: "Nearby, easy access, open-now helpful",
        mapsTo: ["nearby", "easy access", "open-now helpful"],
      },
      {
        label: "Sit and breathe for a while",
        icon: "🌱",
        desc: "Relaxed places with seating",
        mapsTo: ["relaxed", "seating", "parks", "libraries"],
      },
      {
        label: "Around an hour",
        icon: "🕐",
        desc: "Cafes, libraries, parks or landmarks",
        mapsTo: ["cafe", "library", "park", "landmark"],
      },
      {
        label: "A few hours",
        icon: "☀️",
        desc: "Libraries, museums or larger parks",
        mapsTo: ["library", "museum", "larger parks", "studious"],
      },
      {
        label: "Not sure yet",
        icon: "♾️",
        desc: "No strict duration preference",
        mapsTo: ["no strict duration weighting"],
      },
    ],
  },
  {
    id: "visitNeeds",
    question: "What would make the visit easier?",
    sub: "Choose the practical thing that matters most.",
    options: [
      {
        label: "Somewhere to sit",
        icon: "🪑",
        desc: "Seating, bench or seat nearby",
        mapsTo: ["seating", "bench", "seat amenity"],
      },
      {
        label: "Toilets nearby",
        icon: "🚻",
        desc: "Nearby public toilets",
        mapsTo: ["public toilets"],
      },
      {
        label: "Drinking water nearby",
        icon: "🚰",
        desc: "Nearby drinking fountain",
        mapsTo: ["drinking fountain"],
      },
      {
        label: "Space to eat or rest",
        icon: "🧺",
        desc: "Picnic setting, park or open space",
        mapsTo: ["picnic setting", "park", "open space"],
      },
      {
        label: "Somewhere open right now",
        icon: "🕒",
        desc: "Prioritise or filter open places",
        mapsTo: ["open now"],
      },
      {
        label: "Nothing specific",
        icon: "👌",
        desc: "No amenity constraint",
        mapsTo: ["no amenity constraint"],
      },
    ],
  },
];

const OPTIONAL_STEPS = [
  {
    id: "avoid",
    question: "What should the planner avoid?",
    sub: "This helps us avoid places that technically match but feel wrong.",
    options: [
      {
        label: "Crowded places",
        icon: "👥",
        desc: "Reduce lively or social weighting",
        mapsTo: ["reduce lively", "reduce social"],
      },
      {
        label: "Expensive places",
        icon: "💸",
        desc: "Prioritise free or low-cost public places",
        mapsTo: ["free", "low-cost", "public places"],
      },
      {
        label: "Places that are too quiet",
        icon: "🔇",
        desc: "Avoid isolated or very quiet places",
        mapsTo: ["reduce isolated", "reduce very quiet"],
      },
      {
        label: "Places too far away",
        icon: "🗺️",
        desc: "Increase distance priority",
        mapsTo: ["distance priority"],
      },
      {
        label: "Places without basic facilities",
        icon: "🚻",
        desc: "Prioritise places with amenities",
        mapsTo: ["amenities priority"],
      },
      {
        label: "Nothing specific",
        icon: "👌",
        desc: "No negative constraint",
        mapsTo: ["no negative constraint"],
      },
    ],
  },
  {
    id: "cost",
    question: "Do you want free or low-cost places?",
    sub: "This is used as a ranking signal, not a strict guarantee.",
    options: [
      {
        label: "Free only",
        icon: "🌳",
        desc: "Parks, libraries and public spaces first",
        mapsTo: ["free", "parks", "libraries", "public spaces"],
      },
      {
        label: "Free or low-cost",
        icon: "☕",
        desc: "Public places first, paid places lower",
        mapsTo: ["free", "low-cost", "rank paid lower"],
      },
      {
        label: "Cost does not matter",
        icon: "✨",
        desc: "No cost weighting",
        mapsTo: ["no cost weighting"],
      },
    ],
  },
];

const FINAL_STEP = {
  id: "extraNotes",
  question: "Tell us anything else that would make the recommendation better.",
  sub: "For example: peaceful but not empty, close to a train station, good for reading, free, safe and visible, or somewhere I can sit with coffee.",
};



const COLLAGE: {
  top?: string; bottom?: string; left?: string; right?: string;
  rotate: string; w: number; bg: string; label: string; sub: string;
}[] = [
  { top: "15%",    left: "11%",    rotate: "0deg",  w: 178, bg: "#e8f5e9", label: "☕  café au lait",    sub: "the corner table is free" },
  { top: "42%",    left: "21%",   rotate: "0deg",   w: 162, bg: "#fff8e1", label: "📍  third places",    sub: "beyond home & work" },
  { top: "63%",    right: "17%",  rotate: "0deg",  w: 172, bg: "#fce4ec", label: "🎶  background jazz", sub: "low volume, perfect" },
  { top: "44%",    right: "11%",   rotate: "0deg",   w: 154, bg: "#ede7f6", label: "🌳  park bench",      sub: "sun is out today" },
  { bottom: "24%", left: "10%",    rotate: "0deg",   w: 176, bg: "#e3f2fd", label: "📖  reading nook",    sub: "no wifi, no problem" },
  { bottom: "7%", left: "19%",   rotate: "0deg",  w: 164, bg: "#f3e5f5", label: "🧡  regulars spot",   sub: "they remember your order" },
  { top: "13%", right: "16%",  rotate: "0deg",   w: 168, bg: "#fff3e0", label: "🌿  plant corner",    sub: "slow afternoon light" },
  { bottom: "15%", right: "5%",   rotate: "0deg", w: 158, bg: "#e8eaf6", label: "✦   community",      sub: "the third place effect" },
  { top: "30%",   left: "%36",    rotate: "0deg",  w: 138, bg: "#f9fbe7", label: "🕐  open late",       sub: "until 11pm" },
  { top: "24%",   right: "5%",   rotate: "0deg",   w: 138, bg: "#fbe9e7", label: "🚶  5 min walk",      sub: "from anywhere" },
];

export default function AiPlannerPage() {
  const [open, setOpen] = useState(false);

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#f5f2ean] font-sans">
      {/* Collage cards */}
      {COLLAGE.map((c, i) => (
        <div
          key={i}
          className={`pointer-events-none absolute select-none rounded-[14px] px-[15px] py-[13px] shadow-[0_4px_18px_rgba(0,0,0,0.07),0_1px_3px_rgba(0,0,0,0.04)] ${
            i % 2 === 0 ? "float-a" : "float-b"
          }`}
          style={{
            top: c.top,
            bottom: c.bottom,
            left: c.left,
            right: c.right,
            width: c.w,
            background: c.bg,
            ["--rot" as string]: `rotate(${c.rotate})`,
            transform: `rotate(${c.rotate})`,
            animationDelay: `${(i * 0.55) % 3}s`,
          }}
        >
          <p className="m-0 text-[13px] font-semibold text-[#18181b]">
            {c.label}
          </p>
          <p className="mt-1 text-[11px] text-[#888]">{c.sub}</p>
        </div>
      ))}

      {/* Frosted glass centre panel */}
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
        <div className="h-[min(420px,72vh)] w-[min(500px,84vw)] rounded-[32px] border border-white/95 bg-[#f7f6f3]/80 shadow-[0_8px_48px_rgba(0,0,0,0.06)] backdrop-blur-[22px]" />
      </div>

      {/* Hero */}
      <div className="relative z-10 flex min-h-screen items-center justify-center px-6 py-10">
        <div className="max-w-[420px] text-center">
          <div className="fade-up">
            <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#aaa]">
              Third Place Finder
            </span>
          </div>

          <h1 className="fade-up mt-[18px] text-[clamp(38px,6vw,60px)] font-bold leading-[1.06] tracking-[-0.03em] text-[#0f3b2f] [animation-delay:0.1s]">
            Not sure
            <br />
            <span className="text-[#eda423]">where to go?</span>
          </h1>

          <p className="fade-up mt-5 text-base leading-[1.65] text-[#71717a] [animation-delay:0.2s]">
            Tell us how you feel. We'll find your third place — that perfect
            spot between home and work.
          </p>

          <div className="fade-up mt-9 [animation-delay:0.3s]">
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="inline-flex cursor-pointer items-center gap-2.5 rounded-xl border-0 bg-[#0f3b2f] px-8 py-[15px] text-sm font-medium text-white transition hover:-translate-y-0.5 hover:bg-[#333] hover:shadow-[0_8px_24px_rgba(0,0,0,0.18)]"
            >
              Find my place <Compass size={16} />
            </button>
          </div>

          <p className="fade-up mt-4 text-xs text-[#bbb] [animation-delay:0.42s]">
            5 questions · under a minute
          </p>
        </div>
      </div>

      {open && <PlannerModal onClose={() => setOpen(false)} />}
    </main>
  );
}

function PlannerModal({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();

  const [mode, setMode] = useState<
    "compulsory" | "choice" | "optional" | "freeText"
  >("compulsory");

  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [extraNotes, setExtraNotes] = useState("");

  const steps = mode === "optional" ? OPTIONAL_STEPS : COMPULSORY_STEPS;
  const current = steps[step];
  const selected = current ? answers[current.id] : undefined;

  const totalProgress =
    COMPULSORY_STEPS.length +
    OPTIONAL_STEPS.length +
    1;

  const completedProgress =
    Object.keys(answers).length + (mode === "freeText" ? 1 : 0);

  const pick = (label: string) => {
    if (!current) return;
    setAnswers((previous) => ({
      ...previous,
      [current.id]: label,
    }));
  };

  const next = () => {
    if (mode === "compulsory") {
      if (step < COMPULSORY_STEPS.length - 1) {
        setStep((previous) => previous + 1);
        return;
      }

      setMode("choice");
      setStep(0);
      return;
    }

    if (mode === "optional") {
      if (step < OPTIONAL_STEPS.length - 1) {
        setStep((previous) => previous + 1);
        return;
      }

      setMode("freeText");
      setStep(0);
      return;
    }
  };

  const back = () => {
    if (mode === "compulsory" && step > 0) {
      setStep((previous) => previous - 1);
      return;
    }

    if (mode === "choice") {
      setMode("compulsory");
      setStep(COMPULSORY_STEPS.length - 1);
      return;
    }

    if (mode === "optional") {
      if (step > 0) {
        setStep((previous) => previous - 1);
        return;
      }

      setMode("choice");
      setStep(0);
      return;
    }

    if (mode === "freeText") {
      setMode("choice");
      setStep(0);
    }
  };

  const goToFreeText = () => {
    setMode("freeText");
    setStep(0);
  };

  const goToOptional = () => {
    setMode("optional");
    setStep(0);
  };

  const submitPlanner = () => {
    const plannerPayload = {
      ...answers,
      extraNotes,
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
          {mode === "choice" && (
            <ChoiceStep
              onBack={back}
              onFindNow={goToFreeText}
              onMorePersonal={goToOptional}
            />
          )}

          {(mode === "compulsory" || mode === "optional") && current && (
            <Step
              step={current}
              idx={step}
              total={steps.length}
              selected={selected}
              onPick={pick}
              onNext={next}
              onBack={back}
            />
          )}

          {mode === "freeText" && (
            <FreeTextStep
              value={extraNotes}
              onChange={setExtraNotes}
              onBack={back}
              onSubmit={submitPlanner}
            />
          )}
        </div>
      </div>
    </div>
  );
}

function Step({
  step,
  idx,
  total,
  selected,
  onPick,
  onNext,
  onBack,
}: {
  step: (typeof COMPULSORY_STEPS)[0];
  idx: number;
  total: number;
  selected?: string;
  onPick: (v: string) => void;
  onNext: () => void;
  onBack: () => void;
}) {
  return (
    <div className="fade-up">
      <p className="mb-2.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#ccc]">
        {idx + 1} / {total}
      </p>

      <h2 className="m-0 text-[21px] font-semibold tracking-[-0.02em] text-[#18181b]">
        {step.question}
      </h2>

      <p className="mt-[5px] text-sm text-[#a1a1aa]">{step.sub}</p>

      <div className="mt-[22px] grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        {step.options.map((opt) => (
          <button
            key={opt.label}
            type="button"
            onClick={() => onPick(opt.label)}
            className={`cursor-pointer rounded-[14px] border-[1.5px] p-4 text-left transition hover:-translate-y-px hover:border-[#18181b] ${
              selected === opt.label
                ? "border-[#18181b] bg-[#f4f4f2] shadow-[0_0_0_3px_rgba(24,24,27,0.07)]"
                : "border-[#e8e8e4] bg-white"
            }`}
          >
            <div className="mb-2 text-[22px]">{opt.icon}</div>
            <p className="m-0 text-sm font-medium text-[#18181b]">
              {opt.label}
            </p>
            <p className="mt-[3px] text-xs text-[#a1a1aa]">{opt.desc}</p>
          </button>
        ))}
      </div>

      <div className="mt-[22px] flex items-center justify-between border-t border-[#f0f0ee] pt-[18px]">
        <button
          type="button"
          onClick={onBack}
          disabled={idx === 0}
          className="flex cursor-pointer items-center gap-1.5 border-0 bg-transparent p-0 text-sm text-[#999] transition hover:text-[#18181b] disabled:cursor-default disabled:opacity-30"
        >
          <ArrowLeft size={14} /> Back
        </button>

        <button
          type="button"
          onClick={onNext}
          disabled={!selected}
          className="inline-flex cursor-pointer items-center gap-2.5 rounded-xl border-0 bg-[#0f3b2f] px-[22px] py-[11px] text-sm font-medium text-white transition hover:-translate-y-0.5 hover:bg-[#333] hover:shadow-[0_8px_24px_rgba(0,0,0,0.18)] disabled:cursor-default disabled:opacity-35 disabled:hover:translate-y-0 disabled:hover:shadow-none"
        >
          Next <ArrowRight size={14} />
        </button>
      </div>
    </div>
  );
}
function ChoiceStep({
  onBack,
  onFindNow,
  onMorePersonal,
}: {
  onBack: () => void;
  onFindNow: () => void;
  onMorePersonal: () => void;
}) {
  return (
    <div className="fade-up">
      <p className="mb-2.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#ccc]">
        Ready to recommend?
      </p>

      <h2 className="m-0 text-[21px] font-semibold tracking-[-0.02em] text-[#18181b]">
        Want a quick match or a more personal one?
      </h2>

      <p className="mt-[5px] text-sm text-[#a1a1aa]">
        We can recommend now, or ask two extra questions to make the result more tailored.
      </p>

      <div className="mt-[22px] grid gap-3 sm:grid-cols-2">
        <button
          type="button"
          onClick={onFindNow}
          className="rounded-[16px] border-[1.5px] border-[#0f3b2f] bg-[#0f3b2f] p-5 text-left text-white transition hover:-translate-y-0.5 hover:shadow-[0_8px_24px_rgba(0,0,0,0.16)]"
        >
          <p className="text-base font-semibold">Find my place</p>
          <p className="mt-2 text-sm text-white/70">
            Use my answers and go to the final note.
          </p>
        </button>

        <button
          type="button"
          onClick={onMorePersonal}
          className="rounded-[16px] border-[1.5px] border-[#e8e8e4] bg-[#f7f6f3] p-5 text-left transition hover:-translate-y-0.5 hover:border-[#18181b]"
        >
          <p className="text-base font-semibold text-[#18181b]">
            Make it more personal
          </p>
          <p className="mt-2 text-sm text-[#71717a]">
            Answer two more questions for better matches.
          </p>
        </button>
      </div>

      <div className="mt-[22px] border-t border-[#f0f0ee] pt-[18px]">
        <button
          type="button"
          onClick={onBack}
          className="flex cursor-pointer items-center gap-1.5 border-0 bg-transparent p-0 text-sm text-[#999] transition hover:text-[#18181b]"
        >
          <ArrowLeft size={14} /> Back
        </button>
      </div>
    </div>
  );
}

function FreeTextStep({
  value,
  onChange,
  onBack,
  onSubmit,
}: {
  value: string;
  onChange: (value: string) => void;
  onBack: () => void;
  onSubmit: () => void;
}) {
  return (
    <div className="fade-up">
      <p className="mb-2.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#ccc]">
        Final detail
      </p>

      <h2 className="m-0 text-[21px] font-semibold tracking-[-0.02em] text-[#18181b]">
        {FINAL_STEP.question}
      </h2>

      <p className="mt-[5px] text-sm leading-6 text-[#a1a1aa]">
        {FINAL_STEP.sub}
      </p>

      <textarea
        value={value}
        onChange={(event) => onChange(event.target.value)}
        rows={5}
        placeholder="Tell us what would make the place feel right for you..."
        className="mt-[22px] w-full resize-none rounded-[16px] border-[1.5px] border-[#e8e8e4] bg-[#fafaf8] p-4 text-sm leading-6 text-[#18181b] outline-none transition placeholder:text-[#b6b6b0] focus:border-[#18181b] focus:bg-white focus:shadow-[0_0_0_3px_rgba(24,24,27,0.07)]"
      />

      <div className="mt-[22px] flex items-center justify-between border-t border-[#f0f0ee] pt-[18px]">
        <button
          type="button"
          onClick={onBack}
          className="flex cursor-pointer items-center gap-1.5 border-0 bg-transparent p-0 text-sm text-[#999] transition hover:text-[#18181b]"
        >
          <ArrowLeft size={14} /> Back
        </button>

        <button
          type="button"
          onClick={onSubmit}
          disabled={!value.trim()}
          className="inline-flex cursor-pointer items-center gap-2.5 rounded-xl border-0 bg-[#18181b] px-[22px] py-[11px] text-sm font-medium text-white transition hover:-translate-y-0.5 hover:bg-[#333] hover:shadow-[0_8px_24px_rgba(0,0,0,0.18)] disabled:cursor-default disabled:opacity-35 disabled:hover:translate-y-0 disabled:hover:shadow-none"
        >
          Show recommendations <ArrowRight size={14} />
        </button>
      </div>
    </div>
  );
}


