import numpy as np
import pytest

from hideinhue import KdfParams

# Cheap Argon2 settings so the suite runs fast. Never use these for real data.
FAST_KDF = KdfParams(time_cost=1, memory_cost_kib=8 * 1024, parallelism=1)


def make_image(h=128, w=160, seed=0):
    """A natural-ish test image: smooth gradients plus texture and noise."""
    rng = np.random.default_rng(seed)
    y, x = np.mgrid[0:h, 0:w]
    r = 128 + 100 * np.sin(x / 17.0)
    g = 255 * y / h
    b = 128 + 60 * np.cos((x + y) / 9.0)
    img = np.stack([r, g, b], axis=2) + rng.normal(0, 6, (h, w, 3))
    return np.clip(np.round(img), 0, 255).astype(np.uint8)


@pytest.fixture
def cover():
    return make_image()


@pytest.fixture
def kdf():
    return FAST_KDF
