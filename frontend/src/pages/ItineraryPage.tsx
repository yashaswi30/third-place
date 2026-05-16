import { useLocation, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  CalendarDays,
  Clock,
  Download,
  MapPin,
  Printer,
  Sparkles,
} from "lucide-react";

type PlannerPayload = {
  answers?: {
    intent?: string;
    atmosphere?: string;
    must_haves?: string[];
    avoidances?: string[];
    when?: string;
    location?: string;
    lat?: number;
    lng?: number;
    radius_m?: number;
  };
};

type Anchor =
  | {
      type: "place";
      id: string;
    }
  | {
      type: "event";
      source: "public" | "community";
      id: string | number;
    };

type ItineraryItem = {
  slot: "before" | "main" | "after";
  item: Record<string, unknown>;
  reason: string;
};

type ItineraryResponse = {
  anchor: {
    type: "place" | "event";
    data: Record<string, unknown>;
  };
  itinerary: ItineraryItem[];
};

type LocationState = {
  anchor?: Anchor;
  plannerAnswers?: PlannerPayload;
  selectedItem?: Record<string, unknown>;
};

const mockItineraryResponse: ItineraryResponse = {
  anchor: {
    type: "place",
    data: {
      place_name: "Undercover Roasters",
      category_name: "Cafe",
      formatted_address: "Melbourne, 3000",
    },
  },
  itinerary: [
    {
      slot: "before",
      item: {
        place_name: "Flagstaff Gardens",
        category_name: "Park",
        formatted_address: "309-311 William St, Melbourne VIC",
        distance_m: 500,
      },
      reason: "Nearby and fits your preference for a relaxed start.",
    },
    {
      slot: "main",
      item: {
        place_name: "Undercover Roasters",
        category_name: "Cafe",
        formatted_address: "Melbourne, 3000",
        distance_m: 0,
      },
      reason: "Selected by you as the main place for the plan.",
    },
    {
      slot: "after",
      item: {
        place_name: "State Library Victoria",
        category_name: "Library",
        formatted_address: "328 Swanston St, Melbourne VIC 3000",
        distance_m: 900,
      },
      reason: "Good follow-up stop nearby with quiet seating.",
    },
  ],
};

const SLOT_LABELS: Record<ItineraryItem["slot"], string> = {
  before: "Before",
  main: "Main stop",
  after: "After",
};

const SLOT_SUBTITLES: Record<ItineraryItem["slot"], string> = {
  before: "Ease into the plan",
  main: "Your selected anchor",
  after: "Good follow-up nearby",
};

export default function ItineraryPage() {
  const location = useLocation();
  const navigate = useNavigate();

  const state = location.state as LocationState | undefined;
  const anchor = state?.anchor;
  const plannerAnswers = state?.plannerAnswers;
  const selectedItem = state?.selectedItem;

  // Later replace this with POST /api/ai-planner/itinerary
  const response = buildMockItineraryResponse(selectedItem);

  return (
    <main className="min-h-screen bg-[#f7f6f3] text-[#1f352c]">
      <section className="mx-auto max-w-6xl px-6 py-10">
        

        <div className="mt-15 flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <div>
            <button
          type="button"
          onClick={() => navigate(-1)}
          className="inline-flex m-2 items-center gap-2 rounded-full border border-[#d8d4ca] bg-white px-5 py-2.5 text-sm font-semibold text-[#203f32] transition hover:bg-[#eef3ef]"
        >
          <ArrowLeft size={16} />
          Back
        </button>
            <div className="inline-flex items-center gap-2 rounded-full bg-[#fff0c7] px-4 py-2 text-sm font-semibold text-[#785514]">
              <Sparkles size={15} />
              AI day plan
            </div>

            <h1 className="mt-5 text-4xl font-semibold tracking-tight text-[#203f32]">
              Your day around{" "}
              <span className="text-[#eda423]">
                {getItemName(response.anchor.data)}
              </span>
            </h1>

            <p className="mt-4 max-w-2xl text-lg leading-8 text-[#4b524e]">
              A simple before-main-after itinerary based on your selected
              anchor and planner answers.
            </p>
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              className="inline-flex items-center gap-2 rounded-xl border border-[#d8d4ca] bg-white px-5 py-3 text-sm font-semibold text-[#203f32] transition hover:bg-[#eef3ef]"
            >
              <Printer size={16} />
              Print
            </button>

            <button
              type="button"
              className="inline-flex items-center gap-2 rounded-xl bg-[#0f3b2f] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#0a2d24]"
            >
              <Download size={16} />
              Download
            </button>
          </div>
        </div>

        <div className="mt-10 grid gap-8 lg:grid-cols-[280px_1fr]">
          <ItinerarySummaryCard
            anchor={anchor}
            plannerAnswers={plannerAnswers}
            selectedItem={selectedItem}
          />

          <section className="space-y-5">
            {response.itinerary.map((step, index) => (
              <ItineraryStepCard
                key={`${step.slot}-${index}`}
                step={step}
                index={index}
              />
            ))}
          </section>
        </div>
      </section>
    </main>
  );
}

