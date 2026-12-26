"""Export declarative Base and all ORM models so Alembic discovers metadata automatically."""

from app.core.database import Base
from app.models.entities import (
    Cart,
    CartItem,
    Dish,
    GroupOrder,
    GroupOrderItem,
    Order,
    OrderConfirmation,
    OrderEvent,
    OrderItem,
    Restaurant,
    User,
)
from app.models.enums import (
    ALLOWED_ORDER_TRANSITIONS,
    CANCELLABLE_STATUSES,
    ORDER_LIFECYCLE_SEQUENCE,
    DietType,
    OrderStatus,
    VegType,
)

__all__ = [
    "ALLOWED_ORDER_TRANSITIONS",
    "Base",
    "CANCELLABLE_STATUSES",
    "Cart",
    "CartItem",
    "DietType",
    "Dish",
    "GroupOrder",
    "GroupOrderItem",
    "ORDER_LIFECYCLE_SEQUENCE",
    "Order",
    "OrderConfirmation",
    "OrderEvent",
    "OrderItem",
    "OrderStatus",
    "Restaurant",
    "User",
    "VegType",
]
