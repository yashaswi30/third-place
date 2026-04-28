import type { EventItem } from "@/types/api";

const formatSessionDate = (value: string | null | undefined) => {
  if (!value) return "Date TBC";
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

type EventCardProps = {
  event: EventItem;
  onSeeDetails: (event: EventItem) => void;
};

const EventCard = ({ event, onSeeDetails }: EventCardProps) => {
  const firstSession = event.sessions[0];
  const categoryLabel = event.category_name
    ? event.category_name.split(",")[0].trim().toUpperCase()
    : "EVENT";

  return (
    <article className="relative flex h-full w-full flex-col overflow-hidden rounded-2xl border border-[#e0ddd5] bg-[#f7f7f5] shadow-sm">
      <span className="absolute top-3 left-3 z-10 rounded-full bg-[#e3efe8] px-2 py-0.5 text-[9px] font-semibold tracking-[0.12em] text-[#2e5b4a]">
        {categoryLabel}
      </span>
      <div className="relative h-32 w-full overflow-hidden bg-[#d9d3c6]">
        {event.image_url ? (
          <img
            src={event.image_url}
            alt={event.name}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-sm font-medium uppercase tracking-[0.16em] text-[#6f756d]">
            Event Image
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col p-3">
        <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#49524d]">
          {event.datetime_summary ?? formatSessionDate(firstSession?.session_start)}
        </p>
        <h3 className="mt-1.5 line-clamp-2 text-lg leading-tight font-semibold text-[#1f312d]">
          {event.name}
        </h3>
        <p className="mt-2 text-xs text-[#4f5954]">
          {event.venue?.venue_name ?? "Venue TBC"}
        </p>
        <p className="mt-0.5 text-xs text-[#69726c]">
          {event.venue?.venue_address ?? "Address to be announced"}
        </p>

        <div className="mt-auto pt-4">
          <button
            type="button"
            onClick={() => onSeeDetails(event)}
            className="mx-auto block rounded-full bg-[#136a45] px-5 py-2 text-xs font-semibold text-white transition hover:bg-[#0f5a3b]"
          >
            See Details
          </button>
        </div>
      </div>
    </article>
  );
};

export default EventCard;
