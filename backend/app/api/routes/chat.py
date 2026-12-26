"""Genie chat API endpoints (SSE streaming + JSON convenience endpoint)."""

import json
from collections.abc import AsyncGenerator
from typing import Annotated, Literal

from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, Field

from app.agent.runner import run_agent_turn, stream_agent_turn
from app.api.deps import CurrentUser
from app.core.exceptions import UnauthorizedError

chat_router = APIRouter(prefix="/api/chat", tags=["Genie Agent"])
_bearer_scheme = HTTPBearer(auto_error=False)


class ChatHistoryMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(max_length=4000)


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=2000)
    history: list[ChatHistoryMessage] = Field(default_factory=list)


def _extract_raw_bearer(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer_scheme)],
) -> str:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise UnauthorizedError("Missing Bearer authentication token.")
    return credentials.credentials


@chat_router.post("/stream")
async def chat_stream(
    payload: ChatRequest,
    user: CurrentUser,
    token: Annotated[str, Depends(_extract_raw_bearer)],
) -> StreamingResponse:
    """Stream Genie's reasoning, visible MCP tool calls, reply tokens, and UI state via SSE."""

    async def event_generator() -> AsyncGenerator[str, None]:
        async for event in stream_agent_turn(
            user=user,
            user_token=token,
            user_message=payload.message,
            history=[m.model_dump() for m in payload.history],
        ):
            yield f"event: {event['type']}\ndata: {json.dumps(event, ensure_ascii=False)}\n\n"

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )


@chat_router.post("")
async def chat_once(
    payload: ChatRequest,
    user: CurrentUser,
    token: Annotated[str, Depends(_extract_raw_bearer)],
) -> dict:
    """Non-streaming chat endpoint returning final reply, tool trace, cards, and metrics."""
    res = await run_agent_turn(
        user=user,
        user_token=token,
        user_message=payload.message,
        history=[m.model_dump() for m in payload.history],
    )
    return {
        "reply": res.reply,
        "tool_trace": [
            {
                "tool_name": t.tool_name,
                "duration_ms": t.duration_ms,
                "is_error": t.is_error,
                "summary": t.summary,
                "result": t.result,
            }
            for t in res.tool_trace
        ],
        "recommendations": res.recommendations,
        "cart": res.cart,
        "preview": res.preview,
        "order": res.order,
        "metrics": {
            "model": res.model,
            "tool_calls": len(res.tool_trace),
            "prompt_tokens": res.prompt_tokens,
            "completion_tokens": res.completion_tokens,
            "estimated_cost_usd": res.estimated_cost_usd,
            "latency_ms": res.latency_ms,
        },
    }
