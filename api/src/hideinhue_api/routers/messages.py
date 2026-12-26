from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, Response, UploadFile
from fastapi.concurrency import run_in_threadpool
from pydantic import TypeAdapter, ValidationError
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from hideinhue import CapacityError, ExtractError, Payload, embed, extract
from hideinhue.metrics import psnr
from hideinhue.metrics import ssim as ssim_of

from ..config import get_settings
from ..db import get_db
from ..deps import current_user, kdf, rate_limit, server_side_hiding
from ..images import load_png, read_upload, to_png
from ..models import Message, User
from ..payloads import payload_out
from ..schemas import MessageBox, MessageOut, PassphraseIn, PayloadOut, UnreadItem, UnreadOut
from ..storage import get_storage

router = APIRouter(prefix="/api/messages", tags=["messages"])

MAX_FILE_BYTES = 5 * 1024 * 1024
Mode = Literal["lsbm", "stealth", "qim", "robust"]


def _own(db: Session, message_id: str, user: User) -> Message:
    """The message, if the user sent or received it. Otherwise 404, so ids leak nothing."""
    msg = db.get(Message, message_id)
    if msg is None or user.id not in (msg.sender_id, msg.recipient_id):
        raise HTTPException(404, "Message not found.")
    return msg


def _recipient(db: Session, email: str, user: User) -> User:
    recipient = db.scalar(select(User).where(User.email == email.strip().lower()))
    if recipient is None or not recipient.is_active:
        raise HTTPException(404, "No user with that email.")
    if recipient.id == user.id:
        raise HTTPException(422, "You cannot send a message to yourself.")
    return recipient


def _deliver(
    db: Session, sender: User, recipient: User, mode: str, stego, psnr_db: float, ssim_value: float, **boxes
) -> Message:
    """Store the stego picture as a clean PNG (no metadata chunks) and record the message."""
    png = to_png(stego)
    key = f"{uuid.uuid4()}.png"
    get_storage().put(key, png)
    msg = Message(
        sender_id=sender.id,
        recipient_id=recipient.id,
        mode=mode,
        storage_key=key,
        width=stego.shape[1],
        height=stego.shape[0],
        size_bytes=len(png),
        psnr_db=round(min(psnr_db, 99.0), 2),
        ssim=round(ssim_value, 5),
        **boxes,
    )
    db.add(msg)
    db.commit()
    db.refresh(msg)
    return msg


