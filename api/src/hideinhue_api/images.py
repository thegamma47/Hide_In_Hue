"""Safe handling of uploaded images."""

from __future__ import annotations

import io

import numpy as np
from fastapi import HTTPException, UploadFile
from PIL import Image

from .config import get_settings

ALLOWED_FORMATS = {"PNG", "JPEG", "BMP", "TIFF", "WEBP"}


async def read_upload(file: UploadFile, formats: set[str] = ALLOWED_FORMATS) -> np.ndarray:
    """Read an uploaded image into an RGB array, checking size and content, not the file name."""
    s = get_settings()
    limit = s.max_upload_mb * 1024 * 1024
    data = await file.read(limit + 1)
    if len(data) > limit:
        raise HTTPException(413, f"Image is larger than {s.max_upload_mb} MB.")
    try:
        with Image.open(io.BytesIO(data)) as img:
            if img.format not in formats:
                names = "a PNG" if formats == {"PNG"} else "a PNG, JPEG, BMP, TIFF or WebP"
                raise HTTPException(415, f"Upload {names} image.")
            if img.width * img.height > s.max_megapixels * 1e6:
                raise HTTPException(413, f"Image is larger than {s.max_megapixels:g} megapixels.")
            img.load()
            return np.array(img.convert("RGB"), dtype=np.uint8)
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(415, "That file is not a readable image.") from None


def to_png(image: np.ndarray) -> bytes:
    buf = io.BytesIO()
    Image.fromarray(image, "RGB").save(buf, "PNG", optimize=False)
    return buf.getvalue()


def load_png(data: bytes) -> np.ndarray:
    """Load a stego image this server stored itself."""
    with Image.open(io.BytesIO(data)) as img:
        return np.array(img.convert("RGB"), dtype=np.uint8)
