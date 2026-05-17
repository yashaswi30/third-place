"""Deterministic AI Planner recommendation and itinerary endpoints."""

from __future__ import annotations

import json
import math
from datetime import datetime, timedelta
from typing import Any

from aws_lambda_powertools import Logger
from aws_lambda_powertools.event_handler import APIGatewayHttpResolver, Response
from pydantic import ValidationError
from sqlalchemy.exc import SQLAlchemyError

from api import events as event_api
from api.places import _place_to_summary
from database import SessionLocal
from models.place import Place
from schemas.events import EventItem, EventSession, EventVenue
from time_utils import as_melbourne, now_melbourne

logger = Logger(child=True)

DEFAULT_TOP_N = 12
MAX_TOP_N = 50
DEFAULT_RADIUS_M = 2500

LOCATION_DEFAULTS: dict[str, tuple[float, float]] = {
    "melbourne_cbd": (-37.8136, 144.9631),
    "carlton": (-37.8009, 144.9671),
    "docklands": (-37.8152, 144.9478),
    "southbank": (-37.8230, 144.9654),
}

INTENT_TARGET_TYPES: dict[str, list[str]] = {
    "quiet_time": ["place"],
    "study_work": ["place"],
    "catch_up": ["place", "event"],
    "group_outing": ["place", "event"],
    "family_kids": ["place", "event"],
    "event_activity": ["event"],
    "discover_new": ["place", "event"],
}

INTENT_TERMS: dict[str, set[str]] = {
    "quiet_time": {"library", "cafe", "park", "museum", "garden"},
    "study_work": {"library", "cafe", "museum", "education", "university"},
    "catch_up": {"cafe", "restaurant", "park", "community", "social"},
    "group_outing": {"bar", "restaurant", "entertainment", "festival", "music", "performance"},
    "family_kids": {"park", "playground", "family", "community", "outdoor", "children"},
    "event_activity": {"event", "festival", "performance", "workshop", "exhibition", "activity"},
    "discover_new": {"museum", "landmark", "park", "cultural", "art", "exhibition"},
}

ATMOSPHERE_TERMS: dict[str, set[str]] = {
    "calm_quiet": {"library", "museum", "park", "garden"},
    "cosy_relaxed": {"cafe", "bakery", "park", "garden"},
    "social_comfortable": {"cafe", "restaurant", "park", "community"},
    "busy_lively": {"bar", "restaurant", "entertainment", "concert", "music", "festival"},
    "creative_cultural": {"museum", "exhibition", "art", "performing", "cultural", "gallery"},
    "outdoors_open": {"park", "playground", "recreation", "outdoor", "garden"},
}

LOW_COST_TERMS = {"park", "library", "museum", "community", "gallery", "garden", "playground"}
SEATING_TERMS = {"cafe", "restaurant", "library", "museum", "theatre", "cinema"}
KIDS_TERMS = {"park", "playground", "family", "children", "community"}
NOISY_TERMS = {"bar", "nightclub", "concert", "music", "festival"}
FORMAL_TERMS = {"fine dining", "theatre", "opera", "formal"}


def _json_response(status_code: int, payload: dict) -> Response:
    return Response(status_code=status_code, content_type="application/json", body=json.dumps(payload))


def _to_float(value: Any) -> float | None:
    if value is None:
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _haversine_m(lat1: float, lng1: float, lat2: float, lng2: float) -> int:
    radius = 6371000
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    delta_phi = math.radians(lat2 - lat1)
    delta_lambda = math.radians(lng2 - lng1)
    a = math.sin(delta_phi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(delta_lambda / 2) ** 2
    return round(radius * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a)))


def _normalise_text(*values: Any) -> str:
    return " ".join(str(value).lower() for value in values if value is not None)


def _overlaps(text: str, terms: set[str]) -> bool:
    return any(term in text for term in terms)


def _location_from_answers(answers: dict) -> tuple[float, float]:
    lat = _to_float(answers.get("lat"))
    lng = _to_float(answers.get("lng"))
    if lat is not None and lng is not None:
        return lat, lng
    return LOCATION_DEFAULTS.get(str(answers.get("location") or ""), LOCATION_DEFAULTS["melbourne_cbd"])


