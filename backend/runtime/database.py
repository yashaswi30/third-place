"""
SQLAlchemy engine and session factory.

Uses NullPool because:
  - On Lambda, each invocation should manage its own connection lifetime.
  - When fronted by RDS Proxy, NullPool avoids double-pooling.
  - Locally, connection overhead is negligible for development.
"""

from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker
from sqlalchemy.pool import NullPool

from config import DATABASE_URL


engine = create_engine(
    DATABASE_URL,
    poolclass=NullPool,
    echo=False,
)

SessionLocal = sessionmaker(bind=engine, expire_on_commit=False)


class Base(DeclarativeBase):
    """Declarative base for all ORM models."""

    pass


def get_session():
    """Context-manager helper that yields a Session and ensures cleanup."""
    session = SessionLocal()
    try:
        yield session
    finally:
        session.close()
