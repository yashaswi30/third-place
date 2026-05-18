"""Semantic reranking for AI Planner candidates."""

from __future__ import annotations

import hashlib
from dataclasses import dataclass
from typing import Protocol

from ml.ai_planner.text_builder import build_candidate_text, build_query_text


DEFAULT_MODEL_NAME = "BAAI/bge-small-en-v1.5"

_MODEL_CACHE = {}
_EMBEDDING_CACHE: dict[tuple[str, str, str], object] = {}


class Embedder(Protocol):
    def encode(self, texts, normalize_embeddings: bool = True, show_progress_bar: bool = False):
        ...


@dataclass(frozen=True)
class SemanticConfig:
    model_name: str = DEFAULT_MODEL_NAME
    planner_weight: float = 0.5
    semantic_weight: float = 0.5
    shortlist_size: int = 50


def _text_hash(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def get_model(model_name: str = DEFAULT_MODEL_NAME):
    """Load and cache the sentence-transformers model lazily."""

    if model_name not in _MODEL_CACHE:
        try:
            from sentence_transformers import SentenceTransformer
        except ImportError as exc:
            raise RuntimeError("sentence-transformers is not installed") from exc
        _MODEL_CACHE[model_name] = SentenceTransformer(model_name)
    return _MODEL_CACHE[model_name]


def normalize_planner_score(raw_score: float) -> int:
    """Normalize deterministic planner score into a stable 0-100 range."""

    lower_bound = -60.0
    upper_bound = 150.0
    normalized = ((raw_score - lower_bound) / (upper_bound - lower_bound)) * 100
    return round(max(0.0, min(100.0, normalized)))


def normalize_semantic_score(raw_similarity: float) -> int:
    """Normalize cosine similarity into a 0-100 display score."""

    normalized = ((raw_similarity + 1.0) / 2.0) * 100
    return round(max(0.0, min(100.0, normalized)))


def weighted_confidence(planner_score: int, semantic_score: int | None, config: SemanticConfig) -> int:
    if semantic_score is None:
        return planner_score

    planner_weight = max(0.0, config.planner_weight)
    semantic_weight = max(0.0, config.semantic_weight)
    total = planner_weight + semantic_weight
    if total <= 0:
        return planner_score

    return round(((planner_score * planner_weight) + (semantic_score * semantic_weight)) / total)


def _as_matrix(embeddings) -> np.ndarray:
    import numpy as np

    matrix = np.asarray(embeddings, dtype=np.float32)
    if matrix.ndim == 1:
        matrix = matrix.reshape(1, -1)
    return matrix


def _cosine_scores(query_embedding, candidate_embeddings) -> np.ndarray:
    import numpy as np

    query = np.asarray(query_embedding, dtype=np.float32)
    if query.ndim == 2:
        if query.shape[0] != 1:
            raise ValueError(f"Expected one query embedding, got shape {query.shape}")
        query = query[0]
    candidates = _as_matrix(candidate_embeddings)
    query_norm = np.linalg.norm(query)
    candidate_norms = np.linalg.norm(candidates, axis=1, keepdims=True)
    if query_norm == 0:
        return np.zeros(candidates.shape[0], dtype=np.float32)
    candidate_norms[candidate_norms == 0] = 1
    return (candidates / candidate_norms) @ (query / query_norm)


def _candidate_embedding(candidate: dict, candidate_text: str, model_name: str, embedder: Embedder) -> np.ndarray:
    import numpy as np

    cache_key = (model_name, str(candidate.get("candidate_id") or ""), _text_hash(candidate_text))
    cached = _EMBEDDING_CACHE.get(cache_key)
    if cached is not None:
        return cached
    embedding = np.asarray(
        embedder.encode(candidate_text, normalize_embeddings=True, show_progress_bar=False),
        dtype=np.float32,
    )
    _EMBEDDING_CACHE[cache_key] = embedding
    return embedding


def add_deterministic_scores(candidates: list[dict], config: SemanticConfig) -> None:
    for candidate in candidates:
        planner_score = normalize_planner_score(float(candidate.get("_planner_score", 0)))
        candidate["planner_score"] = planner_score
        candidate["semantic_score"] = None
        candidate["confidence"] = weighted_confidence(planner_score, None, config)


def semantic_scores_for_candidates(
    candidates: list[dict],
    answers: dict,
    config: SemanticConfig,
    embedder: Embedder | None = None,
) -> dict[str, int]:
    """Return normalized semantic scores keyed by candidate id."""

    if not candidates:
        return {}

    import numpy as np

    model = embedder or get_model(config.model_name)
    query_embedding = model.encode(build_query_text(answers), normalize_embeddings=True, show_progress_bar=False)
    candidate_texts = [build_candidate_text(candidate) for candidate in candidates]
    candidate_embeddings = np.vstack(
        [
            _candidate_embedding(candidate, candidate_text, config.model_name, model)
            for candidate, candidate_text in zip(candidates, candidate_texts, strict=False)
        ]
    )
    raw_scores = _cosine_scores(query_embedding, candidate_embeddings)
    return {
        str(candidate.get("candidate_id")): normalize_semantic_score(float(raw_similarity))
        for candidate, raw_similarity in zip(candidates, raw_scores, strict=False)
        if candidate.get("candidate_id") is not None
    }


def rerank_candidates(
    candidates: list[dict],
    answers: dict,
    config: SemanticConfig,
    embedder: Embedder | None = None,
) -> list[dict]:
    """Rerank candidates with a normalized planner/semantic confidence score."""

    if not candidates:
        return candidates

    add_deterministic_scores(candidates, config)
    shortlist_size = max(1, min(config.shortlist_size, len(candidates)))
    shortlist = candidates[:shortlist_size]
    remaining = candidates[shortlist_size:]

    semantic_scores_by_id = semantic_scores_for_candidates(shortlist, answers, config, embedder=embedder)

    for candidate in shortlist:
        semantic_score = semantic_scores_by_id.get(str(candidate.get("candidate_id")))
        if semantic_score is None:
            continue
        candidate["semantic_score"] = semantic_score
        candidate["confidence"] = weighted_confidence(candidate["planner_score"], semantic_score, config)

    shortlist.sort(
        key=lambda item: (
            -int(item.get("confidence") or 0),
            -int(item.get("planner_score") or 0),
            int(item.get("distance_m") or 0),
            item.get("candidate_id") or "",
        )
    )
    return shortlist + remaining
