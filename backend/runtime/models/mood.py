"""
ORM models for Epic 3 mood tags.

Tables: mood_tag, place_mood, place_mood_vote
Schema: third_places (PostgreSQL)
"""

from __future__ import annotations

from sqlalchemy import Boolean, Column, Date, DateTime, ForeignKey, Integer, Numeric, String, Text
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func, text

from config import DATABASE_SCHEMA
from database import Base


class MoodTag(Base):
    """A predefined mood option users can submit for a place."""

    __tablename__ = "mood_tag"
    __table_args__ = {"schema": DATABASE_SCHEMA}

    mood_id = Column(Integer, primary_key=True, autoincrement=True)
    mood_name = Column(String, nullable=False, unique=True)
    mood_emoji = Column(String)


class PlaceMood(Base):
    """Daily aggregate mood count for a place and mood tag."""

    __tablename__ = "place_mood"
    __table_args__ = {"schema": DATABASE_SCHEMA}

    place_mood_id = Column(Integer, primary_key=True, autoincrement=True)
    place_id = Column(String, ForeignKey(f"{DATABASE_SCHEMA}.place.place_id"), nullable=False)
    mood_id = Column(Integer, ForeignKey(f"{DATABASE_SCHEMA}.mood_tag.mood_id"), nullable=False)
    vote_count = Column(Integer, nullable=False, default=0)
    mood_date = Column(
        Date,
        nullable=False,
        server_default=text("((NOW() AT TIME ZONE 'Australia/Melbourne')::DATE)"),
    )
    updated_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())

    mood = relationship("MoodTag", lazy="joined")


class PlaceMoodVote(Base):
    """Immutable record of a single mood submission."""

    __tablename__ = "place_mood_vote"
    __table_args__ = {"schema": DATABASE_SCHEMA}

    vote_id = Column(Integer, primary_key=True, autoincrement=True)
    place_id = Column(String, ForeignKey(f"{DATABASE_SCHEMA}.place.place_id"), nullable=False)
    mood_id = Column(Integer, ForeignKey(f"{DATABASE_SCHEMA}.mood_tag.mood_id"), nullable=False)
    confirmed_present = Column(Boolean, nullable=False, default=True)
    user_lat = Column(Numeric(10, 7), nullable=False)
    user_lng = Column(Numeric(10, 7), nullable=False)
    distance_m = Column(Numeric(8, 2), nullable=False)
    melbourne_date = Column(Date, nullable=False)
    created_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())
    source = Column(Text, nullable=False, default="api")

    mood = relationship("MoodTag", lazy="joined")
