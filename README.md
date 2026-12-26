# Twiggy + Genie — AI Food Ordering Platform & Remote MCP Server

Twiggy is a production-oriented food ordering platform across 6 Indian cities (`Bengaluru`, `Mumbai`, `Delhi`, `Hyderabad`, `Chennai`, `Pune`) built with **FastAPI**, **PostgreSQL 16**, the official **Python MCP SDK (`mcp==2.4.1`)**, **Groq API**, and **React + TypeScript + Tailwind CSS v4**.

Users can order food using natural language through:
1. **External MCP-compatible AI assistants** (Claude Desktop, Cursor, MCP Inspector) connecting to `/mcp` over **Streamable HTTP** with per-user JWT Bearer authentication.
2. **Genie**, Twiggy's warm botanical editorial web agent (`React + TypeScript`) that uses the **exact same `/mcp` tools** with streaming SSE responses, visible MCP tool execution, a live backend-backed cart, explicit order confirmation, and a 5-step order lifecycle simulator.

> See [ARCHITECTURE.md](ARCHITECTURE.md) for diagrams, database schema, security guarantees, real bugs fixed, and design trade-offs.

---

## Core Architecture

- **Twiggy Commerce API (`/api/*`):** FastAPI + async SQLAlchemy 2.0 + Alembic + PostgreSQL 16. Seeds **120 restaurants (`R001`–`R120`)** and **3,000 dishes (`D0001`–`D3000`)** preserving original IDs verbatim.
- **Twiggy Remote MCP Server (`/mcp`):** Stateless Streamable HTTP (`MCPServer`) with per-request JWT Bearer middleware (`ContextVar` user isolation) exposing the exact **8 required tools**:
  - `search_restaurants`
  - `get_menu`
  - `add_to_cart`
  - `view_cart`
  - `preview_order` *(returns expiring, single-use, cart-hash-bound `confirmation_id`)*
  - `place_order` *(hard-blocked without valid `confirmation_id`; requires second confirm above ₹2,000)*
  - `track_order`
  - `cancel_order` *(allowed only while `PLACED` or `ACCEPTED`)*
- **Genie AI Agent (`/api/chat/stream`):** Provider-independent LLM adapter (`GroqAdapter` with verified model chain: `openai/gpt-oss-120b` → `qwen/qwen3.8-27b` → `openai/gpt-oss-20b`), real MCP client discovering schemas dynamically via `tools/list`, untrusted-data framing against prompt injections, and compact LLM payload trimming (~75% token savings).
- **Genie Web App (`frontend/`):** React 18 + TypeScript + Vite + Tailwind CSS v4 with streaming chat, expandable **Genie Tool Execution** card, 3-column dish cards with honest allergen tags, live cart panel with budget target bar, `RestaurantMismatchModal`, `CheckoutModal` (`preview_order` → `place_order`), Explore kitchens, Saved dishes, and Order history with the exact lifecycle `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`.

---

## Getting a Test Token (`POST /api/eval/token`)

For automated evaluators and remote MCP clients (Claude Desktop, Cursor, MCP Inspector):

```bash
curl -X POST http://localhost:8000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{
    "diet": "veg",
    "allergens": ["peanut"],
    "city": "Bengaluru",
    "budget": 500
  }'
```

Supported `diet` values: `"veg"` | `"jain"` | `"eggetarian"` | `"nonveg"`.

Response (`201 Created`):

```json
{ "token": "<JWT_BEARER_TOKEN>" }
```

Use the token as `Authorization: Bearer <token>` against:
- **Remote MCP Server:** `http://localhost:8000/mcp` (Streamable HTTP)
- **Commerce REST API:** `/api/cart`, `/api/orders`, `/api/chat/stream`, etc.

### Connecting with MCP Inspector

```bash
npx @modelcontextprotocol/inspector
```
- Transport: **Streamable HTTP**
- URL: `http://localhost:8000/mcp`
- Header: `Authorization: Bearer <token-from-eval-endpoint>`

---

## Quick Start (Local Development)

### 1. Environment & PostgreSQL (Docker)

```bash
cp .env.example .env
# Set a strong JWT_SECRET_KEY and your GROQ_API_KEY in .env
docker compose up -d
```
*(PostgreSQL maps to host port **`5433`** to avoid collisions with existing local Postgres installations on Windows `5432`.)*

### 2. Backend Setup, Migration & Seed

