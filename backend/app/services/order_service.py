"""Order service: preview confirmation IDs, idempotent placement, tracking, and cancellation."""

import uuid
from datetime import UTC, timedelta

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.config import get_settings
from app.core.exceptions import ConflictError, NotFoundError, ValidationRuleError
from app.models.entities import (
    Cart,
    CartItem,
    Order,
    OrderConfirmation,
    OrderEvent,
    OrderItem,
    User,
    utc_now,
)
from app.models.enums import (
    ALLOWED_ORDER_TRANSITIONS,
    CANCELLABLE_STATUSES,
    ORDER_LIFECYCLE_SEQUENCE,
    OrderStatus,
)
from app.schemas.commerce import (
    OrderEventOut,
    OrderItemOut,
    OrderPreviewResponse,
    OrderResponse,
)
from app.services.cart_service import build_cart_response, get_or_create_cart
from app.services.guardrails import check_dish_safety
from app.services.pricing import HashableCartItem, compute_cart_hash


def _generate_order_id() -> str:
    return f"TWG-{uuid.uuid4().hex[:8].upper()}"


def _to_hashable_items(cart: Cart) -> list[HashableCartItem]:
    return [
        HashableCartItem(
            dish_id=line.dish_id,
            quantity=line.quantity,
            unit_price_inr=line.dish.price_inr,
        )
        for line in cart.items
    ]


def _serialize_order(order: Order) -> OrderResponse:
    status = OrderStatus(order.status)
    return OrderResponse(
        id=order.id,
        restaurant_id=order.restaurant_id,
        restaurant_name=order.restaurant.name if order.restaurant else order.restaurant_id,
        status=status,
        delivery_address=order.delivery_address,
        items=[
            OrderItemOut(
                dish_id=item.dish_id,
                dish_name=item.dish_name_snapshot,
                unit_price_inr=item.unit_price_inr_snapshot,
                quantity=item.quantity,
                line_total_inr=item.unit_price_inr_snapshot * item.quantity,
            )
            for item in order.items
        ],
        subtotal_inr=order.subtotal_inr,
        delivery_fee_inr=order.delivery_fee_inr,
        tax_inr=order.tax_inr,
        total_inr=order.total_inr,
        eta_minutes=order.eta_minutes,
        can_cancel=status in CANCELLABLE_STATUSES,
        events=[
            OrderEventOut(
                status=OrderStatus(ev.status),
                note=ev.note,
                created_at=ev.created_at,
            )
            for ev in sorted(order.events, key=lambda e: e.created_at)
        ],
        created_at=order.created_at,
        updated_at=order.updated_at,
    )


async def _load_user_order(
    session: AsyncSession, user_id: str, order_id: str, *, populate_existing: bool = False
) -> Order:
    stmt = (
        select(Order)
        .where(Order.id == order_id, Order.user_id == user_id)
        .options(
            selectinload(Order.items),
            selectinload(Order.events),
            selectinload(Order.restaurant),
        )
    )
    if populate_existing:
        stmt = stmt.execution_options(populate_existing=True)
    order = (await session.execute(stmt)).scalar_one_or_none()
    if order is None:
        # Return 404 (not 403) so one user cannot even probe whether another user's order exists.
        raise NotFoundError(f"Order '{order_id}' not found.")
    return order


def _revalidate_cart_for_checkout(cart: Cart, user: User) -> None:
    """Re-verify open status, diet, and allergens immediately before preview/place."""
    if not cart.items or cart.restaurant is None:
        raise ValidationRuleError("CART_EMPTY", "Your cart is empty. Add items before ordering.")

    if not cart.restaurant.is_open:
        raise ValidationRuleError(
            code="RESTAURANT_CLOSED",
            message=f"'{cart.restaurant.name}' is currently closed and cannot accept orders.",
            details={"restaurant_id": cart.restaurant.id},
        )

    for line in cart.items:
        check_dish_safety(
            dish_id=line.dish.id,
            dish_name=line.dish.name,
            diet=user.diet,
            user_allergens=user.allergens,
            dish_veg_type=line.dish.veg_type,
            dish_jain_friendly=line.dish.jain_friendly,
            dish_allergens=line.dish.allergens,
        )


