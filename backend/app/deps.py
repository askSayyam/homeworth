"""Dependency-injected auth: the OAuth2 bearer scheme, `get_current_user`,
and role checks. Any route that depends on these rejects missing, invalid or
expired tokens with 401, and a valid user without the role with 403."""
from __future__ import annotations

from typing import Annotated

import jwt
from bson import ObjectId
from bson.errors import InvalidId
from fastapi import Depends
from fastapi.security import OAuth2PasswordBearer

from app.core.security import decode_token
from app.db import get_db
from app.errors import Forbidden, Unauthorized

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/token", auto_error=False)


async def get_current_user(token: Annotated[str | None, Depends(oauth2_scheme)]) -> dict:
    if not token:
        raise Unauthorized("Sign in to continue.", code="not_authenticated")
    try:
        payload = decode_token(token, "access")
    except jwt.ExpiredSignatureError:
        raise Unauthorized("Your session has expired. Sign in again.", code="token_expired")
    except jwt.PyJWTError:
        raise Unauthorized("Invalid authentication token.", code="invalid_token")
    try:
        oid = ObjectId(payload["sub"])
    except (InvalidId, TypeError):
        raise Unauthorized("Invalid authentication token.", code="invalid_token")
    user = await get_db().users.find_one({"_id": oid})
    if not user:
        raise Unauthorized("This account no longer exists.", code="invalid_token")
    return user


CurrentUser = Annotated[dict, Depends(get_current_user)]


def require_role(role: str):
    async def checker(user: CurrentUser) -> dict:
        if user.get("role") != role:
            raise Forbidden("You need the admin role for this.")
        return user

    return checker


AdminUser = Annotated[dict, Depends(require_role("admin"))]
