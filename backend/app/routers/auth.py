"""Registration, OAuth2 password-flow login, refresh (bonus) and /me."""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Annotated

import jwt
from bson import ObjectId
from fastapi import APIRouter, Cookie, Depends, Response, status
from fastapi.security import OAuth2PasswordRequestForm
from pymongo.errors import DuplicateKeyError

from app.core.config import get_settings
from app.core.security import create_token, decode_token, hash_password, verify_password
from app.db import get_db
from app.deps import CurrentUser
from app.errors import Conflict, Unauthorized
from app.schemas import Token, UserCreate, UserPublic

router = APIRouter(tags=["auth"])
REFRESH_COOKIE = "hw_refresh"
# Generic on purpose: never reveal whether the email or the password was wrong.
BAD_LOGIN = "Email or password is incorrect."


def user_public(doc: dict) -> UserPublic:
    return UserPublic(id=str(doc["_id"]), name=doc["name"], email=doc["email"], role=doc["role"],
                      created_at=doc["created_at"], predictions=doc.get("predictions"))


def _issue(response: Response, user: dict) -> Token:
    access, expires = create_token(str(user["_id"]), user["role"], "access")
    refresh, refresh_ttl = create_token(str(user["_id"]), user["role"], "refresh")
    secure = get_settings().frontend_origin.startswith("https")
    response.set_cookie(REFRESH_COOKIE, refresh, max_age=refresh_ttl, httponly=True,
                        samesite="none" if secure else "lax", secure=secure, path="/auth")
    return Token(access_token=access, expires_in=expires, user=user_public(user))


@router.post("/register", response_model=UserPublic, status_code=status.HTTP_201_CREATED)
async def register(body: UserCreate) -> UserPublic:
    doc = {
        "name": body.name,
        "email": body.email.lower(),
        "password_hash": hash_password(body.password),
        "role": "user",
        "created_at": datetime.now(timezone.utc),
    }
    try:
        result = await get_db().users.insert_one(doc)
    except DuplicateKeyError:
        raise Conflict("An account with this email already exists.", code="email_taken")
    doc["_id"] = result.inserted_id
    return user_public(doc)


@router.post("/token", response_model=Token)
async def login(form: Annotated[OAuth2PasswordRequestForm, Depends()], response: Response) -> Token:
    user = await get_db().users.find_one({"email": form.username.strip().lower()})
    if not user or not verify_password(form.password, user["password_hash"]):
        raise Unauthorized(BAD_LOGIN, code="bad_credentials")
    return _issue(response, user)


@router.post("/auth/refresh", response_model=Token)
async def refresh(response: Response, hw_refresh: Annotated[str | None, Cookie()] = None) -> Token:
    if not hw_refresh:
        raise Unauthorized("No active session.", code="not_authenticated")
    try:
        payload = decode_token(hw_refresh, "refresh")
    except jwt.PyJWTError:
        raise Unauthorized("Your session has expired. Sign in again.", code="token_expired")
    user = await get_db().users.find_one({"_id": ObjectId(payload["sub"])})
    if not user:
        raise Unauthorized("This account no longer exists.", code="invalid_token")
    return _issue(response, user)


@router.post("/auth/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(response: Response) -> Response:
    response.delete_cookie(REFRESH_COOKIE, path="/auth")
    response.status_code = status.HTTP_204_NO_CONTENT
    return response


@router.get("/me", response_model=UserPublic)
async def me(user: CurrentUser) -> UserPublic:
    return user_public(user)
