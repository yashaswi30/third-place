/**
 * Shared TypeScript interfaces for the Third Places API.
 *
 * These types mirror the backend Pydantic schemas 1:1.
 * Source of truth: backend/runtime/schemas/*.py
 */

// ---------------------------------------------------------------------------
// Places
// ---------------------------------------------------------------------------

/** Compact place representation used in list views and map markers. */
export interface PlaceSummary {
  place_id: string;
  place_name: string | null;
  category_name: string | null;
  theme_name: string | null;
  place_lat: string | null;
  place_lng: string | null;
  place_address: string | null;
  place_rating: string | null;
  status: string | null;
  locality_name: string | null;
  place_first_photo_ref: string | null;
}

/** Place shown on the homepage carousel. */
export interface PopularPlace {
  place_id: string;
  place_name: string | null;
  category_name: string | null;
  theme_name: string | null;
  place_lat: string | null;
  place_lng: string | null;
  place_address: string | null;
  place_rating: string | null;
  place_first_photo_ref: string | null;
  locality_name: string | null;
}

/** Opening hours for each day of the week. */
export interface PlaceHours {
  mon: string | null;
  tue: string | null;
  wed: string | null;
  thu: string | null;
  fri: string | null;
  sat: string | null;
  sun: string | null;
}

/** Public toilet returned inside a place detail response. */
export interface NearbyToilet {
  toilet_id: number;
  address: string | null;
  lat: number | null;
  lng: number | null;
  wheelchair: boolean | null;
  baby_facil: boolean | null;
  distance_m: number | null;
}

/** Street furniture item returned inside a place detail response. */
export interface NearbyFurniture {
  gis_id: number;
  asset_type: string | null;
  lat: number | null;
  lng: number | null;
  distance_m: number | null;
}

/** Grouped nearby amenities embedded in place detail. */
export interface NearbyAmenities {
  public_toilets: NearbyToilet[];
  street_furniture: NearbyFurniture[];
}

export interface MoodTagSummary {
  tag_name: string;
  mood_emoji: string | null;
  count: number;
}

/** Full place representation returned by the detail endpoint. */
export interface PlaceDetail {
  place_id: string;
  place_name: string | null;
  place_address: string | null;
  place_lat: string | null;
  place_lng: string | null;
  place_rating: string | null;
  place_total_reviews: string | null;
  place_phone: string | null;
  place_website: string | null;
  place_description: string | null;
  place_google_maps_url: string | null;
  place_first_photo_ref: string | null;
  category_name: string | null;
  theme_name: string | null;
  status: string | null;
  locality_name: string | null;
  postcode: string | null;
  hours: PlaceHours | null;
  nearby_amenities: NearbyAmenities | null;
  mood_tags: MoodTagSummary[];
}

/** Hourly bucket for historical traffic (mirrors `HistoricalTrafficHour`). */
export interface HistoricalTrafficHour {
  hour: number;
  avg_count: number;
  sample_count: number;
  last_calculated: string | null;
}

/** One weekday of hourly data (mirrors `HistoricalTrafficDay`). */
export interface HistoricalTrafficDay {
  day_of_week: number;
  hours: HistoricalTrafficHour[];
}

/** GET /api/places/{place_id}/historical-traffic (mirrors `HistoricalTrafficResponse`). */
export interface HistoricalTrafficResponse {
  sensor_id: number;
  sensor_description: string | null;
  distance_m: number | null;
  proximity_label: string | null;
  days: HistoricalTrafficDay[];
}

// ---------------------------------------------------------------------------
// Localities
// ---------------------------------------------------------------------------

/** Locality with place count and coverage flag. */
export interface LocalityResponse {
  locality_id: number;
  locality_name: string;
  postcode: string;
  place_count: number;
  covered: boolean;
}

/** Autocomplete suggestion from GET /api/localities/suggestions. */
export interface LocalitySuggestion {
  locality_id: number;
  locality_name: string;
  postcode: string | null;
  label: string;
  value: string;
  place_count: number;
  covered: boolean;
  match_type: "postcode" | "locality";
}

// ---------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------

/** Single category within a theme. */
export interface CategoryItem {
  category_id: number;
  category_name: string;
}

/** Theme grouping related categories. */
export interface ThemeGroup {
  theme_name: string;
  categories: CategoryItem[];
}

// ---------------------------------------------------------------------------
// Amenities (standalone endpoint)
// ---------------------------------------------------------------------------

export interface ToiletResult {
  toilet_id: number;
  address: string | null;
  lat: number | null;
  lng: number | null;
  wheelchair: boolean | null;
  baby_facil: boolean | null;
  distance_m: number | null;
}

