"""Tests for AI Planner semantic helper functions."""

from __future__ import annotations

from ml.ai_planner.semantic_ranker import (
    SemanticConfig,
    normalize_planner_score,
    normalize_semantic_score,
    weighted_confidence,
)
from ml.ai_planner.text_builder import build_candidate_text, build_query_text


def test_normalized_scores_are_clamped_to_display_range():
    assert normalize_planner_score(-999) == 0
    assert normalize_planner_score(999) == 100
    assert normalize_semantic_score(-5) == 0
    assert normalize_semantic_score(5) == 100


def test_weighted_confidence_uses_normalized_planner_and_semantic_scores():
    config = SemanticConfig(planner_weight=0.5, semantic_weight=0.5)

    assert weighted_confidence(84, 78, config) == 81


def test_weighted_confidence_falls_back_to_planner_score_without_semantic_score():
    config = SemanticConfig(planner_weight=0.5, semantic_weight=0.5)

    assert weighted_confidence(84, None, config) == 84


def test_text_builders_include_relevant_answer_and_candidate_fields():
    query_text = build_query_text(
        {
            "intent": "study_work",
            "atmosphere": "calm_quiet",
            "must_haves": ["seating"],
            "avoidances": ["too_noisy"],
            "when": "this_afternoon",
            "location": "carlton",
        }
    )
    candidate_text = build_candidate_text(
        {
            "candidate_type": "place",
            "place_name": "Carlton Library",
            "category_name": "library",
            "theme_name": "Community Use",
            "description": "Quiet public library with study desks.",
        }
    )

    assert "study or work" in query_text
    assert "calm and quiet" in query_text
    assert "seating available" in query_text
    assert "avoid noisy places" in query_text
    assert "Carlton Library" in candidate_text
    assert "library" in candidate_text
    assert "Quiet public library" in candidate_text
