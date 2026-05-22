import { useEffect, useMemo, useState } from "react";
import type { EventItem, EventLocationOption } from "@/types/api";
import { getEventLocationDisplay } from "@/lib/eventLocationDisplay";
import { formatEventCardPrice } from "@/lib/eventPriceDisplay";
import { useNavigate } from "react-router-dom";
import { getSavedPlannerPayload } from "@/lib/aiPlannerStorage";

type EventDetailsModalProps = {
  event: EventItem | null;
  isOpen: boolean;
  onClose: () => void;
  onModifyAsCreator?: (event: EventItem) => void;
  locationOptions?: EventLocationOption[];
};

type SessionWithDate = {
  raw: string;
  parsed: Date;
  endRaw: string | null;
};

const DESCRIPTION_PREVIEW_CHAR_COUNT = 180;



const parseSession = (
  sessionStart: string,
  sessionEnd: string | null,
): SessionWithDate | null => {
  const parsed = new Date(sessionStart.replace(" ", "T"));
  if (Number.isNaN(parsed.getTime())) return null;
  return { raw: sessionStart, parsed, endRaw: sessionEnd };
};

const formatSessionDateTime = (value: string) => {
  const parsed = new Date(value.replace(" ", "T"));
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString("en-AU", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
};

const EventDetailsModal = ({
  event,
  isOpen,
  onClose,
  onModifyAsCreator,
  locationOptions,
}: EventDetailsModalProps) => {
  const [showMoreSessions, setShowMoreSessions] = useState(false);
  const [showFullDescription, setShowFullDescription] = useState(false);
const navigate = useNavigate();
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [isOpen]);

  const sessions = useMemo(() => {
    if (!event) return [];
    const parsedSessions = event.sessions
      .map((session) =>
        parseSession(session.session_start, session.session_end),
      )
      .filter((session): session is SessionWithDate => Boolean(session))
      .sort((a, b) => a.parsed.getTime() - b.parsed.getTime());
    return parsedSessions;
  }, [event]);

  const { nextSession, futureSessions } = useMemo(() => {
    if (sessions.length === 0) {
      return {
        nextSession: null as SessionWithDate | null,
        futureSessions: [] as SessionWithDate[],
      };
    }
    const now = new Date();
    const upcomingIndex = sessions.findIndex(
      (session) => session.parsed >= now,
    );
    const primaryIndex = upcomingIndex >= 0 ? upcomingIndex : 0;
    const primary = sessions[primaryIndex];
    const future = sessions.filter(
      (session, idx) => idx !== primaryIndex && session.parsed >= now,
    );
    return { nextSession: primary, futureSessions: future };
  }, [sessions]);

  const description = event?.description ?? "";
  const shouldTruncateDescription =
    description.length > DESCRIPTION_PREVIEW_CHAR_COUNT;
  const visibleDescription =
    showFullDescription || !shouldTruncateDescription
      ? description
      : `${description.slice(0, DESCRIPTION_PREVIEW_CHAR_COUNT).trimEnd()}...`;

  const locationDisplay = event
    ? getEventLocationDisplay(event, locationOptions)
    : null;

const eventEndDate = event ? getLatestEventEndDate(event) : null;
const isPastEvent = eventEndDate ? eventEndDate.getTime() < Date.now() : false;

function getLatestEventEndDate(event: {
  sessions?: { session_start?: string | null; session_end?: string | null }[] | null;
  session_start?: string | null;
  session_end?: string | null;
  event_start_time?: string | null;
  event_end_time?: string | null;
  datetime_summary?: string | null;
}) {
  const possibleDates: Date[] = [];

  event.sessions?.forEach((session) => {
    const end = parseDateValue(session.session_end);
    const start = parseDateValue(session.session_start);

    if (end) possibleDates.push(end);
    else if (start) possibleDates.push(start);
  });

  const directEnd =
    parseDateValue(event.session_end) ??
    parseDateValue(event.event_end_time);

  if (directEnd) {
    possibleDates.push(directEnd);
  }

  const summaryEnd = parseEndDateFromSummary(event.datetime_summary);

  if (summaryEnd) {
    possibleDates.push(summaryEnd);
  }

  if (possibleDates.length === 0) {
    return null;
  }

  return possibleDates.sort((a, b) => b.getTime() - a.getTime())[0];
}

function parseDateValue(value?: string | null) {
  if (!value) return null;

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return null;
  }

  return date;
}

function parseEndDateFromSummary(summary?: string | null) {
  if (!summary) return null;

  // Example: "SAT 15 FEB 2025 - FRI 18 DEC 2026"
  const parts = summary.split(/\s+-\s+/);

  const endText = parts.length > 1 ? parts[1] : parts[0];

  return parseReadableEventDate(endText);
}

