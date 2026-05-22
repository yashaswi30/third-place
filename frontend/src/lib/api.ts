/**
 * Typed API endpoint methods.
 *
 * Each method returns a typed Promise. Under the hood, Ky handles
 * JSON parsing, error throwing, and retry logic.
 */

import { apiClient, ApiError } from "./api-client";
import type {
  CancelCommunityEventRequest,
  AmenityParams,
  CloudinarySignatureResponse,
  CreateCommunityEventRequest,
  EventItem,
  EventLocationOption,
  HistoricalTrafficResponse,
  LiveFootTrafficSensor,
  LocalityResponse,
  LocalitySuggestion,
  NearbyAmenitiesResponse,
  PaginatedResponse,
  PlaceDetail,
  PlaceSummary,
  PlacesParams,
  PopularPlace,
  SuburbStatsResponse,
  ThemeGroup,
  UpdateCommunityEventRequest,
  VerifyCommunityEventCreatorRequest,
  WaitlistRequest,
  WaitlistResponse,
  MoodOption,
} from "@/types/api";

import type {
  ItineraryAnchor,
  ItineraryResponse,
  PlannerAnswers,
  RecommendationResponse,
} from "../types/aiPlanner";


/** Read JSON from a Ky response without consuming the body twice on errors. */
async function readJsonResponse<T>(response: Response): Promise<T> {
  const text = await response.text();
  if (!response.ok) {
    throw new ApiError(response.status, text);
  }
  if (!text) {
    return undefined as T;
  }
  return JSON.parse(text) as T;
}

/** Remove undefined values from an object so Ky doesn't send "key=undefined". */
function cleanParams(
  params: Record<string, unknown>,
): Record<string, string | number> {
  const clean: Record<string, string | number> = {};
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") {
      clean[key] = value as string | number;
    }
  }
  return clean;
}

export const api = {
  /** Homepage carousel — top-rated free public places. */
  popularPlaces: (limit = 6) =>
    apiClient
      .get("api/popular-places", { searchParams: { limit } })
      .json<PopularPlace[]>(),

  /** Paginated place list with multi-filter support. */
  places: (params: PlacesParams) =>
    apiClient
      .get("api/places", {
        searchParams: cleanParams(params as unknown as Record<string, unknown>),
      })
      .json<PaginatedResponse<PlaceSummary>>(),

  /** Single place detail with hours + nearby amenities. */
  place: (id: string) => apiClient.get(`api/places/${id}`).json<PlaceDetail>(),

  /** Hourly averages from DB (`pedestrian_hourly_avg` via nearest mapped sensor); `null` when unmapped (404). */
  placeHistoricalTraffic: async (id: string) => {
    const res = await apiClient.get(
      `api/places/${encodeURIComponent(id)}/historical-traffic`,
      { throwHttpErrors: false },
    );
    if (res.status === 404) {
      return null;
    }
    if (!res.ok) {
      const body = await res.text();
      throw new ApiError(res.status, body);
    }
    return res.json<HistoricalTrafficResponse>();
  },

  /** All localities with place counts. */
  localities: () => apiClient.get("api/localities").json<LocalityResponse[]>(),

  /** All categories grouped by theme. */
  categories: () => apiClient.get("api/categories").json<ThemeGroup[]>(),

  /** Nearby amenities (PostGIS spatial query). */
  nearbyAmenities: (params: AmenityParams) =>
    apiClient
      .get("api/nearby-amenities", {
        searchParams: cleanParams(params as unknown as Record<string, unknown>),
      })
      .json<NearbyAmenitiesResponse>(),

  /** Aggregated stats for a suburb/locality. */
  suburbStats: (query: string) =>
    apiClient
      .get("api/suburb-stats", { searchParams: { query } })
      .json<SuburbStatsResponse>(),

  /** Public events from CSV-backed mock API. */
  publicEvents: () => apiClient.get("api/public-events").json<EventItem[]>(),

  /** User-created community events from CSV-backed mock API. */
  communityEvents: () =>
    apiClient.get("api/community-events").json<EventItem[]>(),

  /** Create a community event (response body matches EventItem). */
  createCommunityEvent: async (body: CreateCommunityEventRequest) =>
    readJsonResponse<EventItem>(
      await apiClient.post("api/community-events", {
        json: body,
        throwHttpErrors: false,
      }),
    ),

  /** Verify creator code before allowing edit/cancel. */
  verifyCommunityEventCreator: (
    eventId: number,
    body: VerifyCommunityEventCreatorRequest,
  ) =>
    apiClient
      .post(`api/community-events/${eventId}/verify-creator`, { json: body })
      .json<{ ok: boolean }>(),

  /** Update an existing community event in-place by event_id. */
  updateCommunityEvent: async (
    eventId: number,
    body: UpdateCommunityEventRequest,
  ) =>
    readJsonResponse<EventItem>(
      await apiClient.patch(`api/community-events/${eventId}`, {
        json: body,
        throwHttpErrors: false,
      }),
    ),

  /** Cancel an existing community event permanently. */
  cancelCommunityEvent: async (
    eventId: number,
    body: CancelCommunityEventRequest,
  ) =>
    readJsonResponse<EventItem>(
      await apiClient.post(`api/community-events/${eventId}/cancel`, {
        json: body,
        throwHttpErrors: false,
      }),
    ),

  /** Searchable location options for create-event form. */
  eventLocationOptions: () =>
    apiClient.get("api/event-location-options").json<EventLocationOption[]>(),

  /** Signed Cloudinary upload params (community event images). */
  cloudinaryUploadSignature: () =>
    apiClient
      .post("api/uploads/cloudinary-signature")
      .json<CloudinarySignatureResponse>(),

  /** Register interest for an unsupported suburb. */
  waitlist: (body: WaitlistRequest) =>
    apiClient.post("api/waitlist", { json: body }).json<WaitlistResponse>(),

  /** All mood tags for Epic 3 filtering/submission. */
  moodTags: () => apiClient.get("api/mood-tags").json<MoodOption[]>(),

  /** Live pedestrian-traffic sensor readings (DB-backed). */
  liveFootTraffic: () =>
    apiClient.get("api/pedestrian-live").json<LiveFootTrafficSensor[]>(),

  /** Single-sensor live reading for place detail / deep links. */
  pedestrianLiveSensor: async (sensorId: number) => {
    const res = await apiClient.get(
      `api/pedestrian-live/${encodeURIComponent(String(sensorId))}`,
      { throwHttpErrors: false },
    );
    if (res.status === 404) {
      return null;
    }
    if (!res.ok) {
      const body = await res.text();
      throw new ApiError(res.status, body);
    }
    return res.json<LiveFootTrafficSensor>();
  },


  /** AI Planner recommendations from questionnaire answers. */
  aiPlannerRecommendations: (body: {
    answers: PlannerAnswers;
    top_n?: number;
  }) =>
    apiClient
      .post("api/ai-planner/recommendations", {
        json: body,
        timeout: 60_000,
      })
      .json<RecommendationResponse>(),

  /** AI Planner before-main-after itinerary around a selected anchor. */
  aiPlannerItinerary: (body: {
    anchor: ItineraryAnchor;
    answers: PlannerAnswers;
  }) =>
    apiClient
      .post("api/ai-planner/itinerary", {
        json: body,
        timeout: 60_000,
      })
      .json<ItineraryResponse>(),

  /** Search locality/suburb suggestions for autocomplete inputs. */
  localitySuggestions: (query: string, limit = 8) =>
    apiClient
      .get("api/localities/suggestions", {
        searchParams: { q: query, limit },
      })
      .json<LocalitySuggestion[]>(),

};




