"""Deterministic AI Planner recommendation and itinerary endpoints."""

from __future__ import annotations

import hashlib
import json
import math
import os
import re
from datetime import datetime, timedelta
from typing import Any

from aws_lambda_powertools import Logger
from aws_lambda_powertools.event_handler import APIGatewayHttpResolver, Response
from pydantic import ValidationError
from sqlalchemy.exc import SQLAlchemyError

from api import events as event_api
from api.places import _place_to_summary
from database import SessionLocal
from ml.ai_planner.semantic_ranker import SemanticConfig, add_deterministic_scores, rerank_candidates
from ml.ai_planner.semantic_service import apply_semantic_scores, score_with_remote_semantic_lambda, semantic_function_name
from models.place import Place
from schemas.events import EventItem, EventSession, EventVenue
from time_utils import as_melbourne, now_melbourne

logger = Logger(child=True)

DEFAULT_TOP_N = 12
MAX_TOP_N = 50
DEFAULT_RADIUS_M = 2500
DEFAULT_SEMANTIC_SHORTLIST_SIZE = 50
DEFAULT_PLANNER_WEIGHT = 0.5
DEFAULT_SEMANTIC_WEIGHT = 0.5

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
FOOD_TERMS = {"cafe", "coffee", "bakery", "restaurant", "food", "dining", "bar"}
OUTDOOR_TERMS = {"park", "garden", "playground", "recreation", "outdoor"}
CULTURE_TERMS = {
    "museum",
    "gallery",
    "exhibition",
    "art",
    "cultural",
    "library",
    "theatre",
    "cinema",
    "performance",
    "workshop",
}
EVENT_TERMS = {"event", "festival", "market", "concert", "music", "performance", "workshop", "exhibition"}
NIGHT_TERMS = {"restaurant", "bar", "dining", "cinema", "theatre", "concert", "music", "performance"}


def _env_bool(name: str, default: bool = False) -> bool:
    value = os.getenv(name)
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


def _env_float(name: str, default: float) -> float:
    value = os.getenv(name)
    if value is None:
        return default
    try:
        return float(value)
    except ValueError:
        return default


def _env_int(name: str, default: int) -> int:
    value = os.getenv(name)
    if value is None:
        return default
    try:
        return int(value)
    except ValueError:
        return default


def _semantic_config() -> SemanticConfig:
    return SemanticConfig(
        model_name=os.getenv("AI_PLANNER_SEMANTIC_MODEL", "BAAI/bge-small-en-v1.5"),
        planner_weight=_env_float("AI_PLANNER_PLANNER_WEIGHT", DEFAULT_PLANNER_WEIGHT),
        semantic_weight=_env_float("AI_PLANNER_SEMANTIC_WEIGHT", DEFAULT_SEMANTIC_WEIGHT),
        shortlist_size=_env_int("AI_PLANNER_SHORTLIST_SIZE", DEFAULT_SEMANTIC_SHORTLIST_SIZE),
    )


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


def _role_overlaps(text: str, terms: set[str]) -> bool:
    return any(re.search(rf"(?<![a-z0-9]){re.escape(term)}(?![a-z0-9])", text) for term in terms)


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

    if isinstance(venue, dict):
        venue_lat = _to_float(venue.get("venue_lat"))
        venue_lng = _to_float(venue.get("venue_lng"))

        if venue_lat is not None and venue_lng is not None:
            return venue_lat, venue_lng

    place_lat = _to_float(item.get("place_lat"))
    place_lng = _to_float(item.get("place_lng"))

    if place_lat is not None and place_lng is not None:
        return place_lat, place_lng

    event_lat = _to_float(item.get("event_lat"))
    event_lng = _to_float(item.get("event_lng"))

    if event_lat is not None and event_lng is not None:
        return event_lat, event_lng

    return None, None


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
            event_payload = EventItem(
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
                max_attendees=int(row["max_attendees"])
                if row.get("max_attendees") is not None
                else None,
                restrictions=(row.get("restrictions") or "").strip() or None,
                image_url=(row.get("event_image_url") or "").strip() or None,
                venue=venue_payload,
                sessions=[EventSession(session_start=session_start, session_end=session_end)],
            ).model_dump(mode="json")

            event_payload["place_lat"] = event_api._to_float(row.get("place_lat"))
            event_payload["place_lng"] = event_api._to_float(row.get("place_lng"))
            event_payload["locality_lat"] = event_api._to_float(row.get("locality_lat"))
            event_payload["locality_lng"] = event_api._to_float(row.get("locality_lng"))

            payload.append(event_payload)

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


