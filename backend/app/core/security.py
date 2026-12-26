"""Password hashing (Argon2) and JWT Bearer token creation/verification."""

from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

import jwt
from pwdlib import PasswordHash

from app.core.config import get_settings
from app.core.exceptions import UnauthorizedError

# Uses Argon2id with safe OWASP defaults (avoids passlib/bcrypt compatibility issues).
_password_hash = PasswordHash.recommended()


@dataclass(frozen=True)
class TokenPayload:
    """Verified identity extracted from a JWT Bearer token."""

    user_id: str
    is_eval_user: bool
    issued_at: datetime
    expires_at: datetime


def hash_password(plain_password: str) -> str:
    """Hash a plaintext password using Argon2id."""
    return _password_hash.hash(plain_password)


def verify_password(plain_password: str, password_hash: str) -> bool:
    """Verify a plaintext password against its stored Argon2id hash."""
    return _password_hash.verify(plain_password, password_hash)


def create_access_token(
    *,
    user_id: str,
    is_eval_user: bool = False,
    expires_minutes: int | None = None,
) -> str:
    """Sign a JWT access token carrying user_id in the standard 'sub' claim."""
    settings = get_settings()
    now = datetime.now(UTC)
    ttl_minutes = expires_minutes or settings.jwt_access_token_expire_minutes
    exp = now + timedelta(minutes=ttl_minutes)

    claims = {
        "sub": user_id,
        "type": "access",
        "eval": is_eval_user,
        "iat": int(now.timestamp()),
        "exp": int(exp.timestamp()),
    }
    return jwt.encode(claims, settings.jwt_secret_key, algorithm=settings.jwt_algorithm)


def decode_access_token(token: str) -> TokenPayload:
    """Verify a JWT signature, algorithm, and expiry; raise UnauthorizedError on failure."""
    settings = get_settings()
    try:
        # Explicitly pinning `algorithms` prevents 'alg: none' and algorithm-confusion attacks.
        payload = jwt.decode(
            token,
            settings.jwt_secret_key,
            algorithms=[settings.jwt_algorithm],
            options={"require": ["sub", "exp", "iat"]},
        )
    except jwt.ExpiredSignatureError as exc:
        raise UnauthorizedError("Token has expired.") from exc
    except jwt.InvalidTokenError as exc:
        raise UnauthorizedError("Invalid authentication token.") from exc

    if payload.get("type") != "access":
        raise UnauthorizedError("Invalid token type.")

    user_id = payload.get("sub")
    if not isinstance(user_id, str) or not user_id:
        raise UnauthorizedError("Token is missing a valid subject claim.")

    return TokenPayload(
        user_id=user_id,
        is_eval_user=bool(payload.get("eval", False)),
        issued_at=datetime.fromtimestamp(int(payload["iat"]), tz=UTC),
        expires_at=datetime.fromtimestamp(int(payload["exp"]), tz=UTC),
    )