export interface FurnitureResult {
  gis_id: number;
  asset_type: string | null;
  lat: number | null;
  lng: number | null;
  distance_m: number | null;
}

export interface NearbyAmenitiesResponse {
  public_toilets: ToiletResult[];
  street_furniture: FurnitureResult[];
}

// ---------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------

/** A single scheduled session attached to an event. */
export interface EventSession {
  session_start: string;
  session_end: string | null;
}

/** Venue payload nested inside an event item. */
export interface EventVenue {
  venue_id: number;
  venue_name: string | null;
  venue_address: string | null;
  venue_lat: number | null;
  venue_lng: number | null;
  locality_id: number | null;
}

/** Event payload returned by public/community event endpoints. */
export interface EventItem {
  event_id: number;
  place_id: string | null;
  source?: "public" | "community" | null;
  category_name: string | null;
  name: string;
  event_title?: string | null;
  event_location?: string | null;
  url: string | null;
  description: string | null;
  datetime_summary: string | null;
  is_free: boolean | null;
  price?: number | null;
  is_all_ages?: boolean | null;
  price_min: number | null;
  price_max: number | null;
  is_cancelled: boolean | null;
  is_sold_out: boolean | null;
  restrictions: string | null;
  image_url: string | null;
  venue: EventVenue | null;
  sessions: EventSession[];
}

export interface CreateCommunityEventRequest {
  title: string;
  location_name: string;
  location_type: "place" | "venue";
  place_id: string | null;
  venue_id: number | null;
  category_name: string;
  description: string;
  event_date: string;
  start_time: string;
  end_time: string;
  is_free: boolean;
  price: number | null;
  all_ages: boolean;
  restriction_text: string | null;
  image_url?: string | null;
}

export interface VerifyCommunityEventCreatorRequest {
  creator_code: string;
}

export interface UpdateCommunityEventRequest extends CreateCommunityEventRequest {
  creator_code: string;
}

export interface CancelCommunityEventRequest {
  creator_code: string;
}

export interface EventLocationOption {
  id: string;
  label: string;
  location_type: "place" | "venue";
  place_id: string | null;
  venue_id: number | null;
  address: string | null;
}

/** Response from POST /api/uploads/cloudinary-signature (Step 1: signed upload params). */
export interface CloudinarySignatureResponse {
  cloud_name: string;
  api_key: string;
  timestamp: number;
  signature: string;
  folder: string;
  upload_url: string;
}

// ---------------------------------------------------------------------------
// Waitlist
// ---------------------------------------------------------------------------

export interface WaitlistRequest {
  suburb: string;
  postcode: string;
  email?: string;
}

export interface WaitlistResponse {
  success: boolean;
  message: string;
}

// ---------------------------------------------------------------------------
// Pagination
// ---------------------------------------------------------------------------

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  size: number;
}

// ---------------------------------------------------------------------------
// Query parameter types
// ---------------------------------------------------------------------------

export interface PlacesParams {
  locality?: string;
  category?: string;
  theme?: string;
  status?: string;
  search?: string;
  page?: number;
  size?: number;
}

export interface AmenityParams {
  lat: number;
  lng: number;
  radius?: number;
  type?: string;
}

// ---------------------------------------------------------------------------
// Suburb Stats
// ---------------------------------------------------------------------------

/** Aggregated amenity counts for a locality. */
export interface SuburbAmenities {
  cafes: number;
  parks: number;
  libraries: number;
  seats: number;
  fountains: number;
  toilets: number;
}

/** Statistics snapshot for a single suburb/locality. */
export interface SuburbStatsResponse {
  suburb_name: string;
  postcode: string;
  amenities: SuburbAmenities;
}

export type MoodOption = {
  mood_id: number;
  mood_name: string;
  mood_emoji: string | null;
};

// ---------------------------------------------------------------------------
// Live foot traffic (mock CSV-backed sensor readings)
// ---------------------------------------------------------------------------

export type LiveFootTrafficColour = "Grey" | "Green" | "Amber" | "Red";

export type LiveFootTrafficLevel =
  | "Stale"
  | "Calm"
  | "Moderate"
  | "Crowded";

export type LiveFootTrafficVsTypical =
  | "Unknown"
  | "Quieter"
  | "Typical"
  | "Busier";

export interface LiveFootTrafficSensor {
  sensor_id: number;
  sensor_description: string | null;
  sensor_name: string | null;
  latitude: number | null;
  longitude: number | null;
  total_count: number;
  crowd_level: LiveFootTrafficLevel;
  colour: LiveFootTrafficColour;
  vs_typical: LiveFootTrafficVsTypical;
  window_start: string | null;
  window_end: string | null;
  fetched_at: string | null;
}
