"""
ORM models for geographic entities.

Tables: municipality, locality
Schema: third_places (PostgreSQL)
"""

from sqlalchemy import Column, ForeignKey, Integer, String
from sqlalchemy.orm import relationship

from config import DATABASE_SCHEMA
from database import Base


class Municipality(Base):
    """Top-level administrative boundary (e.g. City of Melbourne)."""

    __tablename__ = "municipality"
    __table_args__ = {"schema": DATABASE_SCHEMA}

    municipality_id = Column(Integer, primary_key=True, autoincrement=True)
    name = Column(String, nullable=False)

    localities = relationship("Locality", back_populates="municipality", lazy="selectin")


class Locality(Base):
    """
    A suburb or named area within a municipality.

    The `centroid` and `boundary` columns are PostGIS geometries.
    They are not mapped here; spatial queries use raw SQL.
    """

    __tablename__ = "locality"
    __table_args__ = {"schema": DATABASE_SCHEMA}

    locality_id = Column(Integer, primary_key=True, autoincrement=True)
    municipality_id = Column(
        Integer,
        ForeignKey(f"{DATABASE_SCHEMA}.municipality.municipality_id"),
        nullable=False,
    )
    locality_name = Column(String, nullable=False)
    postcode = Column(String, nullable=False)

    municipality = relationship("Municipality", back_populates="localities", lazy="joined")
