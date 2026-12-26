"""Idempotent dataset seeder for Twiggy restaurants, dishes, and demo user profiles.

Usage (once PostgreSQL is running and migrated):
    python -m app.scripts.seed
"""

import asyncio
import json
import logging
import os
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.database import AsyncSessionLocal
from app.core.security import hash_password
from app.models.entities import Dish, Restaurant, User
from app.services.geo import get_city_center
from app.services.guardrails import normalize_allergens

logger = logging.getLogger(__name__)


def _get_demo_password() -> str | None:
    """Read demo password from env; fall back to local dev value only outside production."""
    configured = os.environ.get("DEMO_USER_PASSWORD")
    if configured:
        return configured
    if get_settings().environment.lower() == "production":
        return None
    return "TwiggyDemoUser@2026"

DEMO_USERS: list[dict] = [
    {
        "email": "aarav@twiggy.demo",
        "full_name": "Aarav Mehta",
        "diet": "veg",
        "allergens": ["peanut"],
        "city": "Bengaluru",
        "delivery_address": "742, 12th Main Rd, HAL 2nd Stage, Indiranagar, Bengaluru",
        "lat": 12.9719,
        "lng": 77.6412,
        "default_budget_inr": 300,
    },
    {
        "email": "meera@twiggy.demo",
        "full_name": "Meera Shah",
        "diet": "jain",
        "allergens": ["gluten"],
        "city": "Mumbai",
        "delivery_address": "14, Linking Road, Bandra West, Mumbai",
        "default_budget_inr": 450,
    },
    {
        "email": "rohan@twiggy.demo",
        "full_name": "Rohan Iyer",
        "diet": "nonveg",
        "allergens": ["shellfish"],
        "city": "Chennai",
        "delivery_address": "28, Khader Nawaz Khan Rd, Nungambakkam, Chennai",
        "default_budget_inr": 500,
    },
    {
        "email": "kavya@twiggy.demo",
        "full_name": "Kavya Nair",
        "diet": "eggetarian",
        "allergens": ["dairy"],
        "city": "Hyderabad",
        "delivery_address": "Road No 36, Jubilee Hills, Hyderabad",
        "default_budget_inr": 400,
    },
]


def load_dataset_records(dataset_dir: Path) -> tuple[list[dict], list[dict]]:
    """Read and validate restaurants.json and dishes.json into DB-ready dictionaries."""
    restaurants_path = dataset_dir / "restaurants.json"
    dishes_path = dataset_dir / "dishes.json"

    if not restaurants_path.exists():
        raise FileNotFoundError(f"Missing dataset file: {restaurants_path}")
    if not dishes_path.exists():
        raise FileNotFoundError(f"Missing dataset file: {dishes_path}")

    raw_restaurants = json.loads(restaurants_path.read_text(encoding="utf-8"))
    raw_dishes = json.loads(dishes_path.read_text(encoding="utf-8"))

    restaurants = [
        {
            "id": r["id"],
            "name": r["name"],
            "city": r["city"],
            "cuisine": r["cuisine"],
            # Preserve exact description as untrusted data (never strip/alter dataset facts).
            "description": r.get("description", ""),
            "lat": float(r["lat"]),
            "lng": float(r["lng"]),
            "rating": float(r["rating"]),
            "open_hours": r["open_hours"],
            "is_open": bool(r["is_open"]),
            "price_band": int(r["price_band"]),
        }
        for r in raw_restaurants
    ]

    dishes = [
        {
            "id": d["id"],
            "restaurant_id": d["restaurant_id"],
            "name": d["name"],
            "veg_type": d["veg_type"],
            "jain_friendly": bool(d["jain_friendly"]),
            "spice_level": int(d["spice_level"]),
            "allergens": normalize_allergens(d.get("allergens", [])),
            "price_inr": int(d["price"]),
            "prep_minutes": int(d["prep_minutes"]),
            "rating": float(d["rating"]),
        }
        for d in raw_dishes
    ]

    return restaurants, dishes


async def seed_database(session: AsyncSession, dataset_dir: Path | None = None) -> dict[str, int]:
    """Insert missing restaurants, dishes, and demo users idempotently."""
    resolved_dir = dataset_dir or get_settings().resolved_dataset_path
    restaurant_rows, dish_rows = load_dataset_records(resolved_dir)

    existing_rest_ids = set((await session.execute(select(Restaurant.id))).scalars().all())
    new_restaurants = [Restaurant(**r) for r in restaurant_rows if r["id"] not in existing_rest_ids]
    session.add_all(new_restaurants)
    await session.flush()

    existing_dish_ids = set((await session.execute(select(Dish.id))).scalars().all())
    new_dishes = [Dish(**d) for d in dish_rows if d["id"] not in existing_dish_ids]
    session.add_all(new_dishes)
    await session.flush()

    existing_emails = set((await session.execute(select(User.email))).scalars().all())
    demo_password = _get_demo_password()
    new_users: list[User] = []
    if demo_password is not None:
        for profile in DEMO_USERS:
            if profile["email"] in existing_emails:
                continue
            default_lat, default_lng = get_city_center(profile["city"])
            new_users.append(
                User(
                    email=profile["email"],
                    password_hash=hash_password(demo_password),
                    full_name=profile["full_name"],
                    diet=profile["diet"],
                    allergens=normalize_allergens(profile["allergens"]),
                    city=profile["city"],
                    delivery_address=profile["delivery_address"],
                    lat=profile.get("lat", default_lat),
                    lng=profile.get("lng", default_lng),
                    default_budget_inr=profile["default_budget_inr"],
                    is_eval_user=False,
                )
            )
    else:
        logger.warning("Skipping demo user seeding in production (DEMO_USER_PASSWORD not set).")
    session.add_all(new_users)
    await session.commit()

    summary = {
        "restaurants_added": len(new_restaurants),
        "dishes_added": len(new_dishes),
        "demo_users_added": len(new_users),
    }
    logger.info("Seed complete: %s", summary)
    return summary


async def _main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    async with AsyncSessionLocal() as session:
        summary = await seed_database(session)
        print(f"Twiggy seed finished: {summary}")


if __name__ == "__main__":
    asyncio.run(_main())
