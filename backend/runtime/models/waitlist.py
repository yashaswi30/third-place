"""
ORM model for the waitlist table.

This table must be created in the database before use:

    CREATE TABLE third_places.waitlist (
        id         SERIAL PRIMARY KEY,
        suburb     VARCHAR NOT NULL,
        postcode   VARCHAR NOT NULL,
        email      VARCHAR,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    );
"""

from sqlalchemy import Column, DateTime, Integer, String, func

from config import DATABASE_SCHEMA
from database import Base


class Waitlist(Base):
    """User-submitted demand signal for unsupported suburbs."""

    __tablename__ = "waitlist"
    __table_args__ = {"schema": DATABASE_SCHEMA}

    id = Column(Integer, primary_key=True, autoincrement=True)
    suburb = Column(String, nullable=False)
    postcode = Column(String, nullable=False)
    email = Column(String, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
