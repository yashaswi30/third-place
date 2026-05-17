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


@lru_cache(maxsize=1)
def get_cloudinary_config() -> dict[str, str]:
    """Resolve Cloudinary credentials from Secrets Manager or local env vars.

    Production should set CLOUDINARY_SECRET_ID to a JSON secret containing:
      CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET

    Local development reads the same keys directly from .env.
    """
    secret_id = os.environ.get("CLOUDINARY_SECRET_ID")
    if secret_id:
        import boto3  # Lazy import: boto3 is pre-installed on Lambda.

        client = boto3.client(
            "secretsmanager",
            region_name=os.environ.get("AWS_REGION", "ap-southeast-4"),
        )
        response = client.get_secret_value(SecretId=secret_id)
        try:
            parsed = json.loads(response["SecretString"])
        except (json.JSONDecodeError, TypeError) as exc:
            raise RuntimeError("Cloudinary secret must be a JSON object.") from exc
        if not isinstance(parsed, dict):
            raise RuntimeError("Cloudinary secret must be a JSON object.")
        values = {
            "cloud_name": parsed.get("CLOUDINARY_CLOUD_NAME"),
            "api_key": parsed.get("CLOUDINARY_API_KEY"),
            "api_secret": parsed.get("CLOUDINARY_API_SECRET"),
        }
    else:
        values = {
            "cloud_name": os.environ.get("CLOUDINARY_CLOUD_NAME"),
            "api_key": os.environ.get("CLOUDINARY_API_KEY"),
            "api_secret": os.environ.get("CLOUDINARY_API_SECRET"),
        }

    missing = [key for key, value in values.items() if not value]
    if missing:
        raise RuntimeError(f"Missing Cloudinary configuration: {', '.join(missing)}")
    return {key: str(value) for key, value in values.items()}


@lru_cache(maxsize=1)
def get_eventfinda_config() -> dict[str, str]:
    """Resolve Eventfinda API credentials from Secrets Manager or local env vars."""
    secret_id = os.environ.get("EVENTFINDA_SECRET_ID")
    if secret_id:
        import boto3  # Lazy import: boto3 is pre-installed on Lambda.

        client = boto3.client(
            "secretsmanager",
            region_name=os.environ.get("AWS_REGION", "ap-southeast-4"),
        )
        response = client.get_secret_value(SecretId=secret_id)
        try:
            parsed = json.loads(response["SecretString"])
        except (json.JSONDecodeError, TypeError) as exc:
            raise RuntimeError("Eventfinda secret must be a JSON object.") from exc
        if not isinstance(parsed, dict):
            raise RuntimeError("Eventfinda secret must be a JSON object.")
        values = {
            "username": (
                parsed.get("EF_USERNAME")
                or parsed.get("EVENTFINDA_USERNAME")
                or parsed.get("username")
            ),
            "password": (
                parsed.get("EF_PASSWORD")
                or parsed.get("EVENTFINDA_PASSWORD")
                or parsed.get("password")
            ),
        }
    else:
        values = {
            "username": os.environ.get("EF_USERNAME") or os.environ.get("EVENTFINDA_USERNAME"),
            "password": os.environ.get("EF_PASSWORD") or os.environ.get("EVENTFINDA_PASSWORD"),
        }

    missing = [key for key, value in values.items() if not value]
    if missing:
        raise RuntimeError(f"Missing Eventfinda configuration: {', '.join(missing)}")
    return {key: str(value) for key, value in values.items()}
