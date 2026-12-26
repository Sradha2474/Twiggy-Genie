"""Catalog service: restaurant discovery, menu retrieval, and diet/allergen-safe dish search."""

import re
from difflib import get_close_matches

from sqlalchemy import exists, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import NotFoundError
from app.models.entities import Dish, Restaurant, User
from app.schemas.commerce import (
    DishOut,
    DishSearchResponse,
    MenuResponse,
    RestaurantOut,
    RestaurantSearchResponse,
)
from app.services.geo import estimate_delivery_eta, haversine_km
from app.services.guardrails import (
    find_allergen_conflicts,
    is_dish_allowed_for_diet,
    normalize_allergens,
)

# Common Indian food spelling variants/typos and aliases mapped to canonical dataset terms.
_QUERY_TYPO_MAP: dict[str, str] = {
    "huka": "hakka",
    "haka": "hakka",
    "hukka": "hakka",
    "biriyani": "biryani",
    "briyani": "biryani",
    "biriani": "biryani",
    "panner": "paneer",
    "paner": "paneer",
    "panir": "paneer",
    "tika": "tikka",
    "masalla": "masala",
    "parota": "paratha",
    "parotta": "paratha",
    "parantha": "paratha",
    "alo": "aloo",
    "alu": "aloo",
    "dosai": "dosa",
    "idly": "idli",
    "vadaa": "vada",
    "wada": "vada",
    "manchuriann": "manchurian",
    "noodel": "noodles",
    "noodle": "noodles",
    "noodels": "noodles",
    "nodles": "noodles",
    "daal": "dal",
    "dahl": "dal",
    "dal": "dal",
    "khichadi": "khichdi",
    "kitchdi": "khichdi",
    "pulav": "pulao",
    "sambhar": "sambar",
    "choley": "chole",
    "channa": "chole",
    "bhaturey": "bhature",
    "gulaab": "gulab",
    "jamoon": "jamun",
    "browny": "brownie",
    "momos": "manchurian",
}

# Synonym expansions pointing unavailable terms toward related categories/dishes in the dataset.
_ALIAS_SYNONYMS: dict[str, list[str]] = {
    "roti": ["paratha", "bhature", "dosa"],
    "chapati": ["paratha", "bhature", "dosa"],
    "naan": ["paratha", "bhature"],
    "plain dal": ["dal makhani", "khichdi", "sambar"],
    "dal roti": ["dal makhani", "aloo paratha"],
    "tadka dal": ["dal makhani"],
    "fried rice": ["schezwan fried rice", "egg fried rice", "jeera rice"],
    "chowmein": ["hakka noodles"],
    "chow mein": ["hakka noodles"],
    "sweet": ["gulab jamun", "rasmalai", "chocolate brownie", "fruit custard"],
    "dessert": ["gulab jamun", "rasmalai", "chocolate brownie", "fruit custard", "peanut chikki"],
    "snack": ["pani puri", "bhel puri", "vada pav", "dabeli", "medu vada", "sprouts chaat"],
    "breakfast": ["idli sambar", "masala dosa", "medu vada", "rava upma", "aloo paratha"],
    "salad": ["quinoa salad", "paneer tikka salad", "sprouts chaat"],
}


def _collapse_repeated_chars(word: str) -> str:
    """Collapse 3+ repeated characters (e.g. 'paaaneeerr' -> 'paneer', 'daaal' -> 'dal')."""
    # Collapse 3+ repeats first, then normalize double-a in Indian words ('daal' -> 'dal').
    collapsed = re.sub(r"(.)\1{2,}", r"\1\1", word)
    return collapsed


def _normalize_query(raw: str) -> str:
    """Normalize casing, repeated characters, punctuation, and common Indian food typos."""
    cleaned = re.sub(r"[^a-zA-Z0-9\s]", " ", raw.lower())
    tokens: list[str] = []
    for raw_tok in cleaned.split():
        tok = _collapse_repeated_chars(raw_tok)
        # Try direct typo map, then fully de-duplicated char form ('daaall' -> 'dal')
        if tok in _QUERY_TYPO_MAP:
            tokens.append(_QUERY_TYPO_MAP[tok])
        else:
            squeezed = re.sub(r"(.)\1+", r"\1", tok)
            tokens.append(_QUERY_TYPO_MAP.get(squeezed, tok))
    return " ".join(tokens)


def base_dish_name(name: str) -> str:
    """Strip size/variant suffix like '(Large)' or '(Combo)' to group dish families."""
    return re.sub(r"\s*\([^)]*\)\s*$", "", name).strip()


