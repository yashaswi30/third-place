export type PlannerAnswers = {
  intent?: string;
  atmosphere?: string;
  must_haves?: string[];
  avoidances?: string[];
  when?: string;
  location?: string;
  lat?: number;
  lng?: number;
  radius_m?: number;
};

export type PlannerPayload = {
  answers: PlannerAnswers;
  top_n?: number;
};

export type RecommendationResponse = {
  filter_payload: {
    target_types?: string[];
    lat?: number;
    lng?: number;
    radius_m?: number;
  };
  counts: {
    places_loaded?: number;
    public_events_loaded?: number;
    community_events_loaded?: number;
    after_type_filter?: number;
    after_radius_filter?: number;
    returned?: number;
  };
  items: RecommendationItem[];
};

export type RecommendationItem = {
  candidate_type: "place" | "event";
  candidate_id: string;
  distance_m?: number;
  reason?: string;

  confidence?: number;
planner_score?: number;
semantic_score?: number;

  place_id?: string;
place_name?: string;
place_address?: string;
formatted_address?: string;
address?: string;
category_name?: string;
theme_name?: string;
status?: string;
operational_status?: string;
locality_name?: string;
place_first_photo_ref?: string;
photo_url?: string;
place_rating?: number | string;
place_lat?: number | string;
place_lng?: number | string;
place_description?: string | null;
today_hours?: string;
hours?: Record<string, string>;

  mood_tags?: {
    mood_name?: string;
    name?: string;
    mood_emoji?: string;
    emoji?: string;
    count?: number;
  }[];

  event_id?: number;
  source?: "public" | "community";
  name?: string;
  event_title?: string;
  event_location?: string;
  description?: string;
  datetime_summary?: string;
  is_free?: boolean;
  price?: number | string | null;
  price_min?: number | null;
  price_max?: number | null;
  image_url?: string | null;
  restrictions?: string | null;

  venue?: {
    venue_id?: number;
    venue_name?: string | null;
    venue_address?: string | null;
    venue_lat?: number | null;
    venue_lng?: number | null;
    locality_id?: number | null;
  } | null;

  sessions?: {
    session_start?: string;
    session_end?: string;
  }[];
};

export type ItineraryAnchor =
  | {
      type: "place";
      id: string;
    }
  | {
      
  type: "place" | "event";
  id: string;
  source?: string;
  lat?: number;
  lng?: number;
    };

export type ItineraryResponse = {
  anchor: {
    type: "place" | "event";
    id: string | number;
    data: RecommendationItem | null;
  };
  filter_payload?: RecommendationResponse["filter_payload"];
  counts?: RecommendationResponse["counts"];
  itinerary: {
    slot: "before" | "main" | "after";
    item: RecommendationItem;
    reason: string;
  }[];
  message?: string;
};