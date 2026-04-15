"""
Route handler for the categories endpoint.

Endpoint:
  GET /api/categories — list all categories grouped by theme
"""

from __future__ import annotations

from aws_lambda_powertools import Logger
from aws_lambda_powertools.event_handler import APIGatewayHttpResolver

from database import SessionLocal
from models.place import Category, Theme
from schemas.category import CategoryItem, ThemeGroup

logger = Logger(child=True)


def register(app: APIGatewayHttpResolver) -> None:
    """Attach the categories route to the Powertools resolver."""

    @app.get("/api/categories")
    def list_categories() -> list[dict]:
        """Return all categories grouped by their parent theme."""
        session = SessionLocal()
        try:
            themes = (
                session.query(Theme)
                .order_by(Theme.theme_name)
                .all()
            )
            return [
                ThemeGroup(
                    theme_name=t.theme_name,
                    categories=[
                        CategoryItem(
                            category_id=c.category_id,
                            category_name=c.category_name,
                        )
                        for c in sorted(t.categories, key=lambda c: c.category_name)
                    ],
                ).model_dump()
                for t in themes
            ]
        finally:
            session.close()
