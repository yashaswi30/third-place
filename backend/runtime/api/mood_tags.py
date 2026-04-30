"""
Route handlers for Epic 3 mood tag endpoints.

Endpoints:
  GET  /api/mood-tags
  GET  /api/places/<place_id>/mood-tags
  POST /api/places/<place_id>/mood-tags
"""

from __future__ import annotations

from datetime import date, datetime
from zoneinfo import ZoneInfo

from aws_lambda_powertools import Logger
from aws_lambda_powertools.event_handler import APIGatewayHttpResolver
from aws_lambda_powertools.event_handler.exceptions import BadRequestError, ForbiddenError, NotFoundError
from pydantic import ValidationError
from sqlalchemy import bindparam, text

from config import DATABASE_SCHEMA
from database import SessionLocal
from models.mood import MoodTag
from models.place import Place
from schemas.mood import (
    MoodTagOption,
    MoodTagSubmitRequest,
    MoodTagSubmitResponse,
    MoodTagSummary,
)

logger = Logger(child=True)

MELBOURNE_TZ = ZoneInfo("Australia/Melbourne")
MOOD_SUBMISSION_RADIUS_M = 200.0
API_TO_DB_MOOD_NAME = {
    "lively": "Lively",
    "quiet": "Quiet",
    "cozy": "Cosy",
    "studious": "Studious",
    "outdoorsy": "Outdoorsy",
    "social": "Social",
    "creative": "Creative",
    "relaxed": "Relaxed",
}
DB_TO_API_MOOD_NAME = {
    db_name.lower(): api_name for api_name, db_name in API_TO_DB_MOOD_NAME.items()
}


def melbourne_today(now: datetime | None = None) -> date:
    """Return the current calendar date in Melbourne."""
    current = now or datetime.now(tz=MELBOURNE_TZ)
    if current.tzinfo is None:
        current = current.replace(tzinfo=MELBOURNE_TZ)
    return current.astimezone(MELBOURNE_TZ).date()


def row_value(row: object, key: str):
    """Read a SQLAlchemy row value by attribute or mapping key."""
    if hasattr(row, key):
        return getattr(row, key)
    mapping = getattr(row, "_mapping", None)
    if mapping is not None and key in mapping:
        return mapping[key]
    if isinstance(row, dict):
        return row[key]
    raise AttributeError(key)


def normalize_api_mood_name(value: str) -> str:
    """Normalize mood names exposed by the frontend API contract."""
    return value.strip().lower()


def db_mood_to_api(value: str) -> str:
    """Convert a database mood name to the stable frontend API name."""
    normalized = value.strip().lower()
    return DB_TO_API_MOOD_NAME.get(normalized, normalized)


def api_mood_to_db(value: str) -> str | None:
    """Convert a frontend API mood name to the production database name."""
    return API_TO_DB_MOOD_NAME.get(normalize_api_mood_name(value))


def api_moods_to_db(values: list[str]) -> list[str]:
    """Convert recognized frontend mood filters to database mood names."""
    return [db_name for value in values if (db_name := api_mood_to_db(value)) is not None]


def mood_summary_from_rows(rows: list[object]) -> list[MoodTagSummary]:
    """Convert raw aggregate rows into API mood summaries."""
    return [
        MoodTagSummary(
            tag_name=db_mood_to_api(row_value(row, "mood_name")),
            mood_emoji=None,
            count=int(row_value(row, "count") or 0),
        )
        for row in rows
    ]


def fetch_active_mood_summaries(
    session,
    place_ids: list[str],
    current_date: date | None = None,
) -> dict[str, list[MoodTagSummary]]:
    """Return active mood summaries grouped by place id."""
    if not place_ids:
        return {}

    schema = DATABASE_SCHEMA
    sql = text(f"""
        SELECT
            pm.place_id,
            mt.mood_name,
            pm.vote_count AS count
        FROM {schema}.place_mood pm
        JOIN {schema}.mood_tag mt ON mt.mood_id = pm.mood_id
        WHERE pm.place_id IN :place_ids
          AND pm.mood_date = :mood_date
          AND pm.vote_count > 0
        ORDER BY pm.vote_count DESC, mt.mood_name
    """).bindparams(bindparam("place_ids", expanding=True))

    rows = session.execute(
        sql,
        {"place_ids": place_ids, "mood_date": current_date or melbourne_today()},
    ).fetchall()

    grouped: dict[str, list[MoodTagSummary]] = {place_id: [] for place_id in place_ids}
    for row in rows:
        grouped.setdefault(row_value(row, "place_id"), []).append(
            MoodTagSummary(
                tag_name=db_mood_to_api(row_value(row, "mood_name")),
                mood_emoji=None,
                count=int(row_value(row, "count") or 0),
            )
        )
    return grouped


