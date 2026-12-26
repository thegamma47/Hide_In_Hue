from __future__ import annotations

import base64
import binascii
from datetime import datetime
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, EmailStr, Field


def _b64(data: str) -> bytes:
    try:
        return base64.urlsafe_b64decode(data + "=" * (-len(data) % 4))
    except (binascii.Error, ValueError):
        raise ValueError("not base64url") from None


def _public_key(v: str) -> str:
    raw = _b64(v)
    if len(raw) != 65 or raw[0] != 4:
        raise ValueError("expected an uncompressed P-256 public key")
    return v


def _key_box(v: str) -> str:
    if not 100 <= len(_b64(v)) <= 400:
        raise ValueError("unexpected encrypted key size")
    return v


def _message_box(v: str) -> str:
    if len(_b64(v)) != 125:
        raise ValueError("unexpected message key box size")
    return v


PublicKey = Annotated[str, Field(max_length=120), AfterValidator(_public_key)]
KeyBox = Annotated[str, Field(max_length=600), AfterValidator(_key_box)]
MessageBox = Annotated[str, Field(max_length=200), AfterValidator(_message_box)]


class KeysIn(BaseModel):
    public_key: PublicKey
    key_box: KeyBox


class RegisterIn(BaseModel):
    email: EmailStr
    display_name: str = Field(min_length=1, max_length=60)
    # The web app sends a key derived from the password in the browser, not the password.
    password: str = Field(min_length=10, max_length=200)
    keys: KeysIn | None = None


class UpgradeIn(BaseModel):
    """Move an account made before end-to-end keys to the new scheme."""

    current_password: str = Field(max_length=200)
    new_password: str = Field(min_length=10, max_length=200)
    keys: KeysIn


class PreloginIn(BaseModel):
    email: EmailStr


class PreloginOut(BaseModel):
    legacy: bool


class LoginIn(BaseModel):
    email: EmailStr
    password: str = Field(max_length=200)


class UserOut(BaseModel):
    id: str
    email: str
    display_name: str
    role: str

    model_config = {"from_attributes": True}


class MeOut(UserOut):
    public_key: str | None
    key_box: str | None


class PublicKeyOut(BaseModel):
    display_name: str
    email: str
    public_key: str

    model_config = {"from_attributes": True}


class AdminUserOut(UserOut):
    is_active: bool
    created_at: datetime


class UserPatch(BaseModel):
    is_active: bool | None = None
    role: Literal["user", "admin"] | None = None


class PersonOut(BaseModel):
    display_name: str
    email: str

    model_config = {"from_attributes": True}


class MessageOut(BaseModel):
    id: str
    sender: PersonOut
    recipient: PersonOut
    mode: str
    width: int
    height: int
    size_bytes: int
    psnr_db: float
    ssim: float
    created_at: datetime
    opened_at: datetime | None
    recipient_box: str | None
    sender_box: str | None
    has_passphrase: bool

    model_config = {"from_attributes": True}


class UnreadItem(BaseModel):
    id: str
    sender_name: str
    created_at: datetime


class UnreadOut(BaseModel):
    count: int
    latest: list[UnreadItem]


class ModeCapacity(BaseModel):
    mode: str
    description: str
    max_payload_bytes: int
    survives_jpeg: bool


class CapacityOut(BaseModel):
    width: int
    height: int
    modes: list[ModeCapacity]


class PassphraseIn(BaseModel):
    passphrase: str = Field(min_length=1, max_length=500)


class PayloadOut(BaseModel):
    kind: Literal["text", "file"]
    text: str | None = None
    filename: str | None = None
    data_base64: str | None = None
    size_bytes: int
