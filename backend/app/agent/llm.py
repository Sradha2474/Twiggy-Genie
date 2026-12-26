"""Provider-independent LLM adapter with Groq implementation, retries, and usage tracking."""

import asyncio
import json
import logging
from dataclasses import dataclass, field
from typing import Any, Protocol

from groq import APIConnectionError, APIStatusError, APITimeoutError, AsyncGroq, RateLimitError

from app.core.config import get_settings
from app.core.exceptions import AppError

logger = logging.getLogger("twiggy.llm")

# Approximate public pricing ($ per 1M tokens) used for honest M6 eval estimates.
_APPROX_PRICE_PER_1M_USD: dict[str, tuple[float, float]] = {
    "openai/gpt-oss-120b": (0.15, 0.60),
    "openai/gpt-oss-20b": (0.075, 0.30),
    "qwen/qwen3.8-27b": (0.20, 0.60),
}


@dataclass(frozen=True)
class ToolCallRequest:
    """Normalized tool invocation emitted by any LLM provider."""

    id: str
    name: str
    arguments: dict[str, Any]
    raw_arguments: str


@dataclass
class LLMUsage:
    """Accumulated token usage & estimated USD cost."""

    prompt_tokens: int = 0
    completion_tokens: int = 0

    def add(self, prompt: int, completion: int) -> None:
        self.prompt_tokens += prompt
        self.completion_tokens += completion

    def estimated_cost_usd(self, model: str) -> float:
        in_rate, out_rate = _APPROX_PRICE_PER_1M_USD.get(model, (0.20, 0.60))
        return round(
            (self.prompt_tokens * in_rate + self.completion_tokens * out_rate) / 1_000_000,
            6,
        )


@dataclass
class LLMResponse:
    """Normalized response from one LLM completion call."""

    content: str
    tool_calls: list[ToolCallRequest] = field(default_factory=list)
    prompt_tokens: int = 0
    completion_tokens: int = 0
    model: str = ""


class LLMAdapter(Protocol):
    """Protocol keeping Genie independent of any specific LLM vendor."""

    model_name: str

    async def complete(
        self,
        *,
        messages: list[dict[str, Any]],
        tools: list[dict[str, Any]],
    ) -> LLMResponse: ...


def _safe_parse_json_args(raw: str) -> dict[str, Any]:
    """Parse tool-call JSON arguments safely without crashing the agent loop."""
    if not raw or not raw.strip():
        return {}
    try:
        parsed = json.loads(raw)
        return parsed if isinstance(parsed, dict) else {}
    except json.JSONDecodeError:
        logger.warning("Malformed tool arguments from LLM: %s", raw[:200])
        return {"__malformed_json__": raw}


# Verified tool-calling fallback chain (each Groq model has its own 8k TPM bucket on free tier).
_GROQ_FALLBACK_MODELS: tuple[str, ...] = (
    "openai/gpt-oss-120b",
    "qwen/qwen3.8-27b",
    "openai/gpt-oss-20b",
)


class GroqAdapter:
    """Async Groq adapter with retry/backoff, rate-limit model fallback, and usage tracking."""

    def __init__(
        self,
        *,
        api_key: str | None = None,
        model: str | None = None,
        timeout_seconds: float | None = None,
        max_retries: int = 1,
    ) -> None:
        settings = get_settings()
        key = api_key if api_key is not None else settings.groq_api_key
        if not key or "your_" in key.lower():
            raise AppError(
                code="LLM_NOT_CONFIGURED",
                message="GROQ_API_KEY is not configured in the backend environment.",
                status_code=503,
            )
        self.model_name = model or settings.groq_model
        # Deduplicated ordered chain starting with configured model.
        self._model_chain = [
            self.model_name,
            *[m for m in _GROQ_FALLBACK_MODELS if m != self.model_name],
        ]
        self.max_retries = max_retries
        self._client = AsyncGroq(
            api_key=key,
            timeout=timeout_seconds or settings.llm_timeout_seconds,
            # Let our adapter control retry backoff cleanly instead of blocking on 30s+ SDK waits.
            max_retries=0,
        )

    async def complete(
        self,
        *,
        messages: list[dict[str, Any]],
        tools: list[dict[str, Any]],
    ) -> LLMResponse:
        last_error: Exception | None = None
        for active_model in self._model_chain:
            for attempt in range(self.max_retries + 1):
                try:
                    kwargs: dict[str, Any] = {
                        "model": active_model,
                        "messages": messages,
                        "temperature": 0.2,
                        "max_tokens": 1400,
                    }
                    if "gpt-oss" in active_model:
                        # Keep reasoning concise so final user-facing content is never starved.
                        kwargs["reasoning_effort"] = "low"
                    if tools:
                        kwargs["tools"] = tools
                        kwargs["tool_choice"] = "auto"

                    resp = await self._client.chat.completions.create(**kwargs)
                    choice = resp.choices[0].message

                    parsed_calls: list[ToolCallRequest] = []
                    for tc in choice.tool_calls or []:
                        raw_args = tc.function.arguments or "{}"
                        parsed_calls.append(
                            ToolCallRequest(
                                id=tc.id,
                                name=tc.function.name,
                                arguments=_safe_parse_json_args(raw_args),
                                raw_arguments=raw_args,
                            )
                        )

                    content = (choice.content or "").strip()
                    # Guard against reasoning models exhausting tokens with zero visible output.
                    if not content and not parsed_calls:
                        logger.warning("Empty completion from %s; trying fallback.", active_model)
                        break

                    usage = resp.usage
                    return LLMResponse(
                        content=content,
                        tool_calls=parsed_calls,
                        prompt_tokens=usage.prompt_tokens if usage else 0,
                        completion_tokens=usage.completion_tokens if usage else 0,
                        model=active_model,
                    )
                except RateLimitError as exc:
                    last_error = exc
                    logger.warning(
                        "Groq 429 on %s (attempt %d/%d); switching fallback model if available.",
                        active_model,
                        attempt + 1,
                        self.max_retries + 1,
                    )
                    break  # Immediately rotate to the next model's independent TPM bucket.
                except (APITimeoutError, APIConnectionError) as exc:
                    last_error = exc
                    if attempt < self.max_retries:
                        await asyncio.sleep(1.0 * (attempt + 1))
                        continue
                except APIStatusError as exc:
                    last_error = exc
                    # Rotate fallback model on 413 (Groq free-tier per-request TPM/size cap).
                    if exc.status_code == 413:
                        logger.warning(
                            "Groq 413 payload limit on %s; trying fallback model.", active_model
                        )
                        break
                    if exc.status_code >= 500 and attempt < self.max_retries:
                        await asyncio.sleep(1.0 * (attempt + 1))
                        continue
                    raise AppError(
                        code="LLM_API_ERROR",
                        message=f"LLM provider error ({exc.status_code}). Please try again.",
                        status_code=502,
                    ) from exc

        raise AppError(
            code="LLM_UNAVAILABLE",
            message=f"LLM service temporarily unavailable: {type(last_error).__name__}",
            status_code=503,
        ) from last_error


def get_llm_adapter() -> LLMAdapter:
    """Factory returning the configured provider-independent LLM adapter."""
    provider = get_settings().llm_provider.strip().lower()
    if provider == "groq":
        return GroqAdapter()
    raise AppError(
        code="UNSUPPORTED_LLM_PROVIDER",
        message=f"Unsupported LLM_PROVIDER '{provider}'.",
        status_code=500,
    )
