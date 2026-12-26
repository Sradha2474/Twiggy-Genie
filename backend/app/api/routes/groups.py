"""REST endpoints for shared Group Orders (friends join via share code without needing login)."""

from fastapi import APIRouter, status
from pydantic import BaseModel, Field

from app.api.deps import CurrentUser, DbSession
from app.schemas.commerce import CartResponse
from app.services import group_service

groups_router = APIRouter(prefix="/api/groups", tags=["Group Orders"])


class CreateGroupRequest(BaseModel):
    restaurant_id: str = Field(min_length=1, max_length=16)
    title: str = Field(default="Team Lunch", max_length=120)
    seed_from_cart: bool = True


class AddGroupItemRequest(BaseModel):
    participant_name: str = Field(min_length=1, max_length=80)
    dish_id: str = Field(min_length=1, max_length=16)
    quantity: int = Field(default=1, ge=1, le=20)


@groups_router.post("", status_code=status.HTTP_201_CREATED)
async def create_group(payload: CreateGroupRequest, user: CurrentUser, session: DbSession) -> dict:
    return await group_service.create_group_order(
        session,
        host=user,
        restaurant_id=payload.restaurant_id,
        title=payload.title,
        seed_from_cart=payload.seed_from_cart,
    )


@groups_router.get("")
async def list_my_groups(user: CurrentUser, session: DbSession) -> list[dict]:
    return await group_service.list_host_groups(session, user)


@groups_router.get("/{share_code}")
async def get_group(share_code: str, session: DbSession) -> dict:
    """Public share-link endpoint showing live group order & per-person bill split."""
    return await group_service.get_group_by_code(session, share_code)


@groups_router.post("/{share_code}/items")
async def add_item(
    share_code: str, payload: AddGroupItemRequest, session: DbSession
) -> dict:
    """Friends add items directly via the shared link using their name."""
    return await group_service.add_group_item(
        session,
        share_code=share_code,
        participant_name=payload.participant_name,
        dish_id=payload.dish_id,
        quantity=payload.quantity,
    )


@groups_router.delete("/{share_code}/items/{item_id}")
async def remove_item(share_code: str, item_id: str, session: DbSession) -> dict:
    return await group_service.remove_group_item(
        session, share_code=share_code, item_id=item_id
    )


@groups_router.post("/{share_code}/import-to-cart", response_model=CartResponse)
async def import_to_cart(
    share_code: str, user: CurrentUser, session: DbSession
) -> CartResponse:
    """Host loads merged group items into their cart for normal guarded checkout."""
    return await group_service.import_group_to_host_cart(
        session, host=user, share_code=share_code
    )


@groups_router.post("/{share_code}/lock")
async def lock_group(share_code: str, user: CurrentUser, session: DbSession) -> dict:
    return await group_service.close_group_order(session, host=user, share_code=share_code)
