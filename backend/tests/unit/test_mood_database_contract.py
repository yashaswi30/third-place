"""Database contract tests for Epic 3 mood tag persistence.

These tests keep backend ORM metadata aligned with the existing production
RDS schema. The backend must adapt to the database owned by the data team; it
must not depend on local migration files or tables that are not present in RDS.
"""

from __future__ import annotations

import models.mood as mood_models
from models.mood import MoodTag, PlaceMood


def test_place_mood_date_is_required_in_orm_contract():
    assert PlaceMood.__table__.c.mood_date.nullable is False


def test_mood_tag_model_matches_existing_rds_columns():
    assert set(MoodTag.__table__.c.keys()) == {"mood_id", "mood_name"}


def test_place_mood_model_matches_existing_rds_columns():
    assert set(PlaceMood.__table__.c.keys()) == {
        "place_mood_id",
        "place_id",
        "mood_id",
        "vote_count",
        "mood_date",
        "updated_at",
    }


def test_backend_does_not_model_nonexistent_vote_table():
    assert not hasattr(mood_models, "PlaceMoodVote")

