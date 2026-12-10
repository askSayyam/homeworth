"""Application settings, loaded from environment variables / backend/.env.

Secrets (JWT signing key, admin seed password) are never hard-coded: they
must come from the environment. See backend/.env.example.
"""
from functools import lru_cache
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=BACKEND_DIR / ".env", env_file_encoding="utf-8", extra="ignore"
    )

    mongo_uri: str = "mongodb://localhost:27017"
    mongo_db: str = "homeworth"

    jwt_secret: str = Field(..., min_length=32)
    jwt_algorithm: str = "HS256"
    access_token_minutes: int = 20
    refresh_token_days: int = 7

    frontend_origin: str = "http://localhost:3000"

    data_dir: Path = BACKEND_DIR / "data"
    model_dir: Path = BACKEND_DIR / "models"
    # Where the pipeline drops a JSON snapshot of the latest metrics so the
    # Next.js SSG pages can build even when the API is offline.
    snapshot_path: Path = BACKEND_DIR.parent / "frontend" / "src" / "data" / "metrics.snapshot.json"


@lru_cache
def get_settings() -> Settings:
    return Settings()  # type: ignore[call-arg]
