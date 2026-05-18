"""Container Lambda handler for AI Planner semantic scoring."""

from __future__ import annotations

import json
from typing import Any

from ml.ai_planner.semantic_ranker import DEFAULT_MODEL_NAME, SemanticConfig, semantic_scores_for_candidates


def _response(status_code: int, payload: dict) -> dict:
    return {
        "statusCode": status_code,
        "headers": {"Content-Type": "application/json"},
        "body": json.dumps(payload),
    }


def _event_payload(event: dict) -> dict:
    if "body" not in event:
        return event
    body = event.get("body")
    if isinstance(body, dict):
        return body
    if isinstance(body, str) and body:
        return json.loads(body)
    return {}


def handler(event: dict, context: Any) -> dict:
    payload = _event_payload(event)
    answers = payload.get("answers")
    candidates = payload.get("candidates")
    raw_config = payload.get("config") if isinstance(payload.get("config"), dict) else {}

    if not isinstance(answers, dict):
        return _response(400, {"message": "Request must include answers."})
    if not isinstance(candidates, list):
        return _response(400, {"message": "Request must include candidates."})

    config = SemanticConfig(model_name=str(raw_config.get("model_name") or DEFAULT_MODEL_NAME))
    valid_candidates = [candidate for candidate in candidates if isinstance(candidate, dict)]
    scores_by_id = semantic_scores_for_candidates(valid_candidates, answers, config)

    return {
        "scores": [
            {"candidate_id": candidate_id, "semantic_score": semantic_score}
            for candidate_id, semantic_score in scores_by_id.items()
        ]
    }
