import io

import numpy as np
import pytest
from fastapi.testclient import TestClient
from PIL import Image


def make_image(h=320, w=328, seed=0):
    rng = np.random.default_rng(seed)
    y, x = np.mgrid[0:h, 0:w]
    img = np.stack([128 + 100 * np.sin(x / 17.0), 255 * y / h, 128 + 60 * np.cos((x + y) / 9.0)], axis=2)
    img = img + rng.normal(0, 6, (h, w, 3))
    return np.clip(np.round(img), 0, 255).astype(np.uint8)


def png_bytes(img=None, fmt="PNG"):
    buf = io.BytesIO()
    Image.fromarray(make_image() if img is None else img).save(buf, fmt)
    return buf.getvalue()


@pytest.fixture
def app(tmp_path, monkeypatch):
    monkeypatch.setenv("HIH_SECRET_KEY", "test-secret-" + "x" * 40)
    monkeypatch.setenv("HIH_DATABASE_URL", f"sqlite:///{tmp_path}/test.db")
    monkeypatch.setenv("HIH_STORAGE_DIR", str(tmp_path / "images"))
    monkeypatch.setenv("HIH_ADMIN_EMAILS", '["admin@example.com"]')
    monkeypatch.setenv("HIH_FAST_KDF", "true")
    monkeypatch.setenv("HIH_SERVER_SIDE_HIDING", "true")  # older endpoints; see test_browser_flow.py

    from hideinhue_api import config, storage
    from hideinhue_api.security import limiter

    config.get_settings.cache_clear()
    storage.set_storage(None)
    limiter.reset()
    from hideinhue_api.main import create_app

    yield create_app()
    config.get_settings.cache_clear()
    storage.set_storage(None)


def _client(app, email, name):
    c = TestClient(app)
    r = c.post("/api/auth/register", json={"email": email, "display_name": name, "password": "a long password 1"})
    assert r.status_code == 201, r.text
    return c


@pytest.fixture
def alice(app):
    with TestClient(app):  # run startup
        pass
    return _client(app, "alice@example.com", "Alice")


@pytest.fixture
def bob(app, alice):
    return _client(app, "bob@example.com", "Bob")


@pytest.fixture
def admin(app, alice):
    return _client(app, "admin@example.com", "Admin")
