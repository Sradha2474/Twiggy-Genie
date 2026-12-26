"""Shared group order service: friends join via share code and add dishes to one restaurant."""

import secrets
import uuid
from collections import defaultdict

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.exceptions import ConflictError, ForbiddenError, NotFoundError, ValidationRuleError
from app.models.entities import (
    CartItem,
    Dish,
    GroupOrder,
    GroupOrderItem,
    Restaurant,
    User,
)
from app.schemas.commerce import CartResponse
from app.services.cart_service import build_cart_response, get_or_create_cart
from app.services.geo import estimate_delivery_eta
from app.services.pricing import compute_cart_pricing, requires_high_value_confirmation


def _new_group_id() -> str:
    return f"GRP-{uuid.uuid4().hex[:6].upper()}"


def _new_share_code() -> str:
    return secrets.token_urlsafe(5).replace("-", "").replace("_", "")[:8].upper()


async def _load_group_by_code(
    session: AsyncSession, share_code: str, *, populate_existing: bool = False
) -> GroupOrder:
    stmt = (
        select(GroupOrder)
        .where(GroupOrder.share_code == share_code.strip().upper())
        .options(
            selectinload(GroupOrder.restaurant),
            selectinload(GroupOrder.host),
            selectinload(GroupOrder.items).selectinload(GroupOrderItem.dish),
        )
    )
    if populate_existing:
        stmt = stmt.execution_options(populate_existing=True)
    group = (await session.execute(stmt)).scalar_one_or_none()
    if group is None:
        raise NotFoundError(f"Group order '{share_code}' not found.")
    return group


def serialize_group(group: GroupOrder) -> dict:
    """Build rich JSON summary including per-participant split subtotals and combined total."""
    rest = group.restaurant
    host = group.host
    items_out = []
    split_totals: dict[str, int] = defaultdict(int)
    subtotal_inr = 0
    max_prep = 0

    for line in group.items:
        dish = line.dish
        line_total = dish.price_inr * line.quantity
        subtotal_inr += line_total
        split_totals[line.participant_name] += line_total
        max_prep = max(max_prep, dish.prep_minutes)
        items_out.append(
            {
                "id": line.id,
                "participant_name": line.participant_name,
                "dish_id": dish.id,
                "dish_name": dish.name,
                "veg_type": dish.veg_type,
                "allergens": list(dish.allergens),
                "unit_price_inr": dish.price_inr,
                "quantity": line.quantity,
                "line_total_inr": line_total,
            }
        )

    eta = estimate_delivery_eta(max_prep or 15, rest.lat, rest.lng, host.lat, host.lng)
    pricing = compute_cart_pricing(subtotal_inr, eta.distance_km)

    return {
        "id": group.id,
        "share_code": group.share_code,
        "title": group.title,
        "status": group.status,
        "host_user_id": group.host_user_id,
        "host_name": host.full_name,
        "restaurant_id": rest.id,
        "restaurant_name": rest.name,
        "restaurant_city": rest.city,
        "restaurant_cuisine": rest.cuisine,
        "restaurant_is_open": rest.is_open,
        "items": items_out,
        "item_count": sum(i["quantity"] for i in items_out),
        "participants": [
            {"name": name, "subtotal_inr": amt}
            for name, amt in sorted(split_totals.items())
        ],
        "subtotal_inr": pricing.subtotal_inr,
        "delivery_fee_inr": pricing.delivery_fee_inr,
        "tax_inr": pricing.tax_inr,
        "total_inr": pricing.total_inr,
        "eta_minutes": eta.eta_minutes if items_out else None,
        "requires_high_value_confirm": requires_high_value_confirmation(pricing.total_inr),
        "created_at": group.created_at.isoformat(),
    }


async def create_group_order(
    session: AsyncSession,
    *,
    host: User,
    restaurant_id: str,
    title: str = "Group Order",
    seed_from_cart: bool = True,
) -> dict:
    """Create a shareable group order locked to one open restaurant."""
    rest = (
        await session.execute(select(Restaurant).where(Restaurant.id == restaurant_id))
    ).scalar_one_or_none()
    if rest is None:
        raise NotFoundError(f"Restaurant '{restaurant_id}' not found.")
    if not rest.is_open:
        raise ValidationRuleError(
            "RESTAURANT_CLOSED", f"'{rest.name}' is currently closed."
        )

    group = GroupOrder(
        id=_new_group_id(),
        share_code=_new_share_code(),
        host_user_id=host.id,
        restaurant_id=rest.id,
        title=title.strip() or f"{host.full_name.split()[0]}'s Group Order",
        status="OPEN",
    )
    session.add(group)
    await session.flush()

    if seed_from_cart:
        cart = await get_or_create_cart(session, host.id)
        if cart.restaurant_id == rest.id and cart.items:
            for line in cart.items:
                session.add(
                    GroupOrderItem(
                        group_id=group.id,
                        participant_name=host.full_name,
                        dish_id=line.dish_id,
                        quantity=line.quantity,
                    )
                )

    await session.commit()
    reloaded = await _load_group_by_code(session, group.share_code, populate_existing=True)
    return serialize_group(reloaded)


