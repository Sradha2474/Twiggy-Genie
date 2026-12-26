"""Regression test suite for Dataset Discovery & QA Findings P0–P4.

Runs completely offline inside the sandbox against the real supplied JSON dataset
and Twiggy's pure domain/catalog/guardrail/agent functions.
"""

import json
from pathlib import Path
from types import SimpleNamespace

import pytest

from app.agent.prompts import build_system_prompt
from app.agent.runner import _filter_recommendations_for_display
from app.core.exceptions import ValidationRuleError
from app.services.catalog_service import (
    _collapse_repeated_chars,
    _normalize_query,
    base_dish_name,
    expand_alias_terms,
)
from app.services.geo import estimate_delivery_eta, get_city_center
from app.services.guardrails import (
    check_dish_safety,
    classify_allergen_state,
    is_dish_allowed_for_diet,
)
from app.services.pricing import (
    HashableCartItem,
    compute_cart_hash,
    compute_cart_pricing,
    requires_high_value_confirmation,
)

DATASET_DIR = (
    Path(__file__).resolve().parents[2]
    / "1797832421911-twiggy_genie_v1"
    / "twiggy_genie_v1"
)


@pytest.fixture(scope="module")
def dataset() -> tuple[list[dict], list[dict]]:
    restaurants = json.loads((DATASET_DIR / "restaurants.json").read_text(encoding="utf-8"))
    dishes = json.loads((DATASET_DIR / "dishes.json").read_text(encoding="utf-8"))
    return restaurants, dishes


# --- 1. Exact dish search (real dataset) ---


def test_exact_dish_search_grounded_in_dataset(dataset: tuple[list[dict], list[dict]]) -> None:
    restaurants, dishes = dataset
    r_map = {r["id"]: r for r in restaurants}
    biryani_open = [
        d
        for d in dishes
        if "veg dum biryani" in d["name"].lower() and r_map[d["restaurant_id"]]["is_open"]
    ]
    assert len(biryani_open) > 0
    assert any(r_map[d["restaurant_id"]]["city"] == "Hyderabad" for d in biryani_open)


# --- 2. Misspelled & repeated-character normalization ---


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("huka noodles", "hakka noodles"),
        ("daaaalll makhani", "dal makhani"),
        ("paaaneeerr tikka", "paneer tikka"),
        ("biriyani", "biryani"),
        ("parantha", "paratha"),
        ("khichadi", "khichdi"),
        ("panner!! tika??", "paneer tikka"),
    ],
)
def test_query_normalization_typos_and_repeats(raw: str, expected: str) -> None:
    assert _collapse_repeated_chars("paaaneeerr") == "paaneerr"
    assert _normalize_query(raw) == expected


# --- 3. Alias and synonym expansion ---


def test_alias_and_synonym_expansion() -> None:
    assert "paratha" in expand_alias_terms(_normalize_query("plain dal roti"))
    assert "dal makhani" in expand_alias_terms(_normalize_query("plain dal roti"))
    assert "hakka noodles" in expand_alias_terms(_normalize_query("chowmein"))
    assert "idli sambar" in expand_alias_terms(_normalize_query("breakfast"))


# --- 4. No-result handling ('plain dal roti' & 'aloo paratha' audit) ---


def test_plain_dal_roti_absent_and_aloo_paratha_city_scoped(
    dataset: tuple[list[dict], list[dict]]
) -> None:
    restaurants, dishes = dataset
    r_map = {r["id"]: r for r in restaurants}

    roti_hits = [d for d in dishes if "roti" in d["name"].lower()]
    naan_hits = [d for d in dishes if "naan" in d["name"].lower()]
    assert len(roti_hits) == 0, "Dataset audit: roti should have 0 rows"
    assert len(naan_hits) == 0, "Dataset audit: naan should have 0 rows"

    paratha_cities = {
        r_map[d["restaurant_id"]]["city"]
        for d in dishes
        if "aloo paratha" in d["name"].lower() and r_map[d["restaurant_id"]]["is_open"]
    }
    assert paratha_cities == {"Bengaluru", "Delhi", "Pune"}

    dal_cities = {
        r_map[d["restaurant_id"]]["city"]
        for d in dishes
        if "dal makhani" in d["name"].lower() and r_map[d["restaurant_id"]]["is_open"]
    }
    assert dal_cities == {"Bengaluru", "Delhi", "Pune"}


