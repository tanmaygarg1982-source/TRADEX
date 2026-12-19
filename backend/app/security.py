"""Password hashing and short-lived access tokens."""
from datetime import datetime, timedelta, timezone
from uuid import uuid4

import jwt
from jwt import InvalidTokenError
from passlib.context import CryptContext

from .config import get_settings

_passwords = CryptContext(schemes=["bcrypt"], deprecated="auto")
_ALGORITHM = "HS256"
_ISSUER = "tradex"
_AUDIENCE = "tradex-api"


def hash_password(password: str) -> str:
    if len(password) < 12 or len(password.encode("utf-8")) > 72:
        raise ValueError("Use at least 12 characters and at most 72 UTF-8 bytes.")
    return _passwords.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    if len(password.encode("utf-8")) > 72:
        return False
    try:
        return _passwords.verify(password, password_hash)
    except (ValueError, TypeError):
        return False


def create_access_token(user_id: int) -> str:
    if user_id < 1:
        raise ValueError("Invalid user ID.")
    settings = get_settings()
    now = datetime.now(timezone.utc)
    claims = {
        "sub": str(user_id), "type": "access", "jti": str(uuid4()),
        "iat": now, "exp": now + timedelta(minutes=settings.access_token_minutes),
        "iss": _ISSUER, "aud": _AUDIENCE,
    }
    return jwt.encode(claims, settings.jwt_secret, algorithm=_ALGORITHM)


def decode_access_token(token: str) -> int:
    settings = get_settings()
    try:
        claims = jwt.decode(
            token, settings.jwt_secret, algorithms=[_ALGORITHM],
            issuer=_ISSUER, audience=_AUDIENCE,
        )
        user_id = int(claims["sub"])
        if claims.get("type") != "access" or user_id < 1:
            raise ValueError("Invalid token claims.")
        return user_id
    except (InvalidTokenError, KeyError, TypeError, ValueError) as exc:
        raise ValueError("Invalid or expired access token.") from exc
