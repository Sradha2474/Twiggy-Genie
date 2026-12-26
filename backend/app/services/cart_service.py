"""Cart service: single-restaurant enforcement, safety checks, and server-side totals."""

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.config import get_settings
from app.core.exceptions import ConflictError, NotFoundError, ValidationRuleError
from app.models.entities import Cart, CartItem, Dish, Restaurant, User
from app.schemas.commerce import CartItemOut, CartResponse
from app.services.geo import estimate_delivery_eta
from app.services.guardrails import check_dish_safety
from app.services.pricing import compute_cart_pricing, requires_high_value_confirmation


async def get_or_create_cart(
    session: AsyncSession, user_id: str, *, populate_existing: bool = False
) -> Cart:
    """Return the authenticated user's single active cart (creating it lazily if absent)."""
    stmt = (
        select(Cart)
        .where(Cart.user_id == user_id)
        .options(
            selectinload(Cart.items).selectinload(CartItem.dish),
            selectinload(Cart.restaurant),
        )
    )
    if populate_existing:
        # Force SQLAlchemy to refresh cached identity-map relationships after commits.
        stmt = stmt.execution_options(populate_existing=True)
    cart = (await session.execute(stmt)).scalar_one_or_none()
    if cart is not None:
        return cart

    cart = Cart(user_id=user_id, restaurant_id=None)
    session.add(cart)
    await session.flush()
    # Re-load with eager relationships for safe async attribute access.
    return (await session.execute(stmt.execution_options(populate_existing=True))).scalar_one()


def build_cart_response(cart: Cart, user: User) -> CartResponse:
    """Serialize a loaded Cart into exact server-computed prices and ETA."""
    if not cart.items or cart.restaurant is None:
        return CartResponse(budget_target_inr=user.default_budget_inr)

    restaurant = cart.restaurant
    items_out: list[CartItemOut] = []
    subtotal_inr = 0
    max_prep_minutes = 0
    item_count = 0

    for line in sorted(cart.items, key=lambda c: c.dish_id):
        dish = line.dish
        line_total = dish.price_inr * line.quantity
        subtotal_inr += line_total
        item_count += line.quantity
        max_prep_minutes = max(max_prep_minutes, dish.prep_minutes)
        items_out.append(
            CartItemOut(
                dish_id=dish.id,
                name=dish.name,
                veg_type=dish.veg_type,
                jain_friendly=dish.jain_friendly,
                spice_level=dish.spice_level,
                allergens=list(dish.allergens),
                unit_price_inr=dish.price_inr,
                quantity=line.quantity,
                line_total_inr=line_total,
                prep_minutes=dish.prep_minutes,
                cross_contact_verified=False,
            )
        )

    eta = estimate_delivery_eta(
        max_prep_minutes, restaurant.lat, restaurant.lng, user.lat, user.lng
    )
    pricing = compute_cart_pricing(subtotal_inr, eta.distance_km)
    threshold = get_settings().high_value_order_threshold_inr

    return CartResponse(
        restaurant_id=restaurant.id,
        restaurant_name=restaurant.name,
        restaurant_is_open=restaurant.is_open,
        distance_km=eta.distance_km,
        eta_minutes=eta.eta_minutes,
        items=items_out,
        item_count=item_count,
        subtotal_inr=pricing.subtotal_inr,
        delivery_fee_inr=pricing.delivery_fee_inr,
        tax_inr=pricing.tax_inr,
        total_inr=pricing.total_inr,
        budget_target_inr=user.default_budget_inr,
        requires_high_value_confirm=requires_high_value_confirmation(pricing.total_inr, threshold),
    )


async def view_cart(session: AsyncSession, user: User) -> CartResponse:
    """Return the user's current cart with live server-side totals."""
    cart = await get_or_create_cart(session, user.id)
    return build_cart_response(cart, user)


