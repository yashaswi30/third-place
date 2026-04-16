"""Shared response models used across multiple endpoints."""

from __future__ import annotations

from typing import Generic, TypeVar

from pydantic import BaseModel, Field

T = TypeVar("T")


class PaginatedResponse(BaseModel, Generic[T]):
    """Standard paginated list response wrapper."""

    items: list[T]
    total: int = Field(description="Total number of matching records")
    page: int = Field(description="Current page number (1-based)")
    size: int = Field(description="Requested page size")
