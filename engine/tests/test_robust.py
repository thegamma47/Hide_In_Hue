"""The robust mode must survive JPEG recompression."""

import io

import numpy as np
import pytest
from PIL import Image

from hideinhue import Payload, capacity, embed, embed_with_info, extract, read_carriers
from hideinhue.metrics import psnr

from .conftest import make_image


def jpeg(image: np.ndarray, quality: int) -> np.ndarray:
    buf = io.BytesIO()
    Image.fromarray(image).save(buf, "JPEG", quality=quality)
    return np.array(Image.open(io.BytesIO(buf.getvalue())).convert("RGB"))


@pytest.fixture(scope="module")
def big_cover():
    return make_image(384, 512, seed=7)


@pytest.mark.parametrize("quality", [95, 85, 75, 60])
def test_survives_jpeg(big_cover, kdf, quality):
    msg = "Meet at the north gate at 6. Bring the blue folder."
    stego = embed(big_cover, msg, "pw", mode="robust", kdf=kdf)
    assert extract(jpeg(stego, quality), "pw", kdf=kdf).text == msg


def test_survives_jpeg_at_full_capacity(big_cover, kdf):
    data = np.random.default_rng(2).bytes(capacity(big_cover, "robust").max_payload_bytes)
    stego = embed(big_cover, Payload.from_text(data.hex()[: len(data)]), "pw", mode="robust", kdf=kdf)
    assert extract(jpeg(stego, 75), "pw", kdf=kdf).text == data.hex()[: len(data)]


def test_survives_double_compression(big_cover, kdf):
    stego = embed(big_cover, "twice", "pw", mode="robust", kdf=kdf)
    assert extract(jpeg(jpeg(stego, 90), 80), "pw", kdf=kdf).text == "twice"


def test_raw_error_rate_is_measurable(big_cover, kdf):
    stego, info = embed_with_info(big_cover, "measure me", "pw", mode="robust", kdf=kdf)
    clean = read_carriers(stego, "pw", "robust", info.carriers_used, kdf=kdf)
    attacked = read_carriers(jpeg(stego, 75), "pw", "robust", info.carriers_used, kdf=kdf)
    assert info.carriers_used == info.stream_bytes * 8
    assert np.mean(clean != attacked) < 0.01


def test_odd_image_size(kdf):
    img = make_image(333, 405, seed=4)  # not a multiple of 8
    stego = embed(img, "odd", "pw", mode="robust", kdf=kdf)
    assert np.array_equal(stego[328:], img[328:]) and np.array_equal(stego[:, 400:], img[:, 400:])
    assert extract(jpeg(stego, 80), "pw", kdf=kdf).text == "odd"


def test_quality(big_cover, kdf):
    stego = embed(big_cover, "short", "pw", mode="robust", kdf=kdf)
    assert psnr(big_cover, stego) > 40


def test_wrong_passphrase_after_jpeg(big_cover, kdf):
    stego = embed(big_cover, "secret", "right", mode="robust", kdf=kdf)
    from hideinhue import ExtractError

    with pytest.raises(ExtractError):
        extract(jpeg(stego, 75), "wrong", kdf=kdf)


def test_repeat_votes_survive_quality_50(big_cover, kdf, monkeypatch):
    from hideinhue.modes import MODES

    monkeypatch.setattr(MODES["robust"], "repeat", 3)
    stego = embed(big_cover, "low quality", "pw", mode="robust", kdf=kdf)
    assert extract(jpeg(stego, 50), "pw", kdf=kdf).text == "low quality"