def _candidate_text(item: dict) -> str:
    return _normalise_text(
        item.get("category_name"),
        item.get("theme_name"),
        item.get("place_name"),
        item.get("name"),
        item.get("event_title"),
        item.get("description"),
    )


def _candidate_role(item: dict) -> str:
    text = _candidate_text(item)
    if _role_overlaps(text, FOOD_TERMS):
        return "food"
    if item.get("candidate_type") == "event" or _role_overlaps(text, EVENT_TERMS):
        return "event"
    if _role_overlaps(text, CULTURE_TERMS):
        return "culture"
    if _role_overlaps(text, OUTDOOR_TERMS):
        return "outdoor"
    return str(item.get("category_name") or item.get("theme_name") or "other").lower()


def _complement_roles(anchor_role: str, slot: str, answers: dict) -> set[str]:
    when = str(answers.get("when") or "")
    intent = str(answers.get("intent") or "")
    atmosphere = str(answers.get("atmosphere") or "")

    if anchor_role == "outdoor":
        roles = {"food", "culture", "event"}
    elif anchor_role == "food":
        roles = {"outdoor", "culture", "event"}
    elif anchor_role in {"culture", "event"}:
        roles = {"food", "outdoor", "culture" if anchor_role == "event" else "event"}
    else:
        roles = {"food", "outdoor", "culture", "event"}

    if slot == "after" and when == "tonight":
        roles = {"food", "event", "culture"}
    if intent in {"catch_up", "group_outing"}:
        roles.add("food")
    if intent == "family_kids":
        roles.update({"outdoor", "culture", "event"})
    if atmosphere == "creative_cultural":
        roles.update({"culture", "event"})
    return roles


def _itinerary_radius_from_answers(answers: dict) -> int:
    radius_m = _radius_from_answers(answers)
    expanded = max(radius_m, min(6000, max(3500, int(radius_m * 1.5))))
    return expanded


def _slot_reason(slot: str, item: dict, anchor_role: str, answers: dict) -> str:
    role = _candidate_role(item)
    distance = item.get("distance_m")
    distance_text = "nearby"
    if isinstance(distance, (int, float)):
        distance_text = "nearby" if distance <= _radius_from_answers(answers) else "a little further away"
    if slot == "before":
        if role == "food":
            return f"Good {distance_text} stop before your main visit."
        if role in {"culture", "event"}:
            return f"Adds a different kind of stop before your main visit."
        return f"Fits your preferences before the main stop."
    if role == "food":
        return f"Good follow-up for food or drinks after your main stop."
    if role in {"culture", "event"}:
        return f"Adds a different follow-up after your main stop."
    if role != anchor_role:
        return f"Balances the plan with a different kind of nearby stop."
    return f"Good follow-up option nearby."


def _anchor_role_bonus(anchor_item: dict, role: str, slot: str) -> int:
    roles = ["food", "culture", "event", "outdoor"]
    if role not in roles:
        return 0
    anchor_seed = str(anchor_item.get("candidate_id") or anchor_item.get("place_id") or anchor_item.get("event_id") or "")
    digest = hashlib.sha256(f"{anchor_seed}:{slot}:role".encode("utf-8")).hexdigest()
    offset = int(digest[:8], 16) % len(roles)
    rotated = roles[offset:] + roles[:offset]
    return max(0, 36 - (rotated.index(role) * 12))


