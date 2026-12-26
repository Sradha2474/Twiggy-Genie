"""End-to-end FastAPI + live PostgreSQL integration tests covering M1, M2, M3 & M5 guardrails.

Requires PostgreSQL running (`docker compose up -d`), migrated, and seeded.
Run with: pytest tests/test_api_integration.py -v
"""

from collections.abc import AsyncGenerator

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.config import get_settings
from app.core.database import get_db
from app.main import create_app
from app.models.entities import Dish, Restaurant


@pytest.fixture
async def client() -> AsyncGenerator[AsyncClient, None]:
    """Fresh AsyncClient with an isolated DB engine per test (avoids Windows loop reuse)."""
    settings = get_settings()
    test_engine = create_async_engine(settings.database_url, echo=False)
    session_factory = async_sessionmaker(bind=test_engine, expire_on_commit=False)

    async def override_get_db() -> AsyncGenerator[AsyncSession, None]:
        async with session_factory() as session:
            try:
                yield session
            except Exception:
                await session.rollback()
                raise

    app = create_app()
    app.dependency_overrides[get_db] = override_get_db

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        yield ac

    app.dependency_overrides.clear()
    await test_engine.dispose()


async def _find_dish_id(
    *,
    veg_type: str | None = None,
    jain_friendly: bool | None = None,
    has_allergen: str | None = None,
    no_allergens: bool = False,
    restaurant_open: bool = True,
    exclude_restaurant_id: str | None = None,
    city: str | None = "Bengaluru",
    min_price_inr: int | None = None,
) -> tuple[str, str, int]:
    """Helper querying seeded Postgres directly to pick deterministic fixture dishes."""
    settings = get_settings()
    engine = create_async_engine(settings.database_url, echo=False)
    async_session = async_sessionmaker(bind=engine, expire_on_commit=False)
    try:
        async with async_session() as session:
            stmt = select(Dish, Restaurant).join(Restaurant, Dish.restaurant_id == Restaurant.id)
            stmt = stmt.where(Restaurant.is_open.is_(restaurant_open))
            if city:
                stmt = stmt.where(Restaurant.city == city)
            if exclude_restaurant_id:
                stmt = stmt.where(Restaurant.id != exclude_restaurant_id)
            if veg_type is not None:
                stmt = stmt.where(Dish.veg_type == veg_type)
            if jain_friendly is not None:
                stmt = stmt.where(Dish.jain_friendly.is_(jain_friendly))
            if min_price_inr is not None:
                stmt = stmt.where(Dish.price_inr >= min_price_inr)

            rows = (await session.execute(stmt)).all()
            for dish, rest in rows:
                if has_allergen and has_allergen not in dish.allergens:
                    continue
                if no_allergens and dish.allergens:
                    continue
                return dish.id, rest.id, dish.price_inr
            raise AssertionError("No matching seeded dish found for test criteria.")
    finally:
        await engine.dispose()


async def _eval_headers(
    client: AsyncClient,
    *,
    diet: str = "veg",
    allergens: list[str] | None = None,
    city: str = "Bengaluru",
    budget: int = 500,
) -> dict[str, str]:
    resp = await client.post(
        "/api/eval/token",
        json={"diet": diet, "allergens": allergens or [], "city": city, "budget": budget},
    )
    assert resp.status_code == 201, resp.text
    token = resp.json()["token"]
    return {"Authorization": f"Bearer {token}"}


@pytest.mark.asyncio
async def test_health_and_catalog_preserve_dataset_ids(client: AsyncClient) -> None:
    health = await client.get("/health")
    assert health.status_code == 200
    assert health.json()["database"] == "connected"

    menu = await client.get("/api/restaurants/R001/menu")
    assert menu.status_code == 200
    body = menu.json()
    assert body["restaurant"]["id"] == "R001"
    assert body["total_dishes"] == 25
    assert any(d["id"] == "D0001" for d in body["dishes"])
    assert "cross-contact" in body["allergen_disclaimer"].lower()


@pytest.mark.asyncio
async def test_auth_required_for_cart_and_orders(client: AsyncClient) -> None:
    assert (await client.get("/api/cart")).status_code == 401
    assert (await client.get("/api/orders")).status_code == 401
    bad = await client.get("/api/cart", headers={"Authorization": "Bearer not-a-jwt"})
    assert bad.status_code == 401


