"""Embedding methods under test, each producing a stego image at a given payload."""

from __future__ import annotations

import numpy as np

from hideinhue import KdfParams, Payload, capacity, embed

KDF = KdfParams(time_cost=1, memory_cost_kib=8 * 1024, parallelism=1)
ENVELOPE = 2 + 1  # kind, name length, one-letter file name


def lsb_replacement(cover: np.ndarray, bpp: float, rng: np.random.Generator) -> np.ndarray:
    """Baseline: classic LSB replacement at random positions (what most simple tools do)."""
    stego = cover.copy().reshape(-1)
    n = int(bpp * cover.shape[0] * cover.shape[1])
    pos = rng.choice(stego.size, size=n, replace=False)
    stego[pos] = (stego[pos] & 0xFE) | rng.integers(0, 2, n, dtype=np.uint8)
    return stego.reshape(cover.shape)


def engine(mode: str):
    """An engine mode, with a random payload of ``bpp`` plaintext bits per pixel."""

    def run(cover: np.ndarray, bpp: float, rng: np.random.Generator) -> np.ndarray | None:
        size = int(bpp * cover.shape[0] * cover.shape[1] / 8) - ENVELOPE
        if size < 1 or size > capacity(cover, mode).max_payload_bytes - 1:
            return None
        return embed(cover, Payload.from_file(rng.bytes(size), "x"), "steganalysis", mode, kdf=KDF)

    return run


METHODS = {
    "lsb-replacement": lsb_replacement,
    "lsbm": engine("lsbm"),
    "stealth": engine("stealth"),
    "qim": engine("qim"),
    "robust": engine("robust"),
}
