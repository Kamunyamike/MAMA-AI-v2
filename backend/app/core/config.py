from __future__ import annotations

import os
from functools import lru_cache

from pydantic import BaseModel


class Settings(BaseModel):
    app_name: str = "MAMA-AI API"
    environment: str = os.getenv("ENVIRONMENT", "development")
    database_url: str = os.getenv("DATABASE_URL", "sqlite:///./mama_ai.db")
    secret_key: str = os.getenv("SECRET_KEY", "dev-only-change-me-" + "x" * 32)
    access_token_minutes: int = int(os.getenv("ACCESS_TOKEN_MINUTES", "480"))
    storage_backend: str = os.getenv("STORAGE_BACKEND", "local")      # local | s3
    storage_dir: str = os.getenv("STORAGE_DIR", "./storage")
    s3_endpoint: str | None = os.getenv("S3_ENDPOINT")
    s3_bucket: str = os.getenv("S3_BUCKET", "mama-ai-scans")
    s3_access_key: str | None = os.getenv("S3_ACCESS_KEY")
    s3_secret_key: str | None = os.getenv("S3_SECRET_KEY")
    model_dir: str | None = os.getenv("MODEL_DIR")
    max_upload_mb: int = int(os.getenv("MAX_UPLOAD_MB", "15"))
    cors_origins: list[str] = os.getenv("CORS_ORIGINS", "*").split(",")
    seed_demo_data: bool = os.getenv("SEED_DEMO_DATA", "true").lower() == "true"


@lru_cache
def get_settings() -> Settings:
    s = Settings()
    if s.environment == "production" and s.secret_key.startswith("dev-only"):
        raise RuntimeError("SECRET_KEY must be set in production")
    return s
