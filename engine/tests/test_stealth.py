import numpy as np
import pytest

from hideinhue import embed, extract
from hideinhue.modes import stc
from hideinhue.modes.stealth import hill_costs

from .conftest import make_image


def half_smooth_half_textured(h=192, w=256, seed=5):
    """Left half: a smooth gradient. Right half: busy texture."""
    rng = np.random.default_rng(seed)
    y, x = np.mgrid[0:h, 0:w]
    base = np.stack([80 + 0.3 * x, 90 + 0.2 * y, 120 + 0.1 * (x + y)], axis=2)
    texture = rng.normal(0, 25, (h, w, 3)) * (x >= w // 2)[:, :, None]
    return np.clip(np.round(base + texture), 0, 255).astype(np.uint8)


@pytest.mark.parametrize("n,w", [(2000, 2), (30000, 6), (100003, 4)])
def test_stc_roundtrip_and_saves_cost(n, w):
    rng = np.random.default_rng(n)
    m = n // w
    x = rng.integers(0, 2, n).astype(np.uint8)
    rho = rng.exponential(1.0, n)
    msg = rng.integers(0, 2, m).astype(np.uint8)
    y, cost = stc.embed(x, rho, msg, w)
    assert np.array_equal(stc.extract(y, m, w), msg)
    assert np.isclose(cost, rho[: m * w][y != x[: m * w]].sum())
    naive = rho[:m][x[:m] != msg].sum()  # write the bits directly into m carriers
    assert cost < naive / 2


def test_hill_costs_low_in_texture():
    img = half_smooth_half_textured()
    rho = hill_costs(img[:, :, 0])
    assert np.median(rho[:, 160:]) * 10 < np.median(rho[:, :96])


def test_changes_go_to_texture(kdf):
    img = half_smooth_half_textured()
    stego = embed(img, "x" * 300, "pw", mode="stealth", kdf=kdf)
    changed = np.any(stego != img, axis=2)
    left, right = changed[:, : img.shape[1] // 2].sum(), changed[:, img.shape[1] // 2 :].sum()
    assert right > 5 * left
    assert extract(stego, "pw", kdf=kdf).text == "x" * 300


def test_fewer_changes_than_lsbm(kdf):
    img = make_image(256, 256)
    msg = "y" * 1500
    changes = {}
    for mode in ("lsbm", "stealth"):
        stego = embed(img, msg, "pw", mode=mode, kdf=kdf)
        changes[mode] = int(np.sum(stego != img))
    assert changes["stealth"] < 0.75 * changes["lsbm"]
