"""Shared Melbourne time helpers for API and scheduled jobs."""

from __future__ import annotations

from datetime import datetime
from zoneinfo import ZoneInfo

MELBOURNE_TZ = ZoneInfo("Australia/Melbourne")


def now_melbourne() -> datetime:
    """Return the current time in Australia/Melbourne."""
    return datetime.now(MELBOURNE_TZ)


def as_melbourne(value: datetime) -> datetime:
    """Interpret or convert a datetime as Australia/Melbourne."""
    if value.tzinfo is None:
        return value.replace(tzinfo=MELBOURNE_TZ)
    return value.astimezone(MELBOURNE_TZ)


def naive_melbourne(value: datetime) -> datetime:
    """Return a naive datetime carrying Melbourne local clock time."""
    return as_melbourne(value).replace(tzinfo=None)


def melbourne_iso(value: datetime | None) -> str | None:
    """Return an ISO-8601 Melbourne timestamp with the correct UTC offset."""
    if value is None:
        return None
    return as_melbourne(value).isoformat()
