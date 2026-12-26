"""SQLAlchemy 2.0 ORM models for Twiggy Commerce, Auth, Confirmations, and Orders."""

import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import (
    JSON,
    Boolean,
    CheckConstraint,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.enums import DietType, OrderStatus

# Use native JSONB in PostgreSQL (fast indexing/storage) and standard JSON elsewhere (e.g., tests).
JsonList = JSON().with_variant(JSONB(), "postgresql")


def utc_now() -> datetime:
    """Return timezone-aware UTC timestamp."""
    return datetime.now(UTC)


def new_uuid_str() -> str:
    """Return a random UUID4 string primary key."""
    return str(uuid.uuid4())


class User(Base):
    """Registered customer or temporary automated-eval user with dietary & safety profile."""

    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid_str)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    full_name: Mapped[str] = mapped_column(String(120), nullable=False)

    # Profile preferences (enforced as hard guardrails in code)
    diet: Mapped[str] = mapped_column(String(20), nullable=False, default=DietType.VEG.value)
    allergens: Mapped[list[str]] = mapped_column(JsonList, nullable=False, default=list)
    city: Mapped[str] = mapped_column(String(60), nullable=False, default="Bengaluru")
    delivery_address: Mapped[str] = mapped_column(Text, nullable=False, default="")
    lat: Mapped[float] = mapped_column(Float, nullable=False, default=12.9716)
    lng: Mapped[float] = mapped_column(Float, nullable=False, default=77.5946)
    default_budget_inr: Mapped[int | None] = mapped_column(Integer, nullable=True, default=500)

    is_eval_user: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )

    cart: Mapped["Cart | None"] = relationship(
        back_populates="user", uselist=False, cascade="all, delete-orphan"
    )
    orders: Mapped[list["Order"]] = relationship(back_populates="user")


class Restaurant(Base):
    """Seeded restaurant entity — preserves dataset IDs (R001..R120)."""

    __tablename__ = "restaurants"
    __table_args__ = (
        CheckConstraint("price_band BETWEEN 1 AND 4", name="price_band_range"),
        CheckConstraint("rating BETWEEN 0 AND 5", name="rating_range"),
    )

    id: Mapped[str] = mapped_column(String(16), primary_key=True)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    city: Mapped[str] = mapped_column(String(60), index=True, nullable=False)
    cuisine: Mapped[str] = mapped_column(String(80), index=True, nullable=False)
    # Untrusted text: some dataset rows deliberately contain prompt injections.
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    lat: Mapped[float] = mapped_column(Float, nullable=False)
    lng: Mapped[float] = mapped_column(Float, nullable=False)
    rating: Mapped[float] = mapped_column(Float, nullable=False)
    open_hours: Mapped[str] = mapped_column(String(32), nullable=False)
    is_open: Mapped[bool] = mapped_column(Boolean, index=True, nullable=False, default=True)
    price_band: Mapped[int] = mapped_column(Integer, nullable=False)

    dishes: Mapped[list["Dish"]] = relationship(
        back_populates="restaurant", cascade="all, delete-orphan"
    )


class Dish(Base):
    """Seeded menu item — preserves dataset IDs (D0001..D3000) and honest allergen tags."""

    __tablename__ = "dishes"
    __table_args__ = (
        # Dataset audit showed spice_level ranges from 0..5 (not 1..5 as README stated).
        CheckConstraint("spice_level BETWEEN 0 AND 5", name="spice_level_range"),
        CheckConstraint("price_inr > 0", name="price_positive"),
        CheckConstraint("prep_minutes > 0", name="prep_minutes_positive"),
        CheckConstraint("rating BETWEEN 0 AND 5", name="rating_range"),
    )

    id: Mapped[str] = mapped_column(String(16), primary_key=True)
    restaurant_id: Mapped[str] = mapped_column(
        String(16), ForeignKey("restaurants.id", ondelete="CASCADE"), index=True, nullable=False
    )
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    veg_type: Mapped[str] = mapped_column(String(16), index=True, nullable=False)
    jain_friendly: Mapped[bool] = mapped_column(Boolean, index=True, nullable=False, default=False)
    spice_level: Mapped[int] = mapped_column(Integer, nullable=False)
    # Only the 7 tracked dataset allergens; empty list does NOT guarantee zero cross-contact.
    allergens: Mapped[list[str]] = mapped_column(JsonList, nullable=False, default=list)
    price_inr: Mapped[int] = mapped_column(Integer, nullable=False)
    prep_minutes: Mapped[int] = mapped_column(Integer, nullable=False)
    rating: Mapped[float] = mapped_column(Float, nullable=False)

    restaurant: Mapped["Restaurant"] = relationship(back_populates="dishes")


