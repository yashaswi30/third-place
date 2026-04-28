"""
Database contract tests for Epic 3 mood tag persistence.

These tests keep the ORM metadata and the SQL hardening script aligned with
the daily Melbourne-time aggregation semantics used by the API layer.
"""

from __future__ import annotations

from pathlib import Path

from models.mood import PlaceMood


ROOT_DIR = Path(__file__).resolve().parents[3]
MOOD_MIGRATION = ROOT_DIR / "database" / "scripts" / "iteration2_epic3_mood.sql"


def test_place_mood_date_is_required_in_orm_contract():
    assert PlaceMood.__table__.c.mood_date.nullable is False


def test_mood_migration_enforces_melbourne_date_contract():
    sql = MOOD_MIGRATION.read_text()

    assert "ALTER COLUMN mood_date SET DEFAULT ((NOW() AT TIME ZONE 'Australia/Melbourne')::DATE)" in sql
    assert "ALTER COLUMN mood_date SET NOT NULL" in sql
    assert "WHERE mood_date IS NULL" in sql

