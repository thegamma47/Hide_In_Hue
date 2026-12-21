from __future__ import annotations

from fastapi import Depends, HTTPException, Request
from sqlalchemy.orm import Session

from hideinhue import DEFAULT_KDF, KdfParams

from .config import get_settings
from .db import get_db
from .models import User
from .security import COOKIE_NAME, limiter, read_session_token

TEST_KDF = KdfParams(time_cost=1, memory_cost_kib=8 * 1024, parallelism=1)


def kdf() -> KdfParams:
    return TEST_KDF if get_settings().fast_kdf else DEFAULT_KDF


def current_user(request: Request, db: Session = Depends(get_db)) -> User:
    token = request.cookies.get(COOKIE_NAME)
    user_id = read_session_token(token) if token else None
    user = db.get(User, user_id) if user_id else None
    if user is None or not user.is_active:
        raise HTTPException(401, "Please log in.")
    return user


def server_side_hiding() -> None:
    """Guard for endpoints that receive a passphrase or plaintext."""
    if not get_settings().server_side_hiding:
        raise HTTPException(
            403,
            "This server never receives passphrases: hide and open messages in the web app, "
            "which does the work in your browser.",
        )


def admin_user(user: User = Depends(current_user)) -> User:
    if user.role != "admin":
        raise HTTPException(403, "Admins only.")
    return user


def client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def rate_limit(request: Request, bucket: str, per_minute: int, who: str = "") -> None:
    if not limiter.allow(f"{bucket}:{client_ip(request)}:{who}", per_minute):
        raise HTTPException(429, "Too many attempts. Wait a minute and try again.")
