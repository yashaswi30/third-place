# Third Places — API Reference (Iteration 1)

Frontend handoff document for the Third Places backend API.

**Base URL**

| Environment  | URL                           |
| ------------ | ----------------------------- |
| Local        | `http://localhost:8000`       |
| Production   | Printed by `cdk deploy` output (API Gateway endpoint URL) |

**General Notes**

- All responses are `application/json`.
- No authentication is required for any endpoint in Iteration 1.
- CORS is enabled for all origins during development.
- Backend is built with **AWS Lambda Powertools** (Python). Deployed via **AWS CDK**.

---

## Endpoints

### Places

| Method | Path | Query Parameters | Response Fields | Example Response |
| ------ | ---- | ---------------- | --------------- | ---------------- |
| GET | `/api/places` | `suburb` (string) — filter by suburb name<br>`type` (string) — filter by place type (`artwork`, `open_space`, `playground`, `landmark`, `live_music`)<br>`amenity` (string) — filter by nearby amenity type<br>`page` (int, default `1`) — page number<br>`size` (int, default `20`, max `100`) — items per page | Paginated list of places | See [List Places](#list-places) |
| GET | `/api/places/{id}` | — | Single place with full details | See [Get Place](#get-place) |

### Amenities

| Method | Path | Query Parameters | Response Fields | Example Response |
| ------ | ---- | ---------------- | --------------- | ---------------- |
| GET | `/api/amenities` | — | Array of amenity types | See [List Amenities](#list-amenities) |

### Suburbs

| Method | Path | Query Parameters | Response Fields | Example Response |
| ------ | ---- | ---------------- | --------------- | ---------------- |
| GET | `/api/suburbs/{name}` | — | Suburb info with coverage status | See [Get Suburb](#get-suburb) |

### Mood

| Method | Path | Query Parameters | Response Fields | Example Response |
| ------ | ---- | ---------------- | --------------- | ---------------- |
| GET | `/api/mood/recommend` | `tags` (string) — comma-separated mood tags (e.g. `chill,creative,outdoors`) | Paginated list of matching places | See [Mood Recommend](#mood-recommend) |

### Waitlist

| Method | Path | Request Body | Response Fields | Example Response |
| ------ | ---- | ------------ | --------------- | ---------------- |
| POST | `/api/waitlist` | JSON object | Registration confirmation | See [Register Waitlist](#register-waitlist) |

---

## Response Examples

### List Places

`GET /api/places?suburb=Fitzroy&type=open_space&page=1&size=2`

```json
{
  "items": [
    {
      "id": 1,
      "name": "Edinburgh Gardens",
      "type": "open_space",
      "latitude": -37.7749,
      "longitude": 144.9783,
      "address": "Brunswick St, Fitzroy North VIC 3068",
      "suburb": "Fitzroy",
      "amenities": [
        { "id": 3, "name": "Drinking Fountain", "type": "water" },
        { "id": 7, "name": "Public Toilet", "type": "facility" }
      ]
    },
    {
      "id": 2,
      "name": "Fitzroy Gardens",
      "type": "open_space",
      "latitude": -37.8131,
      "longitude": 144.9800,
      "address": "Wellington Parade, East Melbourne VIC 3002",
      "suburb": "Fitzroy",
      "amenities": [
        { "id": 3, "name": "Drinking Fountain", "type": "water" },
        { "id": 5, "name": "BBQ", "type": "facility" }
      ]
    }
  ],
  "total": 15,
  "page": 1,
  "size": 2
}
```

### Get Place

`GET /api/places/1`

```json
{
  "id": 1,
  "name": "Edinburgh Gardens",
  "type": "open_space",
  "latitude": -37.7749,
  "longitude": 144.9783,
  "address": "Brunswick St, Fitzroy North VIC 3068",
  "suburb": "Fitzroy",
  "description": "A large public park with sports facilities, playgrounds, and open green spaces.",
  "amenities": [
    { "id": 3, "name": "Drinking Fountain", "type": "water", "distance_m": 50 },
    { "id": 7, "name": "Public Toilet", "type": "facility", "distance_m": 120 }
  ],
  "details": {
    "area_sqm": 15000,
    "surface_type": "grass"
  }
}
```

### List Amenities

`GET /api/amenities`

```json
[
  { "id": 1, "name": "Seat", "type": "furniture" },
  { "id": 2, "name": "Bench", "type": "furniture" },
  { "id": 3, "name": "Drinking Fountain", "type": "water" },
  { "id": 4, "name": "Public Toilet", "type": "facility" },
  { "id": 5, "name": "BBQ", "type": "facility" }
]
```

### Get Suburb

`GET /api/suburbs/Fitzroy`

```json
{
  "name": "Fitzroy",
  "postcode": "3065",
  "covered": true,
  "place_count": 15
}
```

**When suburb is not covered:**

`GET /api/suburbs/Geelong`

```json
{
  "name": "Geelong",
  "postcode": "3220",
  "covered": false,
  "place_count": 0
}
```

### Mood Recommend

`GET /api/mood/recommend?tags=chill,outdoors`

```json
{
  "items": [
    {
      "id": 1,
      "name": "Edinburgh Gardens",
      "type": "open_space",
      "latitude": -37.7749,
      "longitude": 144.9783,
      "address": "Brunswick St, Fitzroy North VIC 3068",
      "suburb": "Fitzroy",
      "amenities": [],
      "mood_tags": ["chill", "outdoors", "solo"],
      "match_score": 0.85
    }
  ],
  "total": 8,
  "page": 1,
  "size": 20
}
```

### Register Waitlist

`POST /api/waitlist`

**Request Body:**

```json
{
  "suburb": "Geelong",
  "postcode": "3220",
  "email": "user@example.com"
}
```

> `email` is optional.

**Response:**

```json
{
  "success": true,
  "message": "Your interest in Geelong has been registered. We'll notify you when coverage expands to your area."
}
```

---

## Error Responses

All errors follow a consistent format:

```json
{
  "detail": "Human-readable error message"
}
```

| HTTP Code | Meaning              | Example `detail`                                     |
| --------- | -------------------- | ---------------------------------------------------- |
| 400       | Bad Request          | `"At least one filter parameter is required"`        |
| 404       | Not Found            | `"Place with id 999 not found"`                      |
| 422       | Validation Error     | `"value is not a valid integer"` (auto-generated by Pydantic) |
| 500       | Internal Server Error| `"Internal server error"`                            |

**Pydantic validation errors** have extended detail:

```json
{
  "detail": [
    {
      "loc": ["query", "page"],
      "msg": "value is not a valid integer",
      "type": "int_parsing"
    }
  ]
}
```

---

## Pagination Convention

Paginated endpoints accept:

| Parameter | Type | Default | Constraints     |
| --------- | ---- | ------- | --------------- |
| `page`    | int  | `1`     | ≥ 1             |
| `size`    | int  | `20`    | 1 ≤ size ≤ 100  |

Paginated responses always include:

| Field   | Type  | Description                    |
| ------- | ----- | ------------------------------ |
| `items` | array | Array of result objects         |
| `total` | int   | Total matching records          |
| `page`  | int   | Current page number             |
| `size`  | int   | Requested page size             |

---

## Place Types

| Value         | Description                                      |
| ------------- | ------------------------------------------------ |
| `artwork`     | Outdoor artworks, memorials, sculptures          |
| `open_space`  | Parks, gardens, reserves                         |
| `playground`  | Public playgrounds                               |
| `landmark`    | Schools, theatres, galleries, museums, places of worship |
| `live_music`  | Live music venues                                |

---

## Mood Tags

Available tags for mood-based recommendations:

`chill` · `energetic` · `creative` · `social` · `solo` · `spontaneous` · `outdoors` · `cosy`

Multiple tags can be combined with commas: `?tags=chill,outdoors`
