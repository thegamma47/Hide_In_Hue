"""The web app's flow: the browser hides and opens; the server only stores pictures."""

import io

import numpy as np
import pytest
from PIL import Image, PngImagePlugin

from hideinhue import Payload, embed, extract
from hideinhue_api.deps import TEST_KDF

from .conftest import make_image, png_bytes

PASS = "only the browser knows"


@pytest.fixture
def browser_only(app):
    from hideinhue_api.config import get_settings

    get_settings().server_side_hiding = False


def stego_png(text="hidden in the browser", **png_info):
    # Stands in for the browser engine, which writes the same format (see web/tests).
    stego = embed(make_image(), Payload.from_text(text), PASS, "lsbm", kdf=TEST_KDF)
    buf = io.BytesIO()
    info = PngImagePlugin.PngInfo()
    for k, v in png_info.items():
        info.add_text(k, v)
    Image.fromarray(stego).save(buf, "PNG", pnginfo=info)
    return buf.getvalue()


def upload(client, png, to="bob@example.com", fmt="image/png"):
    return client.post(
        "/api/messages/upload",
        data={"recipient_email": to, "mode": "lsbm", "psnr_db": "57.3", "ssim": "0.9991", "has_passphrase": "true"},
        files={"image": ("hidden.png", png, fmt)},
    )


def test_upload_deliver_and_open(browser_only, alice, bob):
    r = upload(alice, stego_png())
    assert r.status_code == 201, r.text
    msg = r.json()
    assert msg["psnr_db"] == 57.3 and msg["ssim"] == 0.9991 and msg["opened_at"] is None

    data = bob.get(f"/api/messages/{msg['id']}/image").content
    img = np.array(Image.open(io.BytesIO(data)).convert("RGB"))
    assert extract(img, PASS, kdf=TEST_KDF).text == "hidden in the browser"

    assert alice.post(f"/api/messages/{msg['id']}/opened").status_code == 204
    assert alice.get(f"/api/messages/{msg['id']}").json()["opened_at"] is None  # the sender doesn't count
    assert bob.post(f"/api/messages/{msg['id']}/opened").status_code == 204
    assert bob.get(f"/api/messages/{msg['id']}").json()["opened_at"] is not None


def test_upload_strips_metadata(browser_only, alice, bob):
    msg = upload(alice, stego_png(Comment="SIDE-CHANNEL-MARKER")).json()
    data = bob.get(f"/api/messages/{msg['id']}/image").content
    assert b"SIDE-CHANNEL-MARKER" not in data


def test_upload_needs_png(browser_only, alice, bob):
    assert upload(alice, png_bytes(fmt="JPEG"), fmt="image/jpeg").status_code == 415
    assert upload(alice, b"not an image").status_code == 415


def test_upload_checks_recipient(browser_only, alice, bob):
    assert upload(alice, stego_png(), to="nobody@example.com").status_code == 404
    assert upload(alice, stego_png(), to="alice@example.com").status_code == 422


def test_strangers_cannot_mark_opened(browser_only, alice, bob, app):
    from .conftest import _client

    msg = upload(alice, stego_png()).json()
    eve = _client(app, "eve@example.com", "Eve")
    assert eve.post(f"/api/messages/{msg['id']}/opened").status_code == 404


def test_passphrase_endpoints_off_by_default(browser_only, alice, bob):
    files = {"cover": ("c.png", png_bytes(), "image/png")}
    r = alice.post("/api/messages", data={"recipient_email": "bob@example.com", "passphrase": PASS, "text": "x"}, files=files)
    assert r.status_code == 403
    msg = upload(alice, stego_png()).json()
    assert bob.post(f"/api/messages/{msg['id']}/extract", json={"passphrase": PASS}).status_code == 403
    r = bob.post("/api/tools/extract", data={"passphrase": PASS}, files={"image": ("i.png", stego_png(), "image/png")})
    assert r.status_code == 403


def test_security_headers(alice):
    h = alice.get("/api/health").headers
    assert "'wasm-unsafe-eval'" in h["content-security-policy"] and "frame-ancestors 'none'" in h["content-security-policy"]
    assert h["x-content-type-options"] == "nosniff"
