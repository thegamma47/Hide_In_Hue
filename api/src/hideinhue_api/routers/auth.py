from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import get_settings
from ..db import get_db
from ..deps import current_user, rate_limit
from ..models import User
from ..schemas import LoginIn, MeOut, PreloginIn, PreloginOut, RegisterIn, UpgradeIn
from ..security import COOKIE_NAME, create_session_token, hash_password, verify_password

router = APIRouter(prefix="/api/auth", tags=["auth"])


def _set_session(response: Response, user: User) -> None:
    s = get_settings()
    response.set_cookie(
        COOKIE_NAME,
        create_session_token(user.id),
        max_age=s.session_hours * 3600,
        httponly=True,
        secure=s.cookie_secure,
        samesite="strict",
        path="/",
    )


@router.post("/register", response_model=MeOut, status_code=201)
def register(body: RegisterIn, request: Request, response: Response, db: Session = Depends(get_db)):
    s = get_settings()
    if not s.allow_signup:
        raise HTTPException(403, "Sign-up is closed. Ask an admin for an account.")
    rate_limit(request, "register", s.login_attempts_per_minute)
    email = body.email.lower()
    if db.scalar(select(User).where(User.email == email)):
        raise HTTPException(409, "An account with this email already exists.")
    is_admin = email in {e.lower() for e in s.admin_emails}
    user = User(
        email=email,
        display_name=body.display_name.strip(),
        password_hash=hash_password(body.password),
        role="admin" if is_admin else "user",
        public_key=body.keys.public_key if body.keys else None,
        key_box=body.keys.key_box if body.keys else None,
    )
    db.add(user)
    db.commit()
    _set_session(response, user)
    return user


@router.post("/prelogin", response_model=PreloginOut)
def prelogin(body: PreloginIn, request: Request, db: Session = Depends(get_db)):
    """Whether the browser should log in the old way, with the plain password.

    Accounts made before end-to-end keys were stored with a hash of the password
    itself. Those log in once the old way and then move to the new scheme. Unknown
    emails answer False, the same as new accounts.
    """
    rate_limit(request, "prelogin", get_settings().login_attempts_per_minute * 2)
    user = db.scalar(select(User).where(User.email == body.email.lower()))
    return PreloginOut(legacy=user is not None and user.public_key is None)


@router.post("/upgrade", response_model=MeOut)
def upgrade(body: UpgradeIn, request: Request, user: User = Depends(current_user), db: Session = Depends(get_db)):
    """Give an older account its keys, and swap its password hash for one of the derived key.

    Only allowed once: replacing keys would let whoever holds a session read
    future messages, so an account that has keys keeps them.
    """
    rate_limit(request, "login", get_settings().login_attempts_per_minute, user.email)
    if user.public_key is not None:
        raise HTTPException(409, "This account already has keys.")
    if not verify_password(body.current_password, user.password_hash):
        raise HTTPException(401, "Wrong password.")
    user.password_hash = hash_password(body.new_password)
    user.public_key = body.keys.public_key
    user.key_box = body.keys.key_box
    db.commit()
    return user


@router.post("/login", response_model=MeOut)
def login(body: LoginIn, request: Request, response: Response, db: Session = Depends(get_db)):
    email = body.email.lower()
    rate_limit(request, "login", get_settings().login_attempts_per_minute, email)
    user = db.scalar(select(User).where(User.email == email))
    if not verify_password(body.password, user.password_hash if user else None) or not user.is_active:
        raise HTTPException(401, "Wrong email or password.")
    _set_session(response, user)
    return user


@router.post("/logout", status_code=204)
def logout(response: Response):
    response.delete_cookie(COOKIE_NAME, path="/")


@router.get("/me", response_model=MeOut)
def me(user: User = Depends(current_user)):
    return user
