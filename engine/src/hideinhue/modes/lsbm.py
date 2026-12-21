"""LSB matching (also called +-1 embedding) in the spatial domain.

Each carrier is one colour-channel value. When its least significant bit is
wrong, the value moves up or down by 1 at random. Unlike LSB replacement this
leaves no pairs-of-values artefact, so chi-square and RS analysis do not detect
it. It is lossless-only: any recompression destroys the data.
"""

from __future__ import annotations

import numpy as np

from .base import Mode


class LsbMatching(Mode):
    mode_id = 1
    name = "lsbm"
    description = "Spatial +-1 embedding, 1 bit per channel value. Lossless PNG only."
    default_nsym = 8

    def n_carriers(self, image: np.ndarray) -> int:
        return image.size

    def read(self, image, idx):
        return image.reshape(-1)[idx] & 1

    def write(self, image, idx, bits, rng):
        flat = image.reshape(-1)
        values = flat[idx].astype(np.int16)
        wrong = (values & 1) != bits
        step = rng.choice(np.array([-1, 1], dtype=np.int16), size=values.shape)
        step[values == 0] = 1
        step[values == 255] = -1
        values[wrong] += step[wrong]
        flat[idx] = values.astype(np.uint8)
