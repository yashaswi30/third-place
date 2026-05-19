"""
Tests for runtime database configuration resolution.

The production Lambda path should use a stable Secrets Manager secret id/name,
while local development should continue to work from DATABASE_URL.
"""

from __future__ import annotations

import sys
from types import SimpleNamespace


class _FakeSecretsManagerClient:
    def __init__(self, secret_string: str):
        self.secret_string = secret_string
        self.secret_ids: list[str] = []

    def get_secret_value(self, SecretId: str) -> dict:
        self.secret_ids.append(SecretId)
        return {"SecretString": self.secret_string}


def _install_fake_boto3(monkeypatch, client: _FakeSecretsManagerClient) -> None:
    fake_boto3 = SimpleNamespace(client=lambda service, region_name=None: client)
    monkeypatch.setitem(sys.modules, "boto3", fake_boto3)


def test_database_secret_id_resolves_json_database_url(monkeypatch):
    import config

    client = _FakeSecretsManagerClient(
        '{"DATABASE_URL": "postgresql+psycopg2://secret:secret@db:5432/postgres"}'
    )
    _install_fake_boto3(monkeypatch, client)
    monkeypatch.setenv("DATABASE_SECRET_ID", "third-places/database-url-dev")
    monkeypatch.delenv("DATABASE_SECRET_ARN", raising=False)
    monkeypatch.setenv(
        "DATABASE_URL",
        "postgresql+psycopg2://fallback:fallback@localhost:5432/postgres",
    )

    config._resolve_database_url.cache_clear()

    assert config._resolve_database_url() == "postgresql+psycopg2://secret:secret@db:5432/postgres"
    assert client.secret_ids == ["third-places/database-url-dev"]


def test_database_secret_id_takes_precedence_over_legacy_secret_arn(monkeypatch):
    import config

    client = _FakeSecretsManagerClient("postgresql+psycopg2://secret:secret@db:5432/postgres")
    _install_fake_boto3(monkeypatch, client)
    monkeypatch.setenv("DATABASE_SECRET_ID", "third-places/database-url-dev")
    monkeypatch.setenv(
        "DATABASE_SECRET_ARN",
        "arn:aws:secretsmanager:ap-southeast-4:123456789012:secret:legacy",
    )

    config._resolve_database_url.cache_clear()

    assert config._resolve_database_url() == "postgresql+psycopg2://secret:secret@db:5432/postgres"
    assert client.secret_ids == ["third-places/database-url-dev"]


def test_legacy_database_secret_arn_remains_supported(monkeypatch):
    import config

    client = _FakeSecretsManagerClient("postgresql+psycopg2://legacy:legacy@db:5432/postgres")
    _install_fake_boto3(monkeypatch, client)
    monkeypatch.delenv("DATABASE_SECRET_ID", raising=False)
    monkeypatch.setenv(
        "DATABASE_SECRET_ARN",
        "arn:aws:secretsmanager:ap-southeast-4:123456789012:secret:legacy",
    )

    config._resolve_database_url.cache_clear()

    assert config._resolve_database_url() == "postgresql+psycopg2://legacy:legacy@db:5432/postgres"
    assert client.secret_ids == [
        "arn:aws:secretsmanager:ap-southeast-4:123456789012:secret:legacy"
    ]


def test_eventfinda_secret_supports_existing_lowercase_keys(monkeypatch):
    import config

    client = _FakeSecretsManagerClient('{"username": "event-user", "password": "event-pass"}')
    _install_fake_boto3(monkeypatch, client)
    monkeypatch.setenv("EVENTFINDA_SECRET_ID", "thirdplace/eventfinda")

    config.get_eventfinda_config.cache_clear()

    assert config.get_eventfinda_config() == {
        "username": "event-user",
        "password": "event-pass",
    }
    assert client.secret_ids == ["thirdplace/eventfinda"]
