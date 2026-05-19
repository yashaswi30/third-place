import { ApiError } from "@/lib/api-client";

type ApiErrorBody = {
  message?: string;
  errors?: Array<{ field?: string; message?: string }>;
};

/** Maps API validation `field` keys to create-event form field keys. */
export const COMMUNITY_EVENT_API_FIELD_TO_FORM: Record<string, string> = {
  title: "title",
  category_name: "category",
  description: "description",
  event_date: "event_date",
  start_time: "start_time",
  end_time: "end_time",
  place_id: "location",
  venue_id: "location",
  location_type: "location",
  location_name: "location",
  price: "price",
  is_free: "price",
  restriction_text: "restriction_text",
  all_ages: "restriction_text",
  image_url: "image",
};

const parseErrorBody = (raw: string): ApiErrorBody | null => {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  try {
    return JSON.parse(trimmed) as ApiErrorBody;
  } catch {
    const jsonStart = trimmed.indexOf("{");
    if (jsonStart < 0) return null;
    try {
      return JSON.parse(trimmed.slice(jsonStart)) as ApiErrorBody;
    } catch {
      return null;
    }
  }
};

/**
 * Parse a failed community-event API call into a banner message and optional
 * per-field errors (from the backend `errors` array).
 */
export function parseCommunityEventApiError(error: unknown): {
  message: string;
  fieldErrors: Record<string, string>;
} {
  let body: ApiErrorBody | null = null;

  if (error instanceof ApiError) {
    body = parseErrorBody(error.body);
  } else if (error instanceof Error) {
    body = parseErrorBody(error.message);
  }

  const fieldErrors: Record<string, string> = {};
  if (body?.errors?.length) {
    for (const item of body.errors) {
      const apiField = item.field?.trim();
      const itemMessage = item.message?.trim();
      if (!apiField || !itemMessage) continue;

      const formKey = COMMUNITY_EVENT_API_FIELD_TO_FORM[apiField];
      if (formKey && !fieldErrors[formKey]) {
        fieldErrors[formKey] = itemMessage;
      }
    }
  }

  const message =
    body?.message?.trim() ||
    body?.errors?.[0]?.message?.trim() ||
    (error instanceof Error && !error.message.startsWith("API ")
      ? error.message.trim()
      : "") ||
    "Unable to save event.";

  return { message, fieldErrors };
}
