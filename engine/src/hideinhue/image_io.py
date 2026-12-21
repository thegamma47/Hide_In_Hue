"""Loading and saving images as uint8 RGB arrays."""

from __future__ import annotations

from pathlib import Path

import numpy as np
from PIL import Image

LOSSLESS_SUFFIXES = {".png", ".bmp", ".tif", ".tiff"}
JPEG_SUFFIXES = {".jpg", ".jpeg"}


def load(path: str | Path) -> np.ndarray:
    with Image.open(path) as img:
        return np.array(img.convert("RGB"), dtype=np.uint8)


def save(path: str | Path, image: np.ndarray, *, allow_jpeg: bool = False, quality: int = 95) -> None:
    """Save a stego image.

    Lossless formats always work. JPEG destroys data hidden by the lossless
    modes, so it is refused unless ``allow_jpeg`` is set (robust mode only).
    """
    path = Path(path)
    suffix = path.suffix.lower()
    if suffix in LOSSLESS_SUFFIXES:
        Image.fromarray(image, "RGB").save(path)
    elif suffix in JPEG_SUFFIXES and allow_jpeg:
        Image.fromarray(image, "RGB").save(path, "JPEG", quality=quality)
    elif suffix in JPEG_SUFFIXES:
        raise ValueError("JPEG destroys data hidden in this mode. Save as PNG, or use --mode robust.")
    else:
        raise ValueError(f"Unsupported output format {path.suffix or '(none)'}; use PNG.")
