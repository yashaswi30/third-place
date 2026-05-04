import type { EventItem, EventLocationOption } from "@/types/api";

/** Match create-event form: place_id vs bookable / venue id. */
export function findEventLocationOption(
  event: EventItem,
  options: EventLocationOption[],
): EventLocationOption | undefined {
  if (!options.length) return undefined;

  const placeId = event.place_id?.trim();
  if (placeId) {
    const byPlace = options.find(
      (o) => o.location_type === "place" && o.place_id === placeId,
    );
    if (byPlace) return byPlace;
  }

  const venueId = event.venue?.venue_id;
  if (venueId != null && Number(venueId) > 0) {
    const byVenue = options.find(
      (o) =>
        o.location_type === "venue" &&
        o.venue_id != null &&
        o.venue_id === venueId,
    );
    if (byVenue) return byVenue;
  }

  return undefined;
}

/**
 * Prefer API venue fields (public events), then `/api/event-location-options`
 * match by place_id / venue_id (community), then `event_location`.
 */
export function getEventLocationDisplay(
  event: EventItem,
  locationOptions?: EventLocationOption[],
): { primary: string; secondary: string | null } {
  const opt =
    locationOptions && locationOptions.length > 0
      ? findEventLocationOption(event, locationOptions)
      : undefined;

  const primary =
    event.venue?.venue_name?.trim() ||
    opt?.label?.trim() ||
    event.event_location?.trim() ||
    "Venue TBC";

  const secondaryRaw =
    event.venue?.venue_address?.trim() || opt?.address?.trim() || "";

  return {
    primary,
    secondary: secondaryRaw || null,
  };
}
