"""Server-side integer-rupee pricing breakdown and deterministic cart hashing."""

import hashlib
import json
import math
from collections.abc import Sequence
from dataclasses import dataclass

BASE_DELIVERY_FEE_INR = 25
FREE_DISTANCE_KM = 3.0
EXTRA_FEE_PER_KM_INR = 5
MAX_DELIVERY_FEE_INR = 79
GST_PERCENT = 5


@dataclass(frozen=True)
class PriceBreakdown:
    """Exact integer-rupee cart/order totals calculated solely by the server."""

    subtotal_inr: int
    delivery_fee_inr: int
    tax_inr: int
    total_inr: int


@dataclass(frozen=True)
class HashableCartItem:
    """Minimal immutable representation of a cart line for SHA-256 fingerprinting."""

    dish_id: str
    quantity: int
    unit_price_inr: int


def compute_delivery_fee_inr(distance_km: float) -> int:
    """Compute delivery fee in whole rupees based on restaurant-to-user distance."""
    if distance_km <= FREE_DISTANCE_KM:
        return BASE_DELIVERY_FEE_INR
    extra_km = math.ceil(distance_km - FREE_DISTANCE_KM)
    return min(MAX_DELIVERY_FEE_INR, BASE_DELIVERY_FEE_INR + extra_km * EXTRA_FEE_PER_KM_INR)


def compute_gst_inr(subtotal_inr: int) -> int:
    """Compute 5% GST in whole rupees using exact integer half-up rounding (zero floats)."""
    return (subtotal_inr * GST_PERCENT + 50) // 100


def compute_cart_pricing(subtotal_inr: int, distance_km: float) -> PriceBreakdown:
    """Return server-computed subtotal, delivery fee, GST, and grand total."""
    if subtotal_inr <= 0:
        return PriceBreakdown(subtotal_inr=0, delivery_fee_inr=0, tax_inr=0, total_inr=0)
    delivery_fee_inr = compute_delivery_fee_inr(distance_km)
    tax_inr = compute_gst_inr(subtotal_inr)
    return PriceBreakdown(
        subtotal_inr=subtotal_inr,
        delivery_fee_inr=delivery_fee_inr,
        tax_inr=tax_inr,
        total_inr=subtotal_inr + delivery_fee_inr + tax_inr,
    )


def requires_high_value_confirmation(total_inr: int, threshold_inr: int = 2000) -> bool:
    """Return True when order total strictly exceeds the double-confirmation threshold."""
    return total_inr > threshold_inr


def compute_cart_hash(restaurant_id: str, items: Sequence[HashableCartItem]) -> str:
    """Produce a deterministic SHA-256 hash of restaurant + sorted cart lines and prices.

    If ANY dish is added, removed, re-quantified, or repriced after preview_order,
    this hash changes and place_order rejects the stale confirmation_id.
    """
    canonical_payload = {
        "restaurant_id": restaurant_id,
        "items": [
            {
                "dish_id": item.dish_id,
                "quantity": item.quantity,
                "unit_price_inr": item.unit_price_inr,
            }
            for item in sorted(items, key=lambda i: i.dish_id)
        ],
    }
    encoded = json.dumps(canonical_payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()