def expand_alias_terms(normalized_query: str) -> list[str]:
    """Return related real dataset search terms for unavailable/alias queries."""
    expansions: list[str] = []
    for alias, targets in _ALIAS_SYNONYMS.items():
        if alias in normalized_query:
            expansions.extend(targets)
    return list(dict.fromkeys(expansions))


def _build_restaurant_out(
    restaurant: Restaurant,
    user: User | None,
    min_prep_minutes: int | None = None,
) -> RestaurantOut:
    distance_km: float | None = None
    estimated_eta: int | None = None
    if user is not None:
        distance_km = haversine_km(restaurant.lat, restaurant.lng, user.lat, user.lng)
        prep = min_prep_minutes if min_prep_minutes is not None else 15
        eta = estimate_delivery_eta(prep, restaurant.lat, restaurant.lng, user.lat, user.lng)
        estimated_eta = eta.eta_minutes

    return RestaurantOut(
        id=restaurant.id,
        name=restaurant.name,
        city=restaurant.city,
        cuisine=restaurant.cuisine,
        description=restaurant.description,
        lat=restaurant.lat,
        lng=restaurant.lng,
        rating=restaurant.rating,
        open_hours=restaurant.open_hours,
        is_open=restaurant.is_open,
        price_band=restaurant.price_band,
        distance_km=distance_km,
        estimated_eta_minutes=estimated_eta,
    )


def _build_dish_out(
    dish: Dish,
    restaurant: Restaurant,
    user: User | None,
    override_allergens: list[str] | None = None,
    override_diet: str | None = None,
) -> DishOut:
    distance_km: float | None = None
    eta_minutes: int | None = None
    diet_ok = True
    conflicts: list[str] = []

    effective_allergens = (
        override_allergens if override_allergens is not None else (user.allergens if user else [])
    )
    effective_diet = override_diet if override_diet is not None else (user.diet if user else None)

    if effective_diet is not None:
        diet_ok = is_dish_allowed_for_diet(effective_diet, dish.veg_type, dish.jain_friendly)
    if effective_allergens:
        conflicts = find_allergen_conflicts(effective_allergens, dish.allergens)

    if user is not None:
        eta = estimate_delivery_eta(
            dish.prep_minutes, restaurant.lat, restaurant.lng, user.lat, user.lng
        )
        distance_km = eta.distance_km
        eta_minutes = eta.eta_minutes

    return DishOut(
        id=dish.id,
        restaurant_id=restaurant.id,
        restaurant_name=restaurant.name,
        restaurant_is_open=restaurant.is_open,
        name=dish.name,
        veg_type=dish.veg_type,
        jain_friendly=dish.jain_friendly,
        spice_level=dish.spice_level,
        allergens=list(dish.allergens),
        price_inr=dish.price_inr,
        prep_minutes=dish.prep_minutes,
        rating=dish.rating,
        distance_km=distance_km,
        eta_minutes=eta_minutes,
        diet_compatible=diet_ok,
        allergen_conflicts=conflicts,
        cross_contact_verified=False,
    )