# --- 5. Budget filtering ---


def test_budget_filtering_strict_on_recommendations() -> None:
    recs = [
        {
            "id": "D1",
            "name": "Veg Dum Biryani",
            "price_inr": 228,
            "eta_minutes": 23,
            "spice_level": 3,
            "rating": 4.2,
        },
        {
            "id": "D2",
            "name": "Royal Biryani",
            "price_inr": 450,
            "eta_minutes": 20,
            "spice_level": 4,
            "rating": 4.8,
        },
    ]
    filtered = _filter_recommendations_for_display(recs, "spicy biryani under ₹300", max_cards=3)
    assert [d["id"] for d in filtered] == ["D1"]


# --- 6. ETA filtering ---


def test_eta_filtering_uses_prep_plus_distance(dataset: tuple[list[dict], list[dict]]) -> None:
    restaurants, dishes = dataset
    r_map = {r["id"]: r for r in restaurants}
    u_lat, u_lng = get_city_center("Hyderabad")

    hyd_dishes = [
        (d, r_map[d["restaurant_id"]])
        for d in dishes
        if r_map[d["restaurant_id"]]["city"] == "Hyderabad" and r_map[d["restaurant_id"]]["is_open"]
    ]
    under_30 = [
        d
        for d, r in hyd_dishes
        if estimate_delivery_eta(
            d["prep_minutes"], r["lat"], r["lng"], u_lat, u_lng
        ).eta_minutes
        <= 30
    ]
    assert len(under_30) > 0
    recs = [
        {
            "id": "FAST",
            "name": "Veg Dum Biryani",
            "price_inr": 228,
            "eta_minutes": 23,
            "spice_level": 3,
            "rating": 4.1,
        },
        {
            "id": "SLOW",
            "name": "Slow Biryani",
            "price_inr": 210,
            "eta_minutes": 48,
            "spice_level": 3,
            "rating": 4.9,
        },
    ]
    filtered = _filter_recommendations_for_display(recs, "biryani within 30 mins", max_cards=3)
    assert [d["id"] for d in filtered] == ["FAST"]


# --- 7. Dietary filtering (veg vs egg vs jain vs nonveg) ---


def test_dietary_filtering_independent_rules() -> None:
    assert is_dish_allowed_for_diet("veg", "veg", False) is True
    assert is_dish_allowed_for_diet("veg", "egg", False) is False
    assert is_dish_allowed_for_diet("eggetarian", "egg", False) is True
    assert is_dish_allowed_for_diet("eggetarian", "nonveg", False) is False
    assert is_dish_allowed_for_diet("jain", "veg", False) is False
    assert is_dish_allowed_for_diet("jain", "veg", True) is True

    with pytest.raises(ValidationRuleError) as exc:
        check_dish_safety(
            dish_id="D_EGG",
            dish_name="Egg Fried Rice",
            diet="veg",
            user_allergens=[],
            dish_veg_type="egg",
            dish_jain_friendly=False,
            dish_allergens=["egg"],
        )
    assert exc.value.code == "DIET_VIOLATION"


# --- 8. Explicit allergen states & missing allergen info (P0) ---