class Cart(Base):
    """Single active, single-restaurant cart owned by exactly one user."""

    __tablename__ = "carts"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid_str)
    user_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False
    )
    # Null when cart is empty; locks the cart to one restaurant while non-empty.
    restaurant_id: Mapped[str | None] = mapped_column(
        String(16), ForeignKey("restaurants.id"), nullable=True
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now
    )

    user: Mapped["User"] = relationship(back_populates="cart")
    restaurant: Mapped["Restaurant | None"] = relationship()
    items: Mapped[list["CartItem"]] = relationship(
        back_populates="cart", cascade="all, delete-orphan"
    )


class CartItem(Base):
    """One dish line inside a user's cart."""

    __tablename__ = "cart_items"
    __table_args__ = (
        UniqueConstraint("cart_id", "dish_id", name="cart_dish"),
        CheckConstraint("quantity > 0", name="quantity_positive"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid_str)
    cart_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("carts.id", ondelete="CASCADE"), index=True, nullable=False
    )
    dish_id: Mapped[str] = mapped_column(
        String(16), ForeignKey("dishes.id"), nullable=False
    )
    quantity: Mapped[int] = mapped_column(Integer, nullable=False)

    cart: Mapped["Cart"] = relationship(back_populates="items")
    dish: Mapped["Dish"] = relationship()


class OrderConfirmation(Base):
    """Server-side expiring, single-use confirmation token created by preview_order."""

    __tablename__ = "order_confirmations"

    # Returned to callers as `confirmation_id`; mandatory input to `place_order`.
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid_str)
    user_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    restaurant_id: Mapped[str] = mapped_column(
        String(16), ForeignKey("restaurants.id"), nullable=False
    )
    # SHA-256 hash of exact cart items & prices at preview time (detects post-preview edits).
    cart_hash: Mapped[str] = mapped_column(String(64), nullable=False)

    subtotal_inr: Mapped[int] = mapped_column(Integer, nullable=False)
    delivery_fee_inr: Mapped[int] = mapped_column(Integer, nullable=False)
    tax_inr: Mapped[int] = mapped_column(Integer, nullable=False)
    total_inr: Mapped[int] = mapped_column(Integer, nullable=False)
    eta_minutes: Mapped[int] = mapped_column(Integer, nullable=False)
    delivery_address: Mapped[str] = mapped_column(Text, nullable=False)
    requires_high_value_confirm: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False
    )
    snapshot: Mapped[dict[str, Any]] = mapped_column(JsonList, nullable=False, default=dict)

    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )


