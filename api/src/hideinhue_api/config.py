from __future__ import annotations

import secrets
import warnings
from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Read from environment variables prefixed HIH_ (or a .env file)."""

    model_config = SettingsConfigDict(env_prefix="HIH_", env_file=".env", extra="ignore")

    secret_key: str = ""
    database_url: str = "sqlite:///./hideinhue.db"
    storage_backend: str = "local"  # "local", "s3" or "database"
    storage_dir: str = "./data/images"
    s3_bucket: str = ""
    s3_endpoint_url: str | None = None
    cors_origins: list[str] = ["http://localhost:5173"]
    admin_emails: list[str] = []
    allow_signup: bool = True
    cookie_secure: bool = False
    session_hours: int = 12
    max_upload_mb: int = 20
    max_megapixels: float = 40.0
    login_attempts_per_minute: int = 10
    extract_attempts_per_minute: int = 20
    # Off: messages are hidden and opened in the browser only, so passphrases and
    # plaintext never reach this server. On: also offer the older endpoints that
    # take a passphrase and do the work here (for API clients without the engine).
    server_side_hiding: bool = False
    fast_kdf: bool = False  # tests only: cheap Argon2 settings


@lru_cache
def get_settings() -> Settings:
    s = Settings()
    if not s.secret_key:
        warnings.warn("HIH_SECRET_KEY is not set; using a random key, so sessions end on restart.", stacklevel=2)
        s.secret_key = secrets.token_hex(32)
    return s