function parseReadableEventDate(value: string) {
  const months: Record<string, number> = {
    jan: 0,
    january: 0,
    feb: 1,
    february: 1,
    mar: 2,
    march: 2,
    apr: 3,
    april: 3,
    may: 4,
    jun: 5,
    june: 5,
    jul: 6,
    july: 6,
    aug: 7,
    august: 7,
    sep: 8,
    sept: 8,
    september: 8,
    oct: 9,
    october: 9,
    nov: 10,
    november: 10,
    dec: 11,
    december: 11,
  };

  const cleaned = value.toLowerCase().replace(/,/g, "").trim();

  const match = cleaned.match(
    /(?:mon|tue|wed|thu|fri|sat|sun)?\s*(\d{1,2})\s+([a-z]+)\s+(\d{4})/i
  );

  if (!match) return null;

  const day = Number(match[1]);
  const month = months[match[2]];
  const year = Number(match[3]);

  if (!day || month === undefined || !year) {
    return null;
  }

  // End of that day, so event is still valid during the whole final date.
  return new Date(year, month, day, 23, 59, 59);
}


const handleBuildPlan = async () => {

if (!event || isPastEvent) return;

const addressToGeocode = [
    locationDisplay?.primary,
    locationDisplay?.secondary,
    event.event_location,
    event.venue?.venue_name,
    event.venue?.venue_address,
  ]
    .filter(Boolean)
    .join(", ");

  console.log("Address sent to geocoder:", addressToGeocode);

 
  const anchor = {
    type: "event" as const,
    id: String(event.event_id),
    source: event.source ?? "community",
    
  };

  const selectedItem = {
    ...event,
    candidate_type: "event" as const,
    candidate_id: `${event.source ?? "community"}:${event.event_id}`,
    event_location: locationDisplay?.primary ?? event.event_location,
    address: locationDisplay?.secondary,
 
    distance_m: 0,
  };

  const savedPayload = getSavedPlannerPayload();

  // Case 1: user already answered AI Planner
  if (savedPayload) {
    navigate("/itinerary", {
      state: {
        anchor,
        plannerAnswers: savedPayload,
        selectedItem,
      },
    });
    return;
  }

  // Case 2: user has not answered AI Planner yet
  navigate("/ai-planner", {
    state: {
      forcePlanner: true,
      openPlanner: true,
      afterPlannerRedirect: "itinerary",
      pendingAnchor: anchor,
      pendingSelectedItem: selectedItem,
    },
  });
};


  if (!isOpen || !event) return null;

  return (
    <div
      className="fixed inset-0 z-[1400] flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-[#f7f7f5] p-5 shadow-xl md:p-6"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-[10px] font-semibold tracking-[0.15em] text-[#6c756f]">
              {event.category_name ?? "EVENT"}
            </p>
            <h2 className="mt-1 text-xl font-bold text-[#1f312d]">
              {event.name}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-[#eceae5] px-3 py-1.5 text-xs font-semibold text-[#42504a]"
          >
            Close
          </button>
        </div>

        {(event.is_cancelled || event.is_sold_out) && (
          <div className="mt-4 flex flex-wrap gap-2">
            {event.is_cancelled && (
              <span className="rounded-full bg-[#f6d8d3] px-3 py-1 text-xs font-semibold text-[#8b3a2f]">
                Cancelled
              </span>
            )}
            {event.is_sold_out && (
              <span className="rounded-full bg-[#f3e4cf] px-3 py-1 text-xs font-semibold text-[#8b5a38]">
                Sold Out
              </span>
            )}
          </div>
        )}

        <section className="mt-5">
          <p className="text-sm font-semibold uppercase tracking-[0.14em] text-[#93734f]">
            Location
          </p>
          <p className="mt-2 text-sm font-semibold text-[#2f3e38]">
            {locationDisplay?.primary ?? "Venue TBC"}
          </p>
          <p className="mt-2 text-sm text-[#5f6963]">
            {locationDisplay?.secondary ?? "Address to be announced"}
          </p>
        </section>

        <section className="mt-5">
          <p className="text-sm font-semibold uppercase tracking-[0.14em] text-[#93734f]">
            Price
          </p>
          <p className="mt-2 text-sm font-semibold text-[#2f3e38]">
            {formatEventCardPrice(event)}
          </p>
        </section>

        {(nextSession || event.datetime_summary) && (
          <section className="mt-5">
            <p className="text-sm font-semibold uppercase tracking-[0.14em] text-[#93734f]">
              Date & Time
            </p>
            {nextSession ? (
              <p className="mt-2 text-sm font-semibold text-[#49524d]">
                {formatSessionDateTime(nextSession.raw)}
                {nextSession.endRaw
                  ? ` - ${formatSessionDateTime(nextSession.endRaw)}`
                  : ""}
              </p>
            ) : (
              <p className="mt-2 text-sm text-[#49524d]">
                {event.datetime_summary}
              </p>
            )}

            {futureSessions.length > 0 && (
              <div className="mt-1">
                <button
                  type="button"
                  onClick={() => setShowMoreSessions((current) => !current)}
                  className="text-xs font-semibold text-[#136a45] underline underline-offset-2"
                >
                  {showMoreSessions
                    ? "Hide extra sessions"
                    : `Show more sessions (${futureSessions.length})`}
                </button>
                {showMoreSessions && (
                  <ul className="mt-2 space-y-1">
                    {futureSessions.map((session, index) => (
                      <li
                        key={`${session.raw}-${session.endRaw ?? "na"}-${index}`}
                        className="text-sm text-[#5f6963]"
                      >
                        {formatSessionDateTime(session.raw)}
                        {session.endRaw
                          ? ` - ${formatSessionDateTime(session.endRaw)}`
                          : ""}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </section>
        )}

        {event.restrictions && (
          <section className="mt-5">
            <p className="text-sm font-semibold uppercase tracking-[0.14em] text-[#93734f]">
              Age / Restrictions
            </p>
            <p className="mt-2 text-sm text-[#49524d]">{event.restrictions}</p>
          </section>
        )}

        {event.description && (
          <section className="mt-5">
            <p className="text-sm font-semibold uppercase tracking-[0.14em] text-[#93734f]">
              Description
            </p>
            <p className="mt-2 text-sm leading-6 text-[#49524d]">
              {visibleDescription}
            </p>
            {shouldTruncateDescription && (
              <button
                type="button"
                onClick={() => setShowFullDescription((current) => !current)}
                className="mt-1 text-xs font-semibold text-[#136a45] underline underline-offset-2"
              >
                {showFullDescription ? "Show less" : "Read more"}
              </button>
            )}
          </section>
        )}

        {event.url && (
          
          <div className="mt-8 flex flex-col gap-3 border-t border-[#e2ded5] pt-5 sm:flex-row sm:items-center sm:justify-between">
 <a
              href={event.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex rounded-full  px-8 py-2 text-xs font-semibold text-[#0f5a3b] border-1 border-[#0f5a3b] transition hover:-translate-y-0.5 "
            >
              Go To Event Page 🔗
            </a>

<button
  type="button"
  onClick={handleBuildPlan}
  disabled={isPastEvent}
  title={isPastEvent ? "This event has already passed" : "Build a plan around this event"}
  className={`rounded-full px-6 py-3 text-sm font-semibold transition ${
    isPastEvent
      ? "cursor-not-allowed bg-[#c8c4bb] text-white/80"
      : "bg-[#0f3b2f] text-white hover:-translate-y-0.5 hover:bg-[#0a2d24] hover:shadow-md"
  }`}
>
  {isPastEvent ? "Event passed" : "Build my plan"}
</button>
</div>
        )}

        {event.source === "community" && (
          <div className="mt-8 flex flex-col gap-3 border-t border-[#e2ded5] pt-5 sm:flex-row sm:items-center sm:justify-between">
  <p className="text-sm font-semibold uppercase tracking-[0.18em] text-[#9b7b58]">
    No RSVP Needed
  </p>

  <button
    type="button"
    onClick={handleBuildPlan}
    className="rounded-full bg-[#0f3b2f] px-6 py-3 text-sm font-semibold text-white transition hover:-translate-y-0.5 hover:bg-[#0a2d24] hover:shadow-md"
  >
    Build my plan
  </button>
</div>
        )}

        {/* {event.source === "community" &&
          !event.is_cancelled &&
          onModifyAsCreator && (
            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={() => onModifyAsCreator(event)}
                className="text-xs font-semibold text-[#136a45] underline underline-offset-2"
              >
                Modify as creator
              </button>
            </div>
          )} */}
      </div>
    </div>
  );
};



function getEventStartDate(event: {
  sessions?: { session_start?: string | null }[] | null;
  session_start?: string | null;
  event_start_time?: string | null;
}) {
  const rawDate =
    event.sessions?.[0]?.session_start ??
    event.session_start ??
    event.event_start_time ??
    null;

  if (!rawDate) return null;

  const date = new Date(rawDate);

  return Number.isNaN(date.getTime()) ? null : date;
}

function hasEventPassed(eventDate: Date) {
  const now = new Date();
  return eventDate.getTime() < now.getTime();
}
export default EventDetailsModal;
