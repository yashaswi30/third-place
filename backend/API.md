# Third Places — API Reference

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
- Database: **PostgreSQL + PostGIS** on AWS RDS. Schema: `third_places`.

---

## Endpoints

### Popular Places (Homepage Carousel)

| Method | Path | Query Parameters | Description |
| ------ | ---- | ---------------- | ----------- |
| GET | `/api/popular-places` | `limit` (int, default `6`) — number of items to return | Returns a curated list of top-rated free public places for the homepage carousel. |

### Places

| Method | Path | Query Parameters | Description |
| ------ | ---- | ---------------- | ----------- |
| GET | `/api/places` | `locality` (string) — filter by locality name<br>`category` (string) — filter by category slug<br>`theme` (string) — filter by theme name<br>`status` (string) — filter by business status<br>`search` (string) — search by place name<br>`mood` (string) — comma-separated mood tags active today in Melbourne time<br>`page` (int, default `1`) — page number<br>`size` (int, default `20`, max `100`) — items per page | List all places with optional filtering, pagination, summary opening hours, and active mood tags. |
| GET | `/api/places/{place_id}` | — | Get a single place with full details including opening hours, nearby amenities, and active mood tags. |
| GET | `/api/places/{place_id}/historical-traffic` | — | CSV-backed mock: hourly average pedestrian counts for **seven days** (Monday=0 … Sunday=6) from the nearest mapped sensor. Returns **404** when the place has no sensor mapping. |
| GET | `/api/places/{place_id}/mood-tags` | — | Get today's active mood tag counts for one place. |
| POST | `/api/places/{place_id}/mood-tags` | JSON body | Submit a mood tag for a place after presence confirmation and geolocation validation. |

### Mood Tags

| Method | Path | Query Parameters | Description |
| ------ | ---- | ---------------- | ----------- |
| GET | `/api/mood-tags` | — | Returns predefined mood tag options for Epic 3. |

### Localities

| Method | Path | Query Parameters | Description |
| ------ | ---- | ---------------- | ----------- |
| GET | `/api/localities` | — | Returns all covered localities with place counts. Used by the frontend to check suburb coverage and provide alternative suggestions. |
| GET | `/api/localities/suggestions` | `q` (string) — locality name or postcode prefix<br>`limit` (int, default `8`, max `20`) — number of suggestions | Returns database-backed locality and postcode suggestions for search inputs. |

### Categories

| Method | Path | Query Parameters | Description |
| ------ | ---- | ---------------- | ----------- |
| GET | `/api/categories` | — | Returns all categories grouped by theme. Used to populate filter dropdowns. |

### Nearby Amenities

| Method | Path | Query Parameters | Description |
| ------ | ---- | ---------------- | ----------- |
| GET | `/api/nearby-amenities` | `lat` (float, **required**) — latitude<br>`lng` (float, **required**) — longitude<br>`radius` (int, default `500`, max `2000`) — radius in meters<br>`type` (string) — filter by amenity type (`seat`, `drinking_fountain`, `picnic_setting`, `barbeque`, `public_toilet`) | Returns nearby street furniture and public toilets within a radius using PostGIS spatial queries. |

### Waitlist

| Method | Path | Request Body | Description |
| ------ | ---- | ------------ | ----------- |
| POST | `/api/waitlist` | JSON object | Register interest for an unsupported suburb to signal demand for future data expansion. |

---

## Response Examples

### Popular Places

`GET /api/popular-places?limit=2`

```json
[
  {
    "place_id": "ChIJgf0RD7FC1moRiEMpaluRHaQ",
    "place_name": "State Library Victoria",
    "category_name": "library",
    "theme_name": "Place Of Assembly",
    "place_lat": "-37.8098",
    "place_lng": "144.9652",
    "place_address": "328 Swanston St, Melbourne VIC 3000",
    "place_rating": "4.7",
    "place_first_photo_ref": "...",
    "locality_name": "Melbourne"
  },
  {
    "place_id": "ChIJp2hlE75C1moRA6Dfjn-hwDg",
    "place_name": "Melbourne Museum",
    "category_name": "museum",
    "theme_name": "Place Of Assembly",
    "place_lat": "-37.8033",
    "place_lng": "144.9717",
    "place_address": "11 Nicholson St, Carlton VIC 3053",
    "place_rating": "4.5",
    "place_first_photo_ref": "...",
    "locality_name": "Carlton"
  }
]
```

### List Places

`GET /api/places?locality=Melbourne&category=park&page=1&size=2`

