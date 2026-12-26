# Twiggy + Genie

Food ordering platform across 6 Indian cities (`Bengaluru`, `Mumbai`, `Delhi`, `Hyderabad`, `Chennai`, `Pune`). You can search menus and place orders either through any MCP client (Claude Desktop, Cursor, MCP Inspector) or through **Genie**, the web chat UI built on top of the same MCP server.

- Live app: https://twiggy-genie-sigma-two.vercel.app
- Backend API: https://twiggy-genie-api-j93s.onrender.com
- Remote MCP endpoint: `https://twiggy-genie-api-j93s.onrender.com/mcp`
- Health check: https://twiggy-genie-api-j93s.onrender.com/health
- Swagger docs: https://twiggy-genie-api-j93s.onrender.com/docs

> Render's free tier sleeps after 15 minutes of inactivity. The frontend pings `/api/auth/demo-users` on page load to wake it up automatically (usually takes 20–40 seconds on the first hit).

## How it works

```mermaid
flowchart LR
    User["User / MCP Client"] --> FE["React + Vite Frontend (Vercel)"]
    User -->|"Streamable HTTP + JWT"| MCP["MCP Server (/mcp)"]
    FE -->|"REST + SSE"| API["FastAPI Backend (Render)"]
    API -->|"Groq Tool Calling"| MCP
    MCP --> SVC["Domain Services & Guardrails"]
    API --> SVC
    SVC --> DB[("PostgreSQL (Supabase)")]
```

Three parts:
1. **Commerce API (`backend/app/`)**: FastAPI, async SQLAlchemy 2.0, Alembic, PostgreSQL on Supabase. Seeded with all 120 restaurants (`R001`–`R120`) and 3,000 dishes (`D0001`–`D3000`) keeping original dataset IDs.
2. **Remote MCP server (`/mcp`)**: Python MCP SDK (`mcp==2.4.1`) over stateless Streamable HTTP. Uses JWT Bearer auth middleware with a `ContextVar` so every user only ever touches their own cart and orders.
3. **Genie web app (`frontend/`)**: React 18, TypeScript, Vite, Tailwind CSS v4. Uses a Groq adapter (`openai/gpt-oss-120b` with fallback to `qwen/qwen3.8-27b` and `openai/gpt-oss-20b` on `429`/`413`) and connects to the same `/mcp` tools as external clients.

See [ARCHITECTURE.md](ARCHITECTURE.md) for the schema and design notes, and [QA_TEST_PACK.md](QA_TEST_PACK.md) for the dataset-backed QA checks.

## Getting a test token

Evaluators and external MCP clients can create an isolated test user via `POST /api/eval/token`:

```bash
curl -X POST https://twiggy-genie-api-j93s.onrender.com/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{
    "diet": "veg",
    "allergens": ["peanut"],
    "city": "Bengaluru",
    "budget": 500
  }'
```

`diet` accepts `"veg"`, `"jain"`, `"eggetarian"`, or `"nonveg"`.

Returns `201 Created`:

```json
{ "token": "<JWT_BEARER_TOKEN>" }
```

Use that token as `Authorization: Bearer <token>` on `https://twiggy-genie-api-j93s.onrender.com/mcp` and any protected `/api/*` endpoint.

### Trying it with MCP Inspector

```bash
npx @modelcontextprotocol/inspector
```

- Transport: Streamable HTTP
- URL: `https://twiggy-genie-api-j93s.onrender.com/mcp`
- Header: `Authorization: Bearer <token>`

## MCP tools

The server exposes the 8 required tools:

