"""Real end-to-end test driving /mcp over Streamable HTTP with the official Python MCP SDK.

Run while the backend server is listening on http://localhost:8000 (or set TWIGGY_TEST_URL):
    pytest tests/test_mcp_e2e.py -v
"""

import json
import os

import httpx
import httpx2
import pytest
from mcp import ClientSession
from mcp.client.streamable_http import streamable_http_client

BASE_URL = os.environ.get("TWIGGY_TEST_URL", "http://127.0.0.1:8000")
MCP_URL = f"{BASE_URL}/mcp"

EXPECTED_TOOLS = {
    "search_restaurants",
    "get_menu",
    "add_to_cart",
    "view_cart",
    "preview_order",
    "place_order",
    "track_order",
    "cancel_order",
}


def _extract_tool_json(result) -> dict:
    """Parse structured JSON text from an MCP CallToolResult."""
    assert result.content, "MCP tool returned empty content"
    text = result.content[0].text
    return json.loads(text)


async def _get_eval_token(profile: dict) -> str:
    async with httpx.AsyncClient(base_url=BASE_URL, timeout=15.0) as client:
        resp = await client.post("/api/eval/token", json=profile)
        assert resp.status_code == 201, resp.text
        return resp.json()["token"]


@pytest.mark.asyncio
async def test_mcp_rejects_unauthenticated_requests() -> None:
    async with httpx.AsyncClient(timeout=10.0) as client:
        resp = await client.post(
            MCP_URL,
            json={"jsonrpc": "2.0", "id": 1, "method": "tools/list", "params": {}},
        )
        assert resp.status_code == 401
        assert "bearer" in resp.headers.get("www-authenticate", "").lower()


@pytest.mark.asyncio
async def test_mcp_full_real_client_ordering_and_isolation_flow() -> None:
    alice_token = await _get_eval_token(
        {"diet": "veg", "allergens": ["peanut"], "city": "Bengaluru", "budget": 500}
    )
    bob_token = await _get_eval_token(
        {"diet": "nonveg", "allergens": [], "city": "Bengaluru", "budget": 500}
    )

    alice_http = httpx2.AsyncClient(headers={"Authorization": f"Bearer {alice_token}"})
    async with (
        alice_http,
        streamable_http_client(MCP_URL, http_client=alice_http) as (read, write),
        ClientSession(read, write) as session,
    ):
        await session.initialize()

        # 1. Exact 8 required tools, NO user_id exposed on any tool schema.
        tools_res = await session.list_tools()
        tool_names = {t.name for t in tools_res.tools}
        assert tool_names == EXPECTED_TOOLS
        for tool in tools_res.tools:
            props = tool.input_schema.get("properties", {}) if hasattr(tool, "input_schema") else {}
            assert "user_id" not in props, f"Tool {tool.name} must never expose user_id"

        # 2. search_restaurants carries untrusted-data security notice.
        search_res = await session.call_tool("search_restaurants", {"city": "Bengaluru"})
        assert not search_res.is_error
        search_data = _extract_tool_json(search_res)
        assert "security_notice" in search_data
        assert len(search_data["restaurants"]) > 0

        # 3. get_menu on R001 respects Alice's veg + peanut-free profile.
        menu_res = await session.call_tool("get_menu", {"restaurant_id": "R001"})
        assert not menu_res.is_error
        menu_data = _extract_tool_json(menu_res)
        assert menu_data["restaurant"]["id"] == "R001"
        assert menu_data["dishes"], "Expected safe veg peanut-free dishes in R001"
        assert all(d["veg_type"] == "veg" for d in menu_data["dishes"])
        assert all("peanut" not in d["allergens"] for d in menu_data["dishes"])
        safe_dish_id = menu_data["dishes"][0]["id"]

        # 4. Find a peanut dish in R001 (respect_profile=False) and verify add_to_cart BLOCKS it.
        raw_menu = _extract_tool_json(
            await session.call_tool("get_menu", {"restaurant_id": "R001", "respect_profile": False})
        )
        peanut_dish = next(d for d in raw_menu["dishes"] if "peanut" in d["allergens"])
        trap_res = await session.call_tool("add_to_cart", {"dish_id": peanut_dish["id"]})
        assert trap_res.is_error is True
        assert "ALLERGEN_CONFLICT" in trap_res.content[0].text

        # 5. Add safe dish, view_cart, verify place_order fails without valid confirmation_id.
        add_res = await session.call_tool("add_to_cart", {"dish_id": safe_dish_id, "quantity": 1})
        assert not add_res.is_error
        cart = _extract_tool_json(await session.call_tool("view_cart", {}))
        assert cart["restaurant_id"] == "R001"
        assert cart["item_count"] == 1

        bad_place = await session.call_tool("place_order", {"confirmation_id": "skipped-preview"})
        assert bad_place.is_error is True
        assert "CONFIRMATION_INVALID" in bad_place.content[0].text

        # 6. preview_order -> confirmation_id -> place_order -> track_order -> cancel_order.
        preview = _extract_tool_json(await session.call_tool("preview_order", {}))
        cid = preview["confirmation_id"]
        assert cid

        placed = _extract_tool_json(
            await session.call_tool("place_order", {"confirmation_id": cid})
        )
        order_id = placed["id"]
        assert placed["status"] == "PLACED"

        tracked = _extract_tool_json(await session.call_tool("track_order", {"order_id": order_id}))
        assert tracked["id"] == order_id
        assert tracked["status"] == "PLACED"

    # 7. Cross-user isolation: Bob connects over /mcp and CANNOT track Alice's order.
    bob_http = httpx2.AsyncClient(headers={"Authorization": f"Bearer {bob_token}"})
    async with (
        bob_http,
        streamable_http_client(MCP_URL, http_client=bob_http) as (read, write),
        ClientSession(read, write) as bob_session,
    ):
        await bob_session.initialize()
        peek = await bob_session.call_tool("track_order", {"order_id": order_id})
        assert peek.is_error is True
        assert "NOT_FOUND" in peek.content[0].text

    # 8. Alice cancels her own order cleanly.
    alice_http2 = httpx2.AsyncClient(headers={"Authorization": f"Bearer {alice_token}"})
    async with (
        alice_http2,
        streamable_http_client(MCP_URL, http_client=alice_http2) as (read, write),
        ClientSession(read, write) as session2,
    ):
        await session2.initialize()
        cancelled = _extract_tool_json(
            await session2.call_tool("cancel_order", {"order_id": order_id})
        )
        assert cancelled["status"] == "CANCELLED"
