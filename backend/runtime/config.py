"""
Configuration loader.

Resolution order for DATABASE_URL:
  1. AWS Secrets Manager (production) — reads from DATABASE_SECRET_ID env var.
  2. AWS Secrets Manager legacy fallback — reads from DATABASE_SECRET_ARN env var.
  3. Environment variable (local dev) — reads DATABASE_URL from .env via dotenv.

On Lambda:  CDK injects DATABASE_SECRET_ID; boto3 fetches the secret at cold start.
Locally:    python-dotenv loads DATABASE_URL from the .env file; Secrets Manager is skipped.

The secret value is cached at module level so it is only fetched once per
Lambda execution environment (not on every invocation).
"""

import json
import os
from functools import lru_cache

from dotenv import load_dotenv

load_dotenv()


@lru_cache(maxsize=1)
def _resolve_database_url() -> str:
    """Resolve DATABASE_URL with Secrets Manager → env var fallback.

    Uses ``lru_cache`` to ensure the secret is fetched at most once
    per Lambda execution environment.
    """
    secret_id = os.environ.get("DATABASE_SECRET_ID") or os.environ.get("DATABASE_SECRET_ARN")

    if secret_id:
        # Production path — read from Secrets Manager.
        import boto3  # Lazy import: boto3 is pre-installed on Lambda.

        client = boto3.client(
            "secretsmanager",
            region_name=os.environ.get("AWS_REGION", "ap-southeast-4"),
        )
        response = client.get_secret_value(SecretId=secret_id)
        secret = response["SecretString"]

        # Support both plain string and JSON-encoded secrets.
        try:
            parsed = json.loads(secret)
            if isinstance(parsed, dict) and "DATABASE_URL" in parsed:
                return parsed["DATABASE_URL"]
        except (json.JSONDecodeError, TypeError):
            pass

        return secret

    # Local development fallback.
    db_url = os.environ.get("DATABASE_URL")
    if not db_url:
        raise RuntimeError(
            "DATABASE_URL is not set. Provide it via .env file or "
            "set DATABASE_SECRET_ID for Secrets Manager resolution."
        )
    return db_url


DATABASE_URL: str = _resolve_database_url()
DATABASE_SCHEMA: str = os.environ.get("DATABASE_SCHEMA", "third_places")
ENV: str = os.environ.get("ENV", "development")
