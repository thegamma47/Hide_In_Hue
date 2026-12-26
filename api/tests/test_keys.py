"""End-to-end keys: registration with keys, public key lookup, key boxes on messages, legacy upgrade."""

import base64
import os

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text

from .conftest import png_bytes


def b64(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()


def new_keys() -> dict:
    pub = ec.generate_private_key(ec.SECP256R1()).public_key()
    raw = pub.public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)
    return {"public_key": b64(raw), "key_box": b64(os.urandom(12 + 138 + 16))}


def register(app, email, name, keys=None):
    c = TestClient(app)
    body = {"email": email, "display_name": name, "password": "derived-key-" + "x" * 32}
    if keys is not None:
        body["keys"] = keys
    r = c.post("/api/auth/register", json=body)
    assert r.status_code == 201, r.text
    return c, r.json()


def send(client, to, **form):
    return client.post(
        "/api/messages/upload",
        files={"image": ("hidden.png", png_bytes(), "image/png")},
        data={"recipient_email": to, "mode": "lsbm", "psnr_db": "55.1", "ssim": "0.999", **form},
    )


def test_register_stores_keys_and_returns_them_to_the_owner_only(app):
    keys = new_keys()
    carol, me = register(app, "carol@example.com", "Carol", keys)
    assert me["public_key"] == keys["public_key"] and me["key_box"] == keys["key_box"]
    assert carol.get("/api/auth/me").json()["key_box"] == keys["key_box"]

    dave, _ = register(app, "dave@example.com", "Dave", new_keys())
    found = dave.get("/api/users/key", params={"email": "Carol@Example.com"}).json()
    assert found == {"display_name": "Carol", "email": "carol@example.com", "public_key": keys["public_key"]}


def test_malformed_keys_are_refused(app):
    c = TestClient(app)
    bad = {"public_key": b64(b"\x05" + os.urandom(64)), "key_box": new_keys()["key_box"]}
    r = c.post("/api/auth/register", json={"email": "e@example.com", "display_name": "E", "password": "x" * 20, "keys": bad})
    assert r.status_code == 422


def test_key_lookup_errors(app):
    erin, _ = register(app, "erin@example.com", "Erin", new_keys())
    register(app, "old@example.com", "Old")  # no keys: made before end-to-end keys
    assert erin.get("/api/users/key", params={"email": "nobody@example.com"}).status_code == 404
    assert erin.get("/api/users/key", params={"email": "erin@example.com"}).status_code == 422
    r = erin.get("/api/users/key", params={"email": "old@example.com"})
    assert r.status_code == 409 and "log in once more" in r.json()["detail"]
    assert TestClient(app).get("/api/users/key", params={"email": "erin@example.com"}).status_code == 401


def test_message_carries_both_boxes(app):
    frank, _ = register(app, "frank@example.com", "Frank", new_keys())
    gina, _ = register(app, "gina@example.com", "Gina", new_keys())
    rb, sb = b64(os.urandom(125)), b64(os.urandom(125))
    r = send(frank, "gina@example.com", recipient_box=rb, sender_box=sb)
    assert r.status_code == 201, r.text
    msg = gina.get(f"/api/messages/{r.json()['id']}").json()
    assert (msg["recipient_box"], msg["sender_box"], msg["has_passphrase"]) == (rb, sb, False)

    r = send(frank, "gina@example.com", recipient_box=rb, sender_box=sb, has_passphrase="true")
    assert r.json()["has_passphrase"] is True


def test_message_box_rules(app):
    hal, _ = register(app, "hal@example.com", "Hal", new_keys())
    register(app, "ivy@example.com", "Ivy", new_keys())
    rb = b64(os.urandom(125))
    assert send(hal, "ivy@example.com", recipient_box=rb).status_code == 422  # one box only
    assert send(hal, "ivy@example.com").status_code == 422  # no lock at all
    assert send(hal, "ivy@example.com", recipient_box=b64(os.urandom(60)), sender_box=rb).status_code == 422
    # A passphrase-only message is still allowed (the old way).
    r = send(hal, "ivy@example.com", has_passphrase="true")
    assert r.status_code == 201 and r.json()["recipient_box"] is None


def test_legacy_account_upgrade(app):
    old, _ = register(app, "jo@example.com", "Jo")
    anon = TestClient(app)
    assert anon.post("/api/auth/prelogin", json={"email": "jo@example.com"}).json() == {"legacy": True}
    assert anon.post("/api/auth/prelogin", json={"email": "who@example.com"}).json() == {"legacy": False}

    keys = new_keys()
    derived = "new-derived-key-" + "y" * 30
    r = old.post("/api/auth/upgrade", json={"current_password": "wrong password", "new_password": derived, "keys": keys})
    assert r.status_code == 401
    r = old.post(
        "/api/auth/upgrade",
        json={"current_password": "derived-key-" + "x" * 32, "new_password": derived, "keys": keys},
    )
    assert r.status_code == 200 and r.json()["public_key"] == keys["public_key"]
    assert anon.post("/api/auth/prelogin", json={"email": "jo@example.com"}).json() == {"legacy": False}

    # The new derived key logs in; the old password no longer does. Keys can't be replaced.
    assert anon.post("/api/auth/login", json={"email": "jo@example.com", "password": derived}).status_code == 200
    again = old.post("/api/auth/upgrade", json={"current_password": derived, "new_password": derived, "keys": new_keys()})
    assert again.status_code == 409


def test_old_database_gains_new_columns(tmp_path, monkeypatch):
    """A database made by an earlier version is brought up to date on start."""
    url = f"sqlite:///{tmp_path}/old.db"
    eng = create_engine(url)
    with eng.begin() as c:
        c.execute(text(
            "CREATE TABLE users (id VARCHAR(36) PRIMARY KEY, email VARCHAR(254), display_name VARCHAR(60), "
            "password_hash VARCHAR(255), role VARCHAR(10), is_active BOOLEAN, created_at DATETIME)"
        ))
        c.execute(text("INSERT INTO users VALUES ('u1','a@b.c','A','h','user',1,'2026-01-01')"))
    from hideinhue_api.db import init_db

    init_db(url)
    with eng.begin() as c:
        cols = {r[1] for r in c.execute(text("PRAGMA table_info(users)"))}
        assert {"public_key", "key_box"} <= cols
        assert c.execute(text("SELECT public_key FROM users")).scalar() is None


def test_unread_counts_unopened_received_messages(app):
    kim, _ = register(app, "kim@example.com", "Kim", new_keys())
    lee, _ = register(app, "lee@example.com", "Lee", new_keys())
    assert lee.get("/api/messages/unread").json() == {"count": 0, "latest": []}

    boxes = {"recipient_box": b64(os.urandom(125)), "sender_box": b64(os.urandom(125))}
    first = send(kim, "lee@example.com", **boxes).json()
    second = send(kim, "lee@example.com", **boxes).json()
    got = lee.get("/api/messages/unread").json()
    assert got["count"] == 2
    assert [m["id"] for m in got["latest"]] == [second["id"], first["id"]]
    assert got["latest"][0]["sender_name"] == "Kim"
    assert kim.get("/api/messages/unread").json()["count"] == 0  # sent messages don't count

    lee.post(f"/api/messages/{first['id']}/opened")
    assert lee.get("/api/messages/unread").json()["count"] == 1
    assert TestClient(app).get("/api/messages/unread").status_code == 401
