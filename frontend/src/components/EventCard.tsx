import type { EventItem, EventLocationOption } from "@/types/api";
import communityPlaceholderImage from "@/assets/birrarung-river.jpg";
import { getEventCategoryColor } from "@/components/eventCategoryColors";
import { getEventLocationDisplay } from "@/lib/eventLocationDisplay";
import { formatEventCardPrice } from "@/lib/eventPriceDisplay";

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
  locationOptions?: EventLocationOption[];
  onSeeDetails: (event: EventItem) => void;
};

const EventCard = ({ event, locationOptions, onSeeDetails }: EventCardProps) => {
  const firstSession = event.sessions[0];
  const categoryLabel = event.category_name
    ? event.category_name.trim()
    : "EVENT";
  const categoryLabelColor = getEventCategoryColor(event.category_name);
  const cardImage =
    event.image_url ||
    (event.source === "community" ? communityPlaceholderImage : null);

  const { primary: locationName, secondary: locationAddress } =
    getEventLocationDisplay(event, locationOptions);

  return (
    <article className="relative flex h-full w-full flex-col overflow-hidden rounded-2xl border border-[#e0ddd5] bg-[#f7f7f5] shadow-sm">
      <span
        className="absolute top-3 left-3 z-10 rounded-full px-3 py-1 text-[11px] font-semibold tracking-[0.08em] text-white ring-2 ring-white/90 shadow-[0_6px_14px_rgba(17,30,25,0.35)]"
        style={{
          backgroundColor: categoryLabelColor,
          textShadow: "0 1px 2px rgba(0,0,0,0.35)",
        }}
      >
        {categoryLabel}
      </span>
      {event.is_cancelled && (
        <span className="absolute top-3 right-3 z-10 rounded-full bg-[#f6d8d3] px-2.5 py-1 text-[10px] font-semibold tracking-[0.08em] text-[#8b3a2f] ring-2 ring-white/80">
          Cancelled
        </span>
      )}
      <div className="relative h-32 w-full overflow-hidden bg-[#d9d3c6]">
        {cardImage ? (
          <img
            src={cardImage}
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
          {event.datetime_summary ??
            formatSessionDate(firstSession?.session_start)}
        </p>
        <h3 className="mt-1.5 line-clamp-2 text-lg leading-tight font-semibold text-[#1f312d]">
          {event.name}
        </h3>
        <p className="mt-2 text-xs text-[#4f5954]">{locationName}</p>
        <p className="mt-0.5 text-xs text-[#69726c]">
          {locationAddress ?? "Address to be announced"}
        </p>
        <p className="mt-2 text-xs font-semibold text-[#33413d]">
          {formatEventCardPrice(event)}
        </p>

        <div className="mt-auto flex justify-end pt-4">
          <button
            type="button"
            onClick={() => onSeeDetails(event)}
            className="rounded-full bg-white px-5 py-2 text-xs font-semibold text-[#136a45] shadow-[0_6px_16px_rgba(19,106,69,0.24)] transition hover:bg-[#f2f8f5]"
          >
            More Details
          </button>
        </div>
      </div>
    </article>
  );
};

export default EventCard;
