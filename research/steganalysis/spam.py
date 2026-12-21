"""SPAM features (Pevny, Bas and Fridrich, 2010): a second-order Markov model of
pixel differences in 8 directions, 686 numbers per image.

Embedding adds a little independent noise, which disturbs how neighbouring
differences depend on each other; a classifier trained on these features
learns that disturbance. Computed per colour channel and averaged.
"""

from __future__ import annotations

import numpy as np

T = 3
K = 2 * T + 1  # 7 values per difference


def _transitions(d1: np.ndarray, d2: np.ndarray, d3: np.ndarray) -> np.ndarray:
    """P(d3 | d1, d2) as a flat 343-vector, differences already clipped to [-T, T]."""
    a, b, c = (np.clip(v, -T, T) + T for v in (d1, d2, d3))
    joint = np.bincount((a * K + b) * K + c, minlength=K**3).reshape(K, K, K).astype(np.float64)
    pairs = joint.sum(axis=2, keepdims=True)
    return np.divide(joint, pairs, out=np.zeros_like(joint), where=pairs > 0).reshape(-1)


def _channel(x: np.ndarray) -> np.ndarray:
    x = x.astype(np.int32)
    feats = []
    # Each direction: differences D = X(p) - X(p + step), triples along that direction.
    for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (-1, -1), (1, -1), (-1, 1)):
        y = x[:: -1 if dy < 0 else 1, :: -1 if dx < 0 else 1]
        sy, sx = abs(dy), abs(dx)
        h, w = y.shape
        d = y[: h - sy, : w - sx] - y[sy:, sx:]
        h2, w2 = d.shape
        d1 = d[: h2 - 2 * sy, : w2 - 2 * sx]
        d2 = d[sy : h2 - sy, sx : w2 - sx]
        d3 = d[2 * sy :, 2 * sx :]
        feats.append(_transitions(d1.ravel(), d2.ravel(), d3.ravel()))
    straight = np.mean(feats[:4], axis=0)
    diagonal = np.mean(feats[4:], axis=0)
    return np.concatenate([straight, diagonal])


def spam686(image: np.ndarray) -> np.ndarray:
    return np.mean([_channel(image[:, :, c]) for c in range(image.shape[2])], axis=0)
