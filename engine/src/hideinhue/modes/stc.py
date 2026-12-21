"""Syndrome-trellis codes (Filler, Judas and Fridrich, 2011).

The sender has cover bits ``x`` (here: least significant bits), a cost
``rho`` for flipping each one, and message bits ``m``. STC finds stego bits
``y`` with ``H y = m`` that minimise the total cost of the flips, where ``H``
is a band of copies of a small random ``h x w`` matrix. The receiver only
computes ``H y``, so it never needs to know which bits were flipped.

That is what lets the stealth mode put changes where they are hardest to
detect (textured areas) while the receiver reads every carrier blindly.

``h`` (constraint height) trades speed for efficiency; ``w`` is carriers per
message bit, so the payload rate is ``1 / w``.
"""

from __future__ import annotations

import numpy as np
from numba import njit

H_DEFAULT = 7
_INF = 1e300


def submatrix(h: int, w: int) -> np.ndarray:
    """Columns of the h x w submatrix as h-bit integers. Fixed per (h, w) so both sides agree."""
    rng = np.random.default_rng(1_000_003 * h + w)
    cols = rng.integers(0, 1 << h, size=w, dtype=np.int64)
    return cols | 1 | (1 << (h - 1))  # first and last rows set, as recommended


@njit(cache=False, nogil=True)
def _viterbi(x, rho, msg, cols, h):  # pragma: no cover  (compiled)
    w = cols.size
    m = msg.size
    n = m * w
    states = 1 << h
    words = (states + 63) // 64
    path = np.zeros((n, words), dtype=np.uint64)
    wght = np.full(states, _INF)
    new = np.empty(states)
    wght[0] = 0.0

    idx = 0
    for i in range(m):
        rows_left = m - i
        mask = (1 << min(h, rows_left)) - 1
        for j in range(w):
            col = cols[j] & mask
            c = rho[idx]
            c0 = c if x[idx] == 1 else 0.0  # cost of outputting 0
            c1 = c if x[idx] == 0 else 0.0  # cost of outputting 1
            for k in range(states):
                w0 = wght[k] + c0
                w1 = wght[k ^ col] + c1
                if w1 < w0:
                    new[k] = w1
                    path[idx, k >> 6] |= np.uint64(1) << np.uint64(k & 63)
                else:
                    new[k] = w0
            wght, new = new, wght
            idx += 1
        b = msg[i]
        half = states >> 1
        for k in range(half):
            new[k] = wght[2 * k + b]
        for k in range(half, states):
            new[k] = _INF
        wght, new = new, wght

    cost = wght[0]
    y = np.zeros(n, dtype=np.uint8)
    state = 0
    idx = n - 1
    for i in range(m - 1, -1, -1):
        state = 2 * state + msg[i]
        mask = (1 << min(h, m - i)) - 1
        for j in range(w - 1, -1, -1):
            bit = (path[idx, state >> 6] >> np.uint64(state & 63)) & np.uint64(1)
            y[idx] = np.uint8(bit)
            if bit:
                state ^= cols[j] & mask
            idx -= 1
    return y, cost


@njit(cache=False, nogil=True)
def _syndrome(y, m, cols, h):  # pragma: no cover  (compiled)
    w = cols.size
    out = np.zeros(m, dtype=np.uint8)
    state = 0
    idx = 0
    for i in range(m):
        mask = (1 << min(h, m - i)) - 1
        for j in range(w):
            if y[idx]:
                state ^= cols[j] & mask
            idx += 1
        out[i] = state & 1
        state >>= 1
    return out


def embed(x: np.ndarray, rho: np.ndarray, msg: np.ndarray, w: int, h: int = H_DEFAULT) -> tuple[np.ndarray, float]:
    """Stego bits for the first ``len(msg) * w`` cover bits, and the total cost of the flips."""
    n = len(msg) * w
    if n > len(x):
        raise ValueError("Not enough carriers.")
    y, cost = _viterbi(
        np.ascontiguousarray(x[:n], dtype=np.uint8),
        np.ascontiguousarray(rho[:n], dtype=np.float64),
        np.ascontiguousarray(msg, dtype=np.int64),
        submatrix(h, w),
        h,
    )
    if cost >= _INF:
        raise ValueError("No valid embedding found.")
    return y, float(cost)


def extract(y: np.ndarray, m: int, w: int, h: int = H_DEFAULT) -> np.ndarray:
    """Message bits ``H y`` from the first ``m * w`` stego bits."""
    return _syndrome(np.ascontiguousarray(y[: m * w], dtype=np.uint8), m, submatrix(h, w), h)