async def search_restaurants(
    session: AsyncSession,
    *,
    user: User | None = None,
    city: str | None = None,
    cuisine: str | None = None,
    query: str | None = None,
    min_rating: float | None = None,
    max_price_band: int | None = None,
    open_only: bool = False,
    max_eta_minutes: int | None = None,
    limit: int = 20,
    offset: int = 0,
) -> RestaurantSearchResponse:
    """Search and filter restaurants with distance/ETA estimates relative to the user."""
    stmt = select(Restaurant)

    effective_city = city or (user.city if user else None)
    if effective_city:
        stmt = stmt.where(func.lower(Restaurant.city) == effective_city.strip().lower())
    if cuisine:
        stmt = stmt.where(func.lower(Restaurant.cuisine) == cuisine.strip().lower())
    if min_rating is not None:
        stmt = stmt.where(Restaurant.rating >= min_rating)
    if max_price_band is not None:
        stmt = stmt.where(Restaurant.price_band <= max_price_band)
    if open_only:
        stmt = stmt.where(Restaurant.is_open.is_(True))

    if query:
        normalized_q = _normalize_query(query)
        q_tokens = normalized_q.split()
        # Strip attribute adjectives (e.g., "spicy", "veg") from text matching; handle via filters.
        attr_words = {
            "spicy", "hot", "mild", "less", "non", "veg", "pure", "vegetarian", "jain",
            "food", "dish", "dishes", "meal", "meals", "something", "good", "tasty", "light",
        }
        wants_spicy = any(t in ("spicy", "hot") for t in q_tokens) and "less" not in q_tokens
        text_tokens = [t for t in q_tokens if t not in attr_words]

        if not text_tokens:
            if wants_spicy:
                stmt = stmt.where(
                    exists(
                        select(1).where(
                            Dish.restaurant_id == Restaurant.id,
                            Dish.spice_level >= 3,
                        )
                    )
                )
            stmt = stmt.order_by(
                Restaurant.is_open.desc(), Restaurant.rating.desc(), Restaurant.id.asc()
            )
            restaurants = (await session.execute(stmt)).scalars().all()
        else:
            cleaned_q = " ".join(text_tokens)
            pattern = f"%{cleaned_q}%"
            has_matching_dish = exists(
                select(1).where(
                    Dish.restaurant_id == Restaurant.id,
                    Dish.name.ilike(pattern),
                )
            )
            # Match restaurant fields OR any dish served by that restaurant.
            matched_stmt = stmt.where(
                or_(
                    Restaurant.name.ilike(pattern),
                    Restaurant.cuisine.ilike(pattern),
                    Restaurant.description.ilike(pattern),
                    has_matching_dish,
                )
            )
            matched_stmt = matched_stmt.order_by(
                Restaurant.is_open.desc(), Restaurant.rating.desc(), Restaurant.id.asc()
            )
            restaurants = (await session.execute(matched_stmt)).scalars().all()

            # Fuzzy fallback over dish words/names in this city when exact substring finds nothing.
            if not restaurants:
                dish_stmt = select(Dish.restaurant_id, Dish.name).join(
                    Restaurant, Dish.restaurant_id == Restaurant.id
                )
                if effective_city:
                    dish_stmt = dish_stmt.where(
                        func.lower(Restaurant.city) == effective_city.strip().lower()
                    )
                if open_only:
                    dish_stmt = dish_stmt.where(Restaurant.is_open.is_(True))
                dish_rows = (await session.execute(dish_stmt)).all()
                vocab = {
                    word.lower() for _, name in dish_rows for word in name.split() if len(word) > 2
                }
                expanded_terms: set[str] = set()
                for tok in text_tokens:
                    if len(tok) <= 2:
                        continue
                    expanded_terms.add(tok)
                    expanded_terms.update(get_close_matches(tok, vocab, n=2, cutoff=0.68))

                matched_rest_ids = {
                    rid
                    for rid, name in dish_rows
                    if any(term in name.lower() for term in expanded_terms)
                }
                if matched_rest_ids:
                    stmt = stmt.where(Restaurant.id.in_(matched_rest_ids))
                    stmt = stmt.order_by(
                        Restaurant.is_open.desc(), Restaurant.rating.desc(), Restaurant.id.asc()
                    )
                    restaurants = (await session.execute(stmt)).scalars().all()
                else:
                    restaurants = []
    else:
        stmt = stmt.order_by(
            Restaurant.is_open.desc(), Restaurant.rating.desc(), Restaurant.id.asc()
        )
        restaurants = (await session.execute(stmt)).scalars().all()

    # Fetch each restaurant's fastest dish prep time in a single aggregate query.
    prep_rows = (
        await session.execute(
            select(Dish.restaurant_id, func.min(Dish.prep_minutes)).group_by(Dish.restaurant_id)
        )
    ).all()
    min_prep_by_rest = {rid: int(prep) for rid, prep in prep_rows}

    enriched = [
        _build_restaurant_out(r, user, min_prep_by_rest.get(r.id)) for r in restaurants
    ]

    if max_eta_minutes is not None:
        within_eta = [
            r
            for r in enriched
            if r.estimated_eta_minutes is not None and r.estimated_eta_minutes <= max_eta_minutes
        ]
        # Only drop beyond-ETA results when requested; otherwise expose hint via total=0.
        enriched = within_eta

    total = len(enriched)
    return RestaurantSearchResponse(
        restaurants=enriched[offset : offset + limit],
        total=total,
    )