def _radius_from_answers(answers: dict) -> int:
    raw_radius = _to_float(answers.get("radius_m"))
    if raw_radius is None:
        return DEFAULT_RADIUS_M
    return max(250, min(int(raw_radius), 10000))


def _time_window(when: str | None) -> tuple[datetime | None, datetime | None]:
    now = now_melbourne()
    if when == "right_now":
        return now - timedelta(hours=1), now + timedelta(hours=4)
    if when == "this_afternoon":
        start = now.replace(hour=12, minute=0, second=0, microsecond=0)
        end = now.replace(hour=18, minute=0, second=0, microsecond=0)
        if end < now:
            start += timedelta(days=1)
            end += timedelta(days=1)
        return start, end
    if when == "tonight":
        start = now.replace(hour=17, minute=0, second=0, microsecond=0)
        end = now.replace(hour=23, minute=59, second=59, microsecond=0)
        if end < now:
            start += timedelta(days=1)
            end += timedelta(days=1)
        return start, end
    if when == "this_weekend":
        days_until_saturday = (5 - now.weekday()) % 7
        start = (now + timedelta(days=days_until_saturday)).replace(hour=0, minute=0, second=0, microsecond=0)
        end = start + timedelta(days=2)
        return start, end
    return now - timedelta(days=1), now + timedelta(days=60)


def _event_sessions(item: dict) -> list[datetime]:
    sessions = item.get("sessions") or []
    starts: list[datetime] = []
    for session in sessions:
        raw = session.get("session_start") if isinstance(session, dict) else None
        if isinstance(raw, datetime):
            starts.append(as_melbourne(raw))
        elif isinstance(raw, str):
            parsed = None
            try:
                parsed = datetime.fromisoformat(raw)
            except ValueError:
                try:
                    parsed = datetime.strptime(raw, "%Y-%m-%d %H:%M:%S")
                except ValueError:
                    continue
            starts.append(as_melbourne(parsed))
    return starts


def _event_in_time_window(item: dict, answers: dict) -> bool:
    start, end = _time_window(answers.get("when"))
    if start is None or end is None:
        return True
    starts = _event_sessions(item)
    if not starts:
        return True
    return any(start <= session_start <= end for session_start in starts)


def _is_free_or_low_cost(item: dict) -> bool:
    if item.get("candidate_type") == "place":
        return _overlaps(_normalise_text(item.get("category_name"), item.get("theme_name")), LOW_COST_TERMS)
    if item.get("is_free") is True:
        return True
    prices = [item.get("price"), item.get("price_min"), item.get("price_max")]
    numeric_prices = [price for price in (_to_float(value) for value in prices) if price is not None]
    return bool(numeric_prices) and min(numeric_prices) <= 20


def _place_lat_lng(item: dict) -> tuple[float | None, float | None]:
    return _to_float(item.get("place_lat")), _to_float(item.get("place_lng"))


def _event_lat_lng(item: dict) -> tuple[float | None, float | None]:
    venue = item.get("venue") or {}
    if not isinstance(venue, dict):
        return None, None
    return _to_float(venue.get("venue_lat")), _to_float(venue.get("venue_lng"))


def _candidate_lat_lng(item: dict) -> tuple[float | None, float | None]:
    if item.get("candidate_type") == "place":
        return _place_lat_lng(item)
    return _event_lat_lng(item)


def _add_candidate_metadata(item: dict, candidate_type: str, origin_lat: float, origin_lng: float) -> dict | None:
    payload = dict(item)
    payload["candidate_type"] = candidate_type
    if candidate_type == "place":
        candidate_id = payload.get("place_id")
        lat, lng = _place_lat_lng(payload)
    else:
        source = payload.get("source") or "event"
        candidate_id = f"{source}:{payload.get('event_id')}"
        lat, lng = _event_lat_lng(payload)
    if not candidate_id or lat is None or lng is None:
        return None
    payload["candidate_id"] = str(candidate_id)
    payload["distance_m"] = _haversine_m(origin_lat, origin_lng, lat, lng)
    return payload


def _load_places(session) -> list[dict]:
    query = session.query(Place).join(Place.category).outerjoin(Place.locality).order_by(Place.place_name)
    return [_place_to_summary(place) for place in query.all()]


