"""Remote semantic scoring client for the AI Planner Lambda."""

from __future__ import annotations

import json
import os
from typing import Any

from ml.ai_planner.semantic_ranker import SemanticConfig, weighted_confidence


def semantic_function_name() -> str | None:
    value = os.getenv("AI_PLANNER_SEMANTIC_FUNCTION_NAME")
    return value.strip() if value and value.strip() else None


def score_with_remote_semantic_lambda(
    candidates: list[dict],
    answers: dict,
    config: SemanticConfig,
) -> dict[str, int]:
    """Call the semantic ranker Lambda and return scores by candidate id."""

    function_name = semantic_function_name()
    if not function_name or not candidates:
        return {}

    try:
        import boto3
    except ImportError as exc:
        raise RuntimeError("boto3 is required to call semantic ranker Lambda") from exc

    payload = {
        "answers": answers,
        "config": {
            "model_name": config.model_name,
        },
        "candidates": [
            {
                "candidate_id": candidate.get("candidate_id"),
                "candidate_type": candidate.get("candidate_type"),
                "place_name": candidate.get("place_name"),
                "name": candidate.get("name"),
                "event_title": candidate.get("event_title"),
                "category_name": candidate.get("category_name"),
                "theme_name": candidate.get("theme_name"),
                "locality_name": candidate.get("locality_name"),
                "description": candidate.get("description") or candidate.get("place_description"),
                "place_address": candidate.get("place_address"),
                "event_location": candidate.get("event_location"),
                "price": candidate.get("price"),
                "price_min": candidate.get("price_min"),
                "price_max": candidate.get("price_max"),
                "is_free": candidate.get("is_free"),
                "is_all_ages": candidate.get("is_all_ages"),
                "venue": candidate.get("venue"),
                "sessions": candidate.get("sessions"),
            }
            for candidate in candidates
            if candidate.get("candidate_id") is not None
        ],
    }

    client = boto3.client("lambda")
    response = client.invoke(
        FunctionName=function_name,
        InvocationType="RequestResponse",
        Payload=json.dumps(payload).encode("utf-8"),
    )
    raw_body = response["Payload"].read()
    response_payload: dict[str, Any] = json.loads(raw_body.decode("utf-8"))
    if "errorMessage" in response_payload:
        raise RuntimeError(str(response_payload["errorMessage"]))

    scores = response_payload.get("scores")
    if not isinstance(scores, list):
        return {}

    result: dict[str, int] = {}
    for item in scores:
        if not isinstance(item, dict):
            continue
        candidate_id = item.get("candidate_id")
        semantic_score = item.get("semantic_score")
        if candidate_id is None or not isinstance(semantic_score, int):
            continue
        result[str(candidate_id)] = max(0, min(100, semantic_score))
    return result


def apply_semantic_scores(
    candidates: list[dict],
    semantic_scores_by_id: dict[str, int],
    config: SemanticConfig,
) -> None:
    for candidate in candidates:
        candidate_id = str(candidate.get("candidate_id"))
        semantic_score = semantic_scores_by_id.get(candidate_id)
        if semantic_score is None:
            continue
        candidate["semantic_score"] = semantic_score
        candidate["confidence"] = weighted_confidence(candidate["planner_score"], semantic_score, config)