def _itinerary_slot_score(item: dict, anchor_item: dict, slot: str, answers: dict, used_roles: set[str]) -> int:
    anchor_role = _candidate_role(anchor_item)
    role = _candidate_role(item)
    base = int(item.get("confidence") or item.get("planner_score") or 0)
    score = base

    if role in _complement_roles(anchor_role, slot, answers):
        score += 45
        score += _anchor_role_bonus(anchor_item, role, slot)
    if role == anchor_role:
        score -= 120
    if role in used_roles:
        score -= 25

    distance = item.get("distance_m")
    radius_m = _radius_from_answers(answers)
    itinerary_radius_m = _itinerary_radius_from_answers(answers)
    if isinstance(distance, (int, float)):
        if distance <= radius_m:
            score += 10
        elif distance <= itinerary_radius_m:
            score -= min(20, int((distance - radius_m) // 250) * 2)
        else:
            score -= 80

    text = _candidate_text(item)
    if slot == "after" and str(answers.get("when") or "") == "tonight" and _role_overlaps(text, NIGHT_TERMS):
        score += 20
    if "low_cost" in set(answers.get("must_haves") or []) and not _is_free_or_low_cost(item):
        score -= 20
    if "too_noisy" in set(answers.get("avoidances") or []) and _overlaps(text, NOISY_TERMS):
        score -= 25
    return score


def _stable_offset(seed: str, slot: str, size: int) -> int:
    if size <= 1:
        return 0
    digest = hashlib.sha256(f"{seed}:{slot}".encode("utf-8")).hexdigest()
    return (int(digest[-8:], 16) + len(seed)) % size


def _copy_with_anchor_distance(item: dict, anchor_item: dict) -> dict | None:
    anchor_lat, anchor_lng = _candidate_lat_lng(anchor_item)
    item_lat, item_lng = _candidate_lat_lng(item)
    if anchor_lat is None or anchor_lng is None or item_lat is None or item_lng is None:
        return None
    payload = dict(item)
    payload["distance_m"] = _haversine_m(anchor_lat, anchor_lng, item_lat, item_lng)
    return payload


def _rank_slot_candidates(
    candidates: list[dict],
    anchor_item: dict,
    slot: str,
    answers: dict,
    used_roles: set[str],
) -> list[tuple[dict, int]]:
    scored = [(item, _itinerary_slot_score(item, anchor_item, slot, answers, used_roles)) for item in candidates]
    scored.sort(
        key=lambda pair: (
            -pair[1],
            -int(pair[0].get("confidence") or 0),
            pair[0].get("distance_m") or 999999,
            pair[0].get("candidate_id") or "",
        )
    )
    return scored


def _choose_slot_candidate(
    candidates: list[dict],
    anchor_item: dict,
    slot: str,
    answers: dict,
    used_roles: set[str],
) -> dict | None:
    ranked = _rank_slot_candidates(candidates, anchor_item, slot, answers, used_roles)
    if not ranked:
        return None

    anchor_role = _candidate_role(anchor_item)
    non_anchor_role = [pair for pair in ranked if _candidate_role(pair[0]) != anchor_role]
    if non_anchor_role:
        ranked = non_anchor_role

    best_score = ranked[0][1]
    anchor_seed = str(anchor_item.get("candidate_id") or anchor_item.get("place_id") or anchor_item.get("event_id") or "")
    different_role = [
        pair
        for pair in ranked
        if _candidate_role(pair[0]) not in used_roles and pair[1] >= best_score - 40
    ]
    near_best = different_role or [pair for pair in ranked if pair[1] >= best_score - 40]
    choice_pool = near_best[: min(5, len(near_best))]
    return choice_pool[_stable_offset(anchor_seed, slot, len(choice_pool))][0]


def _select_itinerary_extras(ranked: list[dict], anchor_item: dict, answers: dict) -> tuple[dict | None, dict | None]:
    itinerary_radius_m = _itinerary_radius_from_answers(answers)
    candidates: list[dict] = []
    for item in ranked:
        if item.get("candidate_id") == anchor_item.get("candidate_id"):
            continue
        candidate = _copy_with_anchor_distance(item, anchor_item)
        if candidate is not None and candidate["distance_m"] <= itinerary_radius_m:
            candidates.append(candidate)
    if not candidates:
        return None, None

    used_roles = {_candidate_role(anchor_item)}
    before = _choose_slot_candidate(candidates, anchor_item, "before", answers, used_roles)
    if before is None:
        return None, None
    used_roles.add(_candidate_role(before))
    remaining = [item for item in candidates if item.get("candidate_id") != before.get("candidate_id")]
    if not remaining:
        return before, None
    after = _choose_slot_candidate(remaining, anchor_item, "after", answers, used_roles)
    return before, after


def _reason_for(item: dict, answers: dict) -> str:
    location = str(answers.get("location") or "your selected area").replace("_", " ")
    text = _normalise_text(
        item.get("category_name"),
        item.get("theme_name"),
        item.get("place_name"),
        item.get("name"),
        item.get("event_title"),
        item.get("description"),
    )
    reasons: list[str] = []
    intent = str(answers.get("intent") or "")
    atmosphere = str(answers.get("atmosphere") or "")
    must_haves = set(answers.get("must_haves") or [])
    avoidances = set(answers.get("avoidances") or [])

    if _overlaps(text, INTENT_TERMS.get(intent, set())):
        reasons.append(f"matches your {intent.replace('_', ' ')} preference")
    if _overlaps(text, ATMOSPHERE_TERMS.get(atmosphere, set())):
        reasons.append(f"fits a {atmosphere.replace('_', ' ')} atmosphere")
    if "low_cost" in must_haves and _is_free_or_low_cost(item):
        reasons.append("looks low-cost")
    if "seating" in must_haves and _overlaps(text, SEATING_TERMS):
        reasons.append("is likely to have seating")
    if "kids" in must_haves and _overlaps(text, KIDS_TERMS):
        reasons.append("looks suitable for kids")
    if "too_noisy" in avoidances and not _overlaps(text, NOISY_TERMS):
        reasons.append("avoids obviously noisy categories")
    if "too_formal" in avoidances and not _overlaps(text, FORMAL_TERMS):
        reasons.append("does not look overly formal")

    distance = item.get("distance_m")
    if isinstance(distance, (int, float)):
        if distance < 1000:
            reasons.append(f"is close to {location}")
        else:
            reasons.append(f"is within your search area near {location}")

    if not reasons:
        if item.get("candidate_type") == "place":
            return f"Matches your preferences and is near {location}."
        return f"Fits your preferences with a suitable event near {location}."

    return f"{', '.join(reasons[:4]).capitalize()}."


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

    semantic_config = _semantic_config()
    if _env_bool("AI_PLANNER_SEMANTIC_ENABLED", False):
        try:
            if semantic_function_name():
                shortlist_size = max(1, min(semantic_config.shortlist_size, len(candidates)))
                shortlist = candidates[:shortlist_size]
                remaining = candidates[shortlist_size:]
                add_deterministic_scores(candidates, semantic_config)
                semantic_scores = score_with_remote_semantic_lambda(shortlist, answers, semantic_config)
                apply_semantic_scores(shortlist, semantic_scores, semantic_config)
                shortlist.sort(
                    key=lambda item: (
                        -int(item.get("confidence") or 0),
                        -int(item.get("planner_score") or 0),
                        item["distance_m"],
                        item.get("candidate_id") or "",
                    )
                )
                candidates = shortlist + remaining
            else:
                candidates = rerank_candidates(candidates, answers, semantic_config)
        except Exception:
            logger.exception("ai_planner.semantic_rerank_failed")
            add_deterministic_scores(candidates, semantic_config)
            candidates.sort(
                key=lambda item: (
                    -int(item.get("confidence") or 0),
                    -int(item.get("planner_score") or 0),
                    item["distance_m"],
                    item.get("candidate_id") or "",
                )
            )
    else:
        add_deterministic_scores(candidates, semantic_config)
        candidates.sort(
            key=lambda item: (
                -int(item.get("confidence") or 0),
                -int(item.get("planner_score") or 0),
                item["distance_m"],
                item.get("candidate_id") or "",
            )
        )
    for candidate in candidates:
        candidate.pop("_planner_score", None)
    return candidates, _filter_payload(answers, target_types), counts


def _score_single_candidate(candidate: dict, answers: dict) -> dict:
    candidate["_planner_score"] = _score_candidate(candidate, answers)
    candidate["reason"] = _reason_for(candidate, answers)
    semantic_config = _semantic_config()
    if _env_bool("AI_PLANNER_SEMANTIC_ENABLED", False):
        try:
            if semantic_function_name():
                add_deterministic_scores([candidate], semantic_config)
                semantic_scores = score_with_remote_semantic_lambda([candidate], answers, semantic_config)
                apply_semantic_scores([candidate], semantic_scores, semantic_config)
                scored = candidate
            else:
                scored = rerank_candidates([candidate], answers, semantic_config)[0]
        except Exception:
            logger.exception("ai_planner.anchor_semantic_score_failed")
            add_deterministic_scores([candidate], semantic_config)
            scored = candidate
    else:
        add_deterministic_scores([candidate], semantic_config)
        scored = candidate
    scored.pop("_planner_score", None)
    return scored


def _find_anchor(anchor: dict, places: list[dict], public_events: list[dict], community_events: list[dict], answers: dict) -> dict | None:
    anchor_type = anchor.get("type")
    anchor_id = str(anchor.get("id"))
    lat, lng = _location_from_answers(answers)
    if anchor_type == "place":
        for place in places:
            if str(place.get("place_id")) == anchor_id:
                candidate = _add_candidate_metadata(place, "place", lat, lng)
                return _score_single_candidate(candidate, answers) if candidate is not None else None
    if anchor_type == "event":
        source = anchor.get("source")
        for event in [*public_events, *community_events]:
            if str(event.get("event_id")) == anchor_id and (source is None or event.get("source") == source):
                candidate = _add_candidate_metadata(event, "event", lat, lng)
                return _score_single_candidate(candidate, answers) if candidate is not None else None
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

        itinerary_answers = dict(answers)
        itinerary_answers["radius_m"] = _itinerary_radius_from_answers(answers)
        ranked, filter_payload, counts = _rank_candidates(
            places,
            public_events,
            community_events,
            itinerary_answers,
            target_types=["place", "event"],
        )
        before_item, after_item = _select_itinerary_extras(ranked, anchor_item, answers)
        if before_item is not None:
            before_item = _score_single_candidate(before_item, answers)
        if after_item is not None:
            after_item = _score_single_candidate(after_item, answers)
        itinerary_items = []
        if before_item is not None:
            itinerary_items.append(
                {
                    "slot": "before",
                    "item": before_item,
                    "reason": _slot_reason("before", before_item, _candidate_role(anchor_item), answers),
                }
            )
        itinerary_items.append({"slot": "main", "item": anchor_item, "reason": "Selected by user."})
        if after_item is not None:
            itinerary_items.append(
                {
                    "slot": "after",
                    "item": after_item,
                    "reason": _slot_reason("after", after_item, _candidate_role(anchor_item), answers),
                }
            )

        return {
            "anchor": {"type": anchor.get("type"), "id": anchor.get("id"), "data": anchor_item},
            "filter_payload": filter_payload,
            "counts": counts,
            "itinerary": itinerary_items,
        }