function ItinerarySummaryCard({
  anchor,
  plannerAnswers,
  selectedItem,
}: {
  anchor?: Anchor;
  plannerAnswers?: PlannerPayload;
  selectedItem?: Record<string, unknown>;
}) {
  return (
    <aside className="h-fit rounded-2xl border border-[#ece8df] bg-white p-6 shadow-[0_10px_30px_rgba(0,0,0,0.06)]">
      <h2 className="text-lg font-semibold text-[#203f32]">Plan details</h2>

      <div className="mt-6 space-y-5">
        <SummaryGroup title="Anchor">
          <p className="text-sm font-semibold text-[#203f32]">
            {getItemName(selectedItem)}
          </p>
          <p className="mt-1 text-sm text-[#737b75]">
            {anchor?.type === "event" ? "Event" : "Place"} ·{" "}
            {getItemCategory(selectedItem)}
          </p>
        </SummaryGroup>

        <SummaryGroup title="When">
          <p className="text-sm text-[#4b524e]">
            {plannerAnswers?.answers?.when ?? "No time selected"}
          </p>
        </SummaryGroup>

        <SummaryGroup title="Location">
          <p className="text-sm text-[#4b524e]">
            {plannerAnswers?.answers?.location ?? "No location selected"}
          </p>
        </SummaryGroup>

        <SummaryGroup title="Needs">
          <div className="flex flex-wrap gap-2">
            {(plannerAnswers?.answers?.must_haves ?? []).length > 0 ? (
              plannerAnswers?.answers?.must_haves?.map((need) => (
                <span
                  key={need}
                  className="rounded-full bg-[#e8e8e3] px-3 py-1 text-xs font-semibold text-[#4d514e]"
                >
                  {need}
                </span>
              ))
            ) : (
              <p className="text-sm text-[#737b75]">No specific needs</p>
            )}
          </div>
        </SummaryGroup>
      </div>
    </aside>
  );
}

function ItineraryStepCard({
  step,
  index,
}: {
  step: ItineraryItem;
  index: number;
}) {
  const item = step.item;

  return (
    <article className="rounded-2xl border border-[#e4e1d8] bg-white p-6 shadow-sm transition hover:-translate-y-1 hover:shadow-lg">
      <div className="flex gap-5">
        <div className="flex flex-col items-center">
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#0f3b2f] text-sm font-bold text-white">
            {index + 1}
          </div>

          {index < 2 && <div className="mt-3 h-full w-px bg-[#d8d4ca]" />}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-col justify-between gap-3 md:flex-row md:items-start">
            <div>
              <p className="text-sm font-semibold uppercase tracking-[0.16em] text-[#eda423]">
                {SLOT_LABELS[step.slot]}
              </p>

              <h3 className="mt-1 text-2xl font-semibold text-[#203f32]">
                {getItemName(item)}
              </h3>

              <p className="mt-1 text-sm font-medium text-[#737b75]">
                {SLOT_SUBTITLES[step.slot]} · {getItemCategory(item)}
              </p>
            </div>

            <DistanceBadge distance={getDistance(item)} />
          </div>

          <p className="mt-4 flex items-start gap-2 text-sm leading-6 text-[#4f5a55]">
            <MapPin size={16} className="mt-1 shrink-0 text-[#7b837e]" />
            {getItemAddress(item)}
          </p>

          <p className="mt-4 rounded-xl bg-[#f7f6f3] p-3 text-sm leading-6 text-[#59615c]">
            <span className="font-semibold text-[#244739]">Why here: </span>
            {step.reason}
          </p>

          <div className="mt-5 flex flex-wrap gap-3 text-sm text-[#737b75]">
            <span className="inline-flex items-center gap-2">
              <Clock size={16} />
              Flexible timing
            </span>
            <span className="inline-flex items-center gap-2">
              <CalendarDays size={16} />
              Fits your plan
            </span>
          </div>
        </div>
      </div>
    </article>
  );
}

function SummaryGroup({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#8d918c]">
        {title}
      </p>
      {children}
    </div>
  );
}

function DistanceBadge({ distance }: { distance?: number }) {
  if (typeof distance !== "number") return null;

  return (
    <span className="w-fit rounded-full bg-[#eef3ef] px-3 py-1 text-xs font-semibold text-[#244739]">
      {distance < 1000
        ? `${Math.round(distance)} m away`
        : `${(distance / 1000).toFixed(1)} km away`}
    </span>
  );
}

function buildMockItineraryResponse(
  selectedItem?: Record<string, unknown>
): ItineraryResponse {
  if (!selectedItem) {
    return mockItineraryResponse;
  }

  const anchorType =
    selectedItem.candidate_type === "public_event" ||
    selectedItem.candidate_type === "community_event"
      ? "event"
      : "place";

  return {
    anchor: {
      type: anchorType,
      data: selectedItem,
    },
    itinerary: [
      {
        slot: "before",
        item: {
          place_name: "Nearby public space",
          category_name: "Public space",
          formatted_address: "Near your selected stop",
          distance_m: 450,
        },
        reason: "Nearby and fits your preferences before the main stop.",
      },
      {
        slot: "main",
        item: selectedItem,
        reason: "Selected by you as the anchor for this plan.",
      },
      {
        slot: "after",
        item: {
          place_name: "Quiet follow-up spot",
          category_name: "Relaxed place",
          formatted_address: "Short walk from your main stop",
          distance_m: 700,
        },
        reason: "Good follow-up stop nearby after your main activity.",
      },
    ],
  };
}

function getItemName(item?: Record<string, unknown>) {
  return String(
    item?.place_name ??
      item?.title ??
      item?.name ??
      "Selected recommendation"
  );
}

function getItemCategory(item?: Record<string, unknown>) {
  return String(
    item?.category_name ??
      item?.event_category ??
      item?.category ??
      "Recommended stop"
  );
}

function getItemAddress(item?: Record<string, unknown>) {
  return String(
    item?.formatted_address ??
      item?.address ??
      item?.location ??
      item?.venue ??
      "Address not available"
  );
}

function getDistance(item?: Record<string, unknown>) {
  const value = item?.distance_m;

  return typeof value === "number" ? value : undefined;
}