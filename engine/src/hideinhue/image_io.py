"""Loading and saving images as uint8 RGB arrays."""

from __future__ import annotations

from pathlib import Path

import numpy as np
from PIL import Image

LOSSLESS_SUFFIXES = {".png", ".bmp", ".tif", ".tiff"}


def load(path: str | Path) -> np.ndarray:
    with Image.open(path) as img:
        return np.array(img.convert("RGB"), dtype=np.uint8)


def save(path: str | Path, image: np.ndarray) -> None:
    """Save losslessly. JPEG would destroy data hidden by the spatial modes."""
    path = Path(path)
    if path.suffix.lower() not in LOSSLESS_SUFFIXES:
        raise ValueError(f"Save stego images as PNG, not {path.suffix or 'no extension'}: lossy formats destroy the data.")
    Image.fromarray(image, "RGB").save(path)
