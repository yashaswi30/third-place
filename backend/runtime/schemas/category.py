"""Pydantic response schemas for category endpoints."""

from __future__ import annotations

from pydantic import BaseModel


class CategoryItem(BaseModel):
    """Single category entry."""

    category_id: int
    category_name: str


class ThemeGroup(BaseModel):
    """A theme with its child categories."""

    theme_name: str
    categories: list[CategoryItem]
