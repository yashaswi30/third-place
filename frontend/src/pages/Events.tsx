import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import EventCard from "@/components/EventCard";
import EventDetailsModal from "@/components/EventDetailsModal";
import { eventsOptions } from "@/queries/events";
import type { EventItem } from "@/types/api";

const formatFeaturedDateTime = (value: string | null | undefined) => {
  if (!value) return "Date TBC";
  const parsed = new Date(value.replace(" ", "T"));
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString("en-AU", {
    weekday: "long",
    hour: "numeric",
    minute: "2-digit",
  });
};

const Events = () => {
  const {
    data: events = [],
    isPending,
    isError,
    error,
  } = useQuery(eventsOptions());
  const featuredEvents = useMemo(() => events.slice(0, 3), [events]);
  const [featuredIndex, setFeaturedIndex] = useState(0);
  const [selectedEvent, setSelectedEvent] = useState<EventItem | null>(null);
  const normalizedFeaturedIndex =
    featuredEvents.length === 0 ? 0 : featuredIndex % featuredEvents.length;
  const activeFeaturedEvent = featuredEvents[normalizedFeaturedIndex] ?? null;
  const featuredSession = activeFeaturedEvent?.sessions?.[0];
  const featuredTime = activeFeaturedEvent
    ? (activeFeaturedEvent.datetime_summary ??
      formatFeaturedDateTime(featuredSession?.session_start))
    : "Coming Soon";

  useEffect(() => {
    if (featuredEvents.length <= 1) return;

    const timer = setInterval(() => {
      setFeaturedIndex((current) => (current + 1) % featuredEvents.length);
    }, 3000);

    return () => clearInterval(timer);
  }, [featuredEvents.length]);

  return (
    <div className="bg-[#f5f2ea] px-6 pb-20 pt-24 md:px-10 lg:px-14">
      <section className="overflow-hidden rounded-2xl bg-[#156b43] shadow-sm">
        <div
          className="relative flex h-[240px] flex-col items-center justify-center px-8 text-center md:h-[280px] md:px-16"
          style={
            activeFeaturedEvent?.image_url
              ? {
                  backgroundImage: `linear-gradient(rgba(17,93,60,0.92), rgba(17,93,60,0.92)), url(${activeFeaturedEvent.image_url})`,
                  backgroundSize: "cover",
                  backgroundPosition: "center",
                }
              : undefined
          }
        >
          <p className="mt-1 text-sm font-semibold tracking-[0.18em] text-white/90">
            FEATURED EVENT
          </p>
          <h2 className="mx-auto my-2 max-w-2xl text-xl leading-[1.08] font-bold text-white md:text-2xl lg:text-3xl">
            {activeFeaturedEvent?.name ?? "Upcoming Events"}
          </h2>
          <p className="text-xs text-white/90">{featuredTime}</p>
          <button
            type="button"
            onClick={() => {
              if (activeFeaturedEvent) setSelectedEvent(activeFeaturedEvent);
            }}
            className="mt-5 rounded-full bg-white px-6 py-2 text-xs font-semibold text-[#1f312d]"
          >
            See Details
          </button>

          {featuredEvents.length > 0 && (
            <div className="absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center justify-center gap-2">
              {featuredEvents.map((event, idx) => (
                <button
                  key={event.event_id}
                  type="button"
                  aria-label={`featured-event-dot-${idx + 1}`}
                  onClick={() => setFeaturedIndex(idx)}
                  className={`h-1.5 w-1.5 rounded-full transition ${
                    idx === normalizedFeaturedIndex ? "bg-white" : "bg-white/40"
                  }`}
                />
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-4">
        <select className="rounded-xl border border-[#e0ddd5] bg-[#f7f7f5] px-4 py-2 text-xs text-[#33413d] outline-none">
          <option>What</option>
        </select>
        <select className="rounded-xl border border-[#e0ddd5] bg-[#f7f7f5] px-4 py-2 text-xs text-[#33413d] outline-none">
          <option>When</option>
        </select>
        <select className="rounded-xl border border-[#e0ddd5] bg-[#f7f7f5] px-4 py-2 text-xs text-[#33413d] outline-none">
          <option>Price</option>
        </select>
        <input
          type="text"
          placeholder="Keyword"
          className="rounded-xl border border-[#e0ddd5] bg-[#f7f7f5] px-4 py-2 text-xs text-[#33413d] outline-none placeholder:text-[#9ca39f]"
        />
      </section>

      {isPending ? (
        <p className="mt-6 text-sm text-[#65706b]">Loading events...</p>
      ) : isError ? (
        <p className="mt-6 text-sm text-[#8b5a38]">
          Unable to load events: {error.message}
        </p>
      ) : events.length === 0 ? (
        <p className="mt-6 text-sm text-[#65706b]">No events found.</p>
      ) : (
        <section className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
          {events.map((event) => (
            <EventCard
              key={event.event_id}
              event={event}
              onSeeDetails={(clickedEvent) => setSelectedEvent(clickedEvent)}
            />
          ))}
        </section>
      )}

      <button
        type="button"
        className="fixed right-6 bottom-6 inline-flex items-center gap-2 rounded-full bg-[#136a45] px-6 py-3 text-sm font-semibold text-white shadow-[0_8px_22px_rgba(19,106,69,0.35)] transition hover:bg-[#0f5a3b]"
      >
        <span className="text-lg leading-none">+</span>
        Create Event
      </button>

      <EventDetailsModal
        key={selectedEvent?.event_id ?? "event-details-modal"}
        event={selectedEvent}
        isOpen={selectedEvent !== null}
        onClose={() => setSelectedEvent(null)}
      />
    </div>
  );
};

export default Events;
