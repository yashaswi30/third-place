"""
ORM models for public amenities.

Tables: furniture_model, street_furniture, public_toilet
Schema: third_places (PostgreSQL)

These tables use PostGIS geometry columns for spatial queries.
The `coords` column is intentionally NOT mapped to an ORM attribute;
spatial lookups are handled via raw SQL + ST_DWithin.
"""

from sqlalchemy import Boolean, Column, ForeignKey, Integer, Numeric, String
from sqlalchemy.orm import relationship

from config import DATABASE_SCHEMA
from database import Base


class FurnitureModel(Base):
    """Catalogue entry for a street furniture model/type."""

    __tablename__ = "furniture_model"
    __table_args__ = {"schema": DATABASE_SCHEMA}

    model_id = Column(Integer, primary_key=True, autoincrement=True)
    model_no = Column(String)
    model_descr = Column(String)


class StreetFurniture(Base):
    """
    Individual piece of street furniture (seat, drinking fountain, BBQ, etc.).

    asset_type values: Seat, Drinking Fountain, Picnic Setting, Barbeque
    """

    __tablename__ = "street_furniture"
    __table_args__ = {"schema": DATABASE_SCHEMA}

    gis_id = Column(Integer, primary_key=True)
    model_id = Column(Integer, ForeignKey(f"{DATABASE_SCHEMA}.furniture_model.model_id"))
    locality_id = Column(Integer, ForeignKey(f"{DATABASE_SCHEMA}.locality.locality_id"))
    asset_type = Column(String, nullable=False)
    location_desc = Column(String)
    condition_rating = Column(Numeric)

    model = relationship("FurnitureModel", lazy="joined")


class PublicToilet(Base):
    """Public toilet with accessibility metadata."""

    __tablename__ = "public_toilet"
    __table_args__ = {"schema": DATABASE_SCHEMA}

    toilet_id = Column(Integer, primary_key=True, autoincrement=True)
    locality_id = Column(Integer, ForeignKey(f"{DATABASE_SCHEMA}.locality.locality_id"))
    female = Column(Boolean)
    male = Column(Boolean)
    wheelchair = Column(Boolean)
    baby_facil = Column(Boolean)
    address = Column(String)
    other_info = Column(String)
