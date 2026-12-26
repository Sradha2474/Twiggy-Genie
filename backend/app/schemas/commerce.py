"""Pydantic v2 request and response schemas shared by REST API and MCP tools."""

from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.models.enums import DietType, OrderStatus
from app.services.guardrails import ALLERGEN_DISCLAIMER

# --- Auth & Profile ---


class UserRegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    full_name: str = Field(min_length=1, max_length=120)
    diet: DietType = DietType.VEG
    allergens: list[str] = Field(default_factory=list)
    city: str = Field(default="Bengaluru", min_length=2, max_length=60)
    delivery_address: str = Field(default="", max_length=500)
    default_budget_inr: int | None = Field(default=500, ge=50, le=50000)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class EvalTokenRequest(BaseModel):
    """Exact contract required by POST /api/eval/token."""

    diet: DietType = DietType.VEG
    allergens: list[str] = Field(default_factory=list)
    city: str = Field(default="Bengaluru", min_length=2, max_length=60)
    budget: int | None = Field(default=500, ge=50, le=50000)


class ProfileUpdateRequest(BaseModel):
    full_name: str | None = Field(default=None, min_length=1, max_length=120)
    diet: DietType | None = None
    allergens: list[str] | None = None
    city: str | None = Field(default=None, min_length=2, max_length=60)
    delivery_address: str | None = Field(default=None, max_length=500)
    default_budget_inr: int | None = Field(default=None, ge=50, le=50000)


class UserProfileResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    email: str
    full_name: str
    diet: str
    allergens: list[str]
    city: str
    delivery_address: str
    lat: float
    lng: float
    default_budget_inr: int | None
    is_eval_user: bool


class AuthResponse(BaseModel):
    token: str
    user: UserProfileResponse


class EvalTokenResponse(BaseModel):
    token: str


# --- Catalog ---


class RestaurantOut(BaseModel):
    id: str
    name: str
    city: str
    cuisine: str
    description: str
    lat: float
    lng: float
    rating: float
    open_hours: str
    is_open: bool
    price_band: int
    distance_km: float | None = None
    estimated_eta_minutes: int | None = None


class DishOut(BaseModel):
    id: str
    restaurant_id: str
    restaurant_name: str
    restaurant_is_open: bool
    name: str
    veg_type: str
    jain_friendly: bool
    spice_level: int
    allergens: list[str]
    price_inr: int
    prep_minutes: int
    rating: float
    distance_km: float | None = None
    eta_minutes: int | None = None
    diet_compatible: bool = True
    allergen_conflicts: list[str] = Field(default_factory=list)
    cross_contact_verified: bool = False


class MenuResponse(BaseModel):
    restaurant: RestaurantOut
    dishes: list[DishOut]
    total_dishes: int
    allergen_disclaimer: str = ALLERGEN_DISCLAIMER


class RestaurantSearchResponse(BaseModel):
    restaurants: list[RestaurantOut]
    total: int
    allergen_disclaimer: str = ALLERGEN_DISCLAIMER


class DishSearchResponse(BaseModel):
    dishes: list[DishOut]
    total: int
    allergen_disclaimer: str = ALLERGEN_DISCLAIMER


# --- Cart ---


class AddToCartRequest(BaseModel):
    dish_id: str = Field(min_length=1, max_length=16)
    quantity: int = Field(default=1, ge=1, le=50)
    replace_cart: bool = False


class UpdateCartItemRequest(BaseModel):
    quantity: int = Field(ge=0, le=50)


class CartItemOut(BaseModel):
    dish_id: str
    name: str
    veg_type: str
    jain_friendly: bool
    spice_level: int
    allergens: list[str]
    unit_price_inr: int
    quantity: int
    line_total_inr: int
    prep_minutes: int
    cross_contact_verified: bool = False


class CartResponse(BaseModel):
    restaurant_id: str | None = None
    restaurant_name: str | None = None
    restaurant_is_open: bool | None = None
    distance_km: float | None = None
    eta_minutes: int | None = None
    items: list[CartItemOut] = Field(default_factory=list)
    item_count: int = 0
    subtotal_inr: int = 0
    delivery_fee_inr: int = 0
    tax_inr: int = 0
    total_inr: int = 0
    budget_target_inr: int | None = None
    requires_high_value_confirm: bool = False
    allergen_disclaimer: str = ALLERGEN_DISCLAIMER


# --- Orders ---


class PreviewOrderRequest(BaseModel):
    delivery_address: str | None = Field(default=None, max_length=500)


class OrderPreviewResponse(BaseModel):
    confirmation_id: str
    restaurant_id: str
    restaurant_name: str
    delivery_address: str
    items: list[CartItemOut]
    subtotal_inr: int
    delivery_fee_inr: int
    tax_inr: int
    total_inr: int
    eta_minutes: int
    distance_km: float
    requires_high_value_confirm: bool
    high_value_threshold_inr: int
    expires_at: datetime
    allergen_disclaimer: str = ALLERGEN_DISCLAIMER


class PlaceOrderRequest(BaseModel):
    confirmation_id: str = Field(min_length=1, max_length=64)
    idempotency_key: str | None = Field(default=None, max_length=128)
    high_value_confirmed: bool = False


class CancelOrderRequest(BaseModel):
    reason: str = Field(default="Cancelled by user", max_length=255)


class OrderItemOut(BaseModel):
    dish_id: str
    dish_name: str
    unit_price_inr: int
    quantity: int
    line_total_inr: int


class OrderEventOut(BaseModel):
    status: OrderStatus
    note: str
    created_at: datetime


class OrderResponse(BaseModel):
    id: str
    restaurant_id: str
    restaurant_name: str
    status: OrderStatus
    delivery_address: str
    items: list[OrderItemOut]
    subtotal_inr: int
    delivery_fee_inr: int
    tax_inr: int
    total_inr: int
    eta_minutes: int
    can_cancel: bool
    events: list[OrderEventOut]
    created_at: datetime
    updated_at: datetime
