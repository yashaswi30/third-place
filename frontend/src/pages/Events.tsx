import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent, ChangeEvent, ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import communityPlaceholderImage from "@/assets/birrarung-river.jpg";
import EventCard from "@/components/EventCard";
import EventDetailsModal from "@/components/EventDetailsModal";
import { getEventCategoryColor } from "@/components/eventCategoryColors";
import { ApiError } from "@/lib/api-client";
import { api } from "@/lib/api";
import { parseCommunityEventApiError } from "@/lib/communityEventApiErrors";
import { uploadEventImageToCloudinary } from "@/lib/cloudinaryUpload";
import { getEventPriceRange } from "@/lib/eventPriceDisplay";
import {
  getMelbourneDateInputValue,
  getMelbourneTimeInputValue,
} from "@/lib/melbourneDateTime";
import {
  communityEventsOptions,
  eventLocationOptions,
  publicEventsOptions,
} from "@/queries/events";
import type {
  CreateCommunityEventRequest,
  EventItem,
  EventLocationOption,
  UpdateCommunityEventRequest,
} from "@/types/api";

const formatFeaturedDateLabel = (value: string | null | undefined) => {
  if (!value) return "Date TBC";
  const parsed = new Date(value.replace(" ", "T"));
  if (Number.isNaN(parsed.getTime())) return "Date TBC";
  return parsed.toLocaleDateString("en-AU", {
    weekday: "long",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
};

const formatFeaturedTimeLabel = (
  startValue: string | null | undefined,
  endValue: string | null | undefined,
) => {
  if (!startValue) return "Time TBC";
  const start = new Date(startValue.replace(" ", "T"));
  if (Number.isNaN(start.getTime())) return "Time TBC";
  const startLabel = start.toLocaleTimeString("en-AU", {
    hour: "numeric",
    minute: "2-digit",
  });
  if (!endValue) return startLabel;
  const end = new Date(endValue.replace(" ", "T"));
  if (Number.isNaN(end.getTime())) return startLabel;
  const endLabel = end.toLocaleTimeString("en-AU", {
    hour: "numeric",
    minute: "2-digit",
  });
  return `${startLabel} - ${endLabel}`;
};

const parseSessionDate = (value: string | null | undefined) => {
  if (!value) return null;
  const parsed = new Date(value.replace(" ", "T"));
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed;
};

const getEventStartDate = (event: EventItem) =>
  parseSessionDate(event.sessions[0]?.session_start);

/** True when every session has ended (end time strictly before `now`). */
const communityEventHasFullyEnded = (event: EventItem, now: Date) => {
  if (!event.sessions?.length) return true;
  const nowMs = now.getTime();
  return !event.sessions.some((session) => {
    const end =
      parseSessionDate(session.session_end) ??
      parseSessionDate(session.session_start);
    return end !== null && end.getTime() > nowMs;
  });
};

const getDatePartFromSession = (value: string | null | undefined) => {
  if (!value) return "";
  const [datePart] = value.split(" ");
  return datePart ?? "";
};

const getTimePartFromSession = (value: string | null | undefined) => {
  if (!value) return "";
  const timePart = value.split(" ")[1] ?? "";
  return timePart.slice(0, 5);
};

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
  price: string;
  /** UI select value: `"all"` or `"1"` … `"21"`. */
  ageRestriction: string;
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

type CreateFormFieldKey =
  | "title"
  | "location"
  | "category"
  | "description"
  | "event_date"
  | "start_time"
  | "end_time"
  | "times"
  | "price"
  | "ageRestriction"
  | "image";

const EVENT_TITLE_CHAR_LIMIT = 180;
const EVENT_DESCRIPTION_CHAR_LIMIT = 2000;
const MAX_EVENT_IMAGE_BYTES = 10 * 1024 * 1024;
/** Paid community events cannot exceed this amount (AUD). */
const MAX_COMMUNITY_EVENT_PRICE = 1_000;

const initialCreateFormState: CreateEventFormState = {
  title: "",
  locationQuery: "",
  selectedLocationId: "",
  category_name: "",
  description: "",
  event_date: "",
  start_time: "",
  end_time: "",
  price: "0",
  ageRestriction: "all",
  image_url: "",
};

const AGE_RESTRICTION_SELECT_ALL = "all";

const AGE_RESTRICTION_SELECT_OPTIONS: ReadonlyArray<{
  value: string;
  label: string;
}> = [
  { value: AGE_RESTRICTION_SELECT_ALL, label: "All ages" },
  ...Array.from({ length: 21 }, (_, index) => {
    const age = index + 1;
    return { value: String(age), label: `${age}+` };
  }),
];

const isValidAgeRestrictionSelect = (value: string) =>
  AGE_RESTRICTION_SELECT_OPTIONS.some((option) => option.value === value);

const ageRestrictionSelectToPayload = (
  value: string,
): Pick<CreateCommunityEventRequest, "all_ages" | "restriction_text"> => {
  if (value === AGE_RESTRICTION_SELECT_ALL) {
    return { all_ages: true, restriction_text: null };
  }
  return { all_ages: false, restriction_text: `${value}+` };
};

const CREATOR_CODE_INVALID_MESSAGE = "The code is incorrect.";

const applyCreateFormApiError = (
  error: unknown,
  setters: {
    setCreateError: (message: string | null) => void;
    setCreateFieldErrors: (
      errors: Partial<Record<CreateFormFieldKey, string>>,
    ) => void;
    setToast: (toast: ToastState) => void;
  },
) => {
  const { message, fieldErrors } = parseCommunityEventApiError(error);
  const mapped: Partial<Record<CreateFormFieldKey, string>> = {};
  for (const [key, msg] of Object.entries(fieldErrors)) {
    mapped[key as CreateFormFieldKey] = msg;
  }
  setters.setCreateFieldErrors(mapped);
  setters.setCreateError(message);
  setters.setToast({ kind: "error", message });
};

const parseCreatorCodeErrorMessage = (error: unknown) => {
  if (error instanceof ApiError) {
    if (error.status === 403) return CREATOR_CODE_INVALID_MESSAGE;
    if (error.status === 409) {
      return "This event has been cancelled and can no longer be modified.";
    }
    if (error.status === 404) return CREATOR_CODE_INVALID_MESSAGE;
    if (error.status === 400) return CREATOR_CODE_INVALID_MESSAGE;
    if (error.status >= 500) {
      return "Something went wrong. Please try again.";
    }
    return CREATOR_CODE_INVALID_MESSAGE;
  }
  if (error instanceof Error) {
    const text = error.message;
    if (text.includes("body stream already read")) {
      return CREATOR_CODE_INVALID_MESSAGE;
    }
  }
  return CREATOR_CODE_INVALID_MESSAGE;
};

const charLimitBlurMessage = (maxChars: number) =>
  `Must be within ${maxChars} characters`;

/** Keeps only digits and at most one decimal point with up to 2 fractional digits. */
const sanitizePriceInput = (raw: string): string => {
  if (raw === "") return "";

  let value = raw.replace(/[^\d.]/g, "");
  if (value.startsWith(".")) {
    value = `0${value}`;
  }

  const dotIndex = value.indexOf(".");
  if (dotIndex === -1) {
    return value;
  }

  const intPart = value.slice(0, dotIndex);
  const decimalPart = value.slice(dotIndex + 1).replace(/\./g, "").slice(0, 2);
  return `${intPart}.${decimalPart}`;
};

const getPriceFieldError = (priceInput: string): string | null => {
  const trimmed = priceInput.trim();
  if (!trimmed) return "Price is required.";

  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) {
    return "Price can have at most 2 decimal places.";
  }

  const parsedPrice = Number(trimmed);
  if (Number.isNaN(parsedPrice) || !Number.isFinite(parsedPrice)) {
    return "Please enter a valid price (use 0 for a free event).";
  }
  if (parsedPrice < 0) return "Price cannot be negative.";
  if (parsedPrice > MAX_COMMUNITY_EVENT_PRICE) {
    return `Price cannot exceed $${MAX_COMMUNITY_EVENT_PRICE.toLocaleString("en-AU")}.`;
  }
  return null;
};

const getCreateFormPricePayload = (priceInput: string) => {
  const t = priceInput.trim();
  if (!t) return { is_free: true, price: null as number | null };
  const n = Number(t);
  if (n <= 0) return { is_free: true, price: null as number | null };
  return { is_free: false, price: n };
};

type EventDateTimeFields = Pick<
  CreateEventFormState,
  "event_date" | "start_time" | "end_time"
>;

const END_TIME_ORDER_ERROR = "End time must be after start time.";
const START_TIME_PAST_ERROR = "Start time cannot be in the past.";

const getStartTimeFieldError = (fields: EventDateTimeFields): string | null => {
  if (!fields.start_time.trim()) return null;

  const eventDate = fields.event_date.trim();
  if (!eventDate) return null;

  const today = getMelbourneDateInputValue();
  if (eventDate > today) return null;

  const nowTime = getMelbourneTimeInputValue();
  if (eventDate < today || fields.start_time < nowTime) {
    return START_TIME_PAST_ERROR;
  }
  return null;
};

const getTimesOrderError = (fields: EventDateTimeFields): string | null => {
  if (
    fields.start_time &&
    fields.end_time &&
    fields.start_time >= fields.end_time
  ) {
    return END_TIME_ORDER_ERROR;
  }
  return null;
};

const getEventDateFieldError = (eventDate: string): string | null => {
  const trimmed = eventDate.trim();
  if (!trimmed) return "Event date is required.";
  if (trimmed < getMelbourneDateInputValue()) {
    return "Event date cannot be in the past.";
  }
  return null;
};

const RequiredFieldLabel = ({
  children,
  required = true,
}: {
  children: ReactNode;
  required?: boolean;
}) => (
  <div className="mb-1 text-sm font-medium text-[#33413d]">
    {children}
    {required ? <span className="text-[#8b3a2f]"> *</span> : null}
  </div>
);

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

/** Hero carousel: not cancelled, first session today or later (raw API lists; ignores UI filters). */
const isFeaturedHeroEligible = (event: EventItem, now: Date) => {
  if (event.is_cancelled === true) return false;
  const start = getEventStartDate(event);
  if (!start) return false;
  return start.getTime() >= startOfDay(now).getTime();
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

const ageRestrictionSelectFromEvent = (event: EventItem): string => {
  if (isAllAgesEvent(event)) return AGE_RESTRICTION_SELECT_ALL;

  const restrictions = (event.restrictions ?? "").trim();
  const direct = restrictions.match(/^(\d{1,2})\+?$/);
  if (direct) {
    const age = Number.parseInt(direct[1], 10);
    if (age >= 1 && age <= 21) return String(age);
  }

  const embedded = restrictions.match(/\b(\d{1,2})\b/);
  if (embedded) {
    const age = Number.parseInt(embedded[1], 10);
    if (age >= 1 && age <= 21) return String(age);
  }

  return AGE_RESTRICTION_SELECT_ALL;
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

  const activeCommunityEvents = useMemo(() => {
    const now = new Date();
    return communityEvents.filter((e) => !communityEventHasFullyEnded(e, now));
  }, [communityEvents]);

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
  const [showCancelledEvents, setShowCancelledEvents] = useState(false);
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
  const [editContext, setEditContext] = useState<{
    eventId: number;
    creatorCode: string;
  } | null>(null);
  const [creatorCodeModalEvent, setCreatorCodeModalEvent] =
    useState<EventItem | null>(null);
  const [creatorCodeModalInput, setCreatorCodeModalInput] = useState("");
  const [creatorCodeModalError, setCreatorCodeModalError] = useState<
    string | null
  >(null);
  const [creatorCodeVerifying, setCreatorCodeVerifying] = useState(false);
  const [titleCharLimitBlurError, setTitleCharLimitBlurError] = useState(false);
  const [descriptionCharLimitBlurError, setDescriptionCharLimitBlurError] =
    useState(false);
  const [eventImageFile, setEventImageFile] = useState<File | null>(null);
  const [imageFileError, setImageFileError] = useState<string | null>(null);
  const [isImageUploading, setIsImageUploading] = useState(false);
  const [createFieldErrors, setCreateFieldErrors] = useState<
    Partial<Record<CreateFormFieldKey, string>>
  >({});
  const eventImageInputRef = useRef<HTMLInputElement>(null);
  const filtersRef = useRef<HTMLElement | null>(null);
  const { data: locationOptions = [], isPending: isLocationOptionsPending } =
    useQuery({
      ...eventLocationOptions(),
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
          [...publicEvents, ...activeCommunityEvents]
            .map((event) => event.category_name?.trim())
            .filter((value): value is string => Boolean(value)),
        ),
      ).sort((a, b) => a.localeCompare(b)),
    [activeCommunityEvents, publicEvents],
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
      if (!showCancelledEvents && event.is_cancelled) {
        return false;
      }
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

    return activeCommunityEvents.filter(matches);
  }, [
    activeCommunityEvents,
    filterAllAgesOnly,
    keywordFilter,
    priceMaxFilter,
    priceMinFilter,
    priceMode,
    selectedCategories,
    specificDateFrom,
    specificDateTo,
    showCancelledEvents,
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
        if (!showCancelledEvents && event.is_cancelled) return false;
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
    showCancelledEvents,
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
    return filteredCommunityEvents.slice(
      start,
      start + EVENTS_SECTION_PAGE_SIZE,
    );
  }, [effectiveCommunityPage, filteredCommunityEvents]);

  const pagedPublicEvents = useMemo(() => {
    const start = (effectivePublicPage - 1) * EVENTS_SECTION_PAGE_SIZE;
    return filteredPublicEvents.slice(start, start + EVENTS_SECTION_PAGE_SIZE);
  }, [effectivePublicPage, filteredPublicEvents]);

  const featuredEvents = useMemo(() => {
    const now = new Date();
    const fromCommunity = activeCommunityEvents.filter((e) =>
      isFeaturedHeroEligible(e, now),
    );
    const communityIds = new Set(
      activeCommunityEvents.map((event) => event.event_id),
    );
    const fromPublic = publicEvents.filter(
      (e) => isFeaturedHeroEligible(e, now) && !communityIds.has(e.event_id),
    );
    const communitySorted = sortByUpcoming(fromCommunity);
    const publicSorted = sortByUpcoming(fromPublic);
    const picked = [...communitySorted.slice(0, 3)];
    const pickedIds = new Set(picked.map((event) => event.event_id));
    for (const event of publicSorted) {
      if (picked.length >= 3) break;
      if (pickedIds.has(event.event_id)) continue;
      picked.push(event);
    }
    return picked;
  }, [activeCommunityEvents, publicEvents]);

  const whatFilterActive =
    selectedCategories.length > 0 || filterAllAgesOnly || showCancelledEvents;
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
    setShowCancelledEvents(false);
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
  const featuredDateLabel = activeFeaturedEvent
    ? formatFeaturedDateLabel(featuredSession?.session_start)
    : "Date TBC";
  const featuredTimeLabel = activeFeaturedEvent
    ? formatFeaturedTimeLabel(
        featuredSession?.session_start,
        featuredSession?.session_end,
      )
    : "Time TBC";
  const featuredLocationLabel =
    activeFeaturedEvent?.venue?.venue_name ??
    activeFeaturedEvent?.event_location ??
    "Location TBC";
  const featuredDescription = activeFeaturedEvent?.description?.trim()
    ? activeFeaturedEvent.description
    : "Community events near you. Join in and connect with people around your neighborhood.";

  useEffect(() => {
    if (featuredEvents.length <= 1) return;

    const timer = setInterval(() => {
      setFeaturedIndex((current) => (current + 1) % featuredEvents.length);
    }, 5000);

    return () => clearInterval(timer);
  }, [featuredEvents.length]);

  const clearCreateFieldError = (key: CreateFormFieldKey) => {
    setCreateFieldErrors((prev) => {
      if (prev[key] === undefined) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const closeCreateModal = () => {
    setIsCreateModalOpen(false);
    setCreateError(null);
    setCreateFieldErrors({});
    setCreateForm(initialCreateFormState);
    setEditContext(null);
    setTitleCharLimitBlurError(false);
    setDescriptionCharLimitBlurError(false);
    setEventImageFile(null);
    setImageFileError(null);
    setIsImageUploading(false);
    if (eventImageInputRef.current) {
      eventImageInputRef.current.value = "";
    }
  };

  const createMutation = useMutation({
    mutationFn: (payload: CreateCommunityEventRequest) =>
      api.createCommunityEvent(payload),
    onSuccess: async () => {
      setIsCreateModalOpen(false);
      setCreateError(null);
      setCreateForm(initialCreateFormState);
      setEditContext(null);
      setTitleCharLimitBlurError(false);
      setDescriptionCharLimitBlurError(false);
      setEventImageFile(null);
      setImageFileError(null);
      setIsImageUploading(false);
      if (eventImageInputRef.current) {
        eventImageInputRef.current.value = "";
      }
      setCreateFieldErrors({});
      setToast({
        kind: "success",
        message: "Community event created successfully.",
      });
      await queryClient.invalidateQueries({ queryKey: ["community-events"] });
    },
    onError: (error) => {
      applyCreateFormApiError(error, {
        setCreateError,
        setCreateFieldErrors,
        setToast,
      });
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({
      eventId,
      payload,
    }: {
      eventId: number;
      payload: UpdateCommunityEventRequest;
    }) => api.updateCommunityEvent(eventId, payload),
    onSuccess: async () => {
      closeCreateModal();
      setToast({
        kind: "success",
        message: "Community event updated successfully.",
      });
      await queryClient.invalidateQueries({ queryKey: ["community-events"] });
    },
    onError: (error) => {
      applyCreateFormApiError(error, {
        setCreateError,
        setCreateFieldErrors,
        setToast,
      });
    },
  });

  const cancelMutation = useMutation({
    mutationFn: ({
      eventId,
      creatorCode,
    }: {
      eventId: number;
      creatorCode: string;
    }) => api.cancelCommunityEvent(eventId, { creator_code: creatorCode }),
    onSuccess: async () => {
      closeCreateModal();
      setToast({
        kind: "success",
        message: "Community event cancelled.",
      });
      await queryClient.invalidateQueries({ queryKey: ["community-events"] });
    },
    onError: (error) => {
      applyCreateFormApiError(error, {
        setCreateError,
        setCreateFieldErrors,
        setToast,
      });
    },
  });

  const computeCreateFormFieldErrors = (): Partial<
    Record<CreateFormFieldKey, string>
  > => {
    const errors: Partial<Record<CreateFormFieldKey, string>> = {};
    if (!createForm.title.trim()) {
      errors.title = "Event title is required.";
    } else if (createForm.title.length > EVENT_TITLE_CHAR_LIMIT) {
      errors.title = `Event title must be ${EVENT_TITLE_CHAR_LIMIT} characters or fewer.`;
    }
    if (!selectedLocationOption) {
      errors.location = "Please select a location from the list.";
    }
    if (!createForm.category_name.trim()) {
      errors.category = "Event category is required.";
    }
    if (!createForm.description.trim()) {
      errors.description = "Event description is required.";
    } else if (createForm.description.length > EVENT_DESCRIPTION_CHAR_LIMIT) {
      errors.description = `Event description must be ${EVENT_DESCRIPTION_CHAR_LIMIT} characters or fewer.`;
    }
    const eventDateError = getEventDateFieldError(createForm.event_date);
    if (eventDateError) {
      errors.event_date = eventDateError;
    }
    if (!createForm.start_time) {
      errors.start_time = "Start time is required.";
    } else {
      const startTimePastError = getStartTimeFieldError(createForm);
      if (startTimePastError) {
        errors.start_time = startTimePastError;
      }
    }
    if (!createForm.end_time) {
      errors.end_time = "End time is required.";
    }
    const priceError = getPriceFieldError(createForm.price);
    if (priceError) {
      errors.price = priceError;
    }
    if (!isValidAgeRestrictionSelect(createForm.ageRestriction)) {
      errors.ageRestriction = "Please select an age restriction.";
    }
    const timesOrderError = getTimesOrderError(createForm);
    if (timesOrderError) {
      errors.times = timesOrderError;
    }
    const hasSavedImage = Boolean(createForm.image_url.trim());
    if (!editContext) {
      if (!eventImageFile) {
        errors.image = "Event image is required.";
      }
    } else if (!eventImageFile && !hasSavedImage) {
      errors.image = "Upload an event image.";
    }
    return errors;
  };

  const createFieldRing = (field: CreateFormFieldKey) => {
    const hasError =
      Boolean(createFieldErrors[field]) ||
      (createFieldErrors.times !== undefined &&
        (field === "start_time" || field === "end_time"));
    return hasError
      ? "border-[#8b3a2f] ring-2 ring-[#c65d52]/25"
      : "border-[#e0ddd5]";
  };

  const applyTimesOrderBlurValidation = (fields: EventDateTimeFields) => {
    const timesOrderError = getTimesOrderError(fields);
    setCreateFieldErrors((prev) => {
      if (!timesOrderError) {
        if (prev.times === undefined) return prev;
        const next = { ...prev };
        delete next.times;
        return next;
      }
      return { ...prev, times: timesOrderError };
    });
  };

  const applyStartTimePastBlurValidation = (fields: EventDateTimeFields) => {
    const startTimePastError = getStartTimeFieldError(fields);
    setCreateFieldErrors((prev) => {
      if (!startTimePastError) {
        if (prev.start_time === undefined) return prev;
        const next = { ...prev };
        delete next.start_time;
        return next;
      }
      return { ...prev, start_time: startTimePastError };
    });
  };

  const handleEventImageChange = (
    changeEvent: ChangeEvent<HTMLInputElement>,
  ) => {
    setImageFileError(null);
    const file = changeEvent.target.files?.[0];
    if (!file) {
      setEventImageFile(null);
      clearCreateFieldError("image");
      return;
    }
    if (!file.type.startsWith("image/")) {
      setEventImageFile(null);
      changeEvent.target.value = "";
      setImageFileError("Please choose an image file.");
      return;
    }
    if (file.size > MAX_EVENT_IMAGE_BYTES) {
      setEventImageFile(null);
      changeEvent.target.value = "";
      setImageFileError("Image must be 10 MB or smaller.");
      return;
    }
    setEventImageFile(file);
    clearCreateFieldError("image");
  };

  const handleCreateSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setCreateError(null);

    const fieldErrors = computeCreateFormFieldErrors();
    if (Object.keys(fieldErrors).length > 0) {
      setCreateFieldErrors(fieldErrors);
      return;
    }
    setCreateFieldErrors({});

    const locationOption = selectedLocationOption;
    if (!locationOption) {
      return;
    }

    const { is_free, price: priceValue } = getCreateFormPricePayload(
      createForm.price,
    );

    let imageUrlForPayload: string | null = createForm.image_url.trim() || null;

    if (eventImageFile) {
      setIsImageUploading(true);
      try {
        const signature = await api.cloudinaryUploadSignature();
        imageUrlForPayload = await uploadEventImageToCloudinary(
          eventImageFile,
          signature,
        );
      } catch (uploadError: unknown) {
        const message =
          uploadError instanceof Error
            ? uploadError.message
            : "Image upload failed.";
        setCreateError(message);
        return;
      } finally {
        setIsImageUploading(false);
      }
    }

    const basePayload: CreateCommunityEventRequest = {
      title: createForm.title.trim(),
      location_name: locationOption.label,
      location_type: locationOption.location_type,
      place_id: locationOption.place_id,
      venue_id: locationOption.venue_id,
      category_name: createForm.category_name.trim(),
      description: createForm.description.trim(),
      event_date: createForm.event_date,
      start_time: createForm.start_time,
      end_time: createForm.end_time,
      is_free,
      price: priceValue,
      ...ageRestrictionSelectToPayload(createForm.ageRestriction),
      image_url: imageUrlForPayload,
    };

    if (editContext) {
      const payload: UpdateCommunityEventRequest = {
        ...basePayload,
        creator_code: editContext.creatorCode,
      };
      await updateMutation.mutateAsync({
        eventId: editContext.eventId,
        payload,
      });
      return;
    }

    await createMutation.mutateAsync(basePayload);
  };

  const handleModifyAsCreator = (event: EventItem) => {
    setCreatorCodeModalEvent(event);
    setCreatorCodeModalInput("");
    setCreatorCodeModalError(null);
    setCreatorCodeVerifying(false);
  };

  const closeCreatorCodeModal = () => {
    setCreatorCodeModalEvent(null);
    setCreatorCodeModalInput("");
    setCreatorCodeModalError(null);
    setCreatorCodeVerifying(false);
  };

  const applyVerifiedCreatorAndOpenEditor = (
    event: EventItem,
    creatorCode: string,
  ) => {
    const nextSelectedLocationId = event.place_id
      ? `place:${event.place_id}`
      : event.venue?.venue_id && event.venue.venue_id > 0
        ? `venue:${event.venue.venue_id}`
        : "";
    setSelectedEvent(null);
    setEditContext({
      eventId: event.event_id,
      creatorCode,
    });
    setCreateError(null);
    setCreateFieldErrors({});
    setTitleCharLimitBlurError(false);
    setDescriptionCharLimitBlurError(false);
    setEventImageFile(null);
    setImageFileError(null);
    setIsImageUploading(false);
    if (eventImageInputRef.current) {
      eventImageInputRef.current.value = "";
    }
    setCreateForm({
      title: event.name ?? "",
      locationQuery: event.event_location ?? event.venue?.venue_name ?? "",
      selectedLocationId: nextSelectedLocationId,
      category_name: event.category_name ?? "",
      description: event.description ?? "",
      event_date: getDatePartFromSession(event.sessions[0]?.session_start),
      start_time: getTimePartFromSession(event.sessions[0]?.session_start),
      end_time: getTimePartFromSession(event.sessions[0]?.session_end),
      price:
        event.price !== null && event.price !== undefined
          ? String(event.price)
          : "0",
      ageRestriction: ageRestrictionSelectFromEvent(event),
      image_url: event.image_url ?? "",
    });
    setIsCreateModalOpen(true);
  };

  const handleCreatorCodeModalSubmit = async (
    submitEvent: FormEvent<HTMLFormElement>,
  ) => {
    submitEvent.preventDefault();
    if (!creatorCodeModalEvent) return;
    setCreatorCodeModalError(null);
    const creatorCode = creatorCodeModalInput.trim();
    if (!/^\d{4}$/.test(creatorCode)) {
      setCreatorCodeModalError(CREATOR_CODE_INVALID_MESSAGE);
      return;
    }
    setCreatorCodeVerifying(true);
    try {
      await api.verifyCommunityEventCreator(creatorCodeModalEvent.event_id, {
        creator_code: creatorCode,
      });
    } catch (error) {
      setCreatorCodeModalError(parseCreatorCodeErrorMessage(error));
      setCreatorCodeVerifying(false);
      return;
    }
    setCreatorCodeVerifying(false);
    const event = creatorCodeModalEvent;
    closeCreatorCodeModal();
    applyVerifiedCreatorAndOpenEditor(event, creatorCode);
  };

  const handleCancelEvent = async () => {
    if (!editContext) return;
    const confirmed = window.confirm(
      "Are you sure you want to cancel this event? This action is final and cannot be undone.",
    );
    if (!confirmed) return;
    await cancelMutation.mutateAsync({
      eventId: editContext.eventId,
      creatorCode: editContext.creatorCode,
    });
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
        <div className="pointer-events-none fixed inset-x-0 bottom-24 z-[1600] flex justify-center px-4">
          <div className="pointer-events-auto w-full max-w-sm">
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
        </div>
      )}
      {/* {creatorCodeModalEvent && (
        <div
          className="fixed inset-0 z-[1450] flex items-center justify-center bg-black/50 p-4"
          onClick={closeCreatorCodeModal}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-[#f7f7f5] p-5 shadow-xl"
            onClick={(clickEvent) => clickEvent.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="creator-code-modal-title"
          >
            <h3
              id="creator-code-modal-title"
              className="text-lg font-semibold text-[#1f312d]"
            >
              Only the event creator can modify this event
            </h3>
            <p className="mt-2 text-sm text-[#4f5954]">
              Enter the 4-digit code you received when you created{" "}
              <span className="font-semibold">
                {creatorCodeModalEvent.name}
              </span>
              .
            </p>
            <form className="mt-4" onSubmit={handleCreatorCodeModalSubmit}>
              <label className="sr-only" htmlFor="creator-code-input">
                Creator code
              </label>
              <input
                id="creator-code-input"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={4}
                value={creatorCodeModalInput}
                onChange={(changeEvent) => {
                  const next = changeEvent.target.value
                    .replace(/\D/g, "")
                    .slice(0, 4);
                  setCreatorCodeModalInput(next);
                  setCreatorCodeModalError(null);
                }}
                className="w-full rounded-xl border border-[#e0ddd5] bg-white px-4 py-2.5 text-center font-mono text-lg tracking-[0.35em] text-[#1f312d] outline-none focus:border-[#136a45] focus:ring-1 focus:ring-[#136a45]"
                placeholder="••••"
                disabled={creatorCodeVerifying}
              />
              {creatorCodeModalError ? (
                <p className="mt-2 text-sm text-[#b91c1c]" role="alert">
                  {creatorCodeModalError}
                </p>
              ) : null}
              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={closeCreatorCodeModal}
                  className="rounded-full bg-[#eceae5] px-4 py-2 text-xs font-semibold text-[#42504a]"
                  disabled={creatorCodeVerifying}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-full bg-[#136a45] px-4 py-2 text-xs font-semibold text-white disabled:opacity-60"
                  disabled={creatorCodeVerifying}
                >
                  {creatorCodeVerifying ? "Checking…" : "Continue"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )} */}

      <section className="overflow-hidden rounded-2xl bg-[#156b43] shadow-sm">
        <div
          className="relative flex h-[300px] flex-col items-start justify-center px-12 text-left md:h-[360px] md:px-16 lg:px-20"
          style={
            featuredBackgroundImage
              ? {
                  backgroundImage: `linear-gradient(90deg, rgba(16,92,58,0.94) 0%, rgba(16,92,58,0.86) 35%, rgba(16,92,58,0.54) 62%, rgba(16,92,58,0.12) 100%), url(${featuredBackgroundImage})`,
                  backgroundSize: "cover",
                  backgroundPosition: "center",
                }
              : undefined
          }
        >
          <div className="inline-flex items-center gap-2 rounded-full bg-[#f4f1e7] px-4 py-1 text-xs font-bold tracking-[0.18em] text-[#1f5b45] ring-1 ring-white/80 shadow-[0_6px_18px_rgba(0,0,0,0.18)]">
            <span aria-hidden>☆</span>
            UPCOMING EVENT
          </div>
          <h2 className="mt-4 max-w-3xl text-3xl leading-[1.06] font-bold text-white md:text-3xl">
            {activeFeaturedEvent?.name ?? "Upcoming Events"}
          </h2>
          <p className="mt-4 max-w-2xl text-base leading-relaxed text-white/88 line-clamp-2 md:text-[1.05rem]">
            {featuredDescription}
          </p>
          <div className="mt-6 space-y-2 text-[1.05rem] font-semibold text-white/95">
            <p className="flex items-center gap-2">
              <span aria-hidden>📅</span>
              {featuredDateLabel}
            </p>
            <p className="flex items-center gap-2">
              <span aria-hidden>🕒</span>
              {featuredTimeLabel}
            </p>
            <p className="flex items-center gap-2">
              <span aria-hidden>📍</span>
              {featuredLocationLabel}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (activeFeaturedEvent) setSelectedEvent(activeFeaturedEvent);
            }}
            className="mt-6 rounded-full bg-white/10 px-5 py-1.5 text-sm font-semibold text-white ring-1 ring-white/35 backdrop-blur-sm transition hover:bg-white/20"
          >
            More Details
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
            className={`w-full rounded-full border px-4 py-2 text-left text-sm font-semibold shadow-md backdrop-blur-md transition ${
              whatFilterActive
                ? "border-[#1f5b45] bg-[#f4f1e7] text-[#1f5b45]"
                : "border-white/80 bg-white/90 text-[#42504b] hover:border-[#1f5b45]/40 hover:text-[#1f5b45]"
            }`}
          >
            What
            {selectedCategories.length > 0
              ? ` (${selectedCategories.length})`
              : ""}
            {filterAllAgesOnly ? " • All Ages" : ""}
            {showCancelledEvents ? " • Cancelled" : ""}
          </button>
          {openFilterMenu === "what" && (
            <div className="absolute z-20 mt-2 w-auto min-w-[320px] max-w-[85vw] rounded-2xl border border-[#e5e1d4] bg-[#fffdf6] p-3 pr-10 shadow-xl">
              <button
                type="button"
                onClick={() => setOpenFilterMenu(null)}
                className="absolute top-2 right-2 rounded-full px-2 py-0.5 text-sm font-semibold text-[#5f6963] hover:bg-[#f4f1e7]"
                aria-label="Close what filter"
              >
                ×
              </button>
              <div className="my-4 mx-2 flex items-center gap-3">
                <span className="text-sm font-semibold text-[#3f4745]">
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
              {/* <div className="my-3 mx-2 flex items-center gap-3">
                <span className="text-sm font-semibold text-[#3f4745]">
                  Show Cancelled Events
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={showCancelledEvents}
                  onClick={() => setShowCancelledEvents((current) => !current)}
                  className={`relative inline-flex h-5 w-9 items-center rounded-full transition ${
                    showCancelledEvents ? "bg-[#136a45]" : "bg-[#c8c4ba]"
                  }`}
                >
                  <span
                    className={`h-4 w-4 rounded-full bg-white shadow transition ${
                      showCancelledEvents
                        ? "translate-x-4.5"
                        : "translate-x-0.5"
                    }`}
                  />
                </button>
              </div> */}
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
                      className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-sm whitespace-nowrap shadow-[0_1px_2px_rgba(31,49,45,0.08)] transition ${
                        selected
                          ? "border-[#1f5b45] bg-[#eef7f1] text-[#1f5b45]"
                          : "border-[#ece6d9] bg-[#f7f3ea] text-[#3f4745] hover:bg-[#f4f1e7]"
                      }`}
                    >
                      <span
                        className="h-3 w-3 rounded-full border-2 shadow-sm"
                        style={{
                          backgroundColor: categoryColor,
                          borderColor: categoryColor,
                        }}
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
                    setShowCancelledEvents(false);
                  }}
                  className="text-xs font-semibold text-[#9a7b52] hover:text-[#1f5b45]"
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
            className={`w-full rounded-full border px-4 py-2 text-left text-sm font-semibold shadow-md backdrop-blur-md transition ${
              whenFilterActive
                ? "border-[#1f5b45] bg-[#f4f1e7] text-[#1f5b45]"
                : "border-white/80 bg-white/90 text-[#42504b] hover:border-[#1f5b45]/40 hover:text-[#1f5b45]"
            }`}
          >
            When
          </button>
          {openFilterMenu === "when" && (
            <div className="absolute z-20 mt-2 w-full min-w-[280px] rounded-2xl border border-[#e5e1d4] bg-[#fffdf6] p-3 pr-10 shadow-xl">
              <button
                type="button"
                onClick={() => setOpenFilterMenu(null)}
                className="absolute top-2 right-2 rounded-full px-2 py-0.5 text-sm font-semibold text-[#5f6963] hover:bg-[#f4f1e7]"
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
                    className={`rounded-xl border px-3 py-2 text-left text-sm shadow-[0_1px_2px_rgba(31,49,45,0.08)] transition ${
                      whenFilter === option.id
                        ? "border-[#1f5b45] bg-[#eef7f1] text-[#1f5b45]"
                        : "border-[#ece6d9] bg-[#f7f3ea] text-[#3f4745] hover:bg-[#f4f1e7]"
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
                    className="rounded-xl border border-[#e5e1d4] bg-white px-3 py-2 text-sm text-[#33413d] outline-none"
                  />
                  <input
                    type="date"
                    value={specificDateTo}
                    onChange={(event) => setSpecificDateTo(event.target.value)}
                    className="rounded-xl border border-[#e5e1d4] bg-white px-3 py-2 text-sm text-[#33413d] outline-none"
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
                  className="text-xs font-semibold text-[#9a7b52] hover:text-[#1f5b45]"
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
            className={`w-full rounded-full border px-4 py-2 text-left text-sm font-semibold shadow-md backdrop-blur-md transition ${
              priceFilterActive
                ? "border-[#1f5b45] bg-[#f4f1e7] text-[#1f5b45]"
                : "border-white/80 bg-white/90 text-[#42504b] hover:border-[#1f5b45]/40 hover:text-[#1f5b45]"
            }`}
          >
            Price
          </button>
          {openFilterMenu === "price" && (
            <div className="absolute z-20 mt-2 w-full min-w-[280px] rounded-2xl border border-[#e5e1d4] bg-[#fffdf6] p-3 pr-10 shadow-xl">
              <button
                type="button"
                onClick={() => setOpenFilterMenu(null)}
                className="absolute top-2 right-2 rounded-full px-2 py-0.5 text-sm font-semibold text-[#5f6963] hover:bg-[#f4f1e7]"
                aria-label="Close price filter"
              >
                ×
              </button>
              <div className="my-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setPriceMode("free")}
                  className={`rounded-xl border px-3 py-2 text-left text-sm shadow-[0_1px_2px_rgba(31,49,45,0.08)] transition ${
                    priceMode === "free"
                      ? "border-[#1f5b45] bg-[#eef7f1] text-[#1f5b45]"
                      : "border-[#ece6d9] bg-[#f7f3ea] text-[#3f4745] hover:bg-[#f4f1e7]"
                  }`}
                >
                  Free
                </button>
                <button
                  type="button"
                  onClick={() => setPriceMode("range")}
                  className={`rounded-xl border px-3 py-2 text-left text-sm shadow-[0_1px_2px_rgba(31,49,45,0.08)] transition ${
                    priceMode === "range"
                      ? "border-[#1f5b45] bg-[#eef7f1] text-[#1f5b45]"
                      : "border-[#ece6d9] bg-[#f7f3ea] text-[#3f4745] hover:bg-[#f4f1e7]"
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
                  className="rounded-xl border border-[#e5e1d4] bg-white px-3 py-2 text-sm text-[#33413d] outline-none disabled:bg-[#f2f2ef]"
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
                  className="rounded-xl border border-[#e5e1d4] bg-white px-3 py-2 text-sm text-[#33413d] outline-none disabled:bg-[#f2f2ef]"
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
                  className="text-xs font-semibold text-[#9a7b52] hover:text-[#1f5b45]"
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
          onFocus={() => setOpenFilterMenu(null)}
          onChange={(event) => setKeywordFilter(event.target.value)}
          className={`w-full rounded-full border px-4 py-2 text-sm font-semibold shadow-md backdrop-blur-md outline-none md:w-[280px] lg:w-[320px] placeholder:text-[#8f9792] ${
            keywordFilterActive
              ? "border-[#1f5b45] bg-[#f4f1e7] text-[#1f5b45]"
              : "border-white/80 bg-white/90 text-[#42504b]"
          }`}
        />
        <button
          type="button"
          onClick={clearAllFilters}
          className="inline-flex w-auto shrink-0 whitespace-nowrap rounded-full border border-white/80 bg-white/90 px-4 py-2 text-sm font-semibold text-[#42504b] shadow-md backdrop-blur-md transition hover:border-[#1f5b45]/40 hover:text-[#1f5b45]"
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
            <h3 className="text-2xl font-semibold text-[#1f312d] mb-5">
              Community Events
            </h3>
            {filteredCommunityEvents.length === 0 ? (
              <p className="mt-3 text-sm text-[#65706b]">
                No community events.
              </p>
            ) : (
              <>
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
                  {pagedCommunityEvents.map((event) => (
                    <EventCard
                      key={`community-${event.event_id}`}
                      event={event}
                      locationOptions={locationOptions}
                      onSeeDetails={(clickedEvent) =>
                        setSelectedEvent(clickedEvent)
                      }
                    />
                  ))}
                </div>
                {communityTotalPages > 1 && (
                  <div className="mt-5 flex items-center justify-end gap-3">
                    <button
                      type="button"
                      onClick={() =>
                        setCommunityPage((current) => Math.max(1, current - 1))
                      }
                      disabled={effectiveCommunityPage === 1}
                      className="rounded-xl border border-[#d7d2c7] bg-[#f8f5ee] px-4 py-2 text-sm font-semibold text-[#33413d] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Prev
                    </button>
                    <span className="min-w-[8.5rem] text-center text-sm font-medium text-[#5f6963]">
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
                      className="rounded-xl border border-[#d7d2c7] bg-[#f8f5ee] px-4 py-2 text-sm font-semibold text-[#33413d] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Next
                    </button>
                  </div>
                )}
              </>
            )}
          </section>

          <section className="mt-15">
            <h3 className="text-2xl font-semibold text-[#1f312d] mb-5">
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
                      locationOptions={locationOptions}
                      onSeeDetails={(clickedEvent) =>
                        setSelectedEvent(clickedEvent)
                      }
                    />
                  ))}
                </div>
                {publicTotalPages > 1 && (
                  <div className="mt-5 flex items-center justify-end gap-3">
                    <button
                      type="button"
                      onClick={() =>
                        setPublicPage((current) => Math.max(1, current - 1))
                      }
                      disabled={effectivePublicPage === 1}
                      className="rounded-xl border border-[#d7d2c7] bg-[#f8f5ee] px-4 py-2 text-sm font-semibold text-[#33413d] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Prev
                    </button>
                    <span className="min-w-[8.5rem] text-center text-sm font-medium text-[#5f6963]">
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
                      className="rounded-xl border border-[#d7d2c7] bg-[#f8f5ee] px-4 py-2 text-sm font-semibold text-[#33413d] disabled:cursor-not-allowed disabled:opacity-50"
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
          setCreateFieldErrors({});
          setEditContext(null);
          setTitleCharLimitBlurError(false);
          setDescriptionCharLimitBlurError(false);
          setEventImageFile(null);
          setImageFileError(null);
          setIsImageUploading(false);
          if (eventImageInputRef.current) {
            eventImageInputRef.current.value = "";
          }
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
        onModifyAsCreator={handleModifyAsCreator}
        locationOptions={locationOptions}
      />

      {isCreateModalOpen && (
        <div
          className="fixed inset-0 z-[1500] flex items-center justify-center overflow-y-auto bg-black/50 p-4"
          //   onClick={closeCreateModal}
        >
          <div
            className="flex max-h-[min(92vh,92dvh)] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-[#f7f7f5] shadow-xl md:max-h-[min(90vh,90dvh)]"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[#e8e5de] p-5 md:p-6">
              <h3 className="text-xl font-semibold text-[#1f312d]">
                {editContext ? "Modify Your Event" : "Create Community Event"}
              </h3>
              <button
                type="button"
                onClick={closeCreateModal}
                className="rounded-full bg-[#eceae5] px-3 py-1.5 text-xs font-semibold text-[#42504a]"
              >
                Close
              </button>
            </div>

            <form
              noValidate
              className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-5 pt-4 md:p-6 md:pt-5"
              onSubmit={handleCreateSubmit}
            >
              <div>
                <RequiredFieldLabel>Event title</RequiredFieldLabel>
                <input
                  type="text"
                  maxLength={EVENT_TITLE_CHAR_LIMIT}
                  placeholder={`Event title (max ${EVENT_TITLE_CHAR_LIMIT} characters)`}
                  value={createForm.title}
                  onChange={(event) => {
                    const nextTitle = event.target.value;
                    setCreateForm((current) => ({
                      ...current,
                      title: nextTitle,
                    }));
                    clearCreateFieldError("title");
                    if (nextTitle.length <= EVENT_TITLE_CHAR_LIMIT) {
                      setTitleCharLimitBlurError(false);
                    }
                  }}
                  onBlur={() =>
                    setTitleCharLimitBlurError(
                      createForm.title.length > EVENT_TITLE_CHAR_LIMIT,
                    )
                  }
                  onFocus={() => setTitleCharLimitBlurError(false)}
                  className={`w-full rounded-xl border bg-white px-4 py-2 text-sm text-[#33413d] outline-none ${createFieldRing("title")}`}
                />
                <p className="ml-3 text-xs text-[#6f776f]">
                  {createForm.title.length} / {EVENT_TITLE_CHAR_LIMIT}{" "}
                  characters
                </p>
                {titleCharLimitBlurError && (
                  <p className="ml-3 mt-1 text-sm text-[#8b3a2f]">
                    {charLimitBlurMessage(EVENT_TITLE_CHAR_LIMIT)}
                  </p>
                )}
                {createFieldErrors.title && (
                  <p className="ml-3 mt-1 text-sm text-[#8b3a2f]">
                    {createFieldErrors.title}
                  </p>
                )}
              </div>
              <div>
                <RequiredFieldLabel>Location</RequiredFieldLabel>
                <div className="relative">
                  <input
                    type="text"
                    placeholder="Search event location (third places and venues)"
                    value={createForm.locationQuery}
                    onChange={(event) => {
                      setCreateForm((current) => ({
                        ...current,
                        locationQuery: event.target.value,
                        selectedLocationId: "",
                      }));
                      clearCreateFieldError("location");
                    }}
                    className={`w-full rounded-xl border bg-white px-4 py-2 text-sm text-[#33413d] outline-none ${createFieldRing("location")}`}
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
                              onClick={() => {
                                setCreateForm((current) => ({
                                  ...current,
                                  selectedLocationId: option.id,
                                  locationQuery: option.label,
                                }));
                                clearCreateFieldError("location");
                              }}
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
                {createFieldErrors.location && (
                  <p className="mt-1 text-sm text-[#8b3a2f]">
                    {createFieldErrors.location}
                  </p>
                )}
              </div>
              <div>
                <RequiredFieldLabel>Category</RequiredFieldLabel>
                <select
                  value={createForm.category_name}
                  onChange={(event) => {
                    setCreateForm((current) => ({
                      ...current,
                      category_name: event.target.value,
                    }));
                    clearCreateFieldError("category");
                  }}
                  className={`w-full rounded-xl border bg-white px-4 py-2 text-sm text-[#33413d] outline-none ${createFieldRing("category")}`}
                >
                  <option value="">Select category</option>
                  {categoryOptions.map((category) => (
                    <option key={category} value={category}>
                      {category}
                    </option>
                  ))}
                </select>
                {createFieldErrors.category && (
                  <p className="mt-1 text-sm text-[#8b3a2f]">
                    {createFieldErrors.category}
                  </p>
                )}
              </div>

              <div>
                <RequiredFieldLabel>Date and time</RequiredFieldLabel>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                  <input
                    type="date"
                    min={getMelbourneDateInputValue()}
                    value={createForm.event_date}
                    onChange={(event) => {
                      const event_date = event.target.value;
                      setCreateForm((current) => ({
                        ...current,
                        event_date,
                      }));
                      const nextFields = { ...createForm, event_date };
                      if (!getEventDateFieldError(event_date)) {
                        clearCreateFieldError("event_date");
                      }
                      if (!getStartTimeFieldError(nextFields)) {
                        clearCreateFieldError("start_time");
                      }
                      clearCreateFieldError("times");
                    }}
                    onBlur={(event) => {
                      const event_date = event.currentTarget.value;
                      const eventDateError = getEventDateFieldError(event_date);
                      setCreateFieldErrors((prev) => {
                        const next = { ...prev };
                        if (eventDateError) {
                          next.event_date = eventDateError;
                        } else {
                          delete next.event_date;
                        }
                        return next;
                      });
                      applyStartTimePastBlurValidation({
                        ...createForm,
                        event_date,
                      });
                    }}
                    className={`rounded-xl border bg-white px-4 py-2 text-sm text-[#33413d] outline-none ${createFieldRing("event_date")}`}
                  />
                  <select
                    value={createForm.start_time}
                    onChange={(event) => {
                      const start_time = event.target.value;
                      setCreateForm((current) => ({
                        ...current,
                        start_time,
                      }));
                      const nextFields = { ...createForm, start_time };
                      if (!getStartTimeFieldError(nextFields)) {
                        clearCreateFieldError("start_time");
                      }
                      if (!getTimesOrderError(nextFields)) {
                        clearCreateFieldError("times");
                      }
                    }}
                    onBlur={(event) => {
                      const start_time = event.currentTarget.value;
                      const nextFields = { ...createForm, start_time };
                      applyStartTimePastBlurValidation(nextFields);
                      applyTimesOrderBlurValidation(nextFields);
                    }}
                    className={`rounded-xl border bg-white px-4 py-2 text-sm text-[#33413d] outline-none ${createFieldRing("start_time")}`}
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
                    onChange={(event) => {
                      const end_time = event.target.value;
                      setCreateForm((current) => ({
                        ...current,
                        end_time,
                      }));
                      clearCreateFieldError("end_time");
                      if (!getTimesOrderError({ ...createForm, end_time })) {
                        clearCreateFieldError("times");
                      }
                    }}
                    onBlur={(event) =>
                      applyTimesOrderBlurValidation({
                        ...createForm,
                        end_time: event.currentTarget.value,
                      })
                    }
                    className={`rounded-xl border bg-white px-4 py-2 text-sm text-[#33413d] outline-none ${createFieldRing("end_time")}`}
                  >
                    <option value="">End time</option>
                    {TIME_OPTIONS.map((timeOption) => (
                      <option key={timeOption.value} value={timeOption.value}>
                        {timeOption.label}
                      </option>
                    ))}
                  </select>
                </div>
                {(createFieldErrors.event_date ||
                  createFieldErrors.start_time ||
                  createFieldErrors.end_time ||
                  createFieldErrors.times) && (
                  <div className="ml-3 mt-2 space-y-1 text-sm text-[#8b3a2f]">
                    {createFieldErrors.event_date && (
                      <p>{createFieldErrors.event_date}</p>
                    )}
                    {createFieldErrors.start_time && (
                      <p>{createFieldErrors.start_time}</p>
                    )}
                    {createFieldErrors.end_time && (
                      <p>{createFieldErrors.end_time}</p>
                    )}
                    {createFieldErrors.times && (
                      <p>{createFieldErrors.times}</p>
                    )}
                  </div>
                )}
              </div>

              <div className="w-full max-w-[14rem]">
                <RequiredFieldLabel>Price (0 for free)</RequiredFieldLabel>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="Max $1,000"
                  value={createForm.price}
                  onChange={(event) => {
                    const nextPrice = sanitizePriceInput(event.target.value);
                    setCreateForm((current) => ({
                      ...current,
                      price: nextPrice,
                    }));
                    if (!getPriceFieldError(nextPrice)) {
                      clearCreateFieldError("price");
                    }
                  }}
                  onBlur={() => {
                    const priceError = getPriceFieldError(createForm.price);
                    setCreateFieldErrors((prev) => {
                      if (!priceError) {
                        if (prev.price === undefined) return prev;
                        const next = { ...prev };
                        delete next.price;
                        return next;
                      }
                      return { ...prev, price: priceError };
                    });
                  }}
                  className={`w-full rounded-xl border bg-white px-4 py-2 text-sm text-[#33413d] outline-none ${createFieldRing("price")}`}
                />
                <p className="ml-3 mt-1 text-xs text-[#6f776f]">
                  Max ${MAX_COMMUNITY_EVENT_PRICE.toLocaleString("en-AU")} for
                  paid events
                </p>
                {createFieldErrors.price && (
                  <p className="ml-3 mt-1 text-sm text-[#8b3a2f]">
                    {createFieldErrors.price}
                  </p>
                )}
              </div>

              <div className="w-full max-w-[14rem]">
                <RequiredFieldLabel>Minimum age restriction</RequiredFieldLabel>
                <select
                  value={createForm.ageRestriction}
                  onChange={(event) => {
                    setCreateForm((current) => ({
                      ...current,
                      ageRestriction: event.target.value,
                    }));
                    clearCreateFieldError("ageRestriction");
                  }}
                  className={`w-full rounded-xl border bg-white px-4 py-2 text-sm text-[#33413d] outline-none ${createFieldRing("ageRestriction")}`}
                >
                  {AGE_RESTRICTION_SELECT_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
                {createFieldErrors.ageRestriction && (
                  <p className="ml-3 mt-1 text-sm text-[#8b3a2f]">
                    {createFieldErrors.ageRestriction}
                  </p>
                )}
              </div>

              <div>
                <RequiredFieldLabel>Description</RequiredFieldLabel>
                <textarea
                  maxLength={EVENT_DESCRIPTION_CHAR_LIMIT}
                  placeholder="Describe activities, detailed locations, etc."
                  value={createForm.description}
                  onChange={(event) => {
                    const nextDescription = event.target.value;
                    setCreateForm((current) => ({
                      ...current,
                      description: nextDescription,
                    }));
                    clearCreateFieldError("description");
                    if (
                      nextDescription.length <= EVENT_DESCRIPTION_CHAR_LIMIT
                    ) {
                      setDescriptionCharLimitBlurError(false);
                    }
                  }}
                  onBlur={() =>
                    setDescriptionCharLimitBlurError(
                      createForm.description.length >
                        EVENT_DESCRIPTION_CHAR_LIMIT,
                    )
                  }
                  onFocus={() => setDescriptionCharLimitBlurError(false)}
                  rows={4}
                  className={`w-full resize-none rounded-xl border bg-white px-4 py-2 text-sm text-[#33413d] outline-none ${createFieldRing("description")}`}
                />
                <p className="ml-3 text-xs text-[#6f776f]">
                  {createForm.description.length} /{" "}
                  {EVENT_DESCRIPTION_CHAR_LIMIT} characters
                </p>
                {descriptionCharLimitBlurError && (
                  <p className="ml-3 mt-1 text-sm text-[#8b3a2f]">
                    {charLimitBlurMessage(EVENT_DESCRIPTION_CHAR_LIMIT)}
                  </p>
                )}
                {createFieldErrors.description && (
                  <p className="ml-3 mt-1 text-sm text-[#8b3a2f]">
                    {createFieldErrors.description}
                  </p>
                )}
              </div>

              <div
                className={`rounded-xl border border-dashed bg-[#f1ede3] px-4 py-3 text-sm text-[#7b7367] ${
                  createFieldErrors.image
                    ? "border-[#8b3a2f] ring-2 ring-[#c65d52]/25"
                    : "border-[#d3cec2]"
                }`}
              >
                <RequiredFieldLabel>Event image</RequiredFieldLabel>
                <p className="mt-1 text-xs text-[#6f776f]">
                  {editContext
                    ? "Upload a new image, or keep the existing image from when you opened this form. Max 10 MB."
                    : "Upload an image for this event. Max 10 MB."}
                  {editContext &&
                    createForm.image_url.trim() &&
                    !eventImageFile && (
                      <span className="mt-1 block">
                        Current image is kept unless you choose a new file.
                      </span>
                    )}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <input
                    ref={eventImageInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleEventImageChange}
                    className="max-w-full text-xs text-[#33413d] file:mr-2 file:rounded-lg file:border file:border-[#d7d2c7] file:bg-white file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-[#33413d]"
                  />
                  {eventImageFile && (
                    <button
                      type="button"
                      onClick={() => {
                        setEventImageFile(null);
                        setImageFileError(null);
                        if (eventImageInputRef.current) {
                          eventImageInputRef.current.value = "";
                        }
                        clearCreateFieldError("image");
                      }}
                      className="text-xs font-semibold text-[#136a45] underline"
                    >
                      Clear selection
                    </button>
                  )}
                </div>
                {eventImageFile && (
                  <p className="mt-2 text-xs text-[#33413d]">
                    Selected: {eventImageFile.name}
                  </p>
                )}
                {imageFileError && (
                  <p className="mt-2 text-sm text-[#8b3a2f]">
                    {imageFileError}
                  </p>
                )}
                {createFieldErrors.image && (
                  <p className="mt-2 text-sm text-[#8b3a2f]">
                    {createFieldErrors.image}
                  </p>
                )}
              </div>

              {createError && (
                <p className="text-sm text-[#8b3a2f]">{createError}</p>
              )}

              <div className="mt-2 flex justify-end">
                {editContext && (
                  <button
                    type="button"
                    onClick={handleCancelEvent}
                    disabled={cancelMutation.isPending}
                    className="mr-auto rounded-full border border-[#d8b8b2] bg-[#fff6f4] px-5 py-2 text-xs font-semibold text-[#8b3a2f] transition hover:bg-[#fdecea] disabled:cursor-not-allowed disabled:opacity-70"
                  >
                    {cancelMutation.isPending
                      ? "Cancelling..."
                      : "Cancel this event"}
                  </button>
                )}
                <button
                  type="submit"
                  disabled={
                    createMutation.isPending ||
                    updateMutation.isPending ||
                    cancelMutation.isPending ||
                    isImageUploading
                  }
                  className="rounded-full bg-[#136a45] px-5 py-2 text-xs font-semibold text-white transition hover:bg-[#0f5a3b] disabled:cursor-not-allowed disabled:opacity-70"
                >
                  {isImageUploading
                    ? "Uploading image..."
                    : createMutation.isPending
                      ? "Creating..."
                      : updateMutation.isPending
                        ? "Saving..."
                        : editContext
                          ? "Save Changes"
                          : "Create Event"}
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