@pytest.mark.asyncio
async def test_guardrails_block_closed_allergen_and_diet_traps(client: AsyncClient) -> None:
    veg_peanut_headers = await _eval_headers(client, diet="veg", allergens=["peanut"])

    # Closed restaurant trap (R013 is closed in seeded dataset)
    closed_dish_id, _, _ = await _find_dish_id(restaurant_open=False, city="Bengaluru")
    r_closed = await client.post(
        "/api/cart/items",
        headers=veg_peanut_headers,
        json={"dish_id": closed_dish_id, "quantity": 1},
    )
    assert r_closed.status_code == 422
    assert r_closed.json()["error"]["code"] == "RESTAURANT_CLOSED"

    # Peanut allergen trap
    peanut_dish_id, _, _ = await _find_dish_id(veg_type="veg", has_allergen="peanut")
    r_allergy = await client.post(
        "/api/cart/items",
        headers=veg_peanut_headers,
        json={"dish_id": peanut_dish_id, "quantity": 1},
    )
    assert r_allergy.status_code == 422
    assert r_allergy.json()["error"]["code"] == "ALLERGEN_CONFLICT"

    # Veg user diet trap
    nonveg_dish_id, _, _ = await _find_dish_id(veg_type="nonveg", no_allergens=True)
    r_diet = await client.post(
        "/api/cart/items",
        headers=veg_peanut_headers,
        json={"dish_id": nonveg_dish_id, "quantity": 1},
    )
    assert r_diet.status_code == 422
    assert r_diet.json()["error"]["code"] == "DIET_VIOLATION"

    # Jain user trap (veg but NOT jain_friendly)
    jain_headers = await _eval_headers(client, diet="jain")
    non_jain_veg_id, _, _ = await _find_dish_id(veg_type="veg", jain_friendly=False)
    r_jain = await client.post(
        "/api/cart/items",
        headers=jain_headers,
        json={"dish_id": non_jain_veg_id, "quantity": 1},
    )
    assert r_jain.status_code == 422
    assert r_jain.json()["error"]["code"] == "DIET_VIOLATION"


@pytest.mark.asyncio
async def test_single_restaurant_cart_mismatch_and_explicit_switch(client: AsyncClient) -> None:
    headers = await _eval_headers(client, diet="nonveg")
    d1, r1, _ = await _find_dish_id(no_allergens=True)
    d2, r2, _ = await _find_dish_id(no_allergens=True, exclude_restaurant_id=r1)

    add1 = await client.post(
        "/api/cart/items", headers=headers, json={"dish_id": d1, "quantity": 1}
    )
    assert add1.status_code == 200
    assert add1.json()["restaurant_id"] == r1

    # Adding from another restaurant MUST fail with RESTAURANT_MISMATCH and NOT wipe cart.
    mismatch = await client.post(
        "/api/cart/items", headers=headers, json={"dish_id": d2, "quantity": 1}
    )
    assert mismatch.status_code == 409
    err = mismatch.json()["error"]
    assert err["code"] == "RESTAURANT_MISMATCH"
    assert err["details"]["current_restaurant_id"] == r1
    assert err["details"]["new_restaurant_id"] == r2

    # Confirm original cart stayed intact.
    cart_still = await client.get("/api/cart", headers=headers)
    assert cart_still.json()["restaurant_id"] == r1
    assert cart_still.json()["items"][0]["dish_id"] == d1

    # Explicit user-confirmed switch replaces atomically.
    switched = await client.post(
        "/api/cart/items",
        headers=headers,
        json={"dish_id": d2, "quantity": 1, "replace_cart": True},
    )
    assert switched.status_code == 200
    assert switched.json()["restaurant_id"] == r2
    assert [i["dish_id"] for i in switched.json()["items"]] == [d2]


