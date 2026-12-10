"""Async MongoDB connection (PyMongo's native async client)."""
from __future__ import annotations

from pymongo import ASCENDING, DESCENDING, AsyncMongoClient
from pymongo.asynchronous.database import AsyncDatabase

from app.core.config import get_settings

_client: AsyncMongoClient | None = None


def get_client() -> AsyncMongoClient:
    global _client
    if _client is None:
        _client = AsyncMongoClient(get_settings().mongo_uri, serverSelectionTimeoutMS=3000, tz_aware=True)
    return _client


def get_db() -> AsyncDatabase:
    return get_client()[get_settings().mongo_db]


async def ensure_indexes() -> None:
    db = get_db()
    await db.users.create_index("email", unique=True)
    await db.predictions.create_index([("user_id", ASCENDING), ("created_at", DESCENDING)])
    await db.saved_properties.create_index([("user_id", ASCENDING), ("updated_at", DESCENDING)])
    await db.model_metrics.create_index([("version", DESCENDING)])


async def close() -> None:
    global _client
    if _client is not None:
        await _client.close()
        _client = None
