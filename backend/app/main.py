"""Twiggy FastAPI application entry point (REST Commerce API + /health; MCP mounts in Phase 4)."""

import logging
import time
import uuid
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from starlette.routing import Route

from app.api.routes.auth import auth_router, eval_router
from app.api.routes.chat import chat_router
from app.api.routes.commerce import router as commerce_router
from app.api.routes.discovery import discovery_router
from app.api.routes.groups import groups_router
from app.core.config import get_settings
from app.core.database import engine
from app.core.exceptions import AppError
from app.mcp_server.server import build_mcp_asgi_app, mcp_server

settings = get_settings()

logging.basicConfig(
    level=getattr(logging, settings.log_level.upper(), logging.INFO),
    format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
)
logger = logging.getLogger("twiggy.api")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Manage the MCP Streamable HTTP session manager lifecycle cleanly."""
    async with mcp_server.session_manager.run():
        yield


def create_app() -> FastAPI:
    """Build and configure the FastAPI application + mounted /mcp Streamable HTTP server."""
    app = FastAPI(
        title="Twiggy Commerce API",
        version="0.1.0",
        description=(
            "Production-oriented food ordering backend serving Twiggy's REST API, "
            "remote MCP server (/mcp), and Genie AI agent."
        ),
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.middleware("http")
    async def log_requests(request: Request, call_next):
        request_id = uuid.uuid4().hex[:8]
        start = time.perf_counter()
        response = await call_next(request)
        elapsed_ms = (time.perf_counter() - start) * 1000
        logger.info(
            "req=%s method=%s path=%s status=%d duration_ms=%.1f",
            request_id,
            request.method,
            request.url.path,
            response.status_code,
            elapsed_ms,
        )
        response.headers["X-Request-ID"] = request_id
        return response

    @app.exception_handler(AppError)
    async def handle_app_error(_request: Request, exc: AppError) -> JSONResponse:
        return JSONResponse(status_code=exc.status_code, content=exc.to_dict())

    @app.exception_handler(ConnectionRefusedError)
    @app.exception_handler(OSError)
    async def handle_db_offline(_request: Request, exc: OSError) -> JSONResponse:
        logger.error("Database connection failed: %s", exc)
        return JSONResponse(
            status_code=503,
            content={
                "error": {
                    "code": "DATABASE_UNAVAILABLE",
                    "message": (
                        "PostgreSQL is currently unreachable. "
                        "Start Docker Desktop and run 'docker compose up -d'."
                    ),
                    "details": {},
                }
            },
        )

    @app.get("/health", tags=["Health"])
    async def health_check() -> dict[str, str]:
        """Verify API and PostgreSQL connectivity."""
        async with engine.connect() as conn:
            await conn.execute(text("SELECT 1"))
        return {"status": "ok", "database": "connected"}

    app.include_router(auth_router)
    app.include_router(eval_router)
    app.include_router(chat_router)
    app.include_router(commerce_router)
    app.include_router(discovery_router)
    app.include_router(groups_router)

    # Mount the exact /mcp endpoint without Starlette trailing-slash 307 redirects.
    mcp_asgi = build_mcp_asgi_app()

    class _StripMcpPrefix:
        def __init__(self, inner):
            self.inner = inner

        async def __call__(self, scope, receive, send):
            patched = dict(scope)
            patched["path"] = "/"
            patched["raw_path"] = b"/"
            await self.inner(patched, receive, send)

    stripped_mcp = _StripMcpPrefix(mcp_asgi)
    app.router.routes.append(
        Route("/mcp", endpoint=stripped_mcp, methods=["GET", "POST", "DELETE", "OPTIONS"])
    )
    app.router.routes.append(
        Route("/mcp/", endpoint=stripped_mcp, methods=["GET", "POST", "DELETE", "OPTIONS"])
    )

    return app


app = create_app()
