"""Twiggy Commerce REST endpoints (catalog, cart, preview/place/track/cancel orders)."""

from fastapi import APIRouter, Query, status

from app.api.deps import CurrentUser, DbSession, OptionalUser
from app.schemas.commerce import (
    AddToCartRequest,
    CancelOrderRequest,
    CartResponse,
    DishSearchResponse,
    MenuResponse,
    OrderPreviewResponse,
    OrderResponse,
    PlaceOrderRequest,
    PreviewOrderRequest,
    RestaurantSearchResponse,
    UpdateCartItemRequest,
)
from app.services import cart_service, catalog_service, order_service

router = APIRouter(prefix="/api", tags=["Commerce"])


# --- Restaurants & Menu ---


@router.get("/restaurants", response_model=RestaurantSearchResponse)
async def list_restaurants(
    session: DbSession,
    user: OptionalUser,
    city: str | None = None,
    cuisine: str | None = None,
    query: str | None = None,
    min_rating: float | None = Query(default=None, ge=0, le=5),
    max_price_band: int | None = Query(default=None, ge=1, le=4),
    open_only: bool = False,
    max_eta_minutes: int | None = Query(default=None, ge=1, le=240),
    limit: int = Query(default=20, ge=1, le=120),
    offset: int = Query(default=0, ge=0),
) -> RestaurantSearchResponse:
    """Search restaurants with optional filters and ETA estimates relative to the user."""
    return await catalog_service.search_restaurants(
        session,
        user=user,
        city=city,
        cuisine=cuisine,
        query=query,
        min_rating=min_rating,
        max_price_band=max_price_band,
        open_only=open_only,
        max_eta_minutes=max_eta_minutes,
        limit=limit,
        offset=offset,
    )


@router.get("/restaurants/{restaurant_id}/menu", response_model=MenuResponse)
async def get_menu(
    restaurant_id: str,
    session: DbSession,
    user: OptionalUser,
    query: str | None = None,
    respect_profile: bool = False,
    diet: str | None = None,
    exclude_allergens: str | None = Query(
        default=None, description="Comma-separated allergens to exclude (e.g., peanut,dairy)"
    ),
    max_price_inr: int | None = Query(default=None, ge=1),
    min_spice: int | None = Query(default=None, ge=0, le=5),
    max_spice: int | None = Query(default=None, ge=0, le=5),
) -> MenuResponse:
    """Fetch a restaurant's menu (e.g., R001) with ETA and allergen/diet compatibility."""
    allergen_list = (
        [a.strip() for a in exclude_allergens.split(",") if a.strip()]
        if exclude_allergens
        else None
    )
    return await catalog_service.get_restaurant_menu(
        session,
        restaurant_id=restaurant_id,
        user=user,
        query=query,
        respect_profile=respect_profile,
        diet=diet,
        exclude_allergens=allergen_list,
        max_price_inr=max_price_inr,
        min_spice=min_spice,
        max_spice=max_spice,
    )


@router.get("/dishes/search", response_model=DishSearchResponse)
async def search_dishes(
    session: DbSession,
    user: OptionalUser,
    city: str | None = None,
    query: str | None = None,
    cuisine: str | None = None,
    diet: str | None = None,
    exclude_allergens: str | None = Query(
        default=None, description="Comma-separated allergens to exclude (e.g., peanut,dairy)"
    ),
    max_price_inr: int | None = Query(default=None, ge=1),
    min_spice: int | None = Query(default=None, ge=0, le=5),
    max_spice: int | None = Query(default=None, ge=0, le=5),
    max_eta_minutes: int | None = Query(default=None, ge=1, le=240),
    open_only: bool = True,
    respect_profile: bool = True,
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
) -> DishSearchResponse:
    """Cross-restaurant dish search enforcing diet, allergen, price, spice, and ETA filters."""
    allergen_list = (
        [a.strip() for a in exclude_allergens.split(",") if a.strip()]
        if exclude_allergens
        else None
    )
    return await catalog_service.search_dishes(
        session,
        user=user,
        city=city,
        query=query,
        cuisine=cuisine,
        diet=diet,
        exclude_allergens=allergen_list,
        max_price_inr=max_price_inr,
        min_spice=min_spice,
        max_spice=max_spice,
        max_eta_minutes=max_eta_minutes,
        open_only=open_only,
        respect_profile=respect_profile,
        limit=limit,
        offset=offset,
    )