def parse_mood_filter(value: str | None) -> list[str]:
    """Parse comma-separated mood query values into canonical names."""
    if not value:
        return []
    return [normalize_api_mood_name(part) for part in value.split(",") if part.strip()]


def register(app: APIGatewayHttpResolver) -> None:
    """Attach mood tag routes to the Powertools resolver."""

    @app.get("/api/mood-tags")
    def list_mood_tags() -> list[dict]:
        """Return all predefined mood tag options."""
        session = SessionLocal()
        try:
            tags = session.query(MoodTag).order_by(MoodTag.mood_id).all()
            return [
                MoodTagOption(
                    mood_id=tag.mood_id,
                    mood_name=db_mood_to_api(tag.mood_name),
                    mood_emoji=None,
                ).model_dump()
                for tag in tags
            ]
        finally:
            session.close()

    @app.get("/api/places/<place_id>/mood-tags")
    def get_place_mood_tags(place_id: str) -> list[dict]:
        """Return today's active mood tag counts for one place."""
        session = SessionLocal()
        try:
            place = session.query(Place).filter(Place.place_id == place_id).first()
            if not place:
                raise NotFoundError(f"Place with id {place_id} not found")

            summaries = fetch_active_mood_summaries(session, [place_id]).get(place_id, [])
            return [summary.model_dump() for summary in summaries]
        finally:
            session.close()

    @app.post("/api/places/<place_id>/mood-tags")
    def submit_place_mood_tag(place_id: str) -> dict:
        """Submit a mood tag for a place after geolocation validation."""
        try:
            request = MoodTagSubmitRequest.model_validate(app.current_event.json_body or {})
        except ValidationError as exc:
            raise BadRequestError(str(exc))

        session = SessionLocal()
        try:
            place = session.query(Place).filter(Place.place_id == place_id).first()
            if not place:
                raise NotFoundError(f"Place with id {place_id} not found")

            db_mood_name = api_mood_to_db(request.tag_name)
            if db_mood_name is None:
                raise BadRequestError(f"Invalid mood tag: {request.tag_name}")

            mood = session.query(MoodTag).filter(MoodTag.mood_name == db_mood_name).first()
            if not mood:
                raise BadRequestError(f"Invalid mood tag: {request.tag_name}")

            distance_m = _distance_to_place_m(session, place_id, request.user_lat, request.user_lng)
            if distance_m is None:
                raise BadRequestError("Place coordinates are not available.")
            if distance_m < MOOD_SUBMISSION_RADIUS_M:
                raise ForbiddenError("You must be at the place to submit a mood tag.")

            today = melbourne_today()
            count = _upsert_daily_mood_aggregate(
                session=session,
                place_id=place_id,
                mood_id=mood.mood_id,
                melbourne_date=today,
            )
            session.commit()

            return MoodTagSubmitResponse(
                success=True,
                message="Mood tag submitted successfully.",
                place_id=place_id,
                tag_name=db_mood_to_api(mood.mood_name),
                count=count,
                distance_m=round(distance_m, 1),
            ).model_dump()
        finally:
            session.close()


def _distance_to_place_m(session, place_id: str, user_lat: float, user_lng: float) -> float | None:
    """Calculate the distance from user coordinates to a place using PostGIS."""
    schema = DATABASE_SCHEMA
    distance_sql = text(f"""
        SELECT ST_Distance(
            p.coords,
            ST_SetSRID(ST_MakePoint(:user_lng, :user_lat), 4326)::geography
        ) AS distance_m
        FROM {schema}.place p
        WHERE p.place_id = :place_id
          AND p.coords IS NOT NULL
    """)
    distance = session.execute(
        distance_sql,
        {"place_id": place_id, "user_lat": user_lat, "user_lng": user_lng},
    ).scalar_one_or_none()
    return float(distance) if distance is not None else None


def _upsert_daily_mood_aggregate(
    *,
    session,
    place_id: str,
    mood_id: int,
    melbourne_date: date,
) -> int:
    """Update the per-place daily mood aggregate and return the current count."""
    schema = DATABASE_SCHEMA
    aggregate_sql = text(f"""
        INSERT INTO {schema}.place_mood (
            place_id,
            mood_id,
            vote_count,
            mood_date,
            updated_at
        )
        VALUES (
            :place_id,
            :mood_id,
            1,
            :mood_date,
            NOW()
        )
        ON CONFLICT (place_id, mood_id)
        DO UPDATE SET
            vote_count = CASE
                WHEN {schema}.place_mood.mood_date = EXCLUDED.mood_date
                THEN {schema}.place_mood.vote_count + 1
                ELSE 1
            END,
            mood_date = EXCLUDED.mood_date,
            updated_at = NOW()
        RETURNING vote_count
    """)
    return int(
        session.execute(
            aggregate_sql,
            {"place_id": place_id, "mood_id": mood_id, "mood_date": melbourne_date},
        ).scalar_one()
    )
