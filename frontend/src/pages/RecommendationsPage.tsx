import { useEffect, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  MapPin,
  Navigation,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import { clearAllPlannerSession } from "../lib/aiPlannerStorage";
import { api } from "../lib/api";
import type {
  PlannerPayload,
  RecommendationItem,
  RecommendationResponse,
} from "../types/aiPlanner";

const LABELS: Record<string, string> = {
  quiet_time: "Quiet time",
  study_work: "Study or work",
  catch_up: "Catch-up",
  group_outing: "Group outing",
  family_kids: "Family/kids",
  event_activity: "Event/activity",
  discover_new: "Discover new",

  calm_quiet: "Calm and quiet",
  cosy_relaxed: "Cosy and relaxed",
  social_comfortable: "Social and comfortable",
  busy_lively: "Busy and lively",
  creative_cultural: "Creative or cultural",
  outdoors_open: "Outdoors or open-air",

  low_cost: "Free or low-cost",
  seating: "Seating",
  toilets: "Toilets nearby",
  kids: "Suitable for kids",
  accessible: "Easy to move around",

  too_noisy: "Avoid noisy",
  too_crowded: "Avoid crowded",
  too_expensive: "Avoid expensive",
  too_formal: "Avoid formal",
  too_much_walking: "Avoid too much walking",

  right_now: "Right now",
  this_afternoon: "This afternoon",
  tonight: "Tonight",
  this_weekend: "This weekend",
  custom: "Custom time",

  near_me: "Near me",
  melbourne_cbd: "Melbourne CBD",
  carlton: "Carlton",
  docklands: "Docklands",
  southbank: "Southbank",
  custom_area: "Custom area",
};



export default function RecommendationsPage() {
  const location = useLocation();
  const navigate = useNavigate();

  const plannerPayload = location.state?.plannerAnswers as
    | PlannerPayload
    | undefined;

  const answers = plannerPayload?.answers;

  const [response, setResponse] = useState<RecommendationResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    const fetchRecommendations = async () => {
      if (!plannerPayload?.answers) {
        setErrorMessage(
          "Planner answers were not found. Please run the planner again."
        );
        setIsLoading(false);
        return;
      }

      try {
        setIsLoading(true);
        setErrorMessage(null);

        const data = await api.aiPlannerRecommendations({
          answers: plannerPayload.answers,
          top_n: 12,
        });

        setResponse(data);
      } catch (error) {
        console.error(error);
        setErrorMessage("Could not load recommendations. Please try again.");
      } finally {
        setIsLoading(false);
      }
    };

    fetchRecommendations();
  }, [plannerPayload]);

  const placeItems =
    response?.items.filter((item) => item.candidate_type === "place") ?? [];

  const eventItems =
    response?.items.filter((item) => item.candidate_type === "event") ?? [];