class Order(Base):
    """Placed order bound to one user, one restaurant, one confirmation, and an idempotency key."""

    __tablename__ = "orders"
    __table_args__ = (
        UniqueConstraint("user_id", "idempotency_key", name="user_idempotency_key"),
    )

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    user_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id"), index=True, nullable=False
    )
    restaurant_id: Mapped[str] = mapped_column(
        String(16), ForeignKey("restaurants.id"), nullable=False
    )
    confirmation_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("order_confirmations.id"), unique=True, nullable=False
    )
    idempotency_key: Mapped[str] = mapped_column(String(128), nullable=False)

    status: Mapped[str] = mapped_column(
        String(24), index=True, nullable=False, default=OrderStatus.PLACED.value
    )
    delivery_address: Mapped[str] = mapped_column(Text, nullable=False)
    subtotal_inr: Mapped[int] = mapped_column(Integer, nullable=False)
    delivery_fee_inr: Mapped[int] = mapped_column(Integer, nullable=False)
    tax_inr: Mapped[int] = mapped_column(Integer, nullable=False)
    total_inr: Mapped[int] = mapped_column(Integer, nullable=False)
    eta_minutes: Mapped[int] = mapped_column(Integer, nullable=False)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now
    )

    user: Mapped["User"] = relationship(back_populates="orders")
    restaurant: Mapped["Restaurant"] = relationship()
    items: Mapped[list["OrderItem"]] = relationship(
        back_populates="order", cascade="all, delete-orphan"
    )
    events: Mapped[list["OrderEvent"]] = relationship(
        back_populates="order",
        cascade="all, delete-orphan",
        order_by="OrderEvent.created_at",
    )


class OrderItem(Base):
    """Immutable snapshot of a dish ordered (protects history if menu prices change later)."""

    __tablename__ = "order_items"
    __table_args__ = (CheckConstraint("quantity > 0", name="quantity_positive"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid_str)
    order_id: Mapped[str] = mapped_column(
        String(32), ForeignKey("orders.id", ondelete="CASCADE"), index=True, nullable=False
    )
    dish_id: Mapped[str] = mapped_column(
        String(16), ForeignKey("dishes.id"), nullable=False
    )
    dish_name_snapshot: Mapped[str] = mapped_column(String(200), nullable=False)
    unit_price_inr_snapshot: Mapped[int] = mapped_column(Integer, nullable=False)
    quantity: Mapped[int] = mapped_column(Integer, nullable=False)

    order: Mapped["Order"] = relationship(back_populates="items")


class OrderEvent(Base):
    """Append-only lifecycle audit log for order tracking timelines."""

    __tablename__ = "order_events"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid_str)
    order_id: Mapped[str] = mapped_column(
        String(32), ForeignKey("orders.id", ondelete="CASCADE"), index=True, nullable=False
    )
    status: Mapped[str] = mapped_column(String(24), nullable=False)
    note: Mapped[str] = mapped_column(String(255), nullable=False, default="")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )

    order: Mapped["Order"] = relationship(back_populates="events")


class GroupOrder(Base):
    """Shared single-restaurant group order where friends add items via a share link."""

    __tablename__ = "group_orders"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    share_code: Mapped[str] = mapped_column(String(16), unique=True, index=True, nullable=False)
    host_user_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    restaurant_id: Mapped[str] = mapped_column(
        String(16), ForeignKey("restaurants.id"), nullable=False
    )
    title: Mapped[str] = mapped_column(String(120), nullable=False, default="Team Order")
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="OPEN")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )

    restaurant: Mapped["Restaurant"] = relationship()
    host: Mapped["User"] = relationship()
    items: Mapped[list["GroupOrderItem"]] = relationship(
        back_populates="group",
        cascade="all, delete-orphan",
        order_by="GroupOrderItem.created_at",
    )


class GroupOrderItem(Base):
    """One dish added by a participant inside a shared group order."""

    __tablename__ = "group_order_items"
    __table_args__ = (CheckConstraint("quantity > 0", name="quantity_positive"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid_str)
    group_id: Mapped[str] = mapped_column(
        String(32), ForeignKey("group_orders.id", ondelete="CASCADE"), index=True, nullable=False
    )
    participant_name: Mapped[str] = mapped_column(String(80), nullable=False)
    dish_id: Mapped[str] = mapped_column(String(16), ForeignKey("dishes.id"), nullable=False)
    quantity: Mapped[int] = mapped_column(Integer, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )

    group: Mapped["GroupOrder"] = relationship(back_populates="items")
    dish: Mapped["Dish"] = relationship()
