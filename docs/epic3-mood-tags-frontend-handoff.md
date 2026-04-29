# Epic 3 Mood Tags Frontend Handoff

## Status

Epic 3 mood tag backend support has been implemented and deployed to production.

Production API:

```text
https://iudtxtawti.execute-api.ap-southeast-4.amazonaws.com
```

Frontend should call the backend API only. Do not read CSV files or connect directly to the database.

## Implemented Backend Scope

- Places now include today's active mood tag summaries.
- Places can be filtered by one or more mood tags.
- A place's mood tag counts can be fetched directly.
- Users can submit a mood tag with geolocation validation.
- Mood tags reset logically each Melbourne day through query-time filtering.

## Available Mood Tags

```http
GET /api/mood-tags
```

Response:

```ts
type MoodTagOption = {
  mood_id: number;
  mood_name: string;
  mood_emoji: string | null;
};
```

Example:

```json
[
  { "mood_id": 1, "mood_name": "cozy", "mood_emoji": null },
  { "mood_id": 2, "mood_name": "lively", "mood_emoji": null },
  { "mood_id": 3, "mood_name": "quiet", "mood_emoji": null }
]
```

Use `mood_name` as the selected value.

## Places With Mood Tags

```http
GET /api/places
```

Each place item includes:

```ts
type MoodTagSummary = {
  tag_name: string;
  mood_emoji: string | null;
  count: number;
};

type PlaceSummary = {
  place_id: string;
  place_name: string | null;
  place_lat: string | null;
  place_lng: string | null;
  locality_name: string | null;
  place_description: string | null;
  today_hours: string | null;
  mood_tags: MoodTagSummary[];
};
```

`mood_tags` may be an empty array. Coordinates are returned as strings and should be converted before map rendering.

## Filter Places By Mood

Single mood:

```http
GET /api/places?mood=quiet
```

Multiple moods:

```http
GET /api/places?mood=quiet,cozy
```

Locality plus mood:

```http
GET /api/places?locality=Melbourne&mood=quiet
```

When no mood is selected, remove the `mood` query parameter completely.

## Fetch Mood Tags For One Place

```http
GET /api/places/{place_id}/mood-tags
```

Response:

```json
[
  { "tag_name": "quiet", "mood_emoji": null, "count": 5 },
  { "tag_name": "cozy", "mood_emoji": null, "count": 3 }
]
```

This endpoint returns only today's active counts in Melbourne time.

## Submit A Mood Tag

```http
POST /api/places/{place_id}/mood-tags
Content-Type: application/json
```

Request body:

```json
{
  "tag_name": "quiet",
  "user_lat": -37.8098,
  "user_lng": 144.9652
}
```

Success response:

```json
{
  "success": true,
  "message": "Mood tag submitted successfully.",
  "place_id": "ChIJ...",
  "tag_name": "quiet",
  "count": 6,
  "distance_m": 42.4
}
```

Use the returned `count` to update the submitted tag immediately, or refetch `/api/places/{place_id}/mood-tags`.

## Validation Rules

- `tag_name` must match one of the backend mood options.
- `user_lat` must be between `-90` and `90`.
- `user_lng` must be between `-180` and `180`.
- Backend rejects submissions more than 200 metres from the place.
- `confirmed_present` is not required by the frontend. If an old client sends it, it must be `true`.

## Error Handling

| Status | Meaning | Suggested frontend message |
| --- | --- | --- |
| `400` | Invalid request body or invalid mood tag | Invalid mood tag submission. |
| `403` | User is not within 200 metres of the place | You must be at the place to submit a mood tag. |
| `404` | Place does not exist | Place not found. |
| `500` | Backend/database error | Failed to submit mood tag. Please try again. |

## Frontend Checklist

- Load mood options from `GET /api/mood-tags`.
- Display `place.mood_tags` on map popups, cards, or detail panels.
- Add `mood` query parameter to `/api/places` when mood filters are selected.
- Remove `mood` query parameter when all mood filters are deselected.
- Get browser geolocation before submitting a mood tag.
- Submit `{ tag_name, user_lat, user_lng }` to `POST /api/places/{place_id}/mood-tags`.
- Update the UI with the returned `count`, or refetch the place mood tags.

## Verified Production Behaviour

The deployed production backend has been smoke-tested for:

- `GET /health`
- `GET /api/mood-tags`
- `GET /api/places?size=1`
- `POST /api/places/{place_id}/mood-tags` using the frontend-documented request body

The production test submission was cleaned up after verification.
