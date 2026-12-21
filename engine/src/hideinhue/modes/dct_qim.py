"""Robust mode: QIM on mid-frequency DCT coefficients of 8x8 luma blocks.

JPEG compresses each 8x8 block of luma by rounding its DCT coefficients to
multiples of a quantization table. A bit stored by moving a coefficient onto
one of two lattices STEP apart survives that rounding as long as the JPEG
quantization error stays under STEP / 4. Mid frequencies are a compromise:
low frequencies are kept by JPEG but changes there are visible; high
frequencies are hidden but JPEG throws them away.

Blocks are aligned to the image's top-left corner, as in JPEG, so the image
must not be cropped or resized after embedding. The body gets heavy
Reed-Solomon coding (64 parity bytes per 255-byte block). Setting ``repeat``
above 1 writes each bit to several carriers and majority-votes them, which
trades capacity for survival at JPEG quality 50.
"""

from __future__ import annotations

import numpy as np

from . import qim
from .base import Mode
from .luma_qim import WEIGHTS

B = 8
# Mid-frequency (row, column) positions inside each 8x8 block.
COEFS = ((0, 3), (1, 2), (2, 1), (3, 0), (1, 3), (2, 2), (3, 1))
K = len(COEFS)
_U = np.array([u for u, _ in COEFS])
_V = np.array([v for _, v in COEFS])


def _dct_matrix() -> np.ndarray:
    n = np.arange(B)
    c = np.cos(np.pi * (2 * n[None, :] + 1) * n[:, None] / (2 * B)) * np.sqrt(2 / B)
    c[0] /= np.sqrt(2)
    return c  # orthonormal DCT-II, the same transform JPEG uses


_C = _dct_matrix()


def _grid(image: np.ndarray) -> tuple[int, int]:
    return image.shape[0] // B, image.shape[1] // B


def _block_view(a: np.ndarray, bh: int, bw: int) -> np.ndarray:
    """(bh*bw, 8, 8, ...) copy of the full blocks of a (H, W, ...) array."""
    a = a[: bh * B, : bw * B]
    return a.reshape(bh, B, bw, B, *a.shape[2:]).swapaxes(1, 2).reshape(bh * bw, B, B, *a.shape[2:])


def _coefficients(image: np.ndarray, blocks: np.ndarray) -> np.ndarray:
    """DCT coefficients (len(blocks), 8, 8) of the luma of the given blocks."""
    bh, bw = _grid(image)
    rgb = _block_view(image, bh, bw)[blocks].astype(np.float64)
    y = rgb @ WEIGHTS
    return np.einsum("ij,bjk,lk->bil", _C, y, _C)


class DctQim(Mode):
    mode_id = 3
    name = "robust"
    description = "DCT-domain QIM with heavy error correction; survives JPEG recompression at quality 60 and up."
    default_nsym = 64
    repeat = 1
    exact = False
    step = 28.0
    passes = 4

    def n_carriers(self, image):
        bh, bw = _grid(image)
        return bh * bw * K

    def read(self, image, idx):
        idx = np.asarray(idx, dtype=np.int64)
        blocks, slot = np.divmod(idx, K)
        uniq, inv = np.unique(blocks, return_inverse=True)
        d = _coefficients(image, uniq)
        return qim.decide(d[inv, _U[slot], _V[slot]], self.step)

    def write(self, image, idx, bits, rng):
        idx = np.asarray(idx, dtype=np.int64)
        bits = np.asarray(bits, dtype=np.uint8)
        bh, bw = _grid(image)
        blocks, slot = np.divmod(idx, K)
        uniq, inv = np.unique(blocks, return_inverse=True)
        rows, cols = np.divmod(uniq, bw)

        # Every carrier is moved to the centre of its lattice cell, not just the
        # ones that read wrong: a value that reads right by chance can sit next to
        # the decision boundary, where any JPEG rounding flips it. Clipping and
        # rounding to 8 bits can undo part of a change, so later passes correct
        # only the carriers that are still off centre.
        tol = self.step / 16
        for _ in range(self.passes):
            d = _coefficients(image, uniq)
            cur = d[inv, _U[slot], _V[slot]]
            want = qim.target(cur, bits, self.step)
            todo = np.abs(want - cur) > tol
            if not todo.any():
                break
            delta = np.zeros_like(d)
            np.add.at(delta, (inv[todo], _U[slot[todo]], _V[slot[todo]]), want[todo] - cur[todo])
            dy = np.zeros((bh * bw, B, B))
            dy[uniq] = np.einsum("ji,bjk,kl->bil", _C, delta, _C)  # inverse DCT of the change
            dy = dy.reshape(bh, bw, B, B).swapaxes(1, 2).reshape(bh * B, bw * B)
            region = image[: bh * B, : bw * B]
            region[...] = np.clip(np.round(region + dy[:, :, None]), 0, 255).astype(np.uint8)
