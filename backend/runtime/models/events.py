"""ORM models for event-related tables.

Tables: public_event, event_session, ef_venue, place_venue_map,
bookable_venue, community_event
Schema: third_places (PostgreSQL)
"""

from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Integer, Numeric, String, Text
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from config import DATABASE_SCHEMA
from database import Base


class EfVenue(Base):
    """Venue extracted from Eventfinda public event data."""

    __tablename__ = "ef_venue"
    __table_args__ = {"schema": DATABASE_SCHEMA}

    venue_id = Column(Integer, primary_key=True, autoincrement=True)
    locality_id = Column(Integer, ForeignKey(f"{DATABASE_SCHEMA}.locality.locality_id"))
    venue_name = Column(String, nullable=False)
    venue_address = Column(String)
    venue_lat = Column(Numeric(10, 7))
    venue_lng = Column(Numeric(10, 7))

    locality = relationship("Locality", lazy="joined")


class PublicEvent(Base):
    """Public event imported from Eventfinda."""

    __tablename__ = "public_event"
    __table_args__ = {"schema": DATABASE_SCHEMA}

    pub_event_id = Column(Integer, primary_key=True, autoincrement=True)
    ef_event_id = Column(Integer, nullable=False, unique=True)
    venue_id = Column(Integer, ForeignKey(f"{DATABASE_SCHEMA}.ef_venue.venue_id"))
    category_name = Column(String)
    sub_category_name = Column(String)
    name = Column(String, nullable=False)
    url = Column(Text)
    description = Column(Text)
    datetime_summary = Column(String)
    is_free = Column(Boolean, nullable=False, default=False)
    price_min = Column(Numeric(10, 2))
    price_max = Column(Numeric(10, 2))
    is_cancelled = Column(Boolean, nullable=False, default=False)
    is_sold_out = Column(Boolean, nullable=False, default=False)
    restrictions = Column(String)
    image_url = Column(Text)
    ingested_at = Column(DateTime, nullable=False, server_default=func.now())

    venue = relationship("EfVenue", lazy="joined")


class EventSession(Base):
    """Scheduled session for a public event."""

    __tablename__ = "event_session"
    __table_args__ = {"schema": DATABASE_SCHEMA}

    session_id = Column(Integer, primary_key=True, autoincrement=True)
    ef_event_id = Column(
        Integer,
        ForeignKey(f"{DATABASE_SCHEMA}.public_event.ef_event_id"),
        nullable=False,
    )
    session_start = Column(DateTime)
    session_end = Column(DateTime)


class PlaceVenueMap(Base):
    """Bridge table linking Eventfinda venues to third places."""

    __tablename__ = "place_venue_map"
    __table_args__ = {"schema": DATABASE_SCHEMA}

    map_id = Column(Integer, primary_key=True, autoincrement=True)
    place_id = Column(String, ForeignKey(f"{DATABASE_SCHEMA}.place.place_id"), nullable=False)
    venue_id = Column(Integer, ForeignKey(f"{DATABASE_SCHEMA}.ef_venue.venue_id"), nullable=False)
    distance_m = Column(Numeric(6, 1))
    match_method = Column(String, nullable=False, default="coordinate")
    created_at = Column(DateTime, nullable=False, server_default=func.now())


class BookableVenue(Base):
    """Bookable public venue from City of Melbourne data."""

    __tablename__ = "bookable_venue"
    __table_args__ = {"schema": DATABASE_SCHEMA}

    book_venue_id = Column(Integer, primary_key=True, autoincrement=True)
    locality_id = Column(Integer, ForeignKey(f"{DATABASE_SCHEMA}.locality.locality_id"))
    venue_name = Column(String, nullable=False)
    area_sqm = Column(Numeric(10, 2))
    lat = Column(Numeric(10, 7))
    lng = Column(Numeric(10, 7))
    bookable = Column(Boolean, nullable=False, default=False)
    event_allowed = Column(Boolean, nullable=False, default=False)
    sport_allowed = Column(Boolean, nullable=False, default=False)
    wedding_allowed = Column(Boolean, nullable=False, default=False)
    training_allowed = Column(Boolean, nullable=False, default=False)
    promotion = Column(Boolean, nullable=False, default=False)
    no_smoking = Column(Boolean, nullable=False, default=False)
    dog_prohibited = Column(Boolean, nullable=False, default=False)
    dog_off_leash = Column(Boolean, nullable=False, default=False)

    locality = relationship("Locality", lazy="joined")


class CommunityEvent(Base):
    """Community-created event stored in the database."""

    __tablename__ = "community_event"
    __table_args__ = {"schema": DATABASE_SCHEMA}

    event_id = Column(Integer, primary_key=True, autoincrement=True)
    book_venue_id = Column(
        Integer,
        ForeignKey(f"{DATABASE_SCHEMA}.bookable_venue.book_venue_id"),
    )
    place_id = Column(String, ForeignKey(f"{DATABASE_SCHEMA}.place.place_id"))
    locality_id = Column(Integer, ForeignKey(f"{DATABASE_SCHEMA}.locality.locality_id"), nullable=False)
    category_name = Column(String)
    event_title = Column(String, nullable=False)
    event_desc = Column(Text)
    datetime_summary = Column(String)
    event_start_time = Column(DateTime, nullable=False)
    event_end_time = Column(DateTime, nullable=False)
    is_free = Column(Boolean)
    price = Column(Numeric(10, 2))
    restrictions = Column(String)
    max_attendees = Column(Integer)
    event_status = Column(String, nullable=False, default="active")
    created_at = Column(DateTime, nullable=False, server_default=func.now())
    is_cancelled = Column(Boolean)
    event_image_url = Column(String)
    category_name = Column(String)
    is_free = Column(Boolean)
    price = Column(Numeric(10, 2))
    restrictions = Column(Text)

    bookable_venue = relationship("BookableVenue", lazy="joined")
    locality = relationship("Locality", lazy="joined")
    place = relationship("Place", lazy="joined")
