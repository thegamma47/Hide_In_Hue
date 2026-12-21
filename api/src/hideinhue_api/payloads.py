from __future__ import annotations

import base64

from hideinhue import KIND_TEXT, Payload

from .schemas import PayloadOut


def payload_out(p: Payload) -> PayloadOut:
    if p.kind == KIND_TEXT:
        return PayloadOut(kind="text", text=p.text, size_bytes=len(p.data))
    return PayloadOut(
        kind="file", filename=p.filename, data_base64=base64.b64encode(p.data).decode(), size_bytes=len(p.data)
    )
