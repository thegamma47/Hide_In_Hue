"""Classic targeted detectors for LSB embedding."""

from __future__ import annotations

import numpy as np
from scipy.stats import chi2


def chi_square_p(image: np.ndarray) -> float:
    """Westfeld-Pfitzmann chi-square attack. Returns the probability that the image
    carries LSB-replacement data spread over all of it (near 1 = detected).

    LSB replacement makes the counts of each value pair (2k, 2k+1) equal; clean
    images have uneven pairs.
    """
    hist = np.bincount(image.reshape(-1), minlength=256).astype(np.float64)
    even, odd = hist[0::2], hist[1::2]
    expected = (even + odd) / 2
    keep = expected > 4
    if keep.sum() < 2:
        return 0.0
    stat = np.sum((even[keep] - expected[keep]) ** 2 / expected[keep])
    return float(1 - chi2.cdf(stat, keep.sum() - 1))


def _rs_counts(x: np.ndarray, mask: np.ndarray) -> tuple[float, float]:
    """Share of regular and singular groups for flipping mask ``mask`` (entries -1, 0, 1)."""
    groups = x[:, : x.shape[1] // 4 * 4].reshape(x.shape[0], -1, 4).reshape(-1, 4).astype(np.int16)

    def smooth(g):
        return np.abs(np.diff(g, axis=1)).sum(axis=1)

    def flip(g, m):
        out = g.copy()
        pos = m == 1
        out[:, pos] = g[:, pos] ^ 1  # F1: 2k <-> 2k+1
        neg = m == -1
        out[:, neg] = ((g[:, neg] + 1) ^ 1) - 1  # F-1: 2k-1 <-> 2k
        return out

    f0 = smooth(groups)
    f1 = smooth(flip(groups, mask))
    return float(np.mean(f1 > f0)), float(np.mean(f1 < f0))


def rs_estimate(image: np.ndarray) -> float:
    """Fridrich's RS analysis: estimated share of channel values carrying LSB-replacement
    data (0 = clean, 1 = every value used). Averaged over the colour channels."""
    mask = np.array([0, 1, 1, 0])
    estimates = []
    for c in range(image.shape[2]):
        x = image[:, :, c]
        r0, s0 = _rs_counts(x, mask)
        rn0, sn0 = _rs_counts(x, -mask)
        r1, s1 = _rs_counts(x ^ 1, mask)
        rn1, sn1 = _rs_counts(x ^ 1, -mask)
        d0, d1, dn0, dn1 = r0 - s0, r1 - s1, rn0 - sn0, rn1 - sn1
        a, b, cc = 2 * (d1 + d0), dn0 - dn1 - d1 - 3 * d0, d0 - dn0
        if abs(a) < 1e-12:
            z = -cc / b if abs(b) > 1e-12 else 0.0
        else:
            disc = b * b - 4 * a * cc
            if disc < 0:
                estimates.append(0.0)
                continue
            roots = [(-b + s * np.sqrt(disc)) / (2 * a) for s in (1, -1)]
            z = min(roots, key=abs)
        estimates.append(float(np.clip(z / (z - 0.5), 0, 1)) if z != 0.5 else 1.0)
    return float(np.mean(estimates))
