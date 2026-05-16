import { useEffect, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  CalendarDays,
  Clock,
  Download,
  MapPin,
  Share2,
  Sparkles,
} from "lucide-react";
import jsPDF from "jspdf";

import { getAiPlannerItinerary } from "../lib/api";
import type {
  ItineraryAnchor,
  ItineraryResponse,
  PlannerPayload,
  RecommendationItem,
} from "../types/aiPlanner";

type LocationState = {
  anchor?: ItineraryAnchor;
  plannerAnswers?: PlannerPayload;
  selectedItem?: RecommendationItem;
};

const SLOT_LABELS: Record<"before" | "main" | "after", string> = {
  before: "Before",
  main: "Main stop",
  after: "After",
};

const SLOT_SUBTITLES: Record<"before" | "main" | "after", string> = {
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

  const [response, setResponse] = useState<ItineraryResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    const fetchItinerary = async () => {
      if (!anchor || !plannerAnswers?.answers) {
        setErrorMessage(
          "Plan details were not found. Please choose a recommendation again."
        );
        setIsLoading(false);
        return;
      }

      try {
        setIsLoading(true);
        setErrorMessage(null);

        const data = await getAiPlannerItinerary({
          anchor,
          answers: plannerAnswers.answers,
        });

        setResponse(data);
      } catch (error) {
        console.error(error);
        setErrorMessage("Could not build your itinerary. Please try again.");
      } finally {
        setIsLoading(false);
      }
    };

    fetchItinerary();
  }, [anchor, plannerAnswers]);

  const anchorData = response?.anchor.data ?? selectedItem;
  const title = getItemName(anchorData);

  const downloadPdf = () => {
    if (!response) return;

    const doc = buildItineraryPdf(response, plannerAnswers);
    doc.save(`third-place-plan-${safeFileName(title)}.pdf`);
  };

  const sharePdf = async () => {
    if (!response) return;

    const doc = buildItineraryPdf(response, plannerAnswers);
    const blob = doc.output("blob");

    const file = new File(
      [blob],
      `third-place-plan-${safeFileName(title)}.pdf`,
      { type: "application/pdf" }
    );

    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({
        title: "My Third Places plan",
        text: `Here is my plan around ${title}.`,
        files: [file],
      });
      return;
    }

    doc.save(`third-place-plan-${safeFileName(title)}.pdf`);
  };

  return (
    <main className="min-h-screen  text-[#1f352c]">
      <section className="mx-auto max-w-6xl px-6 py-10">
        <div className="flex flex-col mt-15 justify-between gap-6 lg:flex-row lg:items-end">
          <div>
            <button
              type="button"
              onClick={() => navigate(-1)}
              className="mb-5 mx-2 inline-flex items-center gap-2 rounded-full border border-[#d8d4ca] bg-white px-5 py-2.5 text-sm font-semibold text-[#203f32] transition hover:bg-[#eef3ef]"
            >
              <ArrowLeft size={16} />
              Back
            </button>

            <div className="inline-flex items-center gap-2 rounded-full bg-[#fff0c7] px-4 py-2 text-sm font-semibold text-[#785514]">
              <Sparkles size={15} />
              AI day plan
            </div>

            <h1 className="mt-2 text-4xl font-bold tracking-tight text-[#203f32]">
              Your day around{" "}
              <span className="text-[#eda423]">{title}</span>
            </h1>

            <p className="mt-4 max-w-2xl text-lg leading-8 text-[#4b524e]">
              A simple before-main-after itinerary based on your selected place
              or event and your planner answers.
            </p>
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={sharePdf}
              disabled={!response}
              className="inline-flex items-center gap-2 rounded-xl border border-[#d8d4ca] bg-white px-5 py-3 text-sm font-semibold text-[#203f32] transition hover:bg-[#eef3ef] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Share2 size={16} />
              Share PDF
            </button>

            <button
              type="button"
              onClick={downloadPdf}
              disabled={!response}
              className="inline-flex items-center gap-2 rounded-xl bg-[#0f3b2f] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#0a2d24] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Download size={16} />
              Download PDF
            </button>
          </div>
        </div>

        <div className="mt-6 grid gap-6 lg:grid-cols-[280px_1fr]">
          <ItinerarySummaryCard
            anchor={anchor}
            plannerAnswers={plannerAnswers}
            selectedItem={anchorData}
            response={response}
          />

          <section className="space-y-5">
            {isLoading && <LoadingBox />}

            {errorMessage && !isLoading && <ErrorBox message={errorMessage} />}

            {!isLoading && !errorMessage && response?.itinerary.length === 0 && (
              <EmptyState
                message={
                  response.message ??
                  "No itinerary could be created. Try changing your planner answers or exploring the map for more options."
                }
              />
            )}

            {!isLoading &&
              !errorMessage &&
              response &&
              response.itinerary.length === 1 && (
                <EmptyState message="No nearby places fit your time window. We’ve kept your selected place as the main stop — explore the map for more options nearby." />
              )}

            {!isLoading &&
              !errorMessage &&
              response?.itinerary.map((step, index) => (
                <ItineraryStepCard
                  key={`${step.slot}-${index}`}
                  step={step}
                  index={index}
                  isLast={index === response.itinerary.length - 1}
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
  response,
}: {
  anchor?: ItineraryAnchor;
  plannerAnswers?: PlannerPayload;
  selectedItem?: RecommendationItem | null;
  response?: ItineraryResponse | null;
}) {
  return (
    <aside className="h-fit overflow-hidden rounded-2xl border border-[#ece8df] bg-white shadow-[0_10px_30px_rgba(0,0,0,0.06)]">
      <div className="h-40 bg-[#e8ede7]">
        {getItemImage(selectedItem) ? (
          <img
            src={getItemImage(selectedItem) ?? ""}
            alt={getItemName(selectedItem)}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full items-center justify-center bg-gradient-to-br from-[#dfe9df] via-[#bdcdbf] to-[#6f8874] text-4xl">
            🗺️
          </div>
        )}
      </div>

      <div className="p-6">

        <div className=" space-y-5">
          <SummaryGroup title="Anchor">
            <p className="text-sm font-semibold text-[#203f32]">
              {getItemName(selectedItem)}
            </p>
            <p className="mt-1 text-sm text-[#737b75]">
              {anchor?.type === "event" ? "Event" : "Place"} -{" "}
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

          <SummaryGroup title="Plan">
            <div className="flex flex-wrap gap-2">
              <Chip>{response?.itinerary.length ?? 0} stops</Chip>
              {response?.counts?.after_radius_filter !== undefined && (
                <Chip>{response.counts.after_radius_filter} nearby options</Chip>
              )}
            </div>
          </SummaryGroup>

          <SummaryGroup title="Needs">
            <div className="flex flex-wrap gap-2">
              {(plannerAnswers?.answers?.must_haves ?? []).length > 0 ? (
                plannerAnswers?.answers?.must_haves?.map((need) => (
                  <Chip key={need}>{need}</Chip>
                ))
              ) : (
                <p className="text-sm text-[#737b75]">No specific needs</p>
              )}
            </div>
          </SummaryGroup>
        </div>
      </div>
    </aside>
  );
}

function ItineraryStepCard({
  step,
  index,
  isLast,
}: {
  step: ItineraryResponse["itinerary"][number];
  index: number;
  isLast: boolean;
}) {
  const item = step.item;

  return (
    <article className="rounded-2xl border border-[#e4e1d8] bg-white p-6 shadow-sm transition hover:-translate-y-1 hover:shadow-lg">
      <div className="flex gap-5">
        <div className="flex flex-col items-center">
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#0f3b2f] text-sm font-bold text-white">
            {index + 1}
          </div>

          {!isLast && <div className="mt-3 h-full w-px bg-[#d8d4ca]" />}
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
                {SLOT_SUBTITLES[step.slot]} - {getItemCategory(item)}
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
              {getItemTimeLabel(item)}
            </span>

            <span className="inline-flex items-center gap-2">
              <CalendarDays size={16} />
              {step.slot === "main" ? "Main stop" : "Suggested stop"}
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
  children: ReactNode;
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

function Chip({ children }: { children: ReactNode }) {
  return (
    <span className="rounded-full bg-[#e8e8e3] px-3 py-1 text-xs font-semibold text-[#4d514e]">
      {children}
    </span>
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

function LoadingBox() {
  return (
    <div className="rounded-2xl border border-[#e4e1d8] bg-white p-8 text-[#4b524e] shadow-sm">
      <p className="text-lg font-semibold text-[#203f32]">
        Building your day plan...
      </p>
      <p className="mt-2 text-sm">
        We are finding a before-main-after flow around your selected stop.
      </p>
    </div>
  );
}

function ErrorBox({ message }: { message: string }) {
  return (
    <div className="rounded-2xl border border-[#f0c8bc] bg-[#fff4f1] p-8 text-[#8c3a22] shadow-sm">
      <p className="text-lg font-semibold">Something went wrong</p>
      <p className="mt-2 text-sm">{message}</p>
    </div>
  );
}

function EmptyState({ message }: { message: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-[#d8d4ca] bg-[#fffdf7] p-6 text-sm leading-6 text-[#5b625d]">
      <p className="font-semibold text-[#203f32]">Plan note</p>
      <p className="mt-2">{message}</p>
    </div>
  );
}

function buildItineraryPdf(
  response: ItineraryResponse,
  plannerAnswers?: PlannerPayload
) {
  const doc = new jsPDF();
  const anchorName = getItemName(response.anchor.data);
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 16;
  let y = 18;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(20);
  doc.text("Third Places Day Plan", margin, y);

  y += 10;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  doc.text(`Built around: ${anchorName}`, margin, y);

  y += 7;
  doc.text(`When: ${plannerAnswers?.answers?.when ?? "Not specified"}`, margin, y);

  y += 7;
  doc.text(
    `Location: ${plannerAnswers?.answers?.location ?? "Not specified"}`,
    margin,
    y
  );

  y += 12;
  doc.setDrawColor(220, 216, 202);
  doc.line(margin, y, pageWidth - margin, y);

  y += 12;

  response.itinerary.forEach((step, index) => {
    const itemName = getItemName(step.item);
    const category = getItemCategory(step.item);
    const address = getItemAddress(step.item);
    const time = getItemTimeLabel(step.item);
    const distance = getDistance(step.item);

    if (y > 250) {
      doc.addPage();
      y = 18;
    }

    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.text(`${index + 1}. ${SLOT_LABELS[step.slot]} - ${itemName}`, margin, y);

    y += 7;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.text(`Category: ${category}`, margin, y);

    y += 6;
    doc.text(`Time: ${time}`, margin, y);

    y += 6;
    doc.text(
      `Distance: ${
        typeof distance === "number"
          ? distance < 1000
            ? `${Math.round(distance)} m away`
            : `${(distance / 1000).toFixed(1)} km away`
          : "Not available"
      }`,
      margin,
      y
    );

    y += 6;
    const addressLines = doc.splitTextToSize(
      `Address: ${address}`,
      pageWidth - margin * 2
    );
    doc.text(addressLines, margin, y);
    y += addressLines.length * 5;

    y += 3;
    const reasonLines = doc.splitTextToSize(
      `Why here: ${step.reason}`,
      pageWidth - margin * 2
    );
    doc.text(reasonLines, margin, y);
    y += reasonLines.length * 5 + 8;
  });

  if (y > 270) {
    doc.addPage();
    y = 18;
  }

  doc.setFont("helvetica", "italic");
  doc.setFontSize(9);
  doc.text("Generated by Third Places AI Planner.", margin, y + 4);

  return doc;
}

function getItemName(item?: RecommendationItem | null) {
  return String(
    item?.place_name ??
      item?.event_title ??
      item?.name ??
      "Selected recommendation"
  );
}

function getItemCategory(item?: RecommendationItem | null) {
  return String(item?.category_name ?? item?.theme_name ?? "Recommended stop");
}

function getItemAddress(item?: RecommendationItem | null) {
  return String(
    item?.place_address ??
      item?.formatted_address ??
      item?.address ??
      item?.event_location ??
      item?.venue?.venue_name ??
      "Address not available"
  );
}

function getItemImage(item?: RecommendationItem | null) {
  return item?.place_first_photo_ref ?? item?.photo_url ?? item?.image_url ?? null;
}

function getItemTimeLabel(item?: RecommendationItem | null) {
  if (!item) return "Time not available";

  if (item.candidate_type === "event") {
    return (
      item.datetime_summary ??
      formatSessionTime(item.sessions?.[0]?.session_start) ??
      "Event time not available"
    );
  }

  return item.today_hours ? `Today: ${item.today_hours}` : "Hours not available";
}

function getDistance(item?: RecommendationItem | null) {
  const value = item?.distance_m;
  return typeof value === "number" ? value : undefined;
}

function formatSessionTime(value?: string) {
  if (!value) return null;

  const normalised = value.replace(" ", "T");
  const date = new Date(normalised);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleString("en-AU", {
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

function safeFileName(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}