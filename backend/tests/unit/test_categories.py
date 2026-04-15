"""
Tests for the categories API endpoint.

Validates:
- Theme grouping structure
- Category sorting within themes
- Empty categories handling
"""

from __future__ import annotations

import json
from unittest.mock import MagicMock, patch

import pytest

from conftest import (
    FakeLambdaContext,
    build_apigw_v2_event,
    make_category,
    make_theme,
)


@pytest.fixture(autouse=True)
def _patch_db():
    with patch("api.categories.SessionLocal") as mock_factory:
        mock_session = MagicMock()
        mock_factory.return_value = mock_session
        yield mock_session


@pytest.fixture()
def handler():
    from main import handler as h
    return h


class TestListCategories:
    def test_returns_grouped_themes(self, _patch_db, handler):
        session = _patch_db
        mock_query = MagicMock()
        session.query.return_value = mock_query
        mock_query.order_by.return_value = mock_query

        leisure = make_theme(theme_id=3, theme_name="Leisure/Recreation")
        park = make_category(category_id=9, category_name="park", theme=leisure)
        playground = make_category(category_id=10, category_name="playground", theme=leisure)
        leisure.categories = [playground, park]  # intentionally unsorted

        assembly = make_theme(theme_id=4, theme_name="Place Of Assembly")
        library = make_category(category_id=15, category_name="library", theme=assembly)
        assembly.categories = [library]

        mock_query.all.return_value = [leisure, assembly]

        event = build_apigw_v2_event(path="/api/categories")
        result = handler(event, FakeLambdaContext())

        body = json.loads(result["body"])
        assert result["statusCode"] == 200
        assert len(body) == 2

        # First theme
        assert body[0]["theme_name"] == "Leisure/Recreation"
        cat_names = [c["category_name"] for c in body[0]["categories"]]
        assert cat_names == ["park", "playground"]  # sorted alphabetically

        # Second theme
        assert body[1]["theme_name"] == "Place Of Assembly"
        assert body[1]["categories"][0]["category_name"] == "library"

    def test_empty_themes(self, _patch_db, handler):
        session = _patch_db
        mock_query = MagicMock()
        session.query.return_value = mock_query
        mock_query.order_by.return_value = mock_query
        mock_query.all.return_value = []

        event = build_apigw_v2_event(path="/api/categories")
        result = handler(event, FakeLambdaContext())

        body = json.loads(result["body"])
        assert body == []

    def test_theme_with_no_categories(self, _patch_db, handler):
        session = _patch_db
        mock_query = MagicMock()
        session.query.return_value = mock_query
        mock_query.order_by.return_value = mock_query

        empty_theme = make_theme(theme_id=99, theme_name="Empty")
        empty_theme.categories = []
        mock_query.all.return_value = [empty_theme]

        event = build_apigw_v2_event(path="/api/categories")
        result = handler(event, FakeLambdaContext())

        body = json.loads(result["body"])
        assert body[0]["categories"] == []
