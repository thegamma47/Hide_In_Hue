import base64
import io

import numpy as np
import pytest
from PIL import Image

from .conftest import make_image, png_bytes

PASS = "blue folder at six"


def send(client, *, mode="lsbm", text="meet at the north gate", file=None, to="bob@example.com", cover=None):
    files = {"cover": ("cover.png", cover or png_bytes(), "image/png")}
    if file:
        files["file"] = file
    data = {"recipient_email": to, "passphrase": PASS, "mode": mode}
    if text is not None and not file:
        data["text"] = text
    return client.post("/api/messages", data=data, files=files)


@pytest.mark.parametrize("mode", ["lsbm", "stealth", "qim", "robust"])
def test_send_and_extract_text(alice, bob, mode):
    r = send(alice, mode=mode)
    assert r.status_code == 201, r.text
    msg = r.json()
    assert msg["mode"] == mode and msg["psnr_db"] > 35

    inbox = bob.get("/api/messages/inbox").json()
    assert [m["id"] for m in inbox] == [msg["id"]] and inbox[0]["opened_at"] is None
    out = bob.post(f"/api/messages/{msg['id']}/extract", json={"passphrase": PASS}).json()
    assert out == {"kind": "text", "text": "meet at the north gate", "filename": None, "data_base64": None, "size_bytes": 22}
    assert bob.get(f"/api/messages/{msg['id']}").json()["opened_at"] is not None


def test_send_file(alice, bob):
    data = b"%PDF-1.4 secret report"
    msg = send(alice, file=("report.pdf", data, "application/pdf")).json()
    out = bob.post(f"/api/messages/{msg['id']}/extract", json={"passphrase": PASS}).json()
    assert out["kind"] == "file" and out["filename"] == "report.pdf"
    assert base64.b64decode(out["data_base64"]) == data


def test_wrong_passphrase(alice, bob):
    msg = send(alice).json()
    r = bob.post(f"/api/messages/{msg['id']}/extract", json={"passphrase": "not it"})
    assert r.status_code == 400 and "text" not in r.json()


def test_server_stores_no_plaintext(alice, bob, app):
    from hideinhue_api.config import get_settings
    from pathlib import Path

    send(alice, text="UNIQUE-PLAINTEXT-MARKER")
    db_bytes = Path(get_settings().database_url.removeprefix("sqlite:///")).read_bytes()
    assert b"UNIQUE-PLAINTEXT-MARKER" not in db_bytes and PASS.encode() not in db_bytes
    for f in Path(get_settings().storage_dir).iterdir():
        assert b"UNIQUE-PLAINTEXT-MARKER" not in f.read_bytes()


def test_only_sender_and_recipient_can_see_a_message(app, alice, bob):
    from .conftest import _client

    eve = _client(app, "eve@example.com", "Eve")
    msg = send(alice).json()
    for path in ("", "/image"):
        assert eve.get(f"/api/messages/{msg['id']}{path}").status_code == 404
        assert alice.get(f"/api/messages/{msg['id']}{path}").status_code == 200
    assert eve.post(f"/api/messages/{msg['id']}/extract", json={"passphrase": PASS}).status_code == 404
    assert eve.delete(f"/api/messages/{msg['id']}").status_code == 404


def test_sent_list_and_delete(alice, bob):
    msg = send(alice).json()
    assert [m["id"] for m in alice.get("/api/messages/sent").json()] == [msg["id"]]
    assert bob.delete(f"/api/messages/{msg['id']}").status_code == 204
    assert alice.get("/api/messages/sent").json() == []


def test_download_then_extract_elsewhere(alice, bob):
    msg = send(alice, mode="robust").json()
    png = bob.get(f"/api/messages/{msg['id']}/image").content
    # Recompress as JPEG, as a chat app would, then extract via the upload tool.
    buf = io.BytesIO()
    Image.open(io.BytesIO(png)).save(buf, "JPEG", quality=75)
    r = bob.post("/api/tools/extract", data={"passphrase": PASS}, files={"image": ("x.jpg", buf.getvalue(), "image/jpeg")})
    assert r.status_code == 200 and r.json()["text"] == "meet at the north gate"


def test_validation(alice, bob):
    assert send(alice, to="alice@example.com").status_code == 422  # self
    assert send(alice, to="ghost@example.com").status_code == 404
    assert send(alice, text=None).status_code == 422  # nothing to send
    big = "x" * 50_000
    assert send(alice, text=big, mode="robust").status_code == 413  # over capacity
    r = send(alice, cover=b"not an image at all")
    assert r.status_code == 415


def test_capacity_tool(alice):
    r = alice.post("/api/tools/capacity", files={"image": ("c.png", png_bytes(), "image/png")}).json()
    modes = {m["mode"]: m for m in r["modes"]}
    assert r["width"] == 328 and modes["lsbm"]["max_payload_bytes"] > modes["qim"]["max_payload_bytes"]
    assert modes["robust"]["survives_jpeg"] and not modes["lsbm"]["survives_jpeg"]


def test_requires_login(app):
    from fastapi.testclient import TestClient

    c = TestClient(app)
    assert c.get("/api/messages/inbox").status_code == 401
    assert c.post("/api/tools/capacity", files={"image": ("c.png", png_bytes(), "image/png")}).status_code == 401
