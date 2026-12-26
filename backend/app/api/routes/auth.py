"""Authentication, profile management, demo users, and required /api/eval/token endpoint."""

import secrets
import uuid

from fastapi import APIRouter, status
from sqlalchemy import select

from app.api.deps import CurrentUser, DbSession
from app.core.exceptions import ConflictError, UnauthorizedError
from app.core.security import create_access_token, hash_password, verify_password
from app.models.entities import User
from app.schemas.commerce import (
    AuthResponse,
    EvalTokenRequest,
    EvalTokenResponse,
    LoginRequest,
    ProfileUpdateRequest,
    UserProfileResponse,
    UserRegisterRequest,
)
from app.scripts.seed import DEMO_USERS
from app.services.geo import get_city_center
from app.services.guardrails import normalize_allergens

auth_router = APIRouter(prefix="/api/auth", tags=["Auth & Profile"])
eval_router = APIRouter(prefix="/api/eval", tags=["Eval Contract"])


@auth_router.post("/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
async def register(payload: UserRegisterRequest, session: DbSession) -> AuthResponse:
    """Create a new user account with dietary/allergen profile and return a JWT token."""
    normalized_email = payload.email.strip().lower()
    existing = (
        await session.execute(select(User.id).where(User.email == normalized_email))
    ).scalar_one_or_none()
    if existing is not None:
        raise ConflictError("EMAIL_EXISTS", "An account with this email already exists.")

    lat, lng = get_city_center(payload.city)
    user = User(
        email=normalized_email,
        password_hash=hash_password(payload.password),
        full_name=payload.full_name.strip(),
        diet=payload.diet.value,
        allergens=normalize_allergens(payload.allergens),
        city=payload.city.strip(),
        delivery_address=payload.delivery_address.strip() or f"{payload.city.strip()} Center",
        lat=lat,
        lng=lng,
        default_budget_inr=payload.default_budget_inr,
        is_eval_user=False,
    )
    session.add(user)
    await session.commit()
    await session.refresh(user)

    token = create_access_token(user_id=user.id, is_eval_user=False)
    return AuthResponse(token=token, user=UserProfileResponse.model_validate(user))


@auth_router.post("/login", response_model=AuthResponse)
async def login(payload: LoginRequest, session: DbSession) -> AuthResponse:
    """Authenticate an existing user with email + password and issue a JWT Bearer token."""
    normalized_email = payload.email.strip().lower()
    user = (
        await session.execute(select(User).where(User.email == normalized_email))
    ).scalar_one_or_none()
    if user is None or not verify_password(payload.password, user.password_hash):
        # Identical message for missing email vs. wrong password prevents user enumeration.
        raise UnauthorizedError("Invalid email or password.")

    token = create_access_token(user_id=user.id, is_eval_user=user.is_eval_user)
    return AuthResponse(token=token, user=UserProfileResponse.model_validate(user))


@auth_router.get("/me", response_model=UserProfileResponse)
async def get_me(user: CurrentUser) -> UserProfileResponse:
    """Return the authenticated user's profile and dietary safety preferences."""
    return UserProfileResponse.model_validate(user)


@auth_router.patch("/me", response_model=UserProfileResponse)
async def update_me(
    payload: ProfileUpdateRequest, user: CurrentUser, session: DbSession
) -> UserProfileResponse:
    """Update the authenticated user's profile (diet, allergens, city, address, budget)."""
    if payload.full_name is not None:
        user.full_name = payload.full_name.strip()
    if payload.diet is not None:
        user.diet = payload.diet.value
    if payload.allergens is not None:
        user.allergens = normalize_allergens(payload.allergens)
    if payload.city is not None:
        user.city = payload.city.strip()
        user.lat, user.lng = get_city_center(user.city)
    if payload.delivery_address is not None:
        user.delivery_address = payload.delivery_address.strip()
    if payload.default_budget_inr is not None:
        user.default_budget_inr = payload.default_budget_inr

    await session.commit()
    await session.refresh(user)
    return UserProfileResponse.model_validate(user)


@auth_router.get("/demo-users")
async def list_demo_users() -> dict[str, list[dict]]:
    """List pre-seeded demo profile summaries (never exposes passwords)."""
    return {
        "demo_users": [
            {
                "email": profile["email"],
                "full_name": profile["full_name"],
                "diet": profile["diet"],
                "allergens": profile["allergens"],
                "city": profile["city"],
                "default_budget_inr": profile["default_budget_inr"],
            }
            for profile in DEMO_USERS
        ]
    }


@eval_router.post("/token", response_model=EvalTokenResponse, status_code=status.HTTP_201_CREATED)
async def create_eval_token(payload: EvalTokenRequest, session: DbSession) -> EvalTokenResponse:
    """Required automated-test contract: create a fresh isolated user and return its JWT token."""
    unique_id = uuid.uuid4().hex[:12]
    lat, lng = get_city_center(payload.city)
    city = payload.city.strip()

    user = User(
        email=f"eval-{unique_id}@twiggy.eval",
        # Random unusable password hash so eval accounts cannot be logged into via /login.
        password_hash=hash_password(secrets.token_urlsafe(32)),
        full_name=f"Eval User {unique_id[:6]}",
        diet=payload.diet.value,
        allergens=normalize_allergens(payload.allergens),
        city=city,
        delivery_address=f"{city} Central (Eval Address)",
        lat=lat,
        lng=lng,
        default_budget_inr=payload.budget,
        is_eval_user=True,
    )
    session.add(user)
    await session.commit()
    await session.refresh(user)

    token = create_access_token(user_id=user.id, is_eval_user=True)
    return EvalTokenResponse(token=token)
