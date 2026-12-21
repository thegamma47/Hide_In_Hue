"""Image quality metrics for comparing a cover and its stego image."""

from __future__ import annotations

import numpy as np


def psnr(cover: np.ndarray, stego: np.ndarray) -> float:
    """Peak signal-to-noise ratio in dB (infinite when the images are equal)."""
    mse = np.mean((cover.astype(np.float64) - stego.astype(np.float64)) ** 2)
    return float("inf") if mse == 0 else float(10 * np.log10(255.0**2 / mse))


def ssim(cover: np.ndarray, stego: np.ndarray) -> float:
    """Structural similarity (needs scikit-image: pip install hideinhue[metrics])."""
    from skimage.metrics import structural_similarity

    return float(structural_similarity(cover, stego, channel_axis=2, data_range=255))


def changed_fraction(cover: np.ndarray, stego: np.ndarray) -> float:
    """Share of pixels with at least one channel changed."""
    return float(np.mean(np.any(cover != stego, axis=2)))
