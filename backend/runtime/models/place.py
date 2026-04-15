"""
ORM models for the core place data.

Tables: theme, category, business_status, place
Schema: third_places (PostgreSQL)
"""

from sqlalchemy import Column, ForeignKey, Integer, String
from sqlalchemy.orm import relationship

from config import DATABASE_SCHEMA
from database import Base


class Theme(Base):
    """Top-level classification grouping related categories."""

    __tablename__ = "theme"
    __table_args__ = {"schema": DATABASE_SCHEMA}

    theme_id = Column(Integer, primary_key=True, autoincrement=True)
    theme_name = Column(String, nullable=False)

    categories = relationship("Category", back_populates="theme", lazy="selectin")


class Category(Base):
    """Specific place type (e.g. park, library, cafe) under a theme."""

    __tablename__ = "category"
    __table_args__ = {"schema": DATABASE_SCHEMA}

    category_id = Column(Integer, primary_key=True, autoincrement=True)
    theme_id = Column(Integer, ForeignKey(f"{DATABASE_SCHEMA}.theme.theme_id"), nullable=False)
    category_name = Column(String, nullable=False)

    theme = relationship("Theme", back_populates="categories", lazy="joined")


class BusinessStatus(Base):
    """Operational status of a place (OPERATIONAL, CLOSED_TEMPORARILY)."""

    __tablename__ = "business_status"
    __table_args__ = {"schema": DATABASE_SCHEMA}

    status_id = Column(Integer, primary_key=True, autoincrement=True)
    status = Column(String, nullable=False)


class Place(Base):
    """
    Core entity representing a third place with Google Maps data.

    The `coords` column is a PostGIS geometry but is NOT mapped here
    because we read lat/lng as varchar and only use PostGIS functions
    in raw SQL for spatial queries.
    """

    __tablename__ = "place"
    __table_args__ = {"schema": DATABASE_SCHEMA}

    place_id = Column(String, primary_key=True)
    place_name = Column(String)
    place_address = Column(String)
    place_google_maps_url = Column(String)
    place_lat = Column(String)
    place_lng = Column(String)
    place_rating = Column(String)
    place_total_reviews = Column(String)
    place_phone = Column(String)
    place_website = Column(String)
    place_description = Column(String)
    place_hours_mon = Column(String)
    place_hours_tue = Column(String)
    place_hours_wed = Column(String)
    place_hours_thu = Column(String)
    place_hours_fri = Column(String)
    place_hours_sat = Column(String)
    place_hours_sun = Column(String)
    place_first_photo_ref = Column(String)

    locality_id = Column(Integer, ForeignKey(f"{DATABASE_SCHEMA}.locality.locality_id"))
    category_id = Column(Integer, ForeignKey(f"{DATABASE_SCHEMA}.category.category_id"))
    status_id = Column(Integer, ForeignKey(f"{DATABASE_SCHEMA}.business_status.status_id"))

    locality = relationship("Locality", lazy="joined")
    category = relationship("Category", lazy="joined")
    business_status = relationship("BusinessStatus", lazy="joined")