const getDirectionsToItem = (item: RecommendationItem) => {
  const lat =
    item.candidate_type === "place"
      ? item.place_lat
      : item.venue?.venue_lat;

  const lng =
    item.candidate_type === "place"
      ? item.place_lng
      : item.venue?.venue_lng;

  const destinationName =
    item.candidate_type === "place"
      ? item.place_name
      : item.event_title ?? item.name;

  if (lat && lng) {
    window.open(
      `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`,
      "_blank"
    );
    return;
  }

  if (destinationName) {
    window.open(
      `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
        destinationName
      )}`,
      "_blank"
    );
  }
};

  const planMyDayAroundItem = (item: RecommendationItem) => {
    const isPlace = item.candidate_type === "place";

    navigate("/itinerary", {
      state: {
        anchor: isPlace
          ? {
              type: "place",
              id: String(item.place_id ?? item.candidate_id),
            }
          : {
              type: "event",
              source: item.source,
              id: item.event_id ?? Number(String(item.candidate_id).split(":").pop()),
            },
        plannerAnswers: plannerPayload,
        selectedItem: item,
      },
    });
  };

  return (
    <main className="min-h-screen  text-[#1f352c]">
      <section className="mx-auto max-w-8xl px-20 py-10">
        <div className="mt-12 grid gap-9 lg:grid-cols-[280px_1fr]">
          <CriteriaCard
            answers={answers}
            counts={response?.counts}
            onChange={() => {
  clearAllPlannerSession();

  navigate("/ai-planner", {
    state: {
      forcePlanner: true,
    },
  });
}}
          />

          <div className="space-y-14">
            {isLoading && <LoadingBox />}

            {errorMessage && !isLoading && <ErrorBox message={errorMessage} />}

            {!isLoading && !errorMessage && (
              <>
                <RecommendationSection title="Recommended Places">
                  {placeItems.length > 0 ? (
                    placeItems.map((place, index) => (
                      <RecommendedPlaceCard
  key={String(place.candidate_id)}
  place={place}
  rank={index + 1}
  onPlanDay={planMyDayAroundItem}
  onGetDirections={getDirectionsToItem}
/>
                    ))
                  ) : (
                    <EmptyState message="No place recommendations found." />
                  )}
                </RecommendationSection>

                <RecommendationSection title="Recommended Events">
                  {eventItems.length > 0 ? (
                    eventItems.map((event, index) => (
                      <RecommendedEventCard
  key={String(event.candidate_id)}
  event={event}
  rank={index + 1}
  onPlanDay={planMyDayAroundItem}
  onGetDirections={getDirectionsToItem}
/>
                    ))
                  ) : (
                    <EmptyState message="No event recommendations found." />
                  )}
                </RecommendationSection>
              </>
            )}
          </div>
        </div>
      </section>
    </main>
  );
}

function CriteriaCard({
  answers,
  counts,
  onChange,
}: {
  answers?: PlannerPayload["answers"];
  counts?: RecommendationResponse["counts"];
  onChange: () => void;
}) {
  const mustHaves = answers?.must_haves ?? [];
  const avoidances = answers?.avoidances ?? [];

  return (
    <aside className="h-fit rounded-2xl border border-[#ece8df] bg-white p-6 shadow-[0_10px_30px_rgba(0,0,0,0.06)]">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-[#203f32]">
            Your Criteria
          </h2>
        </div>

        <SlidersHorizontal size={18} className="text-[#9a6a1c] items-start" />
      </div>
      <p className="mt-1 text-xs text-[#8a8f8b]">
            Based on your planner answers
          </p>

      <div className="">
        <ProfileLine
          icon="🎯"
          label="Looking for"
          value={labelFor(answers?.intent, "Not specified")}
          dark
        />

        <ProfileLine
          icon="🌿"
          label="Preferred vibe"
          value={labelFor(answers?.atmosphere, "Not specified")}
        />

        <ProfileLine
          icon="🕒"
          label="Time"
          value={labelFor(answers?.when, "Any time")}
        />

        <ProfileLine
          icon="📍"
          label="Area"
          value={labelFor(answers?.location, "No area selected")}
          accent
        />

        <ProfileList
          icon="✅"
          label="Must have"
          values={mustHaves}
          emptyText="No specific needs"
        />

        <ProfileList
          icon="🚫"
          label="Avoid"
          values={avoidances}
          emptyText="Nothing specific"
        />

        <div className="  p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#8d918c]">
            Matches
          </p>

          <div className="mt-3 flex flex-wrap gap-2">
            <Chip>{counts?.returned ?? 0} shown</Chip>
            <Chip>{counts?.after_radius_filter ?? 0} within range</Chip>
          </div>
        </div>
      </div>

      <button
        type="button"
        onClick={onChange}
        className="mt-8 inline-flex w-full items-center justify-center gap-2 rounded-full border border-[#244739] px-5 py-3 text-sm font-semibold text-[#244739] transition hover:bg-[#244739] hover:text-white"
      >
        Change answers <RotateCcw size={15} />
      </button>
    </aside>
  );
}

function ProfileLine({
  icon,
  label,
  value,
  dark = false,
  accent = false,
}: {
  icon: string;
  label: string;
  value: string;
  dark?: boolean;
  accent?: boolean;
}) {
  return (
    <div className="flex items-center gap-3 p-3">
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-lg shadow-sm">
        {icon}
      </div>

      <div className="min-w-0">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8d918c]">
          {label}
        </p>

        <div className="mt-1">
          <Chip dark={dark} accent={accent}>
            {value}
          </Chip>
        </div>
      </div>
    </div>
  );
}

