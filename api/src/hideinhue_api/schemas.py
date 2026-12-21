from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, EmailStr, Field


class RegisterIn(BaseModel):
    email: EmailStr
    display_name: str = Field(min_length=1, max_length=60)
    password: str = Field(min_length=10, max_length=200)


class LoginIn(BaseModel):
    email: EmailStr
    password: str = Field(max_length=200)


class UserOut(BaseModel):
    id: str
    email: str
    display_name: str
    role: str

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

    model_config = {"from_attributes": True}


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