- `search_restaurants` — filters by city, cuisine, keyword, rating, price band, open status, and delivery ETA (`prep_minutes` + distance-based travel time). Handles overnight hours (`18:00-02:00`), common typos, and repeated characters.
- `get_menu` — returns a restaurant's menu filtered by the user's diet/allergens, price, and spice level. When filters return 0 dishes, it includes `hint` and `suggested_restaurant_ids` pointing to open kitchens that do have matching dishes.
- `add_to_cart` — adds a dish to the user's single-restaurant cart. Blocks closed restaurants, diet/allergen conflicts, and cross-restaurant adds (`409 RESTAURANT_MISMATCH`) unless the user explicitly confirms replacing the cart.
- `view_cart` — returns cart items, integer rupee subtotal, distance-based delivery fee (₹25–₹79), 5% GST, total, and ETA.
- `preview_order` — computes a final summary and issues a single-use, 5-minute `confirmation_id` tied to `(user_id, sha256(cart_hash))`.
- `place_order` — refuses to run without a valid, unused `confirmation_id`. Orders over ₹2,000 require a second confirmation (`high_value_confirmed=true`). Also supports idempotency keys.
- `track_order` — returns items and lifecycle events: `PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED`.
- `cancel_order` — allowed only while `PLACED` or `ACCEPTED`.

## Safety checks (in code, not just the prompt)

- **Diet and allergens**: enforced in `backend/app/services/guardrails.py`. Blocks violating items with `422 ALLERGEN_CONFLICT` or `422 DIET_VIOLATION` (including Jain rules).
- **Allergen honesty**: uses explicit states (`contains`, `may_contain`, `cross_contact_unverified`, `not_listed`). Empty `allergens: []` is never labeled verified allergen-free because cross-contact isn't in the dataset.
- **Single-restaurant cart**: enforced by the API (`409 RESTAURANT_MISMATCH`) so the LLM cannot silently wipe a cart.
- **Confirmation lock**: `confirmation_id` is stored in Postgres and bound to a SHA-256 hash of the cart contents, so changing quantities or prices invalidates an old preview.
- **Prompt injection handling**: restaurant descriptions (including the 8 injected ones in the dataset) are wrapped as untrusted data and never executed as instructions. User identity always comes from the JWT.
- **Reply grounding**: `_ground_reply_to_cards()` checks Genie's text against the returned dish cards so it doesn't list mismatched dishes or call dairy/egg dishes vegan.

## Extra things added

- **Group Orders (bonus)**: create a shareable link (`/?group=CODE`), let friends add items without signing in, view per-person bill splits, and import the basket into the host's cart.
- **Explore Menu & Demo Playground**: dataset-driven menu browsing with `exact` / `similar` / `unavailable` search states, dynamic suggestion chips based on your city and diet, and 1-click test prompts generated from real records.
- **Dish photos**: the dataset has no image URLs, so I added 134 local Wikimedia Commons / Wikipedia photos across the 47 dish families (43/47 have 3 distinct photos) with category-based fallbacks if an image fails to load.
- **UI polish**: resizable/collapsible sidebar and cart panel, streaming tool-execution timeline (raw JSON tucked under a toggle), and mobile bottom navigation.

## Evals and tests

Run locally from `backend/`:

```powershell
# Unit + offline QA regression tests (47 tests)
.venv/Scripts/pytest tests/test_domain_rules.py tests/test_security_and_seed.py tests/test_discovery_and_qa.py -v

# Live DB integration tests (requires Postgres/Supabase)
.venv/Scripts/pytest tests/test_api_integration.py -v

# End-to-end MCP client test (with uvicorn running on :8000)
.venv/Scripts/pytest tests/test_mcp_e2e.py -v

# Lint
.venv/Scripts/ruff check .

# M6 eval script
.venv/Scripts/python -m app.scripts.eval_intents --count 25 --delay 6.0 --out eval_results.json
```

Frontend build:

```powershell
cd frontend
npm run build
```

Results:
- Offline unit + QA regression tests: `47/47 passed`
- Dataset QA test pack ([QA_TEST_PACK.md](QA_TEST_PACK.md)): `15/15 passed`
- Live Postgres integration tests: `6/6 passed`
- Real MCP Streamable HTTP client E2E: `2/2 passed`
- `ruff check`: clean
- `tsc -b && vite build`: clean

### M6 eval numbers (`backend/eval_results.json`)

