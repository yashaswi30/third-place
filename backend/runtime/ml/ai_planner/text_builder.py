"""Text builders for AI Planner semantic scoring."""

from __future__ import annotations

from typing import Any


INTENT_LABELS = {
    "quiet_time": "quiet time, calm place, low noise, relaxing",
    "study_work": "study or work, focus, laptop friendly, quiet, productive",
    "catch_up": "casual catch up, conversation, relaxed social time",
    "group_outing": "group outing, lively social activity, friends",
    "family_kids": "family friendly, children, kids activities",
    "event_activity": "event or activity, scheduled experience",
    "discover_new": "discover something new, cultural, interesting, exploratory",
}

ATMOSPHERE_LABELS = {
    "calm_quiet": "calm and quiet",
    "cosy_relaxed": "cosy and relaxed",
    "social_comfortable": "social and comfortable",
    "busy_lively": "busy and lively",
    "creative_cultural": "creative and cultural",
    "outdoors_open": "outdoors and open",
}

MUST_HAVE_LABELS = {
    "low_cost": "low cost or free",
    "seating": "seating available",
    "toilets": "toilets nearby",
    "kids": "suitable for kids",
    "accessible": "accessible and easy to move around",
}

AVOIDANCE_LABELS = {
    "too_noisy": "avoid noisy places",
    "too_crowded": "avoid crowded places",
    "too_expensive": "avoid expensive options",
    "too_formal": "avoid formal settings",
    "too_much_walking": "avoid too much walking",
}


def _clean(value: Any) -> str:
    if value is None:
        return ""
    return str(value).strip()


def _join_parts(parts: list[Any]) -> str:
    return " | ".join(part for part in (_clean(value) for value in parts) if part)


def build_candidate_text(candidate: dict) -> str:
    """Build stable text for embedding a place/event candidate."""

    venue = candidate.get("venue") if isinstance(candidate.get("venue"), dict) else {}
    sessions = candidate.get("sessions") if isinstance(candidate.get("sessions"), list) else []
    session_text = " ".join(
        _join_parts([session.get("session_start"), session.get("session_end")])
        for session in sessions
        if isinstance(session, dict)
    )

    return _join_parts(
        [
            candidate.get("place_name"),
            candidate.get("name"),
            candidate.get("event_title"),
            candidate.get("candidate_type"),
            candidate.get("category_name"),
            candidate.get("theme_name"),
            candidate.get("place_address"),
            candidate.get("event_location"),
            candidate.get("locality_name"),
            candidate.get("description"),
            candidate.get("datetime_summary"),
            candidate.get("price"),
            candidate.get("price_min"),
            candidate.get("price_max"),
            "free" if candidate.get("is_free") is True else "",
            "all ages" if candidate.get("is_all_ages") is True else "",
            venue.get("venue_name"),
            venue.get("venue_address"),
            session_text,
        ]
    )


def build_query_text(answers: dict) -> str:
    """Build semantic query text from questionnaire answer keys."""

    must_haves = answers.get("must_haves") or []
    avoidances = answers.get("avoidances") or []
    must_have_text = ", ".join(MUST_HAVE_LABELS.get(value, str(value)) for value in must_haves)
    avoidance_text = ", ".join(AVOIDANCE_LABELS.get(value, str(value)) for value in avoidances)

    return _join_parts(
        [
            f"intent: {INTENT_LABELS.get(str(answers.get('intent') or ''), answers.get('intent'))}",
            f"atmosphere: {ATMOSPHERE_LABELS.get(str(answers.get('atmosphere') or ''), answers.get('atmosphere'))}",
            f"must haves: {must_have_text}" if must_have_text else "",
            f"avoidances: {avoidance_text}" if avoidance_text else "",
            f"when: {answers.get('when')}",
            f"location: {str(answers.get('location') or '').replace('_', ' ')}",
        ]
    )
