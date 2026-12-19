"""Environment-based configuration for the API."""
from functools import lru_cache
import os
from pathlib import Path
import secrets
from typing import Literal

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="TRADEX_", env_file=BACKEND_DIR / ".env",
        env_file_encoding="utf-8", extra="ignore",
    )

    environment: Literal["development", "test", "production"] = "development"
    database_url: str = f"sqlite:///{(BACKEND_DIR / 'tradex.db').as_posix()}"
    jwt_secret: str = ""
    storage_url: str = ""
    access_token_minutes: int = Field(default=15, ge=1, le=1440)
    refresh_token_days: int = Field(default=7, ge=1, le=90)
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    public_origin: str = "http://127.0.0.1:5173"
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_sender: str = ""

    @model_validator(mode="after")
    def validate_security(self) -> "Settings":
        render_url = os.environ.get("RENDER_EXTERNAL_URL", "").rstrip("/")
        if self.environment == "production" and render_url:
            if "public_origin" not in self.model_fields_set:
                self.public_origin = render_url
            if "cors_origins" not in self.model_fields_set:
                self.cors_origins = render_url
        if self.database_url.startswith("sqlite:///"):
            database = self.database_url.removeprefix("sqlite:///")
            if database != ":memory:" and not Path(database).is_absolute():
                self.database_url = "sqlite:///" + (BACKEND_DIR / database).resolve().as_posix()
        if self.environment == "production" and len(self.jwt_secret) < 32:
            raise ValueError("Production requires a JWT secret of at least 32 characters.")
        if "*" in self.allowed_origins:
            raise ValueError("CORS origins must be explicit when credentials are enabled.")
        if not self.jwt_secret:
            # Development sessions are invalidated on restart unless a secret is configured.
            self.jwt_secret = secrets.token_urlsafe(48)
        return self

    @property
    def allowed_origins(self) -> list[str]:
        return [origin.strip().rstrip("/") for origin in self.cors_origins.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
