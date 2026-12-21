"""Key-driven carrier selection.

A seeded shuffle of every carrier index. The shuffle is a full permutation, so
no carrier is ever used twice, and every prefix of it is the same for sender
and receiver: the header is read from the first carriers, the body from the
ones right after.

This fixes the original HideInHue bug, where the key-derived values were
ignored and data always went into the first pixels of each segment.

Note: NumPy's PCG64 is not a cryptographic generator. The secrecy of the
message rests on AES-GCM; the shuffle only spreads the changes so they do not
cluster. A ChaCha20-based shuffle can replace it later without changing the API.
"""

from __future__ import annotations

import hashlib

import numpy as np


def carrier_order(seed: bytes, n_carriers: int, mode_id: int) -> np.ndarray:
    """Return a permutation of ``range(n_carriers)`` determined by ``seed``."""
    digest = hashlib.sha256(b"hideinhue/order/v1" + bytes([mode_id]) + seed).digest()
    rng = np.random.Generator(np.random.PCG64(int.from_bytes(digest, "big")))
    dtype = np.uint32 if n_carriers < 2**32 else np.uint64
    order = np.arange(n_carriers, dtype=dtype)
    rng.shuffle(order)
    return order