def _load_public_events(session) -> list[dict]:
    event_rows = event_api._execute_logged_statement(
        session,
        route_name="ai_planner.public_events",
        query_name="public_events",
        statement=event_api._public_events_statement(),
    )
    session_rows = event_api._execute_logged_statement(
        session,
        route_name="ai_planner.public_event_sessions",
        query_name="public_event_sessions",
        statement=event_api._public_event_sessions_statement(),
    )
    sessions_by_event_id: dict[int, list[dict]] = {}
    for row in session_rows:
        event_id = row.get("event_id")
        session_payload = event_api._build_session_payload(row)
        if event_id is not None and session_payload is not None:
            sessions_by_event_id.setdefault(int(event_id), []).append(session_payload)

    payload: list[dict] = []
    seen_event_ids: set[int] = set()
    for row in event_rows:
        raw_event_id = row.get("event_id")
        if raw_event_id is None or int(raw_event_id) in seen_event_ids:
            continue
        event_id = int(raw_event_id)
        seen_event_ids.add(event_id)
        name = (row.get("name") or "").strip()
        if not name:
            continue
        restrictions = row.get("restrictions")
        try:
            payload.append(
                EventItem(
                    event_id=event_id,
                    source="public",
                    place_id=row.get("place_id"),
                    category_name=(row.get("category_name") or "").strip() or None,
                    name=name,
                    event_title=name,
                    event_location=(row.get("venue_name") or "").strip() or None,
                    url=row.get("url"),
                    description=row.get("description"),
                    datetime_summary=row.get("datetime_summary"),
                    is_free=event_api._to_bool(row.get("is_free")),
                    price=None,
                    is_all_ages=(restrictions or "").strip().lower() == "all ages",
                    price_min=event_api._to_float(row.get("price_min")),
                    price_max=event_api._to_float(row.get("price_max")),
                    is_cancelled=event_api._to_bool(row.get("is_cancelled")),
                    is_sold_out=event_api._to_bool(row.get("is_sold_out")),
                    restrictions=restrictions,
                    image_url=row.get("image_url"),
                    venue=event_api._build_venue_payload(row),
                    sessions=sessions_by_event_id.get(event_id, []),
                ).model_dump(mode="json")
            )
        except (TypeError, ValueError, ValidationError):
            continue
    return payload


def _load_community_events(session) -> list[dict]:
    community_rows = event_api._execute_logged_statement(
        session,
        route_name="ai_planner.community_events",
        query_name="community_events",
        statement=event_api._community_events_statement("active"),
    )
    payload: list[dict] = []
    for row in community_rows:
        event_id = row.get("event_id")
        title = (row.get("event_title") or "").strip()
        session_start = event_api._to_datetime(row.get("event_start_time"))
        session_end = event_api._to_datetime(row.get("event_end_time"))
        if event_id is None or not title or session_start is None:
            continue
        place_name = (row.get("place_name") or "").strip() or None
        bookable_name = (row.get("bookable_venue_name") or "").strip() or None
        location_label = place_name or bookable_name or row.get("locality_name")
        venue_payload = None
        if row.get("book_venue_id") is not None or bookable_name:
            try:
                venue_payload = EventVenue(
                    venue_id=int(row.get("book_venue_id") or 0),
                    venue_name=bookable_name or location_label,
                    venue_address=None,
                    venue_lat=event_api._to_float(row.get("bookable_venue_lat")),
                    venue_lng=event_api._to_float(row.get("bookable_venue_lng")),
                    locality_id=int(row["locality_id"]) if row.get("locality_id") is not None else None,
                ).model_dump(mode="json")
            except (TypeError, ValueError, ValidationError):
                venue_payload = None
        try:
            payload.append(
                EventItem(
                    event_id=int(event_id),
                    source="community",
                    place_id=(row.get("place_id") or "").strip() or None,
                    category_name=(row.get("category_name") or "").strip() or None,
                    name=title,
                    event_title=title,
                    event_location=location_label,
                    description=(row.get("event_desc") or "").strip() or None,
                    datetime_summary=(row.get("datetime_summary") or "").strip()
                    or event_api._format_db_summary(session_start, session_end),
                    is_free=event_api._to_bool(row.get("is_free")),
                    price=event_api._to_float(row.get("price")),
                    is_all_ages=None,
                    is_cancelled=event_api._to_bool(row.get("is_cancelled")),
                    max_attendees=int(row["max_attendees"]) if row.get("max_attendees") is not None else None,
                    restrictions=(row.get("restrictions") or "").strip() or None,
                    image_url=(row.get("event_image_url") or "").strip() or None,
                    venue=venue_payload,
                    sessions=[EventSession(session_start=session_start, session_end=session_end)],
                ).model_dump(mode="json")
            )
        except (TypeError, ValueError, ValidationError):
            continue
    return payload