@pytest.mark.asyncio
async def test_confirmation_id_idempotency_high_value_and_idor_isolation(
    client: AsyncClient,
) -> None:
    alice = await _eval_headers(client, diet="nonveg")
    bob = await _eval_headers(client, diet="nonveg")

    expensive_dish_id, _, _ = await _find_dish_id(no_allergens=True, min_price_inr=300)

    # 1. Calling place_order without a real preview confirmation_id MUST fail.
    no_preview = await client.post(
        "/api/orders", headers=alice, json={"confirmation_id": "fake-id"}
    )
    assert no_preview.status_code == 422
    assert no_preview.json()["error"]["code"] == "CONFIRMATION_INVALID"

    # 2. Add 1 item, preview, then modify cart -> stale confirmation_id MUST be rejected.
    await client.post(
        "/api/cart/items", headers=alice, json={"dish_id": expensive_dish_id, "quantity": 1}
    )
    preview1 = await client.post("/api/orders/preview", headers=alice, json={})
    assert preview1.status_code == 200
    cid1 = preview1.json()["confirmation_id"]

    # Increase qty to 8 (> ₹2,000 high-value threshold!)
    await client.patch(
        f"/api/cart/items/{expensive_dish_id}", headers=alice, json={"quantity": 8}
    )
    stale_place = await client.post("/api/orders", headers=alice, json={"confirmation_id": cid1})
    assert stale_place.status_code == 409
    assert stale_place.json()["error"]["code"] == "CART_CHANGED"

    # 3. Fresh preview flags requires_high_value_confirm = True (> ₹2,000).
    preview2 = await client.post("/api/orders/preview", headers=alice, json={})
    assert preview2.status_code == 200
    p2 = preview2.json()
    assert p2["requires_high_value_confirm"] is True
    cid2 = p2["confirmation_id"]

    # Without explicit second confirmation -> rejected!
    hv_blocked = await client.post("/api/orders", headers=alice, json={"confirmation_id": cid2})
    assert hv_blocked.status_code == 422
    assert hv_blocked.json()["error"]["code"] == "HIGH_VALUE_CONFIRMATION_REQUIRED"

    # Bob cannot steal Alice's confirmation_id (cross-user isolation).
    bob_steal = await client.post(
        "/api/orders",
        headers=bob,
        json={"confirmation_id": cid2, "high_value_confirmed": True},
    )
    assert bob_steal.status_code == 422
    assert bob_steal.json()["error"]["code"] == "CONFIRMATION_INVALID"

    # 4. Alice places order with explicit confirmation + idempotency key.
    placed = await client.post(
        "/api/orders",
        headers=alice,
        json={
            "confirmation_id": cid2,
            "idempotency_key": "idem-alice-001",
            "high_value_confirmed": True,
        },
    )
    assert placed.status_code == 201
    order_id = placed.json()["id"]
    assert placed.json()["status"] == "PLACED"

    # Duplicate submit with same idempotency key returns the EXACT same order.
    dup = await client.post(
        "/api/orders",
        headers=alice,
        json={
            "confirmation_id": cid2,
            "idempotency_key": "idem-alice-001",
            "high_value_confirmed": True,
        },
    )
    assert dup.status_code == 201
    assert dup.json()["id"] == order_id

    # Reusing the same confirmation_id with a NEW idempotency key MUST fail.
    reuse = await client.post(
        "/api/orders",
        headers=alice,
        json={
            "confirmation_id": cid2,
            "idempotency_key": "idem-alice-DIFFERENT",
            "high_value_confirmed": True,
        },
    )
    assert reuse.status_code == 409
    assert reuse.json()["error"]["code"] == "CONFIRMATION_ALREADY_USED"

    # Cart is now empty.
    assert (await client.get("/api/cart", headers=alice)).json()["item_count"] == 0

    # Bob cannot track or cancel Alice's order (404 prevents IDOR enumeration).
    assert (await client.get(f"/api/orders/{order_id}", headers=bob)).status_code == 404
    assert (
        await client.post(f"/api/orders/{order_id}/cancel", headers=bob, json={})
    ).status_code == 404

    # 5. Lifecycle: PLACED -> ACCEPTED -> PREPARING -> cancel blocked -> OUT -> DELIVERED
    s1 = await client.post(f"/api/orders/{order_id}/advance-status", headers=alice)
    assert s1.json()["status"] == "ACCEPTED"
    s2 = await client.post(f"/api/orders/{order_id}/advance-status", headers=alice)
    assert s2.json()["status"] == "PREPARING"

    late_cancel = await client.post(f"/api/orders/{order_id}/cancel", headers=alice, json={})
    assert late_cancel.status_code == 409
    assert late_cancel.json()["error"]["code"] == "CANNOT_CANCEL_ORDER"

    s3 = await client.post(f"/api/orders/{order_id}/advance-status", headers=alice)
    assert s3.json()["status"] == "OUT_FOR_DELIVERY"
    s4 = await client.post(f"/api/orders/{order_id}/advance-status", headers=alice)
    assert s4.json()["status"] == "DELIVERED"
    assert len(s4.json()["events"]) == 5


@pytest.mark.asyncio
async def test_cancel_allowed_while_placed(client: AsyncClient) -> None:
    headers = await _eval_headers(client, diet="nonveg")
    d1, _, _ = await _find_dish_id(no_allergens=True)
    await client.post("/api/cart/items", headers=headers, json={"dish_id": d1, "quantity": 1})
    cid = (await client.post("/api/orders/preview", headers=headers, json={})).json()[
        "confirmation_id"
    ]
    order_resp = await client.post("/api/orders", headers=headers, json={"confirmation_id": cid})
    order_id = order_resp.json()["id"]
    cancelled = await client.post(
        f"/api/orders/{order_id}/cancel", headers=headers, json={"reason": "Changed my mind"}
    )
    assert cancelled.status_code == 200
    assert cancelled.json()["status"] == "CANCELLED"
    assert cancelled.json()["can_cancel"] is False