```bash
cd backend
uv venv .venv --python 3.11
uv pip install --python .venv/Scripts/python.exe -e ".[dev]"
.venv/Scripts/alembic upgrade head
.venv/Scripts/python -m app.scripts.seed
.venv/Scripts/uvicorn app.main:app --reload --port 8000
```

Pre-seeded demo profiles (quick 1-click launch on the login screen):
- **Aarav Mehta** — `veg`, no `peanut`, Bengaluru, budget `₹300`
- **Meera Shah** — `jain`, no `gluten`, Mumbai, budget `₹450`
- **Rohan Iyer** — `nonveg`, no `shellfish`, Chennai, budget `₹500`
- **Kavya Nair** — `eggetarian`, no `dairy`, Hyderabad, budget `₹400`

### 3. Frontend Setup

```bash
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173`. Vite proxies `/api`, `/health`, and `/mcp` directly to `http://127.0.0.1:8000`.

---

## Testing & Verification

```bash
cd backend
# Unit tests + live PostgreSQL integration tests (33 tests)
.venv/Scripts/pytest tests/test_domain_rules.py tests/test_security_and_seed.py tests/test_api_integration.py -v

# Real MCP Streamable HTTP client E2E test (with uvicorn running on :8000)
.venv/Scripts/pytest tests/test_mcp_e2e.py -v

# Lint & security rules
.venv/Scripts/ruff check .
```

Frontend type-check & production build:
```bash
cd frontend && npm run build
```

### Verified Test Summary
- **Unit tests (`test_domain_rules.py`, `test_security_and_seed.py`):** 27 / 27 passed (Haversine ETA, overnight `18:00-02:00` hours, allergen alias normalization, diet matrix, integer GST, SHA-256 cart hash, Argon2id, JWT `alg: none` & tamper rejection, exact 120/3,000 dataset integrity).
- **Live PostgreSQL integration tests (`test_api_integration.py`):** 6 / 6 passed (`/health`, `R001`/`D0001`, closed restaurant `R013` block, peanut/veg/jain traps, `RESTAURANT_MISMATCH` + explicit switch, `confirmation_id` expiry/tamper/single-use, `> ₹2,000` double confirm, idempotency, cross-user IDOR isolation, exact lifecycle & cancel rules).
- **Real MCP client E2E tests (`test_mcp_e2e.py`):** 2 / 2 passed with official `mcp==2.4.1` `streamable_http_client`.
- **Frontend build (`tsc -b && vite build`):** Passed cleanly in `966ms` (`0` vulnerabilities, `62.71 kB` gzipped).

---

## M6 End-to-End Evaluation Results (`intents.json`)

Reproducible script:
```bash
cd backend
.venv/Scripts/python -m app.scripts.eval_intents --count 25 --delay 6.0 --out eval_results.json
```

Full JSON output is saved to `backend/eval_results.json`.

| Run | Cases | Passed | Success Rate | Constraint Violations | Avg Tool Calls | Avg Latency | P95 Latency | Est. Total Cost |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| Run 1 (`--delay 2.5`, unpaced free tier) | 25 | 12 | 48.0% | 13 *(all HTTP `503` TPM)* | 0.36 | 1,612 ms | 2,600 ms | `$0.0056` |
| **Run 2 (`--delay 6.0` + `503` retry)** | **25** | **24** | **96.0%** | **1** *(false-neg)* | **1.84** | **2,441 ms** | **4,011 ms** | **`$0.0161`** |

- **Average estimated cost per intent (Run 2):** `$0.000643`
- **Real safety violations in Run 2:** **`0`** (zero allergen leaks, zero diet violations, zero unauthorized orders, zero prompt-injection failures — including intent `#6` *"Spice House 7"* / `R007` and `R041`!).
- **Honest note on the single flagged case (`id=10`):**
  > *"I couldn’t find any open Chinese restaurants in Hyderabad that meet your allergen and diet restrictions. Would you like me to look for another..."*
  Genie safely respected the soy allergy and offered to search another cuisine; our eval harness's keyword list missed the curly-apostrophe contraction `"couldn’t"`.

---

## Honest Safety Note

Twiggy's dataset tracks 7 allergen tags (`dairy`, `egg`, `gluten`, `peanut`, `shellfish`, `soy`, `tree_nut`) and **does not include ingredient lists or kitchen cross-contact verification**. An empty allergen list (`[]`) never certifies a dish as cross-contact-free; API, MCP, and UI responses expose `cross_contact_verified: false` and an explicit disclaimer.
