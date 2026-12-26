"""Centralized, type-safe application configuration loaded from environment variables."""

from functools import lru_cache
from pathlib import Path

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

# Resolve repo root (e:\Accio_hackathon) relative to backend/app/core/config.py
REPO_ROOT = Path(__file__).resolve().parents[3]


class Settings(BaseSettings):
    """Application settings validated at startup using Pydantic."""

    model_config = SettingsConfigDict(
        env_file=REPO_ROOT / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # Environment & logging
    environment: str = Field(default="development")
    log_level: str = Field(default="INFO")

    # Database
    database_url: str = Field(
        default="postgresql+asyncpg://twiggy:twiggy_dev_password@localhost:5432/twiggy"
    )

    # Authentication (JWT)
    jwt_secret_key: str = Field(default="dev-only-insecure-secret-change-me-32chars!")
    jwt_algorithm: str = Field(default="HS256")
    jwt_access_token_expire_minutes: int = Field(default=1440, ge=5)

    # Commerce API & MCP
    commerce_api_base_url: str = Field(default="http://localhost:8000")
    mcp_server_url: str = Field(default="http://localhost:8000/mcp")
    confirmation_ttl_seconds: int = Field(default=300, ge=30, le=1800)
    high_value_order_threshold_inr: int = Field(default=2000, ge=100)

    # LLM Provider (Genie Agent)
    llm_provider: str = Field(default="groq")
    groq_api_key: str = Field(default="")
    groq_model: str = Field(default="openai/gpt-oss-120b")
    llm_timeout_seconds: float = Field(default=30.0, gt=0)

    # CORS (comma-separated string in .env)
    allowed_origins: str = Field(default="http://localhost:5173,http://127.0.0.1:5173")

    # Dataset location
    dataset_dir: str = Field(default="1797832421911-twiggy_genie_v1/twiggy_genie_v1")

    @property
    def cors_origins(self) -> list[str]:
        """Parse comma-separated CORS origins into a clean list."""
        return [origin.strip() for origin in self.allowed_origins.split(",") if origin.strip()]

    @property
    def resolved_dataset_path(self) -> Path:
        """Absolute path to the Twiggy dataset directory."""
        path = Path(self.dataset_dir)
        return path if path.is_absolute() else REPO_ROOT / path

    @model_validator(mode="after")
    def validate_production_secrets(self) -> "Settings":
        """Fail fast if unsafe defaults are accidentally used in production."""
        if self.environment.lower() == "production":
            if (
                "change-me" in self.jwt_secret_key.lower()
                or "CHANGE_ME" in self.jwt_secret_key
                or len(self.jwt_secret_key) < 32
            ):
                raise ValueError(
                    "JWT_SECRET_KEY must be a random secret >= 32 chars in production."
                )
        return self


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return a cached Settings instance (read .env once per process)."""
    return Settings()