```json
{
  "items": [
    {
      "place_id": "ChIJ...",
      "place_name": "Flagstaff Gardens",
      "category_name": "park",
      "theme_name": "Leisure/Recreation",
      "place_lat": "-37.8105",
      "place_lng": "144.9540",
      "place_address": "309-311 William St, West Melbourne VIC 3003",
      "place_rating": "4.4",
      "status": "OPERATIONAL",
      "locality_name": "Melbourne",
      "place_first_photo_ref": "...",
      "place_description": "Large public garden near the CBD.",
      "hours": {
        "mon": "Open 24 hours",
        "tue": "Open 24 hours",
        "wed": "Open 24 hours",
        "thu": "Open 24 hours",
        "fri": "Open 24 hours",
        "sat": "Open 24 hours",
        "sun": "Open 24 hours"
      },
      "today_hours": "Open 24 hours",
      "mood_tags": [
        { "tag_name": "quiet", "mood_emoji": null, "count": 4 }
      ]
    }
  ],
  "total": 39,
  "page": 1,
  "size": 2
}
```

### Get Place

`GET /api/places/ChIJgf0RD7FC1moRiEMpaluRHaQ`

```json
{
  "place_id": "ChIJgf0RD7FC1moRiEMpaluRHaQ",
  "place_name": "State Library Victoria",
  "place_address": "328 Swanston St, Melbourne VIC 3000",
  "place_lat": "-37.8098",
  "place_lng": "144.9652",
  "place_rating": "4.7",
  "place_total_reviews": "32145",
  "place_phone": "+61 3 8664 7000",
  "place_website": "https://www.slv.vic.gov.au",
  "place_description": "Major cultural and heritage library open to all...",
  "place_google_maps_url": "https://maps.google.com/?cid=...",
  "place_first_photo_ref": "...",
  "category_name": "library",
  "theme_name": "Place Of Assembly",
  "status": "OPERATIONAL",
  "locality_name": "Melbourne",
  "postcode": "3000",
  "hours": {
    "mon": "10:00 AM – 9:00 PM",
    "tue": "10:00 AM – 9:00 PM",
    "wed": "10:00 AM – 9:00 PM",
    "thu": "10:00 AM – 9:00 PM",
    "fri": "10:00 AM – 6:00 PM",
    "sat": "10:00 AM – 6:00 PM",
    "sun": "10:00 AM – 6:00 PM"
  },
  "nearby_amenities": {
    "public_toilets": [
      {
        "toilet_id": 12,
        "address": "Swanston St, Melbourne",
        "lat": -37.8101,
        "lng": 144.9655,
        "wheelchair": true,
        "baby_facil": false,
        "distance_m": 45
      }
    ],
    "street_furniture": [
      {
        "gis_id": 456,
        "asset_type": "Drinking Fountain",
        "lat": -37.8095,
        "lng": 144.9648,
        "distance_m": 62
      },
      {
        "gis_id": 789,
        "asset_type": "Seat",
        "lat": -37.8097,
        "lng": 144.9660,
        "distance_m": 78
      }
    ]
  },
  "mood_tags": [
    { "tag_name": "quiet", "mood_emoji": null, "count": 4 },
    { "tag_name": "studious", "mood_emoji": null, "count": 2 }
  ]
}
```

### Mood Tag Options

`GET /api/mood-tags`

```json
[
  { "mood_id": 1, "mood_name": "lively", "mood_emoji": null },
  { "mood_id": 2, "mood_name": "quiet", "mood_emoji": null },
  { "mood_id": 3, "mood_name": "cozy", "mood_emoji": null },
  { "mood_id": 4, "mood_name": "studious", "mood_emoji": null },
  { "mood_id": 5, "mood_name": "outdoorsy", "mood_emoji": null },
  { "mood_id": 6, "mood_name": "social", "mood_emoji": null },
  { "mood_id": 7, "mood_name": "creative", "mood_emoji": null },
  { "mood_id": 8, "mood_name": "relaxed", "mood_emoji": null }
]
```

Use `mood_name` as the frontend value. Mood names are exposed in lowercase API form even if the database stores display-cased names. The `mood_emoji` field is retained for frontend compatibility and is currently always `null`.

### Place Mood Tags

`GET /api/places/ChIJgf0RD7FC1moRiEMpaluRHaQ/mood-tags`

```json
[
  { "tag_name": "quiet", "mood_emoji": null, "count": 5 },
  { "tag_name": "cozy", "mood_emoji": null, "count": 3 }
]
```

### Submit Place Mood Tag

`POST /api/places/ChIJgf0RD7FC1moRiEMpaluRHaQ/mood-tags`

```json
{
  "tag_name": "quiet",
  "user_lat": -37.8098,
  "user_lng": 144.9652
}
```

```json
{
  "success": true,
  "message": "Mood tag submitted successfully.",
  "place_id": "ChIJgf0RD7FC1moRiEMpaluRHaQ",
  "tag_name": "quiet",
  "count": 6,
  "distance_m": 42.4
}
```