def _load_planner_data() -> tuple[list[dict], list[dict], list[dict]]:
    session = SessionLocal()
    try:
        return _load_places(session), _load_public_events(session), _load_community_events(session)
    finally:
        session.close()


def _filter_payload(answers: dict, target_types: list[str]) -> dict:
    lat, lng = _location_from_answers(answers)
    return {
        "target_types": target_types,
        "lat": lat,
        "lng": lng,
        "radius_m": _radius_from_answers(answers),
    }


def _score_candidate(item: dict, answers: dict) -> int:
    text = _normalise_text(
        item.get("category_name"),
        item.get("theme_name"),
        item.get("name"),
        item.get("event_title"),
        item.get("description"),
    )
    score = 0
    if _overlaps(text, INTENT_TERMS.get(str(answers.get("intent") or ""), set())):
        score += 50
    if _overlaps(text, ATMOSPHERE_TERMS.get(str(answers.get("atmosphere") or ""), set())):
        score += 35
    must_haves = set(answers.get("must_haves") or [])
    avoidances = set(answers.get("avoidances") or [])
    if "low_cost" in must_haves or "too_expensive" in avoidances:
        score += 20 if _is_free_or_low_cost(item) else -30
    if "seating" in must_haves and _overlaps(text, SEATING_TERMS):
        score += 10
    if "kids" in must_haves and _overlaps(text, KIDS_TERMS):
        score += 20
    if "too_noisy" in avoidances and _overlaps(text, NOISY_TERMS):
        score -= 30
    if "too_formal" in avoidances and _overlaps(text, FORMAL_TERMS):
        score -= 20
    distance = item.get("distance_m")
    if isinstance(distance, (int, float)):
        score += max(0, 25 - int(distance // 250))
    if item.get("candidate_type") == "event" and _event_in_time_window(item, answers):
        score += 10
    rating = _to_float(item.get("place_rating"))
    if rating is not None:
        score += round(rating * 3)
    return score


def _reason_for(item: dict, answers: dict) -> str:
    location = str(answers.get("location") or "your selected area").replace("_", " ")
    if item.get("candidate_type") == "place":
        return f"Matches your preferences and is near {location}."
    return f"Fits your preferences with a suitable event near {location}."


def _rank_candidates(
    places: list[dict],
    public_events: list[dict],
    community_events: list[dict],
    answers: dict,
    target_types: list[str] | None = None,
) -> tuple[list[dict], dict, dict]:
    target_types = target_types or INTENT_TARGET_TYPES.get(str(answers.get("intent") or ""), ["place", "event"])
    lat, lng = _location_from_answers(answers)
    radius_m = _radius_from_answers(answers)
    counts = {
        "places_loaded": len(places),
        "public_events_loaded": len(public_events),
        "community_events_loaded": len(community_events),
        "after_type_filter": 0,
        "after_radius_filter": 0,
    }
    candidates: list[dict] = []
    if "place" in target_types:
        for place in places:
            candidate = _add_candidate_metadata(place, "place", lat, lng)
            if candidate is not None:
                candidates.append(candidate)
    if "event" in target_types:
        for event in [*public_events, *community_events]:
            if event.get("is_cancelled") is True or event.get("is_sold_out") is True:
                continue
            if not _event_in_time_window(event, answers):
                continue
            candidate = _add_candidate_metadata(event, "event", lat, lng)
            if candidate is not None:
                candidates.append(candidate)
    counts["after_type_filter"] = len(candidates)
    candidates = [candidate for candidate in candidates if candidate["distance_m"] <= radius_m]
    counts["after_radius_filter"] = len(candidates)

    for candidate in candidates:
        candidate["_planner_score"] = _score_candidate(candidate, answers)
        candidate["reason"] = _reason_for(candidate, answers)
    candidates.sort(key=lambda item: (-item["_planner_score"], item["distance_m"], item.get("candidate_id") or ""))
    for candidate in candidates:
        candidate.pop("_planner_score", None)
    return candidates, _filter_payload(answers, target_types), counts


def _find_anchor(anchor: dict, places: list[dict], public_events: list[dict], community_events: list[dict], answers: dict) -> dict | None:
    anchor_type = anchor.get("type")
    anchor_id = str(anchor.get("id"))
    lat, lng = _location_from_answers(answers)
    if anchor_type == "place":
        for place in places:
            if str(place.get("place_id")) == anchor_id:
                return _add_candidate_metadata(place, "place", lat, lng)
    if anchor_type == "event":
        source = anchor.get("source")
        for event in [*public_events, *community_events]:
            if str(event.get("event_id")) == anchor_id and (source is None or event.get("source") == source):
                return _add_candidate_metadata(event, "event", lat, lng)
    return None


def _valid_anchor(anchor: Any) -> bool:
    return isinstance(anchor, dict) and anchor.get("type") in {"place", "event"} and anchor.get("id") is not None


def register(app: APIGatewayHttpResolver) -> None:
    """Attach AI Planner routes to the Powertools resolver."""

    @app.post("/api/ai-planner/recommendations")
    def recommendations() -> dict | Response:
        body = app.current_event.json_body or {}
        answers = body.get("answers")
        if not isinstance(answers, dict):
            return _json_response(400, {"message": "Request body must include an answers object."})
        try:
            top_n = int(body.get("top_n", DEFAULT_TOP_N))
        except (TypeError, ValueError):
            top_n = DEFAULT_TOP_N
        top_n = min(max(top_n, 1), MAX_TOP_N)

        try:
            places, public_events, community_events = _load_planner_data()
        except SQLAlchemyError:
            logger.exception("ai_planner.recommendations.db_error")
            return _json_response(500, {"message": "Unable to load planner data."})

        ranked, filter_payload, counts = _rank_candidates(places, public_events, community_events, answers)
        items = ranked[:top_n]
        counts["returned"] = len(items)
        return {"filter_payload": filter_payload, "counts": counts, "items": items}

    @app.post("/api/ai-planner/itinerary")
    def itinerary() -> dict | Response:
        body = app.current_event.json_body or {}
        answers = body.get("answers")
        if not isinstance(answers, dict):
            return _json_response(400, {"message": "Request body must include an answers object."})
        anchor = body.get("anchor")
        if not _valid_anchor(anchor):
            return _json_response(400, {"message": "anchor must include type ('place' or 'event') and id."})

        try:
            places, public_events, community_events = _load_planner_data()
        except SQLAlchemyError:
            logger.exception("ai_planner.itinerary.db_error")
            return _json_response(500, {"message": "Unable to load planner data."})

        anchor_item = _find_anchor(anchor, places, public_events, community_events, answers)
        if anchor_item is None:
            return {
                "anchor": {"type": anchor.get("type"), "id": anchor.get("id"), "data": None},
                "itinerary": [],
                "message": "Anchor place/event was not found.",
            }

        ranked, filter_payload, counts = _rank_candidates(
            places,
            public_events,
            community_events,
            answers,
            target_types=["place", "event"],
        )
        extras = [item for item in ranked if item.get("candidate_id") != anchor_item.get("candidate_id")]
        itinerary_items = []
        if extras:
            itinerary_items.append({"slot": "before", "item": extras[0], "reason": "Nearby option before your main stop."})
        itinerary_items.append({"slot": "main", "item": anchor_item, "reason": "Selected by user."})
        if len(extras) > 1:
            itinerary_items.append({"slot": "after", "item": extras[1], "reason": "Good follow-up option nearby."})

        return {
            "anchor": {"type": anchor.get("type"), "id": anchor.get("id"), "data": anchor_item},
            "filter_payload": filter_payload,
            "counts": counts,
            "itinerary": itinerary_items,
        }
