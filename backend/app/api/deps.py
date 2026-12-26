"""FastAPI dependencies for database sessions and JWT Bearer authentication."""

from typing import Annotated

from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.exceptions import UnauthorizedError
from app.core.security import decode_access_token
from app.models.entities import User

# auto_error=False lets us return our consistent JSON error envelope instead of FastAPI defaults.
_bearer_scheme = HTTPBearer(auto_error=False)


async def resolve_user_from_token(session: AsyncSession, token: str) -> User:
    """Shared auth helper reused by BOTH FastAPI routes and the remote MCP server."""
    token_payload = decode_access_token(token)
    user = (
        await session.execute(select(User).where(User.id == token_payload.user_id))
    ).scalar_one_or_none()
    if user is None:
        raise UnauthorizedError("User account for this token no longer exists.")
    return user


async def get_current_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer_scheme)],
    session: Annotated[AsyncSession, Depends(get_db)],
) -> User:
    """Require a valid JWT Bearer token and return the authenticated User."""
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise UnauthorizedError("Missing Bearer authentication token.")
    return await resolve_user_from_token(session, credentials.credentials)


async def get_optional_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer_scheme)],
    session: Annotated[AsyncSession, Depends(get_db)],
) -> User | None:
    """Return authenticated User when a Bearer token is supplied, otherwise None."""
    if credentials is None or credentials.scheme.lower() != "bearer":
        return None
    return await resolve_user_from_token(session, credentials.credentials)


DbSession = Annotated[AsyncSession, Depends(get_db)]
CurrentUser = Annotated[User, Depends(get_current_user)]
OptionalUser = Annotated[User | None, Depends(get_optional_user)]