Mood submissions are accepted only when the submitted coordinates are within 200 metres of the selected place. The legacy optional `confirmed_present` field is still accepted and must be `true` when supplied, but frontend clients do not need to send it. Active mood tags are filtered by the current `Australia/Melbourne` calendar date.

### Localities

`GET /api/localities`

```json
[
  {
    "locality_id": 1,
    "locality_name": "Melbourne",
    "postcode": "3000",
    "place_count": 523,
    "covered": true
  },
  {
    "locality_id": 14,
    "locality_name": "Carlton",
    "postcode": "3053",
    "place_count": 87,
    "covered": true
  }
]
```

**Querying an unlisted suburb** — the frontend should check the response array. If the searched suburb is not in the list, display the coverage message and offer waitlist registration.

### Locality Suggestions

`GET /api/localities/suggestions?q=car&limit=8`

```json
[
  {
    "locality_id": 14,
    "locality_name": "Carlton",
    "postcode": "3053",
    "label": "Carlton, 3053",
    "value": "Carlton",
    "place_count": 176,
    "covered": true,
    "match_type": "locality"
  },
  {
    "locality_id": 15,
    "locality_name": "Carlton North",
    "postcode": "3054",
    "label": "Carlton North, 3054",
    "value": "Carlton North",
    "place_count": 5,
    "covered": true,
    "match_type": "locality"
  }
]
```

Postcode prefixes are also supported:

`GET /api/localities/suggestions?q=30`

```json
[
  {
    "locality_id": 1,
    "locality_name": "Melbourne",
    "postcode": "3000",
    "label": "Melbourne, 3000",
    "value": "Melbourne",
    "place_count": 929,
    "covered": true,
    "match_type": "postcode"
  }
]
```

Empty queries and one-character text queries return `[]`. Numeric postcode prefixes can be searched from one digit. Results are read from `third_places.locality` and `third_places.place`; this endpoint does not read CSV files or write to the database.

### Categories

`GET /api/categories`

```json
[
  {
    "theme_name": "Leisure/Recreation",
    "categories": [
      { "category_id": 9, "category_name": "park" },
      { "category_id": 10, "category_name": "playground" },
      { "category_id": 11, "category_name": "recreation" },
      { "category_id": 12, "category_name": "event_venue" },
      { "category_id": 13, "category_name": "landmark" }
    ]
  },
  {
    "theme_name": "Place Of Assembly",
    "categories": [
      { "category_id": 14, "category_name": "museum" },
      { "category_id": 15, "category_name": "library" },
      { "category_id": 16, "category_name": "education" }
    ]
  }
]
```

### Nearby Amenities

`GET /api/nearby-amenities?lat=-37.8098&lng=144.9652&radius=300&type=drinking_fountain`

```json
{
  "public_toilets": [],
  "street_furniture": [
    {
      "gis_id": 456,
      "asset_type": "Drinking Fountain",
      "lat": -37.8095,
      "lng": 144.9648,
      "distance_m": 62
    }
  ]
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
| 400       | Bad Request          | `"lat and lng query parameters are required"`        |
| 404       | Not Found            | `"Place with id ChIJ... not found"`                 |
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

## Categories & Themes

| Theme                | Categories                                                       |
| -------------------- | ---------------------------------------------------------------- |
| Cafes and Restaurants | cafe, restaurant, bar, fast_food, bakery, night_club            |
| Entertainment        | entertainment, hotel                                             |
| Leisure/Recreation   | park, playground, recreation, event_venue, landmark              |
| Place Of Assembly    | museum, library, education                                       |
| Place of Worship     | religious_place                                                  |
| Community Use        | government, other, shopping                                      |

---

## Amenity Types (Street Furniture)

| Value              | Count | Description                  |
| ------------------ | ----- | ---------------------------- |
| `Seat`             | 3,389 | Public seating               |
| `Drinking Fountain`| 302   | Drinking water access        |
| `Picnic Setting`   | 170   | Outdoor picnic tables        |
| `Barbeque`         | 63    | Public BBQ facilities        |

---

## Covered Localities

| Locality              | Postcode |
| --------------------- | -------- |
| Ascot Vale            | 3032     |
| Carlton               | 3053     |
| Carlton North         | 3054     |
| Docklands             | 3008     |
| East Melbourne        | 3002     |
| Kensington            | 3031     |
| Melbourne             | 3000     |
| North Melbourne       | 3051     |
| Parkville             | 3052     |
| Port Melbourne        | 3207     |
| Royal Melbourne Hospital | 3050  |
| Southbank             | 3006     |
| South Yarra           | 3141     |
| St Kilda Road         | 3004     |
| University Of Melbourne | 3010   |
| West Melbourne        | 3003     |
| World Trade Centre    | 3005     |
