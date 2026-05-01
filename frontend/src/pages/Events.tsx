import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import communityPlaceholderImage from "@/assets/birrarung-river.jpg";
import EventCard from "@/components/EventCard";
import EventDetailsModal from "@/components/EventDetailsModal";
import { getEventCategoryColor } from "@/components/eventCategoryColors";
import { api } from "@/lib/api";
import {
  communityEventsOptions,
  eventLocationOptions,
  publicEventsOptions,
} from "@/queries/events";
import type {
  CreateCommunityEventRequest,
  EventItem,
  EventLocationOption,
} from "@/types/api";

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

const parseSessionDate = (value: string | null | undefined) => {
  if (!value) return null;
  const parsed = new Date(value.replace(" ", "T"));
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed;
};

const getEventStartDate = (event: EventItem) =>
  parseSessionDate(event.sessions[0]?.session_start);

const sortByUpcoming = (events: EventItem[]) =>
  [...events].sort((a, b) => {
    const aTime = getEventStartDate(a)?.getTime() ?? Number.MAX_SAFE_INTEGER;
    const bTime = getEventStartDate(b)?.getTime() ?? Number.MAX_SAFE_INTEGER;
    return aTime - bTime;
  });

type CreateEventFormState = {
  title: string;
  locationQuery: string;
  selectedLocationId: string;
  category_name: string;
  description: string;
  event_date: string;
  start_time: string;
  end_time: string;
  is_free: boolean;
  price: string;
  all_ages: boolean;
  restriction_text: string;
  image_url: string;
};

type ToastState = {
  kind: "success" | "error";
  message: string;
} | null;

type WhenFilter =
  | "all"
  | "this_week"
  | "this_weekend"
  | "this_month"
  | "specific_dates";
type PriceFilterMode = "all" | "free" | "range";

const initialCreateFormState: CreateEventFormState = {
  title: "",
  locationQuery: "",
  selectedLocationId: "",
  category_name: "",
  description: "",
  event_date: "",
  start_time: "",
  end_time: "",
  is_free: true,
  price: "",
  all_ages: true,
  restriction_text: "",
  image_url: "",
};

const parseCreateErrorMessage = (error: unknown) => {
  if (!(error instanceof Error)) return "Unable to create event.";
  const raw = error.message.trim();
  const jsonStart = raw.indexOf("{");
  if (jsonStart >= 0) {
    const jsonPart = raw.slice(jsonStart);
    try {
      const parsed = JSON.parse(jsonPart) as { message?: string };
      if (parsed.message) return parsed.message;
    } catch {
      // Fall back to message below.
    }
  }
  return raw || "Unable to create event.";
};

const wordCount = (value: string) =>
  value.trim().split(/\s+/).filter(Boolean).length;

// const toMinutes = (value: string) => {
//   if (!value) return null;
//   const [hourPart, minutePart] = value.split(":");
//   const hour = Number(hourPart);
//   const minute = Number(minutePart);
//   if (Number.isNaN(hour) || Number.isNaN(minute)) return null;
//   return hour * 60 + minute;
// };

// const formatDuration = (start: string, end: string) => {
//   const startMinutes = toMinutes(start);
//   const endMinutes = toMinutes(end);
//   if (
//     startMinutes === null ||
//     endMinutes === null ||
//     endMinutes <= startMinutes
//   ) {
//     return null;
//   }
//   const delta = endMinutes - startMinutes;
//   const hours = Math.floor(delta / 60);
//   const minutes = delta % 60;
//   if (hours > 0 && minutes > 0) return `${hours}h ${minutes}m`;
//   if (hours > 0) return `${hours}h`;
//   return `${minutes}m`;
// };

