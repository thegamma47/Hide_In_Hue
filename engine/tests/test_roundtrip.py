import numpy as np
import pytest

from hideinhue import (
    MODES,
    CapacityError,
    ExtractError,
    Payload,
    capacity,
    embed,
    extract,
)
from hideinhue.metrics import changed_fraction, psnr

from .conftest import make_image

MODE_NAMES = list(MODES)
EXACT_MODES = [name for name, m in MODES.items() if m.exact]


@pytest.fixture
def cover(request):
    """Default test image; the robust mode needs a larger one."""
    mode = request.node.callspec.params.get("mode") if hasattr(request.node, "callspec") else None
    return make_image(320, 328) if mode == "robust" else make_image()


@pytest.mark.parametrize("mode", MODE_NAMES)
def test_text_roundtrip(cover, kdf, mode):
    msg = "we ate an ice cream."
    stego = embed(cover, msg, "correct horse", mode=mode, kdf=kdf)
    assert extract(stego, "correct horse", kdf=kdf).text == msg


@pytest.mark.parametrize("mode", MODE_NAMES)
def test_unicode_roundtrip(cover, kdf, mode):
    msg = "नमस्ते 👋 — héllo"
    stego = embed(cover, msg, "pw", mode=mode, kdf=kdf)
    assert extract(stego, "pw", kdf=kdf).text == msg


@pytest.mark.parametrize("mode", MODE_NAMES)
def test_file_roundtrip(cover, kdf, mode):
    data = np.random.default_rng(1).bytes(min(200, capacity(cover, mode).max_payload_bytes - 20))
    stego = embed(cover, Payload.from_file(data, "secret.bin"), "pw", mode=mode, kdf=kdf)
    out = extract(stego, "pw", kdf=kdf)
    assert out.data == data and out.filename == "secret.bin"


@pytest.mark.parametrize("mode", MODE_NAMES)
def test_mode_detected_automatically(cover, kdf, mode):
    stego = embed(cover, "auto", "pw", mode=mode, kdf=kdf)
    assert extract(stego, "pw", kdf=kdf).text == "auto"


@pytest.mark.parametrize("mode", MODE_NAMES)
def test_wrong_passphrase_fails_cleanly(cover, kdf, mode):
    stego = embed(cover, "top secret", "right", mode=mode, kdf=kdf)
    with pytest.raises(ExtractError):
        extract(stego, "wrong", kdf=kdf)


def test_clean_image_has_nothing(cover, kdf):
    with pytest.raises(ExtractError):
        extract(cover, "pw", kdf=kdf)


@pytest.mark.parametrize("mode", MODE_NAMES)
def test_cover_not_modified(cover, kdf, mode):
    before = cover.copy()
    embed(cover, "x", "pw", mode=mode, kdf=kdf)
    assert np.array_equal(cover, before)


@pytest.mark.parametrize("mode", MODE_NAMES)
def test_fill_to_capacity(kdf, mode):
    img = make_image(200, 216) if mode == "robust" else make_image(48, 64)
    cap = capacity(img, mode).max_payload_bytes
    data = b"a" * cap
    stego = embed(img, Payload.from_text(data.decode()), "pw", mode=mode, kdf=kdf)
    assert extract(stego, "pw", kdf=kdf).data == data
    with pytest.raises(CapacityError):
        embed(img, Payload.from_text("a" * (cap + 1)), "pw", mode=mode, kdf=kdf)


@pytest.mark.parametrize("mode", EXACT_MODES)
def test_key_decides_positions(cover, kdf, mode):
    """Regression test for the original bug: the key must change which pixels are used."""
    a = embed(cover, "same message", "key one", mode=mode, kdf=kdf)
    b = embed(cover, "same message", "key two", mode=mode, kdf=kdf)
    changed_a = np.any(a != cover, axis=2)
    changed_b = np.any(b != cover, axis=2)
    overlap = np.sum(changed_a & changed_b) / max(1, min(changed_a.sum(), changed_b.sum()))
    assert overlap < 0.2


@pytest.mark.parametrize("mode", MODE_NAMES)
def test_changes_are_spread_out(cover, kdf, mode):
    stego = embed(cover, "spread me", "pw", mode=mode, kdf=kdf)
    rows = np.flatnonzero(np.any(stego != cover, axis=(1, 2)))
    assert rows.max() - rows.min() > cover.shape[0] * 0.7


def test_quality_small_payload(cover, kdf):
    for mode in EXACT_MODES:
        stego = embed(cover, "a short note", "pw", mode=mode, kdf=kdf)
        assert psnr(cover, stego) > 45
        assert changed_fraction(cover, stego) < 0.1


@pytest.mark.parametrize("mode", MODE_NAMES)
def test_extreme_pixels(kdf, mode):
    """Black, white and fully saturated colours must still carry bits."""
    rng = np.random.default_rng(3)
    palette = np.array(
        [[0, 0, 0], [255, 255, 255], [255, 0, 0], [0, 255, 0], [0, 0, 255], [255, 255, 0], [0, 255, 255]],
        dtype=np.uint8,
    )
    size = (320, 320) if mode == "robust" else (64, 64)
    img = palette[rng.integers(0, len(palette), size=size)]
    msg = "edge cases " * 5
    stego = embed(img, msg, "pw", mode=mode, kdf=kdf)
    assert extract(stego, "pw", kdf=kdf).text == msg


def test_png_file_roundtrip(tmp_path, cover, kdf):
    from hideinhue import image_io

    stego = embed(cover, "via disk", "pw", kdf=kdf)
    path = tmp_path / "out.png"
    image_io.save(path, stego)
    assert extract(image_io.load(path), "pw", kdf=kdf).text == "via disk"


def test_refuses_jpeg_output(tmp_path, cover):
    from hideinhue import image_io

    with pytest.raises(ValueError):
        image_io.save(tmp_path / "out.jpg", cover)