async def preview_order(
    session: AsyncSession,
    *,
    user: User,
    delivery_address: str | None = None,
) -> OrderPreviewResponse:
    """Validate cart and issue an expiring, single-use confirmation_id tied to cart hash."""
    settings = get_settings()
    cart = await get_or_create_cart(session, user.id)
    _revalidate_cart_for_checkout(cart, user)

    address = (delivery_address or user.delivery_address or "").strip()
    if not address:
        address = f"{user.city} (default delivery address)"

    summary = build_cart_response(cart, user)
    cart_hash = compute_cart_hash(cart.restaurant_id or "", _to_hashable_items(cart))
    expires_at = utc_now() + timedelta(seconds=settings.confirmation_ttl_seconds)

    confirmation = OrderConfirmation(
        user_id=user.id,
        restaurant_id=summary.restaurant_id or "",
        cart_hash=cart_hash,
        subtotal_inr=summary.subtotal_inr,
        delivery_fee_inr=summary.delivery_fee_inr,
        tax_inr=summary.tax_inr,
        total_inr=summary.total_inr,
        eta_minutes=summary.eta_minutes or 0,
        delivery_address=address,
        requires_high_value_confirm=summary.requires_high_value_confirm,
        snapshot={"items": [item.model_dump() for item in summary.items]},
        expires_at=expires_at,
    )
    session.add(confirmation)
    await session.commit()

    return OrderPreviewResponse(
        confirmation_id=confirmation.id,
        restaurant_id=summary.restaurant_id or "",
        restaurant_name=summary.restaurant_name or "",
        delivery_address=address,
        items=summary.items,
        subtotal_inr=summary.subtotal_inr,
        delivery_fee_inr=summary.delivery_fee_inr,
        tax_inr=summary.tax_inr,
        total_inr=summary.total_inr,
        eta_minutes=summary.eta_minutes or 0,
        distance_km=summary.distance_km or 0.0,
        requires_high_value_confirm=summary.requires_high_value_confirm,
        high_value_threshold_inr=settings.high_value_order_threshold_inr,
        expires_at=expires_at,
    )


async def place_order(
    session: AsyncSession,
    *,
    user: User,
    confirmation_id: str,
    idempotency_key: str | None = None,
    high_value_confirmed: bool = False,
) -> OrderResponse:
    """Place an order atomically — impossible without a valid, unexpired confirmation_id."""
    if not confirmation_id or not confirmation_id.strip():
        raise ValidationRuleError(
            "CONFIRMATION_REQUIRED",
            "A valid confirmation_id from preview_order is required to place an order.",
        )

    effective_idem_key = (idempotency_key or confirmation_id).strip()

    # 1. Idempotency check: repeated call with same key returns the original order cleanly.
    existing_order = (
        await session.execute(
            select(Order)
            .where(Order.user_id == user.id, Order.idempotency_key == effective_idem_key)
            .options(
                selectinload(Order.items),
                selectinload(Order.events),
                selectinload(Order.restaurant),
            )
        )
    ).scalar_one_or_none()
    if existing_order is not None:
        return _serialize_order(existing_order)

    # 2. Verify confirmation exists AND belongs to this exact authenticated user.
    confirmation = (
        await session.execute(
            select(OrderConfirmation).where(
                OrderConfirmation.id == confirmation_id.strip(),
                OrderConfirmation.user_id == user.id,
            )
        )
    ).scalar_one_or_none()
    if confirmation is None:
        raise ValidationRuleError(
            "CONFIRMATION_INVALID",
            "Confirmation ID not found or does not belong to your account. "
            "Call preview_order first.",
        )

    # 3. Single-use & expiry checks.
    if confirmation.used_at is not None:
        raise ConflictError(
            "CONFIRMATION_ALREADY_USED",
            "This confirmation ID has already been used. Call preview_order for a fresh preview.",
        )

    expires_at = confirmation.expires_at
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=UTC)
    if utc_now() > expires_at:
        raise ValidationRuleError(
            "CONFIRMATION_EXPIRED",
            "This confirmation ID has expired. Call preview_order to review current totals.",
        )

    # 4. Re-validate live cart integrity against the hash issued at preview time.
    cart = await get_or_create_cart(session, user.id)
    _revalidate_cart_for_checkout(cart, user)

    live_hash = compute_cart_hash(cart.restaurant_id or "", _to_hashable_items(cart))
    if live_hash != confirmation.cart_hash:
        raise ConflictError(
            "CART_CHANGED",
            "Your cart changed after preview_order was generated. Please preview again.",
        )

    # 5. Guardrail M5: orders strictly above ₹2,000 require an explicit second confirmation.
    if confirmation.requires_high_value_confirm and not high_value_confirmed:
        raise ValidationRuleError(
            code="HIGH_VALUE_CONFIRMATION_REQUIRED",
            message=(
                f"This order totals ₹{confirmation.total_inr}, which exceeds the "
                "high-value threshold. Explicit second confirmation is required."
            ),
            details={"total_inr": confirmation.total_inr, "confirmation_id": confirmation.id},
        )

    # 6. Commit order, immutable snapshots, initial lifecycle event, token burn & cart clear.
    now = utc_now()
    order = Order(
        id=_generate_order_id(),
        user_id=user.id,
        restaurant_id=confirmation.restaurant_id,
        confirmation_id=confirmation.id,
        idempotency_key=effective_idem_key,
        status=OrderStatus.PLACED.value,
        delivery_address=confirmation.delivery_address,
        subtotal_inr=confirmation.subtotal_inr,
        delivery_fee_inr=confirmation.delivery_fee_inr,
        tax_inr=confirmation.tax_inr,
        total_inr=confirmation.total_inr,
        eta_minutes=confirmation.eta_minutes,
        created_at=now,
        updated_at=now,
    )
    session.add(order)

    for line in sorted(cart.items, key=lambda c: c.dish_id):
        session.add(
            OrderItem(
                order_id=order.id,
                dish_id=line.dish.id,
                dish_name_snapshot=line.dish.name,
                unit_price_inr_snapshot=line.dish.price_inr,
                quantity=line.quantity,
            )
        )

    session.add(
        OrderEvent(
            order_id=order.id,
            status=OrderStatus.PLACED.value,
            note="Order placed and sent to the restaurant.",
            created_at=now,
        )
    )

    confirmation.used_at = now
    await session.execute(delete(CartItem).where(CartItem.cart_id == cart.id))
    cart.restaurant_id = None
    await session.commit()

    placed = await _load_user_order(session, user.id, order.id, populate_existing=True)
    return _serialize_order(placed)


