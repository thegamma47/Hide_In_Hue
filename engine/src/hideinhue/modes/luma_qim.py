"""Quantization index modulation on luma, one bit per pixel.

This is the original HideInHue idea, cleaned up: luma Y is moved to the
nearest point of one of two interleaved lattices, multiples of STEP for a 0 and
multiples of STEP plus STEP/2 for a 1. Reading picks the closer lattice, so
small rounding errors (under STEP/4) do not flip bits.

The change is spread over R, G and B so hue is kept. Pixels near black or
white, where an even shift would clip, are handled per pixel.
"""

from __future__ import annotations

import numpy as np

from .base import Mode

WEIGHTS = np.array([0.299, 0.587, 0.114])
STEP = 8.0


def luma(rgb: np.ndarray) -> np.ndarray:
    return rgb.astype(np.float64) @ WEIGHTS


def decide(y: np.ndarray) -> np.ndarray:
    half = STEP / 2
    d0 = np.abs(((y + half) % STEP) - half)  # distance to k*STEP
    d1 = np.abs((y % STEP) - half)  # distance to k*STEP + STEP/2
    return (d1 < d0).astype(np.uint8)


def _target(y: np.ndarray, bits: np.ndarray) -> np.ndarray:
    offset = bits * (STEP / 2)
    t = np.round((y - offset) / STEP) * STEP + offset
    t = np.where(t < 0, t + STEP, t)
    return np.where(t > 255, t - STEP, t)


def _fix_pixel(px: np.ndarray, target: float, bit: int) -> np.ndarray:
    """Move one pixel's luma to ``target`` when an even shift would clip."""
    v = px.astype(np.float64)
    for _ in range(4):
        need = target - v @ WEIGHTS
        if abs(need) < 1e-9:
            break
        free = v < 255 if need > 0 else v > 0
        w = WEIGHTS[free].sum()
        if w == 0:
            break
        v[free] += need / w
        v = np.clip(v, 0, 255)
    out = np.round(v)
    # Rounding can leave the luma on the wrong side; nudge green, then the others.
    for c in (1, 0, 2):
        for _ in range(3):
            if decide(np.array([out @ WEIGHTS]))[0] == bit:
                return out.astype(np.uint8)
            direction = 1.0 if target > out @ WEIGHTS else -1.0
            if 0 <= out[c] + direction <= 255:
                out[c] += direction
    return out.astype(np.uint8)


class LumaQim(Mode):
    mode_id = 2
    name = "qim"
    description = "Luma QIM (original HideInHue scheme), 1 bit per pixel. Lossless PNG only."
    default_nsym = 8

    def n_carriers(self, image):
        return image.shape[0] * image.shape[1]

    def read(self, image, idx):
        return decide(luma(image.reshape(-1, 3)[idx]))

    def write(self, image, idx, bits, rng):
        pixels = image.reshape(-1, 3)
        rgb = pixels[idx].astype(np.float64)
        bits = bits.astype(np.uint8)
        target = _target(rgb @ WEIGHTS, bits)
        shifted = rgb + (target - rgb @ WEIGHTS)[:, None]
        new = np.clip(np.round(shifted), 0, 255)
        bad = np.flatnonzero(
            (shifted.min(axis=1) < 0) | (shifted.max(axis=1) > 255) | (decide(new @ WEIGHTS) != bits)
        )
        for i in bad:
            new[i] = _fix_pixel(rgb[i], target[i], int(bits[i]))
        pixels[idx] = new.astype(np.uint8)