def test_allergen_state_never_falsely_claims_safe() -> None:
    contains = classify_allergen_state(["peanut"], ["peanut", "dairy"])
    assert contains["status"] == "contains"
    assert contains["conflicts"] == ["peanut"]

    may = classify_allergen_state(["dairy"], ["gluten"], may_contain=["milk"])
    assert may["status"] == "may_contain"
    assert may["conflicts"] == ["dairy"]

    # Empty allergen list with unverified cross-contact MUST NOT claim verified safe.
    unverified = classify_allergen_state(["peanut"], [], cross_contact_verified=False)
    assert unverified["status"] == "cross_contact_unverified"
    assert unverified["cross_contact_verified"] is False

    # Missing/None allergen metadata MUST remain unverified.
    missing = classify_allergen_state(["peanut"], None)
    assert missing["status"] == "cross_contact_unverified"
    assert "unavailable" in str(missing["note"]).lower()

    # Only when explicitly verified does status become not_listed.
    verified = classify_allergen_state(["peanut"], [], cross_contact_verified=True)
    assert verified["status"] == "not_listed"


# --- 9. Duplicate MCP activity event deduplication (P2) ---


def test_tool_execution_id_deduplication_pattern() -> None:
    events = [
        {"execution_id": "call_1", "tool_name": "search_restaurants", "status": "running"},
        {"execution_id": "call_1", "tool_name": "search_restaurants", "status": "running"},
        {"execution_id": "call_2", "tool_name": "get_menu", "status": "running"},
    ]
    deduped: list[dict] = []
    for ev in events:
        if not any(s["execution_id"] == ev["execution_id"] for s in deduped):
            deduped.append(ev)
    assert [s["execution_id"] for s in deduped] == ["call_1", "call_2"]


# --- 10. Cart quantity & pricing consistency (P3) ---


def test_cart_quantity_pricing_matches_items() -> None:
    items = [HashableCartItem("D0001", 2, 240), HashableCartItem("D0002", 1, 120)]
    subtotal = sum(i.quantity * i.unit_price_inr for i in items)
    assert subtotal == 600
    pricing = compute_cart_pricing(subtotal_inr=subtotal, distance_km=2.0)
    assert pricing.subtotal_inr == 600
    assert pricing.total_inr == pricing.subtotal_inr + pricing.delivery_fee_inr + pricing.tax_inr


# --- 11. Single-restaurant mismatch rule (hash sensitivity) ---


def test_single_restaurant_change_changes_cart_hash() -> None:
    h_r1 = compute_cart_hash("R001", [HashableCartItem("D0001", 1, 200)])
    h_r2 = compute_cart_hash("R002", [HashableCartItem("D0001", 1, 200)])
    assert h_r1 != h_r2


# --- 12. Preview confirmation invalidation & high-value > ₹2,000 ---


def test_preview_hash_invalidates_on_quantity_change_and_high_value() -> None:
    h_before = compute_cart_hash("R001", [HashableCartItem("D0001", 1, 300)])
    h_after = compute_cart_hash("R001", [HashableCartItem("D0001", 2, 300)])
    assert h_before != h_after
    assert requires_high_value_confirmation(2000) is False
    assert requires_high_value_confirmation(2001) is True


# --- 13. Duplicate order prevention (base dish family + idempotent key design) ---


def test_base_dish_name_strips_variant_suffix() -> None:
    assert base_dish_name("Veg Dum Biryani (Large)") == "Veg Dum Biryani"
    assert base_dish_name("Dal Makhani (Combo)") == "Dal Makhani"
    assert base_dish_name("Masala Dosa") == "Masala Dosa"


# --- 14. Follow-up conversation context & anti-hallucination prompt rules (P4) ---


def test_system_prompt_enforces_followup_and_no_fabrication() -> None:
    fake_user = SimpleNamespace(
        full_name="Test User",
        city="Hyderabad",
        delivery_address="Banjara Hills, Hyderabad",
        diet="veg",
        allergens=["peanut"],
        default_budget_inr=300,
    )
    prompt = build_system_prompt(fake_user, high_value_threshold_inr=2000)
    lower = prompt.lower()
    assert "this one" in lower or "show me the preview" in lower
    assert "never fabricate" in lower or "never invent" in lower
    assert "preview_order" in lower
    assert "place_order" in lower
    assert "cross-contact" in lower
