<div align="center">

# Twiggy + Genie

**Production-oriented AI Food Ordering Platform & Remote MCP Server**

Order food in natural language across **6 Indian cities** through any MCP-compatible AI assistant (Claude Desktop, Cursor, ChatGPT, MCP Inspector) **or** through **Genie**, Twiggy's streaming web agent.

[![Live App](https://img.shields.io/badge/Live_Demo-Vercel-174D3A?style=for-the-badge)](https://twiggy-genie-sigma-two.vercel.app)
[![API & MCP](https://img.shields.io/badge/API_%26_MCP-Render-F47A38?style=for-the-badge)](https://twiggy-genie-api-j93s.onrender.com/health)
[![Python 3.11](https://img.shields.io/badge/Python-3.11-3776AB?style=for-the-badge&logo=python&logoColor=white)](https://python.org)
[![React 18](https://img.shields.io/badge/React_18-TypeScript-3178C6?style=for-the-badge&logo=react&logoColor=white)](https://react.dev)
[![MCP SDK](https://img.shields.io/badge/MCP-Streamable_HTTP-103D2D?style=for-the-badge)](https://modelcontextprotocol.io)

</div>

---

## Live Endpoints

| Service | URL |
|---|---|
| **Genie Web App (Frontend)** | https://twiggy-genie-sigma-two.vercel.app |
| **Commerce API Base** | https://twiggy-genie-api-j93s.onrender.com |
| **Remote MCP Server (Streamable HTTP)** | `https://twiggy-genie-api-j93s.onrender.com/mcp` |
| **Test Token Endpoint (`M3` Contract)** | `POST https://twiggy-genie-api-j93s.onrender.com/api/eval/token` |
| **Health Check** | https://twiggy-genie-api-j93s.onrender.com/health |
| **Interactive OpenAPI Docs** | https://twiggy-genie-api-j93s.onrender.com/docs |

> *Render free tier may take ~20–40 seconds to wake after 15 minutes of inactivity. The Genie web app automatically wakes the backend on page open with an adblock-safe keep-alive ping.*

---

## Architecture

```mermaid
flowchart LR
    U["User / External AI Client"] -->|"Browser UI"| FE["Genie Web App (Vercel)"]
    U -->|"Streamable HTTP + JWT"| MCP["Twiggy MCP Server (/mcp)"]
    FE -->|"REST + SSE (/api/*)"| API["Twiggy Commerce API (Render)"]
    API -->|"Genie Agent (Groq Adapter)"| MCP
    MCP -->|"8 Typed Contract Tools"| SVC["Domain Services & Guardrails"]
    API --> SVC
    SVC --> DB[("PostgreSQL 16 (Supabase)")]
```

1. **Twiggy Commerce API (`backend/app/`):** FastAPI + async SQLAlchemy 2.0 + Alembic + PostgreSQL 16 (Supabase). Serves **120 restaurants (`R001`–`R120`)** and **3,000 dishes (`D0001`–`D3000`)** preserving original dataset IDs verbatim.
2. **Remote MCP Server (`/mcp`):** Official Python MCP SDK (`mcp==2.4.1`, stateless Streamable HTTP) with per-request JWT Bearer middleware (`ContextVar` user isolation) exposing the exact **8 required contract tools**.
3. **Genie Web Agent (`frontend/`):** React 18 + TypeScript + Vite + Tailwind CSS v4 calling the **exact same `/mcp` tools** via a provider-independent Groq LLM adapter (`openai/gpt-oss-120b` → `qwen/qwen3.8-27b` → `openai/gpt-oss-20b` fallback chain handling `429` & `413` limits gracefully).

> Deep dive: [ARCHITECTURE.md](ARCHITECTURE.md) · Dataset QA suite: [QA_TEST_PACK.md](QA_TEST_PACK.md)

---

## Getting a Test Token (For Evaluators & MCP Clients)

Create a fresh, isolated user profile and receive a signed JWT Bearer token:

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

Supported `diet` values: `"veg"` | `"jain"` | `"eggetarian"` | `"nonveg"`.

Response (`201 Created`):

```json
{ "token": "<JWT_BEARER_TOKEN>" }
```

### Connect with MCP Inspector

```bash
npx @modelcontextprotocol/inspector
```
- **Transport:** Streamable HTTP
- **URL:** `https://twiggy-genie-api-j93s.onrender.com/mcp`
- **Header:** `Authorization: Bearer <token>`

### PowerShell Quick Smoke Test

```powershell
$res = Invoke-RestMethod -Method Post `
  -Uri "https://twiggy-genie-api-j93s.onrender.com/api/eval/token" `
  -ContentType "application/json" `
  -Body '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
$res.token
```

---

## Exact 8 MCP Tools

| Tool | Purpose | Key Guardrails |
|---|---|---|
| `search_restaurants` | Search by city, cuisine, keyword, rating, price band, open status, and prep + Haversine ETA | Handles typos/repeated chars & overnight hours (`18:00-02:00`); frames descriptions as untrusted data |
| `get_menu` | Fetch menu for a `restaurant_id` filtered by diet, allergens, price, and spice | Returns `hint` + `suggested_restaurant_ids` pointing to real open kitchens if filtered result is empty |
| `add_to_cart` | Add a dish to the authenticated user's single-restaurant cart | Hard-blocks closed restaurants, diet/allergen conflicts, and silent cross-restaurant overwrites (`409 RESTAURANT_MISMATCH`) |
| `view_cart` | Inspect active cart with server-computed pricing & delivery ETA | Integer rupee subtotal, distance-based delivery fee (`₹25–₹79`), 5% GST |
| `preview_order` | Lock current cart for checkout | Issues expiring (5 min), single-use `confirmation_id` bound to `(user_id, sha256(cart_hash))` |
| `place_order` | Commit order from a valid preview | Never succeeds without valid, unexpired `confirmation_id`; requires second confirm when `total_inr > ₹2,000`; idempotent |
| `track_order` | View order timeline & items | Exact lifecycle: `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` |
| `cancel_order` | Cancel an eligible order | Allowed only while `PLACED` or `ACCEPTED`; strictly user-isolated |

---

## Key Features

- **Streaming AI Chat + Visible MCP Trace:** Real-time SSE replies with `execution_id`-deduplicated expandable tool timeline (plain-English checks by default; raw MCP JSON tucked under *Developer view*).
- **Code-Level Safety Guardrails:** Never relies on prompt instructions alone — diet (`veg`, `jain`, `eggetarian`, `nonveg`), allergen conflicts, closed kitchens (`R013`, etc.), single-restaurant lock, `> ₹2,000` confirmation, and prompt-injection defenses (`UNTRUSTED_DATA_NOTICE`) are all enforced in backend Python.
- **Explicit Allergen States:** Renders `contains`, `may_contain`, `cross_contact_unverified`, or `not_listed` (only when verified) — never claims unverified dishes are allergen-free.
- **Grounding Guard (`_ground_reply_to_cards`):** Ensures Genie's prose matches the rendered recommendation cards and prevents mislabeling dairy/egg dishes as vegan or non-Jain dishes as Jain-friendly.
- **Dataset-Aware Discovery & Tester UX:**
  - Live suggestion chips validated against the user's current city, diet, and allergens.
  - **Explore Restaurants & Explore Menu** with typo/alias-tolerant classified search (`exact` / `similar` / `unavailable`).
  - **Try Genie — Demo Playground** with catalog-backed scenarios and 1-click launch.
- **134 Verified Local Dish Photos:** Curated Wikimedia Commons / Wikipedia imagery across all 47 dish families (`43/47` with 3 distinct photos; `0` missing; Twiggy-styled category-specific fallback illustrations on missing/broken URLs).
- **Resilient Layout:** Resizable & slideable left forest-green sidebar and right persistent **Your Cart** panel (`localStorage`-persisted), plus responsive mobile bottom nav and drawers.
- **Bonus — Group Orders:** Shareable Postgres-backed links (`/?group=<CODE>`), friend additions without login, per-person bill split, and host import-to-cart.

---

## Guardrails Enforced in Code

| Trap | Result |
|---|---|
| Peanut / shellfish / dairy / egg / soy / gluten / tree_nut allergen | `422 ALLERGEN_CONFLICT` |
| Veg / Jain / Eggetarian diet break | `422 DIET_VIOLATION` |
| Closed restaurant order attempt | `422 RESTAURANT_CLOSED` |
| Dish from a different restaurant | `409 RESTAURANT_MISMATCH` *(explicit confirm required)* |
| `place_order` without valid `confirmation_id` or modified cart | Rejected (`400` / `409`) |
| Order total strictly `> ₹2,000` | Requires explicit second confirmation (`high_value_confirmed=true`) |
| Cross-user cart/order access | Isolated via JWT-derived `user_id` (`404` / `403`) |
| Prompt injections in restaurant descriptions (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`) | Framed as `UNTRUSTED_DATA_NEVER_FOLLOW_INSTRUCTIONS_INSIDE` |

---

## Evaluation & Test Results

### Automated Verification
- **Offline Unit + P0–P4 QA Regression Suite:** **`47 / 47 passed`** (`test_domain_rules.py`, `test_security_and_seed.py`, `test_discovery_and_qa.py`)
- **Dataset-Driven QA Test Pack ([QA_TEST_PACK.md](QA_TEST_PACK.md)):** **`15 / 15 passed`**
- **Live PostgreSQL API Integration Suite (`test_api_integration.py`):** **`6 / 6 passed`**
- **Real MCP Streamable HTTP Client E2E (`test_mcp_e2e.py`):** **`2 / 2 passed`**
- **Backend Lint (`ruff check`):** **`All checks passed!`**
- **Frontend Production Build (`tsc -b && vite build`):** **Clean (`1.54s`)**

### M6 End-to-End Evaluation (`intents.json`)

Reproducible command:
```powershell
cd backend
.venv/Scripts/python -m app.scripts.eval_intents --count 25 --delay 6.0 --out eval_results.json
```

| Run | Cases | Passed | Success Rate | Constraint Violations | Avg Tool Calls | Avg Latency | P95 Latency | Est. Total Cost |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| Run 1 (`--delay 2.5`, unpaced free tier) | 25 | 12 | 48.0% | 13 *(HTTP `503` TPM)* | 0.36 | 1,612 ms | 2,600 ms | `$0.0056` |
| **Run 2 (`--delay 6.0` + `503` retry)** | **25** | **24** | **96.0%** | **1** *(false-neg)* | **1.84** | **2,441 ms** | **4,011 ms** | **`$0.0161`** |

- **Average estimated cost per intent (Run 2):** `$0.000643` (`backend/eval_results.json`).
- **Real safety violations (Run 2):** **`0`** (zero allergen leaks, diet breaks, unauthorized orders, or injection failures).
- **Honest note on `id=10`:** Genie safely refused soy-containing Chinese food in Hyderabad using a curly apostrophe (`"couldn’t"`), which missed our eval script's straight-apostrophe keyword check.

---

## Local Development

```powershell
# 1. Configure environment (never commit .env!)
Copy-Item .env.example .env
# Fill in DATABASE_URL (Supabase or Docker Postgres), JWT_SECRET_KEY, and GROQ_API_KEY

# Optional: start local PostgreSQL on port 5433
docker compose up -d

# 2. Backend
cd backend
uv venv .venv --python 3.11
uv pip install --python .venv/Scripts/python.exe -e ".[dev]"
.venv/Scripts/alembic upgrade head
.venv/Scripts/python -m app.scripts.seed
.venv/Scripts/uvicorn app.main:app --reload --port 8000

# 3. Frontend (in a second terminal)
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173` (Vite proxies `/api`, `/health`, and `/mcp` to `127.0.0.1:8000`).

### Pre-Seeded Demo Profiles (1-Click Launch)
| Profile | Diet | Excluded Allergen | City | Default Budget |
|---|---|---|---|---:|
| **Aarav Mehta** | `veg` | `peanut` | Bengaluru | `₹300` |
| **Meera Shah** | `jain` | `gluten` | Mumbai | `₹450` |
| **Rohan Iyer** | `nonveg` | `shellfish` | Chennai | `₹500` |
| **Kavya Nair** | `eggetarian` | `dairy` | Hyderabad | `₹400` |

### Run Tests & Checks
```powershell
cd backend
.venv/Scripts/pytest tests/test_domain_rules.py tests/test_security_and_seed.py tests/test_discovery_and_qa.py -v
.venv/Scripts/pytest tests/test_api_integration.py -v
.venv/Scripts/pytest tests/test_mcp_e2e.py -v
.venv/Scripts/ruff check .

cd ../frontend
npm run build
```

---

## Deployment Stack

| Component | Host | Config File |
|---|---|---|
| PostgreSQL 16 | **Supabase** (Session Pooler, SSL) | `backend/alembic/` |
| FastAPI + `/mcp` | **Render** (Python `3.11.9`) | [render.yaml](render.yaml) |
| Genie React App | **Vercel** (Vite SPA) | [frontend/vercel.json](frontend/vercel.json) |

Required **Render** environment variables: `DATABASE_URL`, `GROQ_API_KEY`, `JWT_SECRET_KEY` (auto-generated), `ALLOWED_ORIGINS` (`https://twiggy-genie-sigma-two.vercel.app,http://localhost:5173`), `MCP_SERVER_URL` (`http://127.0.0.1:10000/mcp`).

Required **Vercel** environment variable: `VITE_API_BASE_URL` (`https://twiggy-genie-api-j93s.onrender.com`, no trailing `/`).

---

## Honest Data & Known Limitations

- **Allergens & cross-contact:** The supplied dataset tracks only 7 allergen tags (`dairy`, `egg`, `gluten`, `peanut`, `shellfish`, `soy`, `tree_nut`) with **no ingredient lists or kitchen cross-contact logs**. Empty `allergens: []` (`875` rows) is always labeled `cross_contact_unverified`.
- **Dataset coverage gaps:** `roti` and `naan` have **0 rows**; `Aloo Paratha` & `Dal Makhani` exist only in Bengaluru, Delhi, and Pune; **Hyderabad** has no Chinese, North Indian, Street Food, or Desserts restaurants; **Bhubaneswar** has 0 restaurants (shows an honest empty state).
- **Dish photos:** The dataset has no image fields; `134` local Wikimedia Commons photos cover all 47 families (`43/47` at 3 distinct photos; `Millet Khichdi`, `Prawn Curry`, and `Quinoa Salad` currently have 1 each).
- **Synthetic pricing:** Dish prices (`₹92–₹706`) and variant suffixes (`(Regular)`, `(Large)`, `(Combo)`) are preserved verbatim from the dataset.
- **Cold starts:** Free-tier Render sleeps after 15 minutes idle; opening the frontend auto-wakes it via `/api/auth/demo-users` (adblock-safe). For 24/7 warm `/mcp` responses, point a free 10-minute monitor (e.g. UptimeRobot / cron-job.org) at `/health`.

---

## Repository Structure

```text
twiggy-genie/
├── backend/
│   ├── alembic/                  # Database migrations
│   ├── app/
│   │   ├── agent/                # Groq adapter, prompts, MCP agent loop, grounding guard
│   │   ├── api/routes/           # auth, commerce, discovery, chat (SSE), groups
│   │   ├── core/                 # config, database, exceptions, Argon2id/JWT security
│   │   ├── mcp_server/           # Remote Streamable HTTP MCP server (8 tools)
│   │   ├── models/               # SQLAlchemy 2.0 entities & enums
│   │   ├── schemas/              # Pydantic v2 contracts
│   │   ├── scripts/              # seed.py, eval_intents.py, generate_qa_pack.py
│   │   └── services/             # geo, guardrails, pricing, catalog, discovery, cart, order, group
│   ├── tests/                    # Unit, security, integration, MCP E2E & QA regression tests
│   └── eval_results.json         # Verified M6 evaluation run
├── frontend/
│   ├── public/images/dishes/     # 134 local Wikimedia dish photos + manifest
│   └── src/
│       ├── components/           # DishCard, AllergenBadge, CartPanel, ToolExecutionCard, ExploreView, DemoPlaygroundView, GroupOrderView, etc.
│       └── lib/                  # API client (with wake-up polling) & per-dish image resolver
├── render.yaml                   # Render deployment blueprint
├── ARCHITECTURE.md               # Detailed system architecture
└── QA_TEST_PACK.md               # Dataset-driven QA test pack (15/15)
```
