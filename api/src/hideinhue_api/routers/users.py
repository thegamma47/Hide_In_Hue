from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import current_user, rate_limit
from ..models import User
from ..schemas import PublicKeyOut

router = APIRouter(prefix="/api/users", tags=["users"])


@router.get("/key", response_model=PublicKeyOut)
def public_key(email: str, request: Request, user: User = Depends(current_user), db: Session = Depends(get_db)):
    """The public key to lock a message for someone with. Anyone logged in may ask."""
    rate_limit(request, "keys", 60, user.id)
    other = db.scalar(select(User).where(User.email == email.strip().lower()))
    if other is None or not other.is_active:
        raise HTTPException(404, "No user with that email.")
    if other.id == user.id:
        raise HTTPException(422, "You cannot send a message to yourself.")
    if other.public_key is None:
        raise HTTPException(
            409,
            f"{other.display_name} needs to log in once more before they can receive messages, "
            "so their browser can set up their keys.",
        )
    return other
