"""Scalar quantization index modulation, shared by the luma and DCT modes.

A 0 is stored by moving a value to the nearest multiple of ``step``; a 1 to the
nearest multiple of ``step`` plus ``step / 2``. Reading picks the closer of the
two lattices, so noise smaller than ``step / 4`` never flips a bit.
"""

from __future__ import annotations

import numpy as np


def decide(x: np.ndarray, step: float) -> np.ndarray:
    half = step / 2
    d0 = np.abs(((x + half) % step) - half)  # distance to k*step
    d1 = np.abs((x % step) - half)  # distance to k*step + step/2
    return (d1 < d0).astype(np.uint8)


def target(x: np.ndarray, bits: np.ndarray, step: float, lo: float | None = None, hi: float | None = None) -> np.ndarray:
    """Nearest lattice point for each bit, kept inside [lo, hi] when given."""
    offset = bits * (step / 2)
    t = np.round((x - offset) / step) * step + offset
    if lo is not None:
        t = np.where(t < lo, t + step, t)
    if hi is not None:
        t = np.where(t > hi, t - step, t)
    return t