@router.post("/upload", response_model=MessageOut, status_code=201)
async def upload_message(
    image: Annotated[UploadFile, File(description="PNG the browser already hid an encrypted message in")],
    recipient_email: Annotated[str, Form()],
    mode: Annotated[Mode, Form()],
    psnr_db: Annotated[float, Form(ge=0)],
    ssim: Annotated[float, Form(ge=-1, le=1)],
    recipient_box: Annotated[str | None, Form()] = None,
    sender_box: Annotated[str | None, Form()] = None,
    has_passphrase: Annotated[bool, Form()] = False,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    """Deliver a picture that was prepared in the sender's browser.

    The message was encrypted and hidden on the sender's device. This server
    only receives the finished picture, the quality figures and the picture's
    one-time key locked to the two people's public keys. It never receives a
    passphrase or the message, and cannot check what the picture holds.
    """
    if (recipient_box is None) != (sender_box is None):
        raise HTTPException(422, "Send both key boxes or neither.")
    if recipient_box is None and not has_passphrase:
        raise HTTPException(422, "A message needs key boxes, a passphrase, or both.")
    boxes = {}
    if recipient_box is not None:
        adapter = TypeAdapter(MessageBox)
        try:
            boxes = {"recipient_box": adapter.validate_python(recipient_box), "sender_box": adapter.validate_python(sender_box)}
        except ValidationError:
            raise HTTPException(422, "Malformed key box.") from None
    recipient = _recipient(db, recipient_email, user)
    stego = await read_upload(image, {"PNG"})
    return _deliver(db, user, recipient, mode, stego, psnr_db, ssim, has_passphrase=has_passphrase, **boxes)


@router.post("", response_model=MessageOut, status_code=201, dependencies=[Depends(server_side_hiding)])
async def send_message(
    cover: Annotated[UploadFile, File(description="Cover image")],
    recipient_email: Annotated[str, Form()],
    passphrase: Annotated[str, Form(min_length=8, max_length=500)],
    mode: Annotated[Mode, Form()] = "lsbm",
    text: Annotated[str | None, Form(max_length=100_000)] = None,
    file: Annotated[UploadFile | None, File(description="File to hide instead of text")] = None,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    """Encrypt and hide a message on the server (only when HIH_SERVER_SIDE_HIDING is on).

    The passphrase and plaintext are used in memory only and never stored or logged.
    The web app uses /upload instead, so they never leave the sender's browser.
    """
    if (text is None or text == "") == (file is None):
        raise HTTPException(422, "Send either text or a file.")
    recipient = _recipient(db, recipient_email, user)

    image = await read_upload(cover)
    if file is not None:
        data = await file.read(MAX_FILE_BYTES + 1)
        if len(data) > MAX_FILE_BYTES:
            raise HTTPException(413, "Files over 5 MB are not supported.")
        payload = Payload.from_file(data, (file.filename or "file.bin")[-120:])
    else:
        payload = Payload.from_text(text)

    try:
        stego = await run_in_threadpool(embed, image, payload, passphrase, mode, kdf=kdf())
    except CapacityError as exc:
        raise HTTPException(413, str(exc)) from None
    return _deliver(db, user, recipient, mode, stego, psnr(image, stego), ssim_of(image, stego), has_passphrase=True)


@router.get("/inbox", response_model=list[MessageOut])
def inbox(user: User = Depends(current_user), db: Session = Depends(get_db)):
    q = select(Message).where(Message.recipient_id == user.id).order_by(Message.created_at.desc())
    return db.scalars(q).all()


@router.get("/unread", response_model=UnreadOut)
def unread(user: User = Depends(current_user), db: Session = Depends(get_db)):
    """How many received messages are still unopened, and the newest few. Polled by the web app."""
    where = (Message.recipient_id == user.id, Message.opened_at.is_(None))
    count = db.scalar(select(func.count()).select_from(Message).where(*where)) or 0
    newest = db.scalars(select(Message).where(*where).order_by(Message.created_at.desc()).limit(10)).all()
    latest = [UnreadItem(id=m.id, sender_name=m.sender.display_name, created_at=m.created_at) for m in newest]
    return UnreadOut(count=count, latest=latest)


@router.get("/sent", response_model=list[MessageOut])
def sent(user: User = Depends(current_user), db: Session = Depends(get_db)):
    q = select(Message).where(Message.sender_id == user.id).order_by(Message.created_at.desc())
    return db.scalars(q).all()


@router.get("/{message_id}", response_model=MessageOut)
def get_message(message_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    return _own(db, message_id, user)


@router.get("/{message_id}/image")
def get_image(message_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    msg = _own(db, message_id, user)
    return Response(
        get_storage().get(msg.storage_key),
        media_type="image/png",
        headers={
            "Content-Disposition": f'attachment; filename="hideinhue-{msg.id[:8]}.png"',
            "Cache-Control": "private, no-store",
        },
    )


@router.post("/{message_id}/opened", status_code=204)
def mark_opened(message_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    """The recipient opened the message in their browser. Nothing else is recorded."""
    msg = _own(db, message_id, user)
    if user.id == msg.recipient_id and msg.opened_at is None:
        msg.opened_at = datetime.now(timezone.utc)
        db.commit()


@router.post("/{message_id}/extract", response_model=PayloadOut, dependencies=[Depends(server_side_hiding)])
async def extract_message(
    message_id: str,
    body: PassphraseIn,
    request: Request,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    msg = _own(db, message_id, user)
    rate_limit(request, "extract", get_settings().extract_attempts_per_minute, user.id)
    image = load_png(get_storage().get(msg.storage_key))
    try:
        payload = await run_in_threadpool(extract, image, body.passphrase, msg.mode, kdf=kdf())
    except ExtractError:
        raise HTTPException(400, "Wrong passphrase.") from None
    if user.id == msg.recipient_id and msg.opened_at is None:
        msg.opened_at = datetime.now(timezone.utc)
        db.commit()
    return payload_out(payload)


@router.delete("/{message_id}", status_code=204)
def delete_message(message_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    msg = _own(db, message_id, user)
    get_storage().delete(msg.storage_key)
    db.delete(msg)
    db.commit()