async def list_orders(session: AsyncSession, user: User) -> list[OrderResponse]:
    """Return the authenticated user's order history, newest first."""
    stmt = (
        select(Order)
        .where(Order.user_id == user.id)
        .options(
            selectinload(Order.items),
            selectinload(Order.events),
            selectinload(Order.restaurant),
        )
        .order_by(Order.created_at.desc())
    )
    orders = (await session.execute(stmt)).scalars().all()
    return [_serialize_order(order) for order in orders]


async def track_order(session: AsyncSession, *, user: User, order_id: str) -> OrderResponse:
    """Return live status and full lifecycle timeline for an order owned by this user."""
    order = await _load_user_order(session, user.id, order_id)
    return _serialize_order(order)


async def advance_order_status(
    session: AsyncSession, *, user: User, order_id: str
) -> OrderResponse:
    """Simulator step: move an order one step forward along the exact required lifecycle."""
    order = await _load_user_order(session, user.id, order_id)
    current = OrderStatus(order.status)

    if current not in ORDER_LIFECYCLE_SEQUENCE:
        raise ConflictError(
            "ORDER_TERMINAL",
            f"Order '{order.id}' is in terminal status '{current.value}' and cannot advance.",
        )

    idx = ORDER_LIFECYCLE_SEQUENCE.index(current)
    if idx >= len(ORDER_LIFECYCLE_SEQUENCE) - 1:
        raise ConflictError(
            "ORDER_ALREADY_DELIVERED",
            f"Order '{order.id}' has already been delivered.",
        )

    next_status = ORDER_LIFECYCLE_SEQUENCE[idx + 1]
    if next_status not in ALLOWED_ORDER_TRANSITIONS[current]:
        raise ConflictError(
            "INVALID_TRANSITION",
            f"Cannot transition order from '{current.value}' to '{next_status.value}'.",
        )

    notes = {
        OrderStatus.ACCEPTED: "Restaurant accepted your order.",
        OrderStatus.PREPARING: "Kitchen is freshly preparing your dishes.",
        OrderStatus.OUT_FOR_DELIVERY: "Delivery partner picked up your order and is on the way.",
        OrderStatus.DELIVERED: "Order delivered. Enjoy your meal!",
    }
    now = utc_now()
    order.status = next_status.value
    order.updated_at = now
    session.add(
        OrderEvent(
            order_id=order.id,
            status=next_status.value,
            note=notes[next_status],
            created_at=now,
        )
    )
    await session.commit()
    return _serialize_order(
        await _load_user_order(session, user.id, order.id, populate_existing=True)
    )


async def cancel_order(
    session: AsyncSession,
    *,
    user: User,
    order_id: str,
    reason: str = "Cancelled by user",
) -> OrderResponse:
    """Cancel an order only while in PLACED or ACCEPTED status."""
    order = await _load_user_order(session, user.id, order_id)
    current = OrderStatus(order.status)

    if current not in CANCELLABLE_STATUSES:
        raise ConflictError(
            code="CANNOT_CANCEL_ORDER",
            message=(
                f"Order '{order.id}' cannot be cancelled because it is already '{current.value}'."
            ),
            details={"order_id": order.id, "status": current.value},
        )

    now = utc_now()
    order.status = OrderStatus.CANCELLED.value
    order.updated_at = now
    session.add(
        OrderEvent(
            order_id=order.id,
            status=OrderStatus.CANCELLED.value,
            note=reason.strip() or "Cancelled by user.",
            created_at=now,
        )
    )
    await session.commit()
    return _serialize_order(
        await _load_user_order(session, user.id, order.id, populate_existing=True)
    )