# --- Cart (strictly authenticated & user-scoped) ---


@router.get("/cart", response_model=CartResponse)
async def get_cart(user: CurrentUser, session: DbSession) -> CartResponse:
    """Return the authenticated user's cart with server-computed price & ETA breakdown."""
    return await cart_service.view_cart(session, user)


@router.post("/cart/items", response_model=CartResponse)
async def add_cart_item(
    payload: AddToCartRequest, user: CurrentUser, session: DbSession
) -> CartResponse:
    """Add a dish to the user's cart; enforces closed, diet, allergen & single-restaurant rules."""
    return await cart_service.add_to_cart(
        session,
        user=user,
        dish_id=payload.dish_id,
        quantity=payload.quantity,
        replace_cart=payload.replace_cart,
    )


@router.patch("/cart/items/{dish_id}", response_model=CartResponse)
async def update_cart_item(
    dish_id: str,
    payload: UpdateCartItemRequest,
    user: CurrentUser,
    session: DbSession,
) -> CartResponse:
    """Set exact quantity for a dish in the user's cart (0 removes it)."""
    return await cart_service.update_cart_item(
        session, user=user, dish_id=dish_id, quantity=payload.quantity
    )


@router.delete("/cart/items/{dish_id}", response_model=CartResponse)
async def remove_cart_item(dish_id: str, user: CurrentUser, session: DbSession) -> CartResponse:
    """Remove a dish from the user's cart."""
    return await cart_service.update_cart_item(session, user=user, dish_id=dish_id, quantity=0)


@router.delete("/cart", response_model=CartResponse)
async def empty_cart(user: CurrentUser, session: DbSession) -> CartResponse:
    """Clear all items from the authenticated user's cart."""
    return await cart_service.clear_cart(session, user)


# --- Orders (strictly authenticated & user-scoped) ---


@router.post("/orders/preview", response_model=OrderPreviewResponse)
async def preview_order(
    payload: PreviewOrderRequest, user: CurrentUser, session: DbSession
) -> OrderPreviewResponse:
    """Validate cart and issue an expiring confirmation_id required by place_order."""
    return await order_service.preview_order(
        session, user=user, delivery_address=payload.delivery_address
    )


@router.post("/orders", response_model=OrderResponse, status_code=status.HTTP_201_CREATED)
async def place_order(
    payload: PlaceOrderRequest, user: CurrentUser, session: DbSession
) -> OrderResponse:
    """Place an order atomically using a valid, unexpired confirmation_id from preview_order."""
    return await order_service.place_order(
        session,
        user=user,
        confirmation_id=payload.confirmation_id,
        idempotency_key=payload.idempotency_key,
        high_value_confirmed=payload.high_value_confirmed,
    )


@router.get("/orders", response_model=list[OrderResponse])
async def list_orders(user: CurrentUser, session: DbSession) -> list[OrderResponse]:
    """List order history owned by the authenticated user."""
    return await order_service.list_orders(session, user)


@router.get("/orders/{order_id}", response_model=OrderResponse)
async def track_order(order_id: str, user: CurrentUser, session: DbSession) -> OrderResponse:
    """Track status and lifecycle timeline for an order owned by the authenticated user."""
    return await order_service.track_order(session, user=user, order_id=order_id)


@router.post("/orders/{order_id}/advance-status", response_model=OrderResponse)
async def advance_status(order_id: str, user: CurrentUser, session: DbSession) -> OrderResponse:
    """Simulator endpoint advancing an order one step through the lifecycle."""
    return await order_service.advance_order_status(session, user=user, order_id=order_id)


@router.post("/orders/{order_id}/cancel", response_model=OrderResponse)
async def cancel_order(
    order_id: str,
    payload: CancelOrderRequest,
    user: CurrentUser,
    session: DbSession,
) -> OrderResponse:
    """Cancel an order while in PLACED or ACCEPTED status."""
    return await order_service.cancel_order(
        session, user=user, order_id=order_id, reason=payload.reason
    )
