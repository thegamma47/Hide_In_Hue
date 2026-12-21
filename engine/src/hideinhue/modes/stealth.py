"""Stealth mode: content-adaptive +-1 embedding with HILL costs and syndrome-trellis codes.

Every colour-channel value is a carrier. HILL (Li et al., 2014) gives each one
a cost: low in busy texture, where a +-1 change disappears among the noise,
and high in smooth areas such as sky. STC then chooses which carriers to
change so the message is encoded at the lowest total cost. The receiver reads
the least significant bit of every carrier in key order and multiplies by the
code's parity-check matrix; it never needs the costs.

Layout along the key order: the header takes a fixed HEADER_W carriers per
bit, so the receiver can always find it; the body uses the rest at
``w = carriers / body bits`` (at least MIN_W, so at most 1 / MIN_W bits per
channel value). Smaller payloads are harder to detect.
"""

from __future__ import annotations

import numpy as np

from . import stc
from .base import Mode

HEADER_W = 8
MIN_W = 4

_KB = np.array([[-1, 2, -1], [2, -4, 2], [-1, 2, -1]], dtype=np.float64)


def _conv3(x: np.ndarray, k: np.ndarray) -> np.ndarray:
    p = np.pad(x, 1, mode="symmetric")
    h, w = x.shape
    out = np.zeros_like(x)
    for i in range(3):
        for j in range(3):
            if k[i, j]:
                out += k[i, j] * p[i : i + h, j : j + w]
    return out


def _box(x: np.ndarray, size: int) -> np.ndarray:
    """Mean over a size x size window (symmetric padding), via summed-area table."""
    r = size // 2
    p = np.pad(x, r, mode="symmetric")
    s = np.pad(p.cumsum(0).cumsum(1), ((1, 0), (1, 0)))
    h, w = x.shape
    total = s[size : size + h, size : size + w] - s[:h, size : size + w] - s[size : size + h, :w] + s[:h, :w]
    return total / (size * size)


def hill_costs(channel: np.ndarray) -> np.ndarray:
    """HILL embedding cost for each value of one colour channel (higher = more detectable)."""
    x = channel.astype(np.float64)
    residual = np.abs(_conv3(x, _KB))
    rho = 1.0 / (_box(residual, 3) + 1e-10)
    return _box(rho, 15)


class Stealth(Mode):
    mode_id = 4
    name = "stealth"
    description = "Adaptive +-1 embedding in textured areas (HILL + STC). Hardest to detect. Lossless PNG only."
    default_nsym = 8
    coded = True

    def n_carriers(self, image):
        return image.size

    def read(self, image, idx):
        return image.reshape(-1)[idx] & 1

    def write(self, image, idx, bits, rng):  # carriers are not written one by one
        raise NotImplementedError("Stealth mode writes through embed_coded().")

    # -- coded interface used by core --

    def header_carriers(self, header_bits: int) -> int:
        return header_bits * HEADER_W

    def max_body_bits(self, n_carriers: int, header_bits: int) -> int:
        return max(0, (n_carriers - self.header_carriers(header_bits)) // MIN_W)

    def body_w(self, n_carriers: int, header_bits: int, body_bits: int) -> int:
        return (n_carriers - self.header_carriers(header_bits)) // body_bits

    def embed_coded(self, image, order, header_bits, body_bits, rng):
        n = len(order)
        hc = self.header_carriers(len(header_bits))
        w = self.body_w(n, len(header_bits), len(body_bits))
        if w < MIN_W:
            raise ValueError("Payload too large for stealth mode.")
        flat = image.reshape(-1)
        rho = np.stack([hill_costs(image[:, :, c]) for c in range(3)], axis=2).reshape(-1)
        x = (flat[order] & 1).astype(np.uint8)
        cost = rho[order]
        y = np.empty_like(x)
        y[:hc], _ = stc.embed(x[:hc], cost[:hc], header_bits, HEADER_W)
        y[hc : hc + len(body_bits) * w], _ = stc.embed(x[hc:], cost[hc:], body_bits, w)
        used = hc + len(body_bits) * w
        change = np.flatnonzero(y[:used] != x[:used])
        pos = order[change]
        values = flat[pos].astype(np.int16)
        step = rng.choice(np.array([-1, 1], dtype=np.int16), size=len(pos))
        step[values == 0] = 1
        step[values == 255] = -1
        flat[pos] = (values + step).astype(np.uint8)
        return used

    def extract_header(self, image, order, header_bits):
        hc = self.header_carriers(header_bits)
        y = (image.reshape(-1)[order[:hc]] & 1).astype(np.uint8)
        return stc.extract(y, header_bits, HEADER_W)

    def extract_body(self, image, order, header_bits, body_bits):
        n = len(order)
        hc = self.header_carriers(header_bits)
        w = self.body_w(n, header_bits, body_bits)
        if w < MIN_W:
            raise ValueError("Declared length exceeds image.")
        y = (image.reshape(-1)[order[hc : hc + body_bits * w]] & 1).astype(np.uint8)
        return stc.extract(y, body_bits, w)
