"""Create (or promote) the first admin account from ADMIN_EMAIL /
ADMIN_PASSWORD in backend/.env.  Usage:  python -m app.seed_admin"""
from __future__ import annotations

import asyncio
import os
from datetime import datetime, timezone

from dotenv import dotenv_values

from app.core.config import BACKEND_DIR
from app.core.security import hash_password
from app.db import close, ensure_indexes, get_db
from app.schemas import UserCreate


async def main() -> None:
    env = {**dotenv_values(BACKEND_DIR / ".env"), **os.environ}
    email, password = env.get("ADMIN_EMAIL"), env.get("ADMIN_PASSWORD")
    if not email or not password:
        raise SystemExit("Set ADMIN_EMAIL and ADMIN_PASSWORD in backend/.env first.")
    UserCreate(name="Admin", email=email, password=password)  # same strength rules as /register
    await ensure_indexes()
    users = get_db().users
    existing = await users.find_one({"email": email.lower()})
    if existing:
        await users.update_one({"_id": existing["_id"]}, {"$set": {"role": "admin"}})
        print(f"{email} promoted to admin")
    else:
        await users.insert_one({"name": "Admin", "email": email.lower(), "password_hash": hash_password(password),
                                "role": "admin", "created_at": datetime.now(timezone.utc)})
        print(f"admin {email} created")
    await close()


if __name__ == "__main__":
    asyncio.run(main())
