import PlannerModal from "../components/PlannerModal";
import { Compass } from "lucide-react";
import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { getSavedPlannerPayload } from "../lib/aiPlannerStorage";

const COLLAGE: {
  top?: string;
  bottom?: string;
  left?: string;
  right?: string;
  rotate: string;
  w: number;
  bg: string;
  label: string;
  sub: string;
}[] = [
  {
    top: "15%",
    left: "11%",
    rotate: "0deg",
    w: 178,
    bg: "#e8f5e9",
    label: "☕  café au lait",
    sub: "the corner table is free",
  },
  {
    top: "42%",
    left: "21%",
    rotate: "0deg",
    w: 162,
    bg: "#fff8e1",
    label: "📍  third places",
    sub: "beyond home & work",
  },
  {
    top: "63%",
    right: "17%",
    rotate: "0deg",
    w: 172,
    bg: "#fce4ec",
    label: "🎶  background jazz",
    sub: "low volume, perfect",
  },
  {
    top: "44%",
    right: "11%",
    rotate: "0deg",
    w: 154,
    bg: "#ede7f6",
    label: "🌳  park bench",
    sub: "sun is out today",
  },
  {
    bottom: "24%",
    left: "10%",
    rotate: "0deg",
    w: 176,
    bg: "#e3f2fd",
    label: "📖  reading nook",
    sub: "no wifi, no problem",
  },
  {
    bottom: "7%",
    left: "19%",
    rotate: "0deg",
    w: 164,
    bg: "#f3e5f5",
    label: "🧡  regulars spot",
    sub: "they remember your order",
  },
  {
    top: "13%",
    right: "16%",
    rotate: "0deg",
    w: 168,
    bg: "#fff3e0",
    label: "🌿  plant corner",
    sub: "slow afternoon light",
  },
  {
    bottom: "15%",
    right: "5%",
    rotate: "0deg",
    w: 158,
    bg: "#e8eaf6",
    label: "✦   community",
    sub: "the third place effect",
  },
  {
    top: "30%",
    left: "36%",
    rotate: "0deg",
    w: 138,
    bg: "#f9fbe7",
    label: "🕐  open late",
    sub: "until 11pm",
  },
  {
    top: "24%",
    right: "5%",
    rotate: "0deg",
    w: 138,
    bg: "#fbe9e7",
    label: "🚶  5 min walk",
    sub: "from anywhere",
  },
];



export default function AiPlannerPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);

useEffect(() => {
  const forcePlanner = location.state?.forcePlanner === true;
  const openPlanner = location.state?.openPlanner === true;

  if (forcePlanner) {
    if (openPlanner) {
      setOpen(true);
    }
    return;
  }

  const savedPayload = getSavedPlannerPayload();

  if (savedPayload) {
    navigate("/recommendations", {
      replace: true,
      state: {
        plannerAnswers: savedPayload,
      },
    });
  }
}, [location.state, navigate]);
  return (
    <main className="relative min-h-screen overflow-hidden bg-[#f5f2ea] font-sans">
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

      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
        <div className="h-[min(420px,72vh)] w-[min(500px,84vw)] rounded-[32px] border border-white/95 bg-[#f7f6f3]/80 shadow-[0_8px_48px_rgba(0,0,0,0.06)] backdrop-blur-[22px]" />
      </div>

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
            Tell us how you feel. We'll find your third place <br /> That
            perfect spot between home and work.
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
            6 questions · under a minute
          </p>
        </div>
      </div>

{open && (
  <PlannerModal
    onClose={() => setOpen(false)}
    redirectState={location.state}
  />
)}    </main>
  );
}
