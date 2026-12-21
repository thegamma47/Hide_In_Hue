"""Endpoints that work on an uploaded image without storing anything."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile
from fastapi.concurrency import run_in_threadpool

from hideinhue import MODES, ExtractError, capacity, extract

from ..config import get_settings
from ..deps import current_user, kdf, rate_limit, server_side_hiding
from ..images import read_upload
from ..models import User
from ..payloads import payload_out
from ..schemas import CapacityOut, ModeCapacity, PayloadOut

router = APIRouter(prefix="/api/tools", tags=["tools"])


@router.post("/capacity", response_model=CapacityOut)
async def image_capacity(image: Annotated[UploadFile, File()], user: User = Depends(current_user)):
    """How much each mode can hide in this image."""
    img = await read_upload(image)
    modes = [
        ModeCapacity(
            mode=name,
            description=m.description,
            max_payload_bytes=capacity(img, name).max_payload_bytes,
            survives_jpeg=not m.exact,
        )
        for name, m in MODES.items()
    ]
    return CapacityOut(width=img.shape[1], height=img.shape[0], modes=modes)


@router.post("/extract", response_model=PayloadOut, dependencies=[Depends(server_side_hiding)])
async def extract_upload(
    request: Request,
    image: Annotated[UploadFile, File()],
    passphrase: Annotated[str, Form(min_length=1, max_length=500)],
    user: User = Depends(current_user),
):
    """Extract from any image, for example one shared outside the app."""
    rate_limit(request, "extract", get_settings().extract_attempts_per_minute, user.id)
    img = await read_upload(image)
    try:
        payload = await run_in_threadpool(extract, img, passphrase, kdf=kdf())
    except ExtractError:
        raise HTTPException(400, "Nothing found. The passphrase is wrong or the image holds no message.") from None
    return payload_out(payload)
