"""
Configuration loader.

Reads from environment variables at module import time.
Locally: loaded from a .env file via python-dotenv.
On Lambda: injected by CDK through the function's environment block.
"""

import os

from dotenv import load_dotenv

load_dotenv()

DATABASE_URL: str = os.environ["DATABASE_URL"]
DATABASE_SCHEMA: str = os.environ.get("DATABASE_SCHEMA", "third_places")
ENV: str = os.environ.get("ENV", "development")
