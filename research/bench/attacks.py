"""Distortions a stego image may meet between sender and receiver."""

from __future__ import annotations

import io
from collections.abc import Callable

import numpy as np
from PIL import Image

Attack = Callable[[np.ndarray, np.random.Generator], np.ndarray]


def jpeg(quality: int) -> Attack:
    def attack(img, rng):
        buf = io.BytesIO()
        Image.fromarray(img).save(buf, "JPEG", quality=quality)
        return np.array(Image.open(io.BytesIO(buf.getvalue())).convert("RGB"))

    return attack


def resize(scale: float) -> Attack:
    """Scale down then back up to the original size (what thumbnails do)."""

    def attack(img, rng):
        h, w = img.shape[:2]
        small = Image.fromarray(img).resize((max(1, round(w * scale)), max(1, round(h * scale))), Image.BICUBIC)
        return np.array(small.resize((w, h), Image.BICUBIC))

    return attack


def noise(sigma: float) -> Attack:
    def attack(img, rng):
        return np.clip(np.round(img + rng.normal(0, sigma, img.shape)), 0, 255).astype(np.uint8)

    return attack


def crop(pixels: int) -> Attack:
    """Cut ``pixels`` rows and columns from the top-left corner."""

    def attack(img, rng):
        return img[pixels:, pixels:].copy()

    return attack


def none() -> Attack:
    return lambda img, rng: img


ATTACKS: dict[str, Attack] = {
    "none": none(),
    "jpeg95": jpeg(95),
    "jpeg85": jpeg(85),
    "jpeg75": jpeg(75),
    "jpeg60": jpeg(60),
    "jpeg50": jpeg(50),
    "noise2": noise(2.0),
    "resize75": resize(0.75),
    "crop8": crop(8),
}
