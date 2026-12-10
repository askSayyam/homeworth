"""Password hashing (Argon2id via pwdlib) and JWT creation/verification.

Plain-text passwords are never stored, logged or returned. Access tokens are
short-lived (ACCESS_TOKEN_MINUTES, default 20) and carry the user id, role
and expiry; the refresh token (bonus) lives only in an httpOnly cookie.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any, Literal

import jwt
from pwdlib import PasswordHash

from app.core.config import get_settings

_hasher = PasswordHash.recommended()  # Argon2id with a random per-hash salt
TokenType = Literal["access", "refresh"]


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password: str, hashed: str) -> bool:
    return _hasher.verify(password, hashed)


def create_token(user_id: str, role: str, token_type: TokenType = "access") -> tuple[str, int]:
    s = get_settings()
    lifetime = (timedelta(minutes=s.access_token_minutes) if token_type == "access"
                else timedelta(days=s.refresh_token_days))
    now = datetime.now(timezone.utc)
    payload: dict[str, Any] = {
        "sub": user_id,
        "role": role,
        "type": token_type,
        "iat": now,
        "exp": now + lifetime,
    }
    return jwt.encode(payload, s.jwt_secret, algorithm=s.jwt_algorithm), int(lifetime.total_seconds())


def decode_token(token: str, expected_type: TokenType = "access") -> dict[str, Any]:
    """Raises jwt.PyJWTError on a bad signature, expiry or wrong type."""
    s = get_settings()
    payload = jwt.decode(token, s.jwt_secret, algorithms=[s.jwt_algorithm], options={"require": ["exp", "sub"]})
    if payload.get("type") != expected_type:
        raise jwt.InvalidTokenError("wrong token type")
    return payload
