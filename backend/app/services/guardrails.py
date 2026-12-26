"""Hard safety guardrails for diet and allergens enforced in code (not just prompts)."""

from app.core.exceptions import ValidationRuleError
from app.models.enums import DietType, VegType

# Honest disclosure shown whenever allergen safety is discussed (no cross-contact data exists).
ALLERGEN_DISCLAIMER = (
    "Filtered against the 7 allergen tags in Twiggy's dataset "
    "(dairy, egg, gluten, peanut, shellfish, soy, tree_nut). "
    "Kitchen cross-contact information is unavailable in the dataset."
)

# Normalize common natural-language plurals/aliases into canonical dataset allergen tags.
_ALLERGEN_ALIASES: dict[str, str] = {
    "peanut": "peanut",
    "peanuts": "peanut",
    "groundnut": "peanut",
    "groundnuts": "peanut",
    "tree_nut": "tree_nut",
    "tree nut": "tree_nut",
    "tree nuts": "tree_nut",
    "treenut": "tree_nut",
    "nuts": "tree_nut",
    "dairy": "dairy",
    "milk": "dairy",
    "lactose": "dairy",
    "gluten": "gluten",
    "wheat": "gluten",
    "soy": "soy",
    "soya": "soy",
    "egg": "egg",
    "eggs": "egg",
    "shellfish": "shellfish",
    "prawn": "shellfish",
    "prawns": "shellfish",
    "shrimp": "shellfish",
}


def normalize_allergen(raw: str) -> str:
    """Map an allergen string to its canonical dataset tag."""
    cleaned = raw.strip().lower().replace("-", " ")
    return _ALLERGEN_ALIASES.get(cleaned, cleaned.replace(" ", "_"))


def normalize_allergens(items: list[str] | tuple[str, ...] | set[str]) -> list[str]:
    """Return deduplicated, sorted canonical allergen tags."""
    return sorted({normalize_allergen(item) for item in items if item and item.strip()})


def allowed_veg_types_for_diet(diet: str) -> frozenset[str]:
    """Return the dish veg_type values permitted for a user's dietary profile."""
    normalized = diet.strip().lower()
    if normalized in (DietType.JAIN.value, DietType.VEG.value):
        return frozenset({VegType.VEG.value})
    if normalized == DietType.EGGETARIAN.value:
        return frozenset({VegType.VEG.value, VegType.EGG.value})
    return frozenset({VegType.VEG.value, VegType.EGG.value, VegType.NONVEG.value})


def is_dish_allowed_for_diet(diet: str, veg_type: str, jain_friendly: bool) -> bool:
    """Return True iff the dish satisfies the user's diet (including Jain rules)."""
    normalized_diet = diet.strip().lower()
    normalized_veg = veg_type.strip().lower()

    if normalized_diet == DietType.JAIN.value:
        return normalized_veg == VegType.VEG.value and bool(jain_friendly)

    return normalized_veg in allowed_veg_types_for_diet(normalized_diet)


def find_allergen_conflicts(user_allergens: list[str], dish_allergens: list[str]) -> list[str]:
    """Return sorted allergen tags present in BOTH the user profile and the dish."""
    blocked = set(normalize_allergens(user_allergens))
    present = set(normalize_allergens(dish_allergens))
    return sorted(blocked & present)


def classify_allergen_state(
    user_allergens: list[str],
    dish_allergens: list[str] | None,
    *,
    may_contain: list[str] | None = None,
    cross_contact_verified: bool = False,
) -> dict[str, object]:
    """Explicit P0 allergen representation — never claims safety without evidence.

    States: `contains`, `may_contain`, `not_listed`, `cross_contact_unverified`.
    """
    if dish_allergens is None:
        return {
            "status": "cross_contact_unverified",
            "listed_allergens": [],
            "may_contain": list(may_contain or []),
            "conflicts": [],
            "cross_contact_verified": False,
            "note": "Allergen information is unavailable for this dish.",
        }

    conflicts = find_allergen_conflicts(user_allergens, dish_allergens)
    may_list = normalize_allergens(may_contain or [])
    may_conflicts = find_allergen_conflicts(user_allergens, may_list)

    if conflicts:
        status = "contains"
    elif may_conflicts:
        status = "may_contain"
    elif not cross_contact_verified:
        status = "cross_contact_unverified"
    else:
        status = "not_listed"

    return {
        "status": status,
        "listed_allergens": normalize_allergens(dish_allergens),
        "may_contain": may_list,
        "conflicts": conflicts or may_conflicts,
        "cross_contact_verified": cross_contact_verified,
        "note": ALLERGEN_DISCLAIMER,
    }


def check_dish_safety(
    *,
    dish_id: str,
    dish_name: str,
    diet: str,
    user_allergens: list[str],
    dish_veg_type: str,
    dish_jain_friendly: bool,
    dish_allergens: list[str],
) -> None:
    """Raise a structured ValidationRuleError if a dish violates the user's diet or allergens."""
    conflicts = find_allergen_conflicts(user_allergens, dish_allergens)
    if conflicts:
        raise ValidationRuleError(
            code="ALLERGEN_CONFLICT",
            message=(
                f"Cannot add '{dish_name}' ({dish_id}): contains allergen(s) "
                f"listed in your profile: {', '.join(conflicts)}."
            ),
            details={
                "dish_id": dish_id,
                "dish_name": dish_name,
                "conflicting_allergens": conflicts,
                "disclaimer": ALLERGEN_DISCLAIMER,
            },
        )

    if not is_dish_allowed_for_diet(diet, dish_veg_type, dish_jain_friendly):
        raise ValidationRuleError(
            code="DIET_VIOLATION",
            message=(
                f"Cannot add '{dish_name}' ({dish_id}): does not match your "
                f"'{diet}' dietary preference."
            ),
            details={
                "dish_id": dish_id,
                "dish_name": dish_name,
                "user_diet": diet,
                "dish_veg_type": dish_veg_type,
                "dish_jain_friendly": dish_jain_friendly,
            },
        )