async def list_host_groups(session: AsyncSession, host: User) -> list[dict]:
    stmt = (
        select(GroupOrder)
        .where(GroupOrder.host_user_id == host.id)
        .options(
            selectinload(GroupOrder.restaurant),
            selectinload(GroupOrder.host),
            selectinload(GroupOrder.items).selectinload(GroupOrderItem.dish),
        )
        .order_by(GroupOrder.created_at.desc())
    )
    groups = (await session.execute(stmt)).scalars().all()
    return [serialize_group(g) for g in groups]


async def get_group_by_code(session: AsyncSession, share_code: str) -> dict:
    return serialize_group(await _load_group_by_code(session, share_code))


async def add_group_item(
    session: AsyncSession,
    *,
    share_code: str,
    participant_name: str,
    dish_id: str,
    quantity: int = 1,
) -> dict:
    group = await _load_group_by_code(session, share_code)
    if group.status != "OPEN":
        raise ConflictError("GROUP_CLOSED", "This group order is no longer accepting items.")
    if not group.restaurant.is_open:
        raise ValidationRuleError("RESTAURANT_CLOSED", f"'{group.restaurant.name}' is closed.")

    clean_name = participant_name.strip()
    if not clean_name:
        raise ValidationRuleError("INVALID_PARTICIPANT", "Please enter your name before adding.")
    if quantity <= 0:
        raise ValidationRuleError("INVALID_QUANTITY", "Quantity must be at least 1.")

    dish = (await session.execute(select(Dish).where(Dish.id == dish_id))).scalar_one_or_none()
    if dish is None:
        raise NotFoundError(f"Dish '{dish_id}' not found.")
    if dish.restaurant_id != group.restaurant_id:
        raise ConflictError(
            "RESTAURANT_MISMATCH",
            f"This group order is locked to '{group.restaurant.name}'. "
            "Pick a dish from that restaurant.",
        )

    existing = next(
        (
            i
            for i in group.items
            if i.participant_name.lower() == clean_name.lower() and i.dish_id == dish.id
        ),
        None,
    )
    if existing is not None:
        existing.quantity += quantity
    else:
        session.add(
            GroupOrderItem(
                group_id=group.id,
                participant_name=clean_name,
                dish_id=dish.id,
                quantity=quantity,
            )
        )

    await session.commit()
    return serialize_group(await _load_group_by_code(session, share_code, populate_existing=True))


async def remove_group_item(
    session: AsyncSession, *, share_code: str, item_id: str
) -> dict:
    group = await _load_group_by_code(session, share_code)
    if group.status != "OPEN":
        raise ConflictError("GROUP_CLOSED", "This group order is already locked.")
    target = next((i for i in group.items if i.id == item_id), None)
    if target is None:
        raise NotFoundError("Group item not found.")
    await session.delete(target)
    await session.commit()
    return serialize_group(await _load_group_by_code(session, share_code, populate_existing=True))


async def import_group_to_host_cart(
    session: AsyncSession, *, host: User, share_code: str
) -> CartResponse:
    """Host action: merge all group items into host's active cart for normal guarded checkout."""
    group = await _load_group_by_code(session, share_code)
    if group.host_user_id != host.id:
        raise ForbiddenError("Only the group host can load this group order into checkout.")
    if not group.items:
        raise ValidationRuleError("GROUP_EMPTY", "No items have been added to this group yet.")
    if not group.restaurant.is_open:
        raise ValidationRuleError("RESTAURANT_CLOSED", f"'{group.restaurant.name}' is closed.")

    cart = await get_or_create_cart(session, host.id)
    await session.execute(delete(CartItem).where(CartItem.cart_id == cart.id))
    cart.restaurant_id = group.restaurant_id

    merged: dict[str, int] = defaultdict(int)
    for line in group.items:
        merged[line.dish_id] += line.quantity

    for dish_id, qty in merged.items():
        session.add(CartItem(cart_id=cart.id, dish_id=dish_id, quantity=qty))

    await session.commit()
    refreshed = await get_or_create_cart(session, host.id, populate_existing=True)
    return build_cart_response(refreshed, host)


async def close_group_order(session: AsyncSession, *, host: User, share_code: str) -> dict:
    group = await _load_group_by_code(session, share_code)
    if group.host_user_id != host.id:
        raise ForbiddenError("Only the group host can lock this group order.")
    group.status = "LOCKED"
    await session.commit()
    return serialize_group(await _load_group_by_code(session, share_code, populate_existing=True))