async def get_restaurant_menu(
    session: AsyncSession,
    *,
    restaurant_id: str,
    user: User | None = None,
    query: str | None = None,
    respect_profile: bool = False,
    diet: str | None = None,
    exclude_allergens: list[str] | None = None,
    max_price_inr: int | None = None,
    min_spice: int | None = None,
    max_spice: int | None = None,
) -> MenuResponse:
    """Return a restaurant's menu with ETA, diet compatibility, and allergen flags."""
    restaurant = (
        await session.execute(select(Restaurant).where(Restaurant.id == restaurant_id))
    ).scalar_one_or_none()
    if restaurant is None:
        raise NotFoundError(f"Restaurant '{restaurant_id}' not found.")

    stmt = select(Dish).where(Dish.restaurant_id == restaurant_id)
    if query:
        stmt = stmt.where(Dish.name.ilike(f"%{_normalize_query(query)}%"))
    if max_price_inr is not None:
        stmt = stmt.where(Dish.price_inr <= max_price_inr)
    if min_spice is not None:
        stmt = stmt.where(Dish.spice_level >= min_spice)
    if max_spice is not None:
        stmt = stmt.where(Dish.spice_level <= max_spice)
    stmt = stmt.order_by(Dish.rating.desc(), Dish.price_inr.asc(), Dish.id.asc())

    dishes = (await session.execute(stmt)).scalars().all()

    effective_diet = diet or (user.diet if (user and respect_profile) else None)
    blocked_allergens = normalize_allergens(
        [
            *(exclude_allergens or []),
            *(user.allergens if (user and respect_profile) else []),
        ]
    )

    out_dishes: list[DishOut] = []
    for dish in dishes:
        item = _build_dish_out(
            dish,
            restaurant,
            user,
            override_allergens=blocked_allergens if blocked_allergens else None,
            override_diet=effective_diet,
        )
        if respect_profile or diet or exclude_allergens:
            if not item.diet_compatible or item.allergen_conflicts:
                continue
        out_dishes.append(item)

    min_prep = min((d.prep_minutes for d in dishes), default=None)
    return MenuResponse(
        restaurant=_build_restaurant_out(restaurant, user, min_prep),
        dishes=out_dishes,
        total_dishes=len(out_dishes),
    )


async def search_dishes(
    session: AsyncSession,
    *,
    user: User | None = None,
    city: str | None = None,
    query: str | None = None,
    cuisine: str | None = None,
    diet: str | None = None,
    exclude_allergens: list[str] | None = None,
    max_price_inr: int | None = None,
    min_spice: int | None = None,
    max_spice: int | None = None,
    max_eta_minutes: int | None = None,
    open_only: bool = True,
    respect_profile: bool = True,
    limit: int = 20,
    offset: int = 0,
) -> DishSearchResponse:
    """Search dishes across restaurants while enforcing diet, allergen, price, and ETA rules."""
    stmt = select(Dish, Restaurant).join(Restaurant, Dish.restaurant_id == Restaurant.id)

    effective_city = city or (user.city if user else None)
    if effective_city:
        stmt = stmt.where(func.lower(Restaurant.city) == effective_city.strip().lower())
    if cuisine:
        stmt = stmt.where(func.lower(Restaurant.cuisine) == cuisine.strip().lower())
    if open_only:
        stmt = stmt.where(Restaurant.is_open.is_(True))
    if query:
        pattern = f"%{_normalize_query(query)}%"
        stmt = stmt.where(or_(Dish.name.ilike(pattern), Restaurant.cuisine.ilike(pattern)))
    if max_price_inr is not None:
        stmt = stmt.where(Dish.price_inr <= max_price_inr)
    if min_spice is not None:
        stmt = stmt.where(Dish.spice_level >= min_spice)
    if max_spice is not None:
        stmt = stmt.where(Dish.spice_level <= max_spice)

    stmt = stmt.order_by(Dish.rating.desc(), Dish.price_inr.asc(), Dish.id.asc())
    rows = (await session.execute(stmt)).all()

    effective_diet = diet or (user.diet if (user and respect_profile) else None)
    blocked_allergens = normalize_allergens(
        [
            *(exclude_allergens or []),
            *(user.allergens if (user and respect_profile) else []),
        ]
    )

    matches: list[DishOut] = []
    for dish, restaurant in rows:
        item = _build_dish_out(
            dish,
            restaurant,
            user,
            override_allergens=blocked_allergens if blocked_allergens else None,
            override_diet=effective_diet,
        )
        if not item.diet_compatible or item.allergen_conflicts:
            continue
        if max_eta_minutes is not None:
            if item.eta_minutes is None or item.eta_minutes > max_eta_minutes:
                continue
        matches.append(item)

    total = len(matches)
    return DishSearchResponse(dishes=matches[offset : offset + limit], total=total)