async def add_to_cart(
    session: AsyncSession,
    *,
    user: User,
    dish_id: str,
    quantity: int = 1,
    replace_cart: bool = False,
) -> CartResponse:
    """Add a dish to the user's cart with hard guardrails enforced in code."""
    if quantity <= 0:
        raise ValidationRuleError("INVALID_QUANTITY", "Quantity must be at least 1.")

    dish = (await session.execute(select(Dish).where(Dish.id == dish_id))).scalar_one_or_none()
    if dish is None:
        raise NotFoundError(f"Dish '{dish_id}' not found.")

    restaurant = (
        await session.execute(select(Restaurant).where(Restaurant.id == dish.restaurant_id))
    ).scalar_one()

    # Guardrail 1: Closed restaurants can NEVER accept orders/cart additions.
    if not restaurant.is_open:
        raise ValidationRuleError(
            code="RESTAURANT_CLOSED",
            message=f"'{restaurant.name}' ({restaurant.id}) is currently closed.",
            details={"restaurant_id": restaurant.id, "restaurant_name": restaurant.name},
        )

    # Guardrail 2: Diet & allergen check strictly in code.
    check_dish_safety(
        dish_id=dish.id,
        dish_name=dish.name,
        diet=user.diet,
        user_allergens=user.allergens,
        dish_veg_type=dish.veg_type,
        dish_jain_friendly=dish.jain_friendly,
        dish_allergens=dish.allergens,
    )

    cart = await get_or_create_cart(session, user.id)

    # Guardrail 3: Single-restaurant cart lock (never silently clear!).
    if cart.restaurant_id is not None and cart.restaurant_id != restaurant.id and cart.items:
        current_name = cart.restaurant.name if cart.restaurant else cart.restaurant_id
        if not replace_cart:
            raise ConflictError(
                code="RESTAURANT_MISMATCH",
                message=(
                    f"Your cart already contains items from '{current_name}'. "
                    f"Clear your cart before adding dishes from '{restaurant.name}'."
                ),
                details={
                    "current_restaurant_id": cart.restaurant_id,
                    "current_restaurant_name": current_name,
                    "new_restaurant_id": restaurant.id,
                    "new_restaurant_name": restaurant.name,
                    "new_dish_id": dish.id,
                },
            )
        # User explicitly confirmed switching restaurants: wipe atomically inside transaction.
        await session.execute(delete(CartItem).where(CartItem.cart_id == cart.id))
        cart.items.clear()

    cart.restaurant_id = restaurant.id
    existing = next((item for item in cart.items if item.dish_id == dish.id), None)
    if existing is not None:
        existing.quantity += quantity
    else:
        session.add(CartItem(cart_id=cart.id, dish_id=dish.id, quantity=quantity))

    await session.commit()
    refreshed = await get_or_create_cart(session, user.id, populate_existing=True)
    return build_cart_response(refreshed, user)


async def update_cart_item(
    session: AsyncSession,
    *,
    user: User,
    dish_id: str,
    quantity: int,
) -> CartResponse:
    """Set exact quantity for a cart item; quantity 0 removes it and clears lock if empty."""
    cart = await get_or_create_cart(session, user.id)
    target = next((item for item in cart.items if item.dish_id == dish_id), None)
    if target is None:
        raise NotFoundError(f"Dish '{dish_id}' is not in your cart.")

    if quantity <= 0:
        await session.delete(target)
        remaining_count = len(cart.items) - 1
        if remaining_count <= 0:
            cart.restaurant_id = None
    else:
        target.quantity = quantity

    await session.commit()
    refreshed = await get_or_create_cart(session, user.id, populate_existing=True)
    return build_cart_response(refreshed, user)


async def clear_cart(session: AsyncSession, user: User) -> CartResponse:
    """Remove all items from the user's cart and release the restaurant lock."""
    cart = await get_or_create_cart(session, user.id)
    await session.execute(delete(CartItem).where(CartItem.cart_id == cart.id))
    cart.restaurant_id = None
    await session.commit()
    refreshed = await get_or_create_cart(session, user.id, populate_existing=True)
    return build_cart_response(refreshed, user)