function ProfileList({
  icon,
  label,
  values,
  emptyText,
}: {
  icon: string;
  label: string;
  values: string[];
  emptyText: string;
}) {
  return (
    <div className="">
      <div className="flex gap-3 p-2">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-lg shadow-sm">
          {icon}
        </div>

        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8d918c]">
            {label}
          </p>

          <div className="mt-2 flex flex-wrap gap-2">
            {values.length > 0 ? (
              values.map((item) => (
                <Chip key={item}>{LABELS[item] ?? item}</Chip>
              ))
            ) : (
              <MutedText>{emptyText}</MutedText>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function Chip({
  children,
  dark = false,
  accent = false,
}: {
  children: ReactNode;
  dark?: boolean;
  accent?: boolean;
}) {
  if (dark) {
    return (
      <span className="inline-flex rounded-full bg-[#244739] px-3 py-1 text-xs font-semibold text-white">
        {children}
      </span>
    );
  }

  if (accent) {
    return (
      <span className="inline-flex rounded-full bg-[#eda423] px-3 py-1 text-xs font-semibold text-white">
        {children}
      </span>
    );
  }

  return (
    <span className="inline-flex rounded-full bg-[#e8e8e3] px-3 py-1 text-xs font-semibold text-[#4d514e]">
      {children}
    </span>
  );
}

function MutedText({ children }: { children: ReactNode }) {
  return <p className="text-sm text-[#8a8f8b]">{children}</p>;
}






function RecommendationSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section>
      <div className="mb-7 flex items-center justify-between">
        <h2 className="text-2xl font-semibold text-[#203f32]">{title}</h2>
      </div>

      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {children}
      </div>
    </section>
  );
}

function RecommendedPlaceCard({
  place,
  rank,
  onPlanDay,
  onGetDirections,
}: {
  place: RecommendationItem;
  rank: number;
  onPlanDay: (item: RecommendationItem) => void;
  onGetDirections: (item: RecommendationItem) => void;
}) {
  const placeName = place.place_name ?? "Unnamed place";
  const address =
    place.place_address ??
    place.formatted_address ??
    place.address ??
    "Address not available";

  const category = place.category_name ?? place.theme_name ?? "Place";
  const status = place.status ?? place.operational_status ?? "Status unknown";
  const photo = place.place_first_photo_ref ?? place.photo_url;

  const isOperational = status.toLowerCase().includes("operational");
  const distance = formatDistance(place.distance_m);

  return (
    <article className="flex h-full flex-col overflow-hidden rounded-2xl border border-[#e4e1d8] bg-white shadow-sm transition hover:-translate-y-1 hover:shadow-lg">
      <div className="relative h-44 shrink-0 bg-[#e8ede7]">
        {photo ? (
          <img
            src={photo}
            alt={placeName}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full items-center justify-center bg-gradient-to-br from-[#dfe9df] via-[#bdcdbf] to-[#6f8874] text-5xl">
            🏙️
          </div>
        )}

        <AiBadge label={`#${rank} AI pick`} />

        <span
          className={`absolute right-4 top-4 rounded-full px-3 py-1 text-xs font-semibold uppercase tracking-wide ${
            isOperational
              ? "bg-[#e6efe9] text-[#0f6b43]"
              : "bg-[#f1e8e5] text-[#9a3d27]"
          }`}
        >
          {isOperational ? "Operational" : status}
        </span>
      </div>

      <div className="flex flex-1 flex-col p-5">
        <div>
          <h3 className="line-clamp-2 text-lg font-semibold text-[#173b30]">
            {placeName}
          </h3>

          <p className="mt-1 text-sm font-medium text-[#6f7772]">
            {category}
            {distance ? ` · ${distance}` : ""}
          </p>

          <ConfidenceScore item={place} />

          {place.today_hours && (
            <p className="mt-3 text-sm font-medium text-[#6f7772]">
              Today: {place.today_hours}
            </p>
          )}

          <p className="mt-3 flex items-start gap-2 text-sm leading-6 text-[#4f5a55]">
            <MapPin size={16} className="mt-1 shrink-0 text-[#7b837e]" />
            <span className="line-clamp-2">{address}</span>
          </p>

          {place.mood_tags && place.mood_tags.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2">
              {place.mood_tags.slice(0, 3).map((mood, index) => {
                const moodName = mood.mood_name ?? mood.name ?? "Mood";
                const emoji = mood.mood_emoji ?? mood.emoji ?? "✨";

                return (
                  <span
                    key={`${moodName}-${index}`}
                    className="rounded-full bg-[#eef3ef] px-3 py-1 text-xs font-semibold text-[#244739]"
                  >
                    {emoji} {moodName}
                    {typeof mood.count === "number" ? ` · ${mood.count}` : ""}
                  </span>
                );
              })}
            </div>
          )}

        </div>

        <div className="mt-auto pt-5">
          <div className="grid grid-cols-[auto_1fr] gap-3">
            <button
              type="button"
              onClick={() => onGetDirections(place)}
              className="inline-flex h-12 w-12 items-center justify-center rounded-full border border-[#d8d4ca] bg-white text-[#0f3b2f] transition hover:bg-[#eef3ef]"
              aria-label={`Get directions to ${placeName}`}
              title="Get directions"
            >
              <Navigation size={18} />
            </button>

            <button
              type="button"
              onClick={() => onPlanDay(place)}
              className="rounded-full bg-[#0f3b2f] px-5 py-3 text-sm font-semibold text-white transition hover:-translate-y-0.5 hover:bg-[#0a2d24] hover:shadow-md"
            >
Make a day plan
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}
function RecommendedEventCard({
  event,
  rank,
  onPlanDay,
  onGetDirections,
}: {
  event: RecommendationItem;
  rank: number;
  onPlanDay: (item: RecommendationItem) => void;
  onGetDirections: (item: RecommendationItem) => void;
}) {
  const title = event.event_title ?? event.name ?? "Unnamed event";

  const eventLocation =
    event.event_location ??
    event.venue?.venue_name ??
    "Location not available";

  const category = event.category_name ?? "Event";

  const price =
    event.is_free === true
      ? "Free"
      : event.price != null
      ? `$${event.price}`
      : event.price_min != null
      ? `From $${event.price_min}`
      : "Cost unknown";

  const time =
    event.datetime_summary ??
    formatSessionTime(event.sessions?.[0]?.session_start);

  const distance = formatDistance(event.distance_m);

  return (
    <article className="flex h-full flex-col overflow-hidden rounded-2xl border border-[#e4e1d8] bg-white shadow-sm transition hover:-translate-y-1 hover:shadow-lg">
      <div className="relative h-44 shrink-0 bg-gradient-to-br from-[#11372f] via-[#526f56] to-[#eda423]">
        {event.image_url ? (
          <img
            src={event.image_url}
            alt={title}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-5xl">
            🎟️
          </div>
        )}

        <AiBadge label={`#${rank} AI pick`} />

        {time && (
          <span className="absolute bottom-4 left-4 rounded-md bg-[#23392f]/90 px-3 py-1 text-xs font-semibold text-white">
            {time}
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col p-5">
        <div>
          <h3 className="line-clamp-2 text-lg font-semibold text-[#173b30]">
            {title}
          </h3>

          <p className="mt-1 text-sm font-medium text-[#6f7772]">
            {category} · {price}
            {distance ? ` · ${distance}` : ""}
          </p>

          <ConfidenceScore item={event} />

          <p className="mt-3 flex items-start gap-2 text-sm leading-6 text-[#4f5a55]">
            <MapPin size={16} className="mt-1 shrink-0 text-[#7b837e]" />
            <span className="line-clamp-2">{eventLocation}</span>
          </p>

        </div>

        <div className="mt-auto pt-5">
          <div className="grid grid-cols-[auto_1fr] gap-3">
            <button
              type="button"
              onClick={() => onGetDirections(event)}
              className="inline-flex h-12 w-12 items-center justify-center rounded-full border border-[#d8d4ca] bg-white text-[#0f3b2f] transition hover:bg-[#eef3ef]"
              aria-label={`Get directions to ${title}`}
              title="Get directions"
            >
              <Navigation size={18} />
            </button>

            <button
              type="button"
              onClick={() => onPlanDay(event)}
              className="rounded-full bg-[#0f3b2f] px-5 py-3 text-sm font-semibold text-white transition hover:-translate-y-0.5 hover:bg-[#0a2d24] hover:shadow-md"
            >
Make a day plan
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}

function getConfidencePercent(item: RecommendationItem) {
  const raw = item.confidence ?? item.planner_score;

  if (typeof raw !== "number") {
    return null;
  }

  const percent = raw <= 1 ? raw * 100 : raw;

  return Math.max(0, Math.min(100, Math.round(percent)));
}

function ConfidenceScore({ item }: { item: RecommendationItem }) {
  const confidence = getConfidencePercent(item);

  if (confidence === null) {
    return null;
  }

  return (
    <div className="mt-4 rounded-xl bg-[#f7f6f3] p-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#8d918c]">
          AI confidence
        </p>

        <span className="rounded-full bg-[#1f5e4d] px-3 py-1 text-xs font-bold text-white">
          {confidence}%
        </span>
      </div>

      <div className="mt-3 h-2 overflow-hidden rounded-full bg-[#e3e0d8]">
        <div
          className="h-full rounded-full bg-[#ebbc6a]"
          style={{ width: `${confidence}%` }}
        />
      </div>
    </div>
  );
}

function AiBadge({ label }: { label: string }) {
  return (
    <span className="absolute left-4 top-4 inline-flex items-center gap-1 rounded-full bg-[#eda423] px-3 py-1 text-xs font-semibold uppercase tracking-wide text-[#2f2509]">
      <Sparkles size={13} />
      {label}
    </span>
  );
}

function RecommendationReason({ reason }: { reason?: string }) {
  if (!reason) return null;

  return (
    <p className="mt-4 rounded-xl bg-[#f7f6f3] p-3 text-sm leading-6 text-[#59615c]">
      <span className="font-semibold text-[#244739]">
        Recommended because:{" "}
      </span>
      {reason}
    </p>
  );
}

function EmptyState({ message }: { message: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-[#d8d4ca] bg-white p-8 text-sm text-[#737b75]">
      {message}
    </div>
  );
}

function LoadingBox() {
  return (
    <div className="rounded-2xl border border-[#e4e1d8] bg-white p-8 text-[#4b524e] shadow-sm">
      <p className="text-lg font-semibold text-[#203f32]">
        Finding your best matches...
      </p>
      <p className="mt-2 text-sm">
        We are checking places and events against your planner answers.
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

function labelFor(value: string | undefined, fallback: string) {
  if (!value) return fallback;
  return LABELS[value] ?? value;
}

function formatDistance(distance?: number) {
  if (typeof distance !== "number") return null;

  if (distance < 1000) {
    return `${Math.round(distance)} m away`;
  }

  return `${(distance / 1000).toFixed(1)} km away`;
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