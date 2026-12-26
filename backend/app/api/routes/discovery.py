"""Dataset-aware discovery endpoints (coverage, validated suggestions, demo playground, search)."""

from fastapi import APIRouter, Query

from app.api.deps import CurrentUser, DbSession
from app.services import discovery_service

discovery_router = APIRouter(prefix="/api/discovery", tags=["Dataset Discovery"])


@discovery_router.get("/coverage")
async def dataset_coverage(session: DbSession) -> dict:
    """Return structured live dataset coverage report across all 6 cities."""
    return await discovery_service.get_dataset_coverage(session)


@discovery_router.get("/suggestions")
async def suggested_prompts(user: CurrentUser, session: DbSession) -> dict:
    """Return balanced, dataset-validated prompt suggestions for the current user's context."""
    return await discovery_service.get_suggested_prompts(session, user=user)


@discovery_router.get("/playground")
async def demo_playground(user: CurrentUser, session: DbSession) -> dict:
    """Return ready-to-run 'Try Genie' scenarios built from real catalog records."""
    return await discovery_service.get_demo_playground_scenarios(session, user=user)


@discovery_router.get("/menu-families")
async def menu_families(user: CurrentUser, session: DbSession) -> dict:
    """Return actual cuisines & base dish families available in the user's city."""
    return await discovery_service.get_menu_families(session, user=user)


@discovery_router.get("/search-classified")
async def search_classified(
    user: CurrentUser,
    session: DbSession,
    query: str = Query(min_length=1, max_length=120),
    max_price_inr: int | None = Query(default=None, ge=1),
    diet: str | None = None,
    max_eta_minutes: int | None = Query(default=None, ge=1, le=240),
    open_only: bool = True,
) -> dict:
    """Search dishes classifying results cleanly into exact, similar, or unavailable."""
    return await discovery_service.search_dishes_classified(
        session,
        user=user,
        query=query,
        max_price_inr=max_price_inr,
        diet=diet,
        max_eta_minutes=max_eta_minutes,
        open_only=open_only,
    )
