import { useEffect, useMemo, useState } from "react";
import type { EventItem, EventLocationOption } from "@/types/api";
import { getEventLocationDisplay } from "@/lib/eventLocationDisplay";
import { formatEventCardPrice } from "@/lib/eventPriceDisplay";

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
          <div className="mt-6 flex justify-end">
            <a
              href={event.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex rounded-full bg-[#136a45] px-5 py-2 text-xs font-semibold text-white transition hover:bg-[#0f5a3b]"
            >
              Go To Event Page
            </a>
          </div>
        )}

        {event.source === "community" && (
          <div className="mt-6 flex justify-end">
            <p className="text-sm font-semibold tracking-[0.14em] text-[#93734f]">
              No RSVP Needed
            </p>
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

export default EventDetailsModal;