const TIME_OPTIONS = Array.from({ length: 24 * 4 }, (_, index) => {
  const totalMinutes = index * 15;
  const hour = Math.floor(totalMinutes / 60);
  const minute = totalMinutes % 60;
  const value = `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
  const date = new Date(2000, 0, 1, hour, minute);
  const label = date.toLocaleTimeString("en-AU", {
    hour: "numeric",
    minute: "2-digit",
  });
  return { value, label };
});

const EVENTS_SECTION_PAGE_SIZE = 10;

const startOfDay = (date: Date) => {
  const value = new Date(date);
  value.setHours(0, 0, 0, 0);
  return value;
};

const endOfDay = (date: Date) => {
  const value = new Date(date);
  value.setHours(23, 59, 59, 999);
  return value;
};

const getWeekRange = (today: Date) => {
  const start = startOfDay(today);
  const mondayOffset = (start.getDay() + 6) % 7;
  start.setDate(start.getDate() - mondayOffset);
  const end = endOfDay(start);
  end.setDate(start.getDate() + 6);
  return { start, end };
};

const isAllAgesEvent = (event: EventItem) =>
  event.is_all_ages === true ||
  (event.restrictions ?? "").trim().toLowerCase() === "all ages";

const getEventPriceRange = (event: EventItem) => {
  if (event.price !== null && event.price !== undefined) {
    return { min: event.price, max: event.price };
  }
  if (event.price_min !== null && event.price_max !== null) {
    return { min: event.price_min, max: event.price_max };
  }
  if (event.price_min !== null) {
    return { min: event.price_min, max: event.price_min };
  }
  if (event.price_max !== null) {
    return { min: event.price_max, max: event.price_max };
  }
  return { min: null as number | null, max: null as number | null };
};

const Events = () => {
  const queryClient = useQueryClient();
  const {
    data: publicEvents = [],
    isPending: isPublicPending,
    isError: isPublicError,
    error: publicError,
  } = useQuery(publicEventsOptions());
  const {
    data: communityEvents = [],
    isPending: isCommunityPending,
    isError: isCommunityError,
    error: communityError,
  } = useQuery(communityEventsOptions());
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState>(null);
  const [createForm, setCreateForm] = useState<CreateEventFormState>(
    initialCreateFormState,
  );
  const [openFilterMenu, setOpenFilterMenu] = useState<
    "what" | "when" | "price" | null
  >(null);
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [filterAllAgesOnly, setFilterAllAgesOnly] = useState(false);
  const [whenFilter, setWhenFilter] = useState<WhenFilter>("all");
  const [specificDateFrom, setSpecificDateFrom] = useState("");
  const [specificDateTo, setSpecificDateTo] = useState("");
  const [priceMode, setPriceMode] = useState<PriceFilterMode>("all");
  const [priceMinFilter, setPriceMinFilter] = useState("");
  const [priceMaxFilter, setPriceMaxFilter] = useState("");
  const [keywordFilter, setKeywordFilter] = useState("");
  const [communityPage, setCommunityPage] = useState(1);
  const [publicPage, setPublicPage] = useState(1);
  const [featuredIndex, setFeaturedIndex] = useState(0);
  const [selectedEvent, setSelectedEvent] = useState<EventItem | null>(null);
  const filtersRef = useRef<HTMLElement | null>(null);
  const { data: locationOptions = [], isPending: isLocationOptionsPending } =
    useQuery({
      ...eventLocationOptions(),
      enabled: isCreateModalOpen,
    });

  useEffect(() => {
    const timer = window.setTimeout(() => {
      queryClient.prefetchQuery(eventLocationOptions());
    }, 0);
    return () => window.clearTimeout(timer);
  }, [queryClient]);

  const categoryOptions = useMemo(() => {
    const dynamicCategories = Array.from(
      new Set(
        publicEvents
          .map((event) => event.category_name?.trim())
          .filter((value): value is string => Boolean(value)),
      ),
    ).sort((a, b) => a.localeCompare(b));
    return dynamicCategories.includes("Other")
      ? dynamicCategories
      : [...dynamicCategories, "Other"];
  }, [publicEvents]);

  const filterCategoryOptions = useMemo(
    () =>
      Array.from(
        new Set(
          [...publicEvents, ...communityEvents]
            .map((event) => event.category_name?.trim())
            .filter((value): value is string => Boolean(value)),
        ),
      ).sort((a, b) => a.localeCompare(b)),
    [communityEvents, publicEvents],
  );

  const selectedLocationOption = useMemo(
    () =>
      locationOptions.find(
        (option) => option.id === createForm.selectedLocationId,
      ) ?? null,
    [createForm.selectedLocationId, locationOptions],
  );

  const filteredLocationOptions = useMemo(() => {
    const query = createForm.locationQuery.trim().toLowerCase();
    if (!query) return [] as EventLocationOption[];
    return locationOptions
      .filter((option) => option.label.toLowerCase().includes(query))
      .slice(0, 12);
  }, [createForm.locationQuery, locationOptions]);

  const filteredCommunityEvents = useMemo(() => {
    const keyword = keywordFilter.trim().toLowerCase();
    const now = new Date();
    const { start: weekStart, end: weekEnd } = getWeekRange(now);
    const weekendStart = startOfDay(weekStart);
    weekendStart.setDate(weekStart.getDate() + 5);
    const weekendEnd = endOfDay(weekStart);
    weekendEnd.setDate(weekStart.getDate() + 6);
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const monthEnd = endOfDay(
      new Date(now.getFullYear(), now.getMonth() + 1, 0),
    );
    const specificStart = specificDateFrom
      ? startOfDay(new Date(specificDateFrom))
      : null;
    const specificEnd = specificDateTo
      ? endOfDay(new Date(specificDateTo))
      : null;
    const rangeMin = priceMinFilter.trim() ? Number(priceMinFilter) : null;
    const rangeMax = priceMaxFilter.trim() ? Number(priceMaxFilter) : null;

    const matches = (event: EventItem) => {
      const category = event.category_name?.trim() ?? "";
      if (
        selectedCategories.length > 0 &&
        !selectedCategories.includes(category)
      ) {
        return false;
      }
      if (filterAllAgesOnly && !isAllAgesEvent(event)) {
        return false;
      }

      const eventDate = getEventStartDate(event);
      if (whenFilter === "this_week") {
        if (!eventDate || eventDate < weekStart || eventDate > weekEnd)
          return false;
      } else if (whenFilter === "this_weekend") {
        if (!eventDate || eventDate < weekendStart || eventDate > weekendEnd)
          return false;
      } else if (whenFilter === "this_month") {
        if (!eventDate || eventDate < monthStart || eventDate > monthEnd)
          return false;
      } else if (whenFilter === "specific_dates") {
        if (!eventDate) return false;
        if (specificStart && eventDate < specificStart) return false;
        if (specificEnd && eventDate > specificEnd) return false;
      }

      const isFreeEvent = event.is_free === true;
      const eventPrice = getEventPriceRange(event);
      if (priceMode === "free" && !isFreeEvent) {
        return false;
      }
      if (priceMode === "range") {
        if (isFreeEvent || eventPrice.min === null || eventPrice.max === null)
          return false;
        if (
          rangeMin !== null &&
          !Number.isNaN(rangeMin) &&
          eventPrice.max < rangeMin
        )
          return false;
        if (
          rangeMax !== null &&
          !Number.isNaN(rangeMax) &&
          eventPrice.min > rangeMax
        )
          return false;
      }

      if (keyword) {
        const haystack = [
          event.name,
          event.event_location ?? "",
          event.venue?.venue_name ?? "",
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(keyword)) return false;
      }
      return true;
    };

    return communityEvents.filter(matches);
  }, [
    communityEvents,
    filterAllAgesOnly,
    keywordFilter,
    priceMaxFilter,
    priceMinFilter,
    priceMode,
    selectedCategories,
    specificDateFrom,
    specificDateTo,
    whenFilter,
  ]);

  const filteredPublicEvents = useMemo(() => {
    const communityIds = new Set(
      filteredCommunityEvents.map((event) => event.event_id),
    );
    return publicEvents
      .filter((event) => {
        if (communityIds.has(event.event_id)) return false;
        return true;
      })
      .filter((event) => {
        const keyword = keywordFilter.trim().toLowerCase();
        const now = new Date();
        const { start: weekStart, end: weekEnd } = getWeekRange(now);
        const weekendStart = startOfDay(weekStart);
        weekendStart.setDate(weekStart.getDate() + 5);
        const weekendEnd = endOfDay(weekStart);
        weekendEnd.setDate(weekStart.getDate() + 6);
        const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
        const monthEnd = endOfDay(
          new Date(now.getFullYear(), now.getMonth() + 1, 0),
        );
        const specificStart = specificDateFrom
          ? startOfDay(new Date(specificDateFrom))
          : null;
        const specificEnd = specificDateTo
          ? endOfDay(new Date(specificDateTo))
          : null;
        const rangeMin = priceMinFilter.trim() ? Number(priceMinFilter) : null;
        const rangeMax = priceMaxFilter.trim() ? Number(priceMaxFilter) : null;

        const category = event.category_name?.trim() ?? "";
        if (
          selectedCategories.length > 0 &&
          !selectedCategories.includes(category)
        )
          return false;
        if (filterAllAgesOnly && !isAllAgesEvent(event)) return false;

        const eventDate = getEventStartDate(event);
        if (whenFilter === "this_week") {
          if (!eventDate || eventDate < weekStart || eventDate > weekEnd)
            return false;
        } else if (whenFilter === "this_weekend") {
          if (!eventDate || eventDate < weekendStart || eventDate > weekendEnd)
            return false;
        } else if (whenFilter === "this_month") {
          if (!eventDate || eventDate < monthStart || eventDate > monthEnd)
            return false;
        } else if (whenFilter === "specific_dates") {
          if (!eventDate) return false;
          if (specificStart && eventDate < specificStart) return false;
          if (specificEnd && eventDate > specificEnd) return false;
        }

        const isFreeEvent = event.is_free === true;
        const eventPrice = getEventPriceRange(event);
        if (priceMode === "free" && !isFreeEvent) return false;
        if (priceMode === "range") {
          if (isFreeEvent || eventPrice.min === null || eventPrice.max === null)
            return false;
          if (
            rangeMin !== null &&
            !Number.isNaN(rangeMin) &&
            eventPrice.max < rangeMin
          )
            return false;
          if (
            rangeMax !== null &&
            !Number.isNaN(rangeMax) &&
            eventPrice.min > rangeMax
          )
            return false;
        }

        if (keyword) {
          const haystack = [
            event.name,
            event.event_location ?? "",
            event.venue?.venue_name ?? "",
          ]
            .join(" ")
            .toLowerCase();
          if (!haystack.includes(keyword)) return false;
        }
        return true;
      });
  }, [
    filterAllAgesOnly,
    filteredCommunityEvents,
    keywordFilter,
    priceMaxFilter,
    priceMinFilter,
    priceMode,
    publicEvents,
    selectedCategories,
    specificDateFrom,
    specificDateTo,
    whenFilter,
  ]);

  const communityTotalPages = Math.max(
    1,
    Math.ceil(filteredCommunityEvents.length / EVENTS_SECTION_PAGE_SIZE),
  );
  const publicTotalPages = Math.max(
    1,
    Math.ceil(filteredPublicEvents.length / EVENTS_SECTION_PAGE_SIZE),
  );
  const effectiveCommunityPage = Math.min(communityPage, communityTotalPages);
  const effectivePublicPage = Math.min(publicPage, publicTotalPages);

  const pagedCommunityEvents = useMemo(() => {
    const start = (effectiveCommunityPage - 1) * EVENTS_SECTION_PAGE_SIZE;
    return filteredCommunityEvents.slice(start, start + EVENTS_SECTION_PAGE_SIZE);
  }, [effectiveCommunityPage, filteredCommunityEvents]);

  const pagedPublicEvents = useMemo(() => {
    const start = (effectivePublicPage - 1) * EVENTS_SECTION_PAGE_SIZE;
    return filteredPublicEvents.slice(start, start + EVENTS_SECTION_PAGE_SIZE);
  }, [effectivePublicPage, filteredPublicEvents]);

  const featuredEvents = useMemo(() => {
    const communitySorted = sortByUpcoming(filteredCommunityEvents);
    const publicSorted = sortByUpcoming(filteredPublicEvents);
    const picked = [...communitySorted.slice(0, 3)];
    const pickedIds = new Set(picked.map((event) => event.event_id));
    for (const event of publicSorted) {
      if (picked.length >= 3) break;
      if (pickedIds.has(event.event_id)) continue;
      picked.push(event);
    }
    return picked;
  }, [filteredCommunityEvents, filteredPublicEvents]);

  const whatFilterActive = selectedCategories.length > 0 || filterAllAgesOnly;
  const whenFilterActive =
    whenFilter !== "all" ||
    Boolean(specificDateFrom) ||
    Boolean(specificDateTo);
  const priceFilterActive =
    priceMode !== "all" ||
    Boolean(priceMinFilter.trim()) ||
    Boolean(priceMaxFilter.trim());
  const keywordFilterActive = Boolean(keywordFilter.trim());

  const clearAllFilters = () => {
    setSelectedCategories([]);
    setFilterAllAgesOnly(false);
    setWhenFilter("all");
    setSpecificDateFrom("");
    setSpecificDateTo("");
    setPriceMode("all");
    setPriceMinFilter("");
    setPriceMaxFilter("");
    setKeywordFilter("");
    setOpenFilterMenu(null);
  };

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

  const createMutation = useMutation({
    mutationFn: (payload: CreateCommunityEventRequest) =>
      api.createCommunityEvent(payload),
    onSuccess: async () => {
      setIsCreateModalOpen(false);
      setCreateError(null);
      setCreateForm(initialCreateFormState);
      setToast({
        kind: "success",
        message: "Community event created successfully.",
      });
      await queryClient.invalidateQueries({ queryKey: ["community-events"] });
    },
    onError: (error) => {
      const message = parseCreateErrorMessage(error);
      setCreateError(message);
      setToast({
        kind: "error",
        message,
      });
    },
  });

  const validateCreateForm = () => {
    if (!createForm.title.trim()) return "Event title is required.";
    if (!selectedLocationOption)
      return "Please select a location from the list.";
    if (!createForm.category_name.trim()) return "Event category is required.";
    if (!createForm.description.trim()) return "Event description is required.";
    if (wordCount(createForm.description) > 200)
      return "Event description must be 200 words or fewer.";
    if (!createForm.event_date) return "Event date is required.";
    if (!createForm.start_time) return "Start time is required.";
    if (!createForm.end_time) return "End time is required.";
    if (!createForm.is_free) {
      if (!createForm.price.trim()) return "Price is required for paid events.";
      const parsedPrice = Number(createForm.price);
      if (Number.isNaN(parsedPrice) || parsedPrice <= 0)
        return "Price must be a positive number.";
    }
    if (!createForm.all_ages && !createForm.restriction_text.trim()) {
      return "Restriction text is required when event is not all ages.";
    }
    if (createForm.start_time >= createForm.end_time)
      return "End time must be after start time.";
    return null;
  };

  const handleCreateSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setCreateError(null);

    const validationError = validateCreateForm();
    if (validationError) {
      setCreateError(validationError);
      return;
    }
    if (!selectedLocationOption) {
      setCreateError("Please select a location from the list.");
      return;
    }

    const payload: CreateCommunityEventRequest = {
      title: createForm.title.trim(),
      location_name: selectedLocationOption.label,
      location_type: selectedLocationOption.location_type,
      place_id: selectedLocationOption.place_id,
      venue_id: selectedLocationOption.venue_id,
      category_name: createForm.category_name.trim(),
      description: createForm.description.trim(),
      event_date: createForm.event_date,
      start_time: createForm.start_time,
      end_time: createForm.end_time,
      is_free: createForm.is_free,
      price: createForm.is_free ? null : Number(createForm.price),
      all_ages: createForm.all_ages,
      restriction_text: createForm.all_ages
        ? null
        : createForm.restriction_text.trim(),
      image_url: createForm.image_url.trim() || null,
    };

    await createMutation.mutateAsync(payload);
  };

  const isLoading = isPublicPending || isCommunityPending;
  const isError = isPublicError || isCommunityError;
  const errorMessage =
    publicError?.message || communityError?.message || "Unknown error";
  const featuredBackgroundImage = activeFeaturedEvent?.image_url
    ? activeFeaturedEvent.image_url
    : activeFeaturedEvent?.source === "community"
      ? communityPlaceholderImage
      : null;

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!openFilterMenu) return;
    const onDocumentMouseDown = (event: MouseEvent) => {
      if (!filtersRef.current) return;
      if (filtersRef.current.contains(event.target as Node)) return;
      setOpenFilterMenu(null);
    };
    document.addEventListener("mousedown", onDocumentMouseDown);
    return () => document.removeEventListener("mousedown", onDocumentMouseDown);
  }, [openFilterMenu]);

  return (
    <div className="bg-[#f5f2ea] px-6 pb-20 pt-24 md:px-10 lg:px-14">
      {toast && (
        <div className="fixed top-24 right-6 z-[1600] max-w-sm">
          <div
            className={`rounded-xl border px-4 py-3 text-sm shadow-md ${
              toast.kind === "success"
                ? "border-[#9bc7b3] bg-[#ebf7f1] text-[#15563a]"
                : "border-[#e6bdb6] bg-[#fbeeed] text-[#8b3a2f]"
            }`}
          >
            {toast.message}
          </div>
        </div>
      )}

      <section className="overflow-hidden rounded-2xl bg-[#156b43] shadow-sm">
        <div
          className="relative flex h-[240px] flex-col items-center justify-center px-8 text-center md:h-[280px] md:px-16"
          style={
            featuredBackgroundImage
              ? {
                  backgroundImage: `linear-gradient(rgba(17,93,60,0.92), rgba(17,93,60,0.92)), url(${featuredBackgroundImage})`,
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

      <section
        ref={filtersRef}
        className="mt-5 flex flex-wrap items-start gap-3"
      >
        <div className="relative w-full md:w-[180px]">
          <button
            type="button"
            onClick={() =>
              setOpenFilterMenu((current) =>
                current === "what" ? null : "what",
              )
            }
            className={`w-full rounded-xl border px-4 py-2 text-left text-xs font-semibold ${
              whatFilterActive
                ? "border-[#136a45] bg-[#eaf4ef] text-[#136a45]"
                : "border-[#d7d2c7] bg-[#f8f5ee] text-[#33413d]"
            }`}
          >
            What
            {selectedCategories.length > 0
              ? ` (${selectedCategories.length})`
              : ""}
            {filterAllAgesOnly ? " • All Ages" : ""}
          </button>
          {openFilterMenu === "what" && (
            <div className="absolute z-20 mt-2 w-auto min-w-[320px] max-w-[85vw] rounded-2xl border border-[#d6d0c2] bg-[#f8f5ee] p-3 pr-10 shadow-[0_14px_30px_rgba(31,49,45,0.14)]">
              <button
                type="button"
                onClick={() => setOpenFilterMenu(null)}
                className="absolute top-2 right-2 rounded-full px-2 py-0.5 text-sm font-semibold text-[#5f6963] hover:bg-[#ece7dd]"
                aria-label="Close what filter"
              >
                ×
              </button>
              <div className="my-2 mx-2 flex items-center gap-3">
                <span className="text-xs font-semibold text-[#33413d]">
                  All Ages
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={filterAllAgesOnly}
                  onClick={() => setFilterAllAgesOnly((current) => !current)}
                  className={`relative inline-flex h-5 w-9 items-center rounded-full transition ${
                    filterAllAgesOnly ? "bg-[#136a45]" : "bg-[#c8c4ba]"
                  }`}
                >
                  <span
                    className={`h-4 w-4 rounded-full bg-white shadow transition ${
                      filterAllAgesOnly ? "translate-x-4.5" : "translate-x-0.5"
                    }`}
                  />
                </button>
              </div>
              <div className="my-3 flex flex-wrap gap-2">
                {filterCategoryOptions.map((category) => {
                  const selected = selectedCategories.includes(category);
                  const categoryColor = getEventCategoryColor(category);
                  return (
                    <button
                      key={category}
                      type="button"
                      onClick={() =>
                        setSelectedCategories((current) =>
                          current.includes(category)
                            ? current.filter((name) => name !== category)
                            : [...current, category],
                        )
                      }
                      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs whitespace-nowrap transition ${
                        selected
                          ? "border-[#136a45] bg-[#edf7f2] text-[#136a45]"
                          : "border-[#d8d8d1] bg-white text-[#33413d]"
                      }`}
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: categoryColor }}
                      />
                      {category}
                    </button>
                  );
                })}
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCategories([]);
                    setFilterAllAgesOnly(false);
                  }}
                  className="text-xs font-semibold text-[#136a45] underline underline-offset-2"
                >
                  Clear
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="relative w-full md:w-[180px]">
          <button
            type="button"
            onClick={() =>
              setOpenFilterMenu((current) =>
                current === "when" ? null : "when",
              )
            }
            className={`w-full rounded-xl border px-4 py-2 text-left text-xs font-semibold ${
              whenFilterActive
                ? "border-[#136a45] bg-[#eaf4ef] text-[#136a45]"
                : "border-[#d7d2c7] bg-[#f8f5ee] text-[#33413d]"
            }`}
          >
            When
          </button>
          {openFilterMenu === "when" && (
            <div className="absolute z-20 mt-2 w-full min-w-[280px] rounded-2xl border border-[#d6d0c2] bg-[#f8f5ee] p-3 pr-10 shadow-[0_14px_30px_rgba(31,49,45,0.14)]">
              <button
                type="button"
                onClick={() => setOpenFilterMenu(null)}
                className="absolute top-2 right-2 rounded-full px-2 py-0.5 text-sm font-semibold text-[#5f6963] hover:bg-[#ece7dd]"
                aria-label="Close when filter"
              >
                ×
              </button>
              <div className="my-3 flex flex-wrap gap-2">
                {[
                  { id: "this_week", label: "This week" },
                  { id: "this_weekend", label: "This weekend" },
                  { id: "this_month", label: "This month" },
                  { id: "specific_dates", label: "Specific dates" },
                ].map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => setWhenFilter(option.id as WhenFilter)}
                    className={`rounded-full border px-3 py-1 text-xs transition ${
                      whenFilter === option.id
                        ? "border-[#136a45] bg-[#edf7f2] text-[#136a45]"
                        : "border-[#d8d8d1] bg-white text-[#33413d]"
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
              {whenFilter === "specific_dates" && (
                <div className="mb-3 grid grid-cols-1 gap-2">
                  <input
                    type="date"
                    value={specificDateFrom}
                    onChange={(event) =>
                      setSpecificDateFrom(event.target.value)
                    }
                    className="rounded-lg border border-[#e0ddd5] px-3 py-1.5 text-xs text-[#33413d] outline-none"
                  />
                  <input
                    type="date"
                    value={specificDateTo}
                    onChange={(event) => setSpecificDateTo(event.target.value)}
                    className="rounded-lg border border-[#e0ddd5] px-3 py-1.5 text-xs text-[#33413d] outline-none"
                  />
                </div>
              )}
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setWhenFilter("all");
                    setSpecificDateFrom("");
                    setSpecificDateTo("");
                  }}
                  className="text-xs font-semibold text-[#136a45] underline underline-offset-2"
                >
                  Clear
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="relative w-full md:w-[180px]">
          <button
            type="button"
            onClick={() =>
              setOpenFilterMenu((current) =>
                current === "price" ? null : "price",
              )
            }
            className={`w-full rounded-xl border px-4 py-2 text-left text-xs font-semibold ${
              priceFilterActive
                ? "border-[#136a45] bg-[#eaf4ef] text-[#136a45]"
                : "border-[#d7d2c7] bg-[#f8f5ee] text-[#33413d]"
            }`}
          >
            Price
          </button>
          {openFilterMenu === "price" && (
            <div className="absolute z-20 mt-2 w-full min-w-[280px] rounded-2xl border border-[#d6d0c2] bg-[#f8f5ee] p-3 pr-10 shadow-[0_14px_30px_rgba(31,49,45,0.14)]">
              <button
                type="button"
                onClick={() => setOpenFilterMenu(null)}
                className="absolute top-2 right-2 rounded-full px-2 py-0.5 text-sm font-semibold text-[#5f6963] hover:bg-[#ece7dd]"
                aria-label="Close price filter"
              >
                ×
              </button>
              <div className="my-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setPriceMode("free")}
                  className={`rounded-full border px-3 py-1 text-xs transition ${
                    priceMode === "free"
                      ? "border-[#136a45] bg-[#edf7f2] text-[#136a45]"
                      : "border-[#d8d8d1] bg-white text-[#33413d]"
                  }`}
                >
                  Free
                </button>
                <button
                  type="button"
                  onClick={() => setPriceMode("range")}
                  className={`rounded-full border px-3 py-1 text-xs transition ${
                    priceMode === "range"
                      ? "border-[#136a45] bg-[#edf7f2] text-[#136a45]"
                      : "border-[#d8d8d1] bg-white text-[#33413d]"
                  }`}
                >
                  Price range
                </button>
              </div>
              <div className="mb-3 grid grid-cols-2 gap-2">
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="Min"
                  value={priceMinFilter}
                  disabled={priceMode !== "range"}
                  onChange={(event) => {
                    setPriceMode("range");
                    setPriceMinFilter(event.target.value);
                  }}
                  className="rounded-lg border border-[#e0ddd5] px-3 py-1.5 text-xs text-[#33413d] outline-none disabled:bg-[#f2f2ef]"
                />
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="Max"
                  value={priceMaxFilter}
                  disabled={priceMode !== "range"}
                  onChange={(event) => {
                    setPriceMode("range");
                    setPriceMaxFilter(event.target.value);
                  }}
                  className="rounded-lg border border-[#e0ddd5] px-3 py-1.5 text-xs text-[#33413d] outline-none disabled:bg-[#f2f2ef]"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setPriceMode("all");
                    setPriceMinFilter("");
                    setPriceMaxFilter("");
                  }}
                  className="text-xs font-semibold text-[#136a45] underline underline-offset-2"
                >
                  Clear
                </button>
              </div>
            </div>
          )}
        </div>

        <input
          type="text"
          placeholder="Keyword"
          value={keywordFilter}
          onChange={(event) => setKeywordFilter(event.target.value)}
          className={`w-full rounded-xl border px-4 py-2 text-xs outline-none md:w-[280px] lg:w-[320px] placeholder:text-[#9ca39f] ${
            keywordFilterActive
              ? "border-[#136a45] bg-[#eaf4ef] text-[#136a45]"
              : "border-[#d7d2c7] bg-[#f8f5ee] text-[#33413d]"
          }`}
        />
        <button
          type="button"
          onClick={clearAllFilters}
          className="inline-flex w-auto shrink-0 whitespace-nowrap rounded-xl border border-[#d7d2c7] bg-[#f8f5ee] px-4 py-2 text-xs font-semibold text-[#136a45] transition hover:bg-[#eef6f1]"
        >
          Clear all
        </button>
      </section>

      {isLoading ? (
        <p className="mt-6 text-sm text-[#65706b]">Loading events...</p>
      ) : isError ? (
        <p className="mt-6 text-sm text-[#8b5a38]">
          Unable to load events: {errorMessage}
        </p>
      ) : filteredCommunityEvents.length === 0 &&
        filteredPublicEvents.length === 0 ? (
        <p className="mt-6 text-sm text-[#65706b]">No events found.</p>
      ) : (
        <>
          <section className="mt-7">
            <h3 className="text-lg font-semibold text-[#1f312d]">
              Community Events
            </h3>
            {filteredCommunityEvents.length === 0 ? (
              <p className="mt-3 text-sm text-[#65706b]">
                No community events yet.
              </p>
            ) : (
              <>
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
                  {pagedCommunityEvents.map((event) => (
                    <EventCard
                      key={`community-${event.event_id}`}
                      event={event}
                      onSeeDetails={(clickedEvent) =>
                        setSelectedEvent(clickedEvent)
                      }
                    />
                  ))}
                </div>
                {communityTotalPages > 1 && (
                  <div className="mt-4 flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setCommunityPage((current) => Math.max(1, current - 1))
                      }
                      disabled={effectiveCommunityPage === 1}
                      className="rounded-lg border border-[#d7d2c7] bg-[#f8f5ee] px-3 py-1 text-xs font-semibold text-[#33413d] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Prev
                    </button>
                    <span className="text-xs text-[#5f6963]">
                      Page {effectiveCommunityPage} of {communityTotalPages}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setCommunityPage((current) =>
                          Math.min(communityTotalPages, current + 1),
                        )
                      }
                      disabled={effectiveCommunityPage === communityTotalPages}
                      className="rounded-lg border border-[#d7d2c7] bg-[#f8f5ee] px-3 py-1 text-xs font-semibold text-[#33413d] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Next
                    </button>
                  </div>
                )}
              </>
            )}
          </section>

          <section className="mt-8">
            <h3 className="text-lg font-semibold text-[#1f312d]">
              Other Public Events
            </h3>
            {filteredPublicEvents.length === 0 ? (
              <p className="mt-3 text-sm text-[#65706b]">
                No public events available.
              </p>
            ) : (
              <>
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
                  {pagedPublicEvents.map((event) => (
                    <EventCard
                      key={`public-${event.event_id}`}
                      event={event}
                      onSeeDetails={(clickedEvent) =>
                        setSelectedEvent(clickedEvent)
                      }
                    />
                  ))}
                </div>
                {publicTotalPages > 1 && (
                  <div className="mt-4 flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setPublicPage((current) => Math.max(1, current - 1))
                      }
                      disabled={effectivePublicPage === 1}
                      className="rounded-lg border border-[#d7d2c7] bg-[#f8f5ee] px-3 py-1 text-xs font-semibold text-[#33413d] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Prev
                    </button>
                    <span className="text-xs text-[#5f6963]">
                      Page {effectivePublicPage} of {publicTotalPages}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setPublicPage((current) =>
                          Math.min(publicTotalPages, current + 1),
                        )
                      }
                      disabled={effectivePublicPage === publicTotalPages}
                      className="rounded-lg border border-[#d7d2c7] bg-[#f8f5ee] px-3 py-1 text-xs font-semibold text-[#33413d] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Next
                    </button>
                  </div>
                )}
              </>
            )}
          </section>
        </>
      )}

      <button
        type="button"
        onClick={() => {
          setCreateError(null);
          setCreateForm({
            ...initialCreateFormState,
            category_name: categoryOptions[0] ?? "",
          });
          setIsCreateModalOpen(true);
        }}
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

      {isCreateModalOpen && (
        <div
          className="fixed inset-0 z-[1500] flex items-center justify-center bg-black/50 p-4"
          onClick={() => setIsCreateModalOpen(false)}
        >
          <div
            className="w-full max-w-2xl rounded-2xl bg-[#f7f7f5] p-5 shadow-xl md:p-6"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between gap-3">
              <h3 className="text-xl font-semibold text-[#1f312d]">
                Create Community Event
              </h3>
              <button
                type="button"
                onClick={() => setIsCreateModalOpen(false)}
                className="rounded-full bg-[#eceae5] px-3 py-1.5 text-xs font-semibold text-[#42504a]"
              >
                Close
              </button>
            </div>

            <form className="space-y-3" onSubmit={handleCreateSubmit}>
              <input
                type="text"
                placeholder="Event title"
                value={createForm.title}
                onChange={(event) =>
                  setCreateForm((current) => ({
                    ...current,
                    title: event.target.value,
                  }))
                }
                className="w-full rounded-xl border border-[#e0ddd5] bg-white px-4 py-2 text-sm text-[#33413d] outline-none"
              />
              <div className="relative">
                <input
                  type="text"
                  placeholder="Search event location (third places and venues)"
                  value={createForm.locationQuery}
                  onChange={(event) =>
                    setCreateForm((current) => ({
                      ...current,
                      locationQuery: event.target.value,
                      selectedLocationId: "",
                    }))
                  }
                  className="w-full rounded-xl border border-[#e0ddd5] bg-white px-4 py-2 text-sm text-[#33413d] outline-none"
                />
                {isLocationOptionsPending && (
                  <p className="mt-1 text-xs text-[#6f776f]">
                    Loading locations...
                  </p>
                )}
                {!isLocationOptionsPending &&
                  createForm.locationQuery.trim() &&
                  !createForm.selectedLocationId && (
                    <div className="absolute z-30 mt-1 max-h-56 w-full overflow-y-auto rounded-xl border border-[#ddd8cc] bg-white p-1 shadow-lg">
                      {filteredLocationOptions.length === 0 ? (
                        <p className="px-3 py-2 text-xs text-[#6f776f]">
                          No matching locations.
                        </p>
                      ) : (
                        filteredLocationOptions.map((option) => (
                          <button
                            key={option.id}
                            type="button"
                            onClick={() =>
                              setCreateForm((current) => ({
                                ...current,
                                selectedLocationId: option.id,
                                locationQuery: option.label,
                              }))
                            }
                            className="flex w-full items-start justify-between gap-2 rounded-lg px-3 py-2 text-left hover:bg-[#f3f1ea]"
                          >
                            <span>
                              <span className="block text-sm font-medium text-[#33413d]">
                                {option.label}
                              </span>
                              {option.address && (
                                <span className="block text-xs text-[#6f776f]">
                                  {option.address}
                                </span>
                              )}
                            </span>
                          </button>
                        ))
                      )}
                    </div>
                  )}
              </div>
              <select
                value={createForm.category_name}
                onChange={(event) =>
                  setCreateForm((current) => ({
                    ...current,
                    category_name: event.target.value,
                  }))
                }
                className="w-full rounded-xl border border-[#e0ddd5] bg-white px-4 py-2 text-sm text-[#33413d] outline-none"
              >
                <option value="">Select category</option>
                {categoryOptions.map((category) => (
                  <option key={category} value={category}>
                    {category}
                  </option>
                ))}
              </select>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                <input
                  type="date"
                  value={createForm.event_date}
                  onChange={(event) =>
                    setCreateForm((current) => ({
                      ...current,
                      event_date: event.target.value,
                    }))
                  }
                  className="rounded-xl border border-[#e0ddd5] bg-white px-4 py-2 text-sm text-[#33413d] outline-none"
                />
                <select
                  value={createForm.start_time}
                  onChange={(event) =>
                    setCreateForm((current) => ({
                      ...current,
                      start_time: event.target.value,
                    }))
                  }
                  className="rounded-xl border border-[#e0ddd5] bg-white px-4 py-2 text-sm text-[#33413d] outline-none"
                >
                  <option value="">Start time</option>
                  {TIME_OPTIONS.map((timeOption) => (
                    <option key={timeOption.value} value={timeOption.value}>
                      {timeOption.label}
                    </option>
                  ))}
                </select>
                <select
                  value={createForm.end_time}
                  onChange={(event) =>
                    setCreateForm((current) => ({
                      ...current,
                      end_time: event.target.value,
                    }))
                  }
                  className="rounded-xl border border-[#e0ddd5] bg-white px-4 py-2 text-sm text-[#33413d] outline-none"
                >
                  <option value="">End time</option>
                  {TIME_OPTIONS.map((timeOption) => (
                    <option key={timeOption.value} value={timeOption.value}>
                      {timeOption.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <label className="flex items-center gap-2 rounded-xl border border-[#e0ddd5] bg-white px-4 py-2 text-sm text-[#33413d]">
                  <input
                    type="checkbox"
                    checked={createForm.is_free}
                    disabled={Boolean(createForm.price.trim())}
                    onChange={(event) =>
                      setCreateForm((current) => ({
                        ...current,
                        is_free: event.target.checked,
                        price: event.target.checked ? "" : current.price,
                      }))
                    }
                  />
                  Is free
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="Price"
                  value={createForm.price}
                  disabled={createForm.is_free}
                  onChange={(event) =>
                    setCreateForm((current) => {
                      const nextPrice = event.target.value;
                      return {
                        ...current,
                        price: nextPrice,
                        is_free: nextPrice.trim() ? false : current.is_free,
                      };
                    })
                  }
                  className="rounded-xl border border-[#e0ddd5] bg-white px-4 py-2 text-sm text-[#33413d] outline-none disabled:bg-[#f2f2ef]"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <label className="flex items-center gap-2 rounded-xl border border-[#e0ddd5] bg-white px-4 py-2 text-sm text-[#33413d]">
                  <input
                    type="checkbox"
                    checked={createForm.all_ages}
                    disabled={Boolean(createForm.restriction_text.trim())}
                    onChange={(event) =>
                      setCreateForm((current) => ({
                        ...current,
                        all_ages: event.target.checked,
                        restriction_text: event.target.checked
                          ? ""
                          : current.restriction_text,
                      }))
                    }
                  />
                  All ages
                </label>
                <input
                  type="text"
                  placeholder="Age restriction and reasons"
                  value={createForm.restriction_text}
                  disabled={createForm.all_ages}
                  onChange={(event) =>
                    setCreateForm((current) => {
                      const nextRestriction = event.target.value;
                      return {
                        ...current,
                        restriction_text: nextRestriction,
                        all_ages: nextRestriction.trim()
                          ? false
                          : current.all_ages,
                      };
                    })
                  }
                  className="rounded-xl border border-[#e0ddd5] bg-white px-4 py-2 text-sm text-[#33413d] outline-none disabled:bg-[#f2f2ef]"
                />
              </div>

              <div>
                <textarea
                  placeholder="Describe activities, detailed locations, etc."
                  value={createForm.description}
                  onChange={(event) =>
                    setCreateForm((current) => ({
                      ...current,
                      description: event.target.value,
                    }))
                  }
                  rows={4}
                  className="w-full resize-none rounded-xl border border-[#e0ddd5] bg-white px-4 py-2 text-sm text-[#33413d] outline-none"
                />
                <p className="mt-1 text-xs text-[#6f776f]">
                  {wordCount(createForm.description)} / 200 words
                </p>
              </div>

              <div className="rounded-xl border border-dashed border-[#d3cec2] bg-[#f1ede3] px-4 py-3 text-sm text-[#7b7367]">
                Image upload is coming soon!
              </div>

              {createError && (
                <p className="text-sm text-[#8b3a2f]">{createError}</p>
              )}

              <div className="mt-2 flex justify-end">
                <button
                  type="submit"
                  disabled={createMutation.isPending}
                  className="rounded-full bg-[#136a45] px-5 py-2 text-xs font-semibold text-white transition hover:bg-[#0f5a3b] disabled:cursor-not-allowed disabled:opacity-70"
                >
                  {createMutation.isPending ? "Creating..." : "Create Event"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default Events;
