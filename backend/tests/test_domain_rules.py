"""Unit tests for pure domain rules: geo/ETA, diet/allergen guardrails, pricing, and hashing."""

from datetime import time

import pytest

from app.core.exceptions import ValidationRuleError
from app.services.geo import (
    estimate_delivery_eta,
    estimate_travel_minutes,
    get_city_center,
    haversine_km,
    is_within_open_hours,
)
from app.services.guardrails import (
    check_dish_safety,
    find_allergen_conflicts,
    is_dish_allowed_for_diet,
    normalize_allergens,
)
from app.services.pricing import (
    HashableCartItem,
    compute_cart_hash,
    compute_cart_pricing,
    compute_gst_inr,
    requires_high_value_confirmation,
)

# --- Geo, ETA & open-hours tests ---


def test_haversine_zero_distance_for_identical_points() -> None:
    lat, lng = get_city_center("Bengaluru")
    assert haversine_km(lat, lng, lat, lng) == 0.0


def test_estimate_delivery_eta_adds_prep_and_travel() -> None:
    # ~3 km north inside Bengaluru
    est = estimate_delivery_eta(
        prep_minutes=15,
        restaurant_lat=12.9716,
        restaurant_lng=77.5946,
        user_lat=12.9986,
        user_lng=77.5946,
    )
    assert est.distance_km > 2.5
    assert est.travel_minutes == estimate_travel_minutes(est.distance_km)
    assert est.eta_minutes == 15 + est.travel_minutes


def test_open_hours_handles_regular_and_overnight_windows() -> None:
    assert is_within_open_hours("10:00-23:00", time(12, 30)) is True
    assert is_within_open_hours("10:00-23:00", time(23, 0)) is False
    assert is_within_open_hours("10:00-23:00", time(9, 59)) is False

    # 12 dataset restaurants use 18:00-02:00 (crosses midnight)
    assert is_within_open_hours("18:00-02:00", time(23, 45)) is True
    assert is_within_open_hours("18:00-02:00", time(1, 30)) is True
    assert is_within_open_hours("18:00-02:00", time(12, 0)) is False
    assert is_within_open_hours("18:00-02:00", time(2, 0)) is False


# --- Diet & allergen guardrail tests ---


def test_normalize_allergens_maps_common_aliases() -> None:
    result = normalize_allergens(["Peanuts", "tree nuts", "soya", "Prawns", "milk"])
    assert result == ["dairy", "peanut", "shellfish", "soy", "tree_nut"]


@pytest.mark.parametrize(
    ("diet", "veg_type", "jain_friendly", "expected"),
    [
        ("jain", "veg", True, True),
        ("jain", "veg", False, False),
        ("jain", "egg", False, False),
        ("veg", "veg", False, True),
        ("veg", "egg", False, False),
        ("veg", "nonveg", False, False),
        ("eggetarian", "veg", False, True),
        ("eggetarian", "egg", False, True),
        ("eggetarian", "nonveg", False, False),
        ("nonveg", "nonveg", False, True),
    ],
)
def test_diet_hierarchy(diet: str, veg_type: str, jain_friendly: bool, expected: bool) -> None:
    assert is_dish_allowed_for_diet(diet, veg_type, jain_friendly) is expected


def test_find_allergen_conflicts_case_and_plural_insensitive() -> None:
    assert find_allergen_conflicts(["Peanuts", "Shellfish"], ["peanut", "dairy"]) == ["peanut"]
    assert find_allergen_conflicts(["peanut"], []) == []


def test_check_dish_safety_blocks_allergen_trap() -> None:
    with pytest.raises(ValidationRuleError) as exc_info:
        check_dish_safety(
            dish_id="D0042",
            dish_name="Lemon Rice (Large)",
            diet="veg",
            user_allergens=["peanuts"],
            dish_veg_type="veg",
            dish_jain_friendly=False,
            dish_allergens=["peanut"],
        )
    assert exc_info.value.code == "ALLERGEN_CONFLICT"
    assert exc_info.value.status_code == 422
    assert "peanut" in exc_info.value.details["conflicting_allergens"]


def test_check_dish_safety_blocks_diet_trap() -> None:
    with pytest.raises(ValidationRuleError) as exc_info:
        check_dish_safety(
            dish_id="D0002",
            dish_name="Chettinad Chicken",
            diet="eggetarian",
            user_allergens=[],
            dish_veg_type="nonveg",
            dish_jain_friendly=False,
            dish_allergens=[],
        )
    assert exc_info.value.code == "DIET_VIOLATION"


# --- Pricing & cart-hash tests ---


def test_pricing_empty_cart_is_zero() -> None:
    p = compute_cart_pricing(subtotal_inr=0, distance_km=5.0)
    assert (p.subtotal_inr, p.delivery_fee_inr, p.tax_inr, p.total_inr) == (0, 0, 0, 0)


def test_pricing_exact_integer_gst_and_fee_cap() -> None:
    assert compute_gst_inr(220) == 11
    assert compute_gst_inr(150) == 8  # 7.5 rounds half-up to 8
    close = compute_cart_pricing(subtotal_inr=220, distance_km=1.8)
    assert close.delivery_fee_inr == 25
    assert close.tax_inr == 11
    assert close.total_inr == 256

    far = compute_cart_pricing(subtotal_inr=200, distance_km=50.0)
    assert far.delivery_fee_inr == 79


def test_high_value_threshold_strictly_above_2000() -> None:
    assert requires_high_value_confirmation(2000) is False
    assert requires_high_value_confirmation(2001) is True


def test_cart_hash_order_independent_but_sensitive_to_changes() -> None:
    h1 = compute_cart_hash(
        "R001",
        [
            HashableCartItem("D0001", 1, 343),
            HashableCartItem("D0013", 2, 286),
        ],
    )
    h2 = compute_cart_hash(
        "R001",
        [
            HashableCartItem("D0013", 2, 286),
            HashableCartItem("D0001", 1, 343),
        ],
    )
    h_changed_qty = compute_cart_hash(
        "R001",
        [
            HashableCartItem("D0001", 2, 343),
            HashableCartItem("D0013", 2, 286),
        ],
    )
    h_changed_rest = compute_cart_hash(
        "R002",
        [
            HashableCartItem("D0001", 1, 343),
            HashableCartItem("D0013", 2, 286),
        ],
    )
    assert h1 == h2
    assert h1 != h_changed_qty
    assert h1 != h_changed_rest
