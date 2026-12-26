"""Pictures kept in the database, and database addresses as hosts hand them out."""

import pytest

from hideinhue_api.db import normalize_url

from .test_browser_flow import stego_png, upload


@pytest.fixture(autouse=True)
def in_database(monkeypatch, tmp_path):
    monkeypatch.setenv("HIH_STORAGE_BACKEND", "database")
    monkeypatch.setenv("HIH_STORAGE_DIR", str(tmp_path / "must-stay-empty"))


def _stored():
    from sqlalchemy import func, select

    from hideinhue_api.db import new_session
    from hideinhue_api.models import StoredImage

    with new_session() as db:
        return db.scalar(select(func.count()).select_from(StoredImage))


def test_pictures_live_in_the_database(app, alice, bob, tmp_path):
    from hideinhue_api import storage

    assert isinstance(storage.get_storage(), storage.DatabaseStorage)
    r = upload(alice, stego_png())
    assert r.status_code == 201, r.text
    msg = r.json()
    assert _stored() == 1
    got = bob.get(f"/api/messages/{msg['id']}/image")
    assert got.status_code == 200
    assert got.content[:8] == b"\x89PNG\r\n\x1a\n"
    empty = tmp_path / "must-stay-empty"
    assert not empty.exists() or not any(empty.iterdir())

    assert alice.delete(f"/api/messages/{msg['id']}").status_code in (200, 204)
    assert _stored() == 0


@pytest.mark.parametrize(
    ("given", "used"),
    [
        ("postgres://u:p@h/db", "postgresql+psycopg://u:p@h/db"),
        ("postgresql://u:p@h:5432/db", "postgresql+psycopg://u:p@h:5432/db"),
        ("postgresql+psycopg://u:p@h/db", "postgresql+psycopg://u:p@h/db"),
        ("sqlite:///./x.db", "sqlite:///./x.db"),
    ],
)
def test_database_addresses(given, used):
    assert normalize_url(given) == used
