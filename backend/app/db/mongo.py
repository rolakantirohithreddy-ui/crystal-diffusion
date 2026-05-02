from __future__ import annotations

from typing import Any

from motor.motor_asyncio import AsyncIOMotorClient, AsyncIOMotorDatabase

from ..core.config import settings

_client: AsyncIOMotorClient[Any] | None = None


def get_client() -> AsyncIOMotorClient[Any]:
    global _client
    if _client is None:
        _client = AsyncIOMotorClient(settings.mongodb_uri, uuidRepresentation="standard")
    return _client


def get_database() -> AsyncIOMotorDatabase[Any]:
    return get_client()[settings.mongodb_database]


async def ping_database() -> bool:
    result = await get_database().command("ping")
    return bool(result.get("ok"))


async def ensure_indexes() -> None:
    db = get_database()
    await db.users.create_index("email", unique=True, name="uq_users_email")
    await db.generations.create_index([("user_id", 1), ("created_at", -1)], name="ix_generations_user_created")
    await db.models.create_index("checkpoint_name", unique=True, name="uq_models_checkpoint")


async def close_database() -> None:
    global _client
    if _client is not None:
        _client.close()
        _client = None