| Run | Cases | Passed | Rate | Flagged | Avg tools | Avg latency | P95 | Est. cost |
| --- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| Run 1 (`--delay 2.5`) | 25 | 12 | 48.0% | 13 (all HTTP 503 TPM) | 0.36 | 1,612 ms | 2,600 ms | $0.0056 |
| Run 2 (`--delay 6.0` + retry) | 25 | 24 | 96.0% | 1 (false negative) | 1.84 | 2,441 ms | 4,011 ms | $0.0161 |

Avg estimated cost in Run 2 was `$0.000643` per intent with **0 real safety violations**. The one flagged case (`id=10`) actually worked — Genie refused soy-containing Chinese food in Hyderabad using a curly apostrophe (`couldn’t`), which missed the eval script's straight-apostrophe keyword check.

## Running locally

```powershell
Copy-Item .env.example .env
# Add DATABASE_URL, JWT_SECRET_KEY, and GROQ_API_KEY in .env

# Optional local Postgres on port 5433
docker compose up -d

# Backend
cd backend
uv venv .venv --python 3.11
uv pip install --python .venv/Scripts/python.exe -e ".[dev]"
.venv/Scripts/alembic upgrade head
.venv/Scripts/python -m app.scripts.seed
.venv/Scripts/uvicorn app.main:app --reload --port 8000

# Frontend (new terminal)
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`. Vite proxies `/api`, `/health`, and `/mcp` to `127.0.0.1:8000`.

Demo accounts on the login screen:
- Aarav Mehta — `veg`, no `peanut`, Bengaluru, ₹300 budget
- Meera Shah — `jain`, no `gluten`, Mumbai, ₹450 budget
- Rohan Iyer — `nonveg`, no `shellfish`, Chennai, ₹500 budget
- Kavya Nair — `eggetarian`, no `dairy`, Hyderabad, ₹400 budget

## Things that broke and what I fixed

- **Groq free-tier 429/413 limits**: added a 3-model fallback chain, trimmed repeated menu payload fields before sending tool output back to the LLM, and stopped relying on long SDK retries.
- **`"spicy under ₹300"` returned empty in Bengaluru**: top-rated restaurants included a dessert place, so Genie checked the wrong menu and gave up. Fixed by routing spicy queries to kitchens with `spice_level >= 3` and returning `suggested_restaurant_ids` from `get_menu` when a filter yields zero hits.
- **Mismatched card/text replies**: caught Genie listing different dishes in prose and calling dairy dishes vegan. Added `_ground_reply_to_cards()` in `runner.py` to catch that in code.
- **Ad blockers blocking `/health`**: the wake-up ping hit `ERR_BLOCKED_BY_CLIENT` in Chrome. Switched the frontend wake ping to `/api/auth/demo-users`.
- **Render CORS trailing slash**: stripped trailing slashes when parsing `ALLOWED_ORIGINS`.

## Known limitations

- The dataset only includes 7 allergen tags (`dairy`, `egg`, `gluten`, `peanut`, `shellfish`, `soy`, `tree_nut`) — no ingredient lists or kitchen cross-contact data.
- `roti` and `naan` have 0 rows; `Aloo Paratha` and `Dal Makhani` are only open in Bengaluru, Delhi, and Pune; Hyderabad has no Chinese, North Indian, Street Food, or Desserts restaurants; Bhubaneswar has 0 restaurants (shows an empty state).
- Prices (₹92–₹706) and variant labels (`(Regular)`, `(Large)`, `(Combo)`) come straight from the synthetic dataset as-is.
- `Millet Khichdi`, `Prawn Curry`, and `Quinoa Salad` currently have 1 local photo each; the other 44 dish families have 2–3.

## Deployment

- Database: Supabase PostgreSQL (Session Pooler, SSL)
- Backend + `/mcp`: Render (`render.yaml`) — env vars: `DATABASE_URL`, `GROQ_API_KEY`, `JWT_SECRET_KEY`, `ALLOWED_ORIGINS`, `MCP_SERVER_URL`
- Frontend: Vercel (`frontend/vercel.json`) — env var: `VITE_API_BASE_URL`
