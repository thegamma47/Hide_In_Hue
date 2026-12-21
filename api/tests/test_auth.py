from fastapi.testclient import TestClient


def test_register_login_logout(app, alice):
    me = alice.get("/api/auth/me").json()
    assert me["email"] == "alice@example.com" and me["role"] == "user"
    assert "password" not in str(me) and "hash" not in str(me)

    alice.post("/api/auth/logout")
    assert alice.get("/api/auth/me").status_code == 401

    r = alice.post("/api/auth/login", json={"email": "ALICE@example.com", "password": "a long password 1"})
    assert r.status_code == 200
    assert alice.get("/api/auth/me").status_code == 200


def test_session_cookie_flags(app):
    c = TestClient(app)
    r = c.post("/api/auth/register", json={"email": "c@example.com", "display_name": "C", "password": "a long password 1"})
    cookie = r.headers["set-cookie"].lower()
    assert "httponly" in cookie and "samesite=strict" in cookie


def test_wrong_password_and_unknown_email_look_the_same(app, alice):
    c = TestClient(app)
    a = c.post("/api/auth/login", json={"email": "alice@example.com", "password": "wrong password"})
    b = c.post("/api/auth/login", json={"email": "nobody@example.com", "password": "wrong password"})
    assert a.status_code == b.status_code == 401 and a.json() == b.json()


def test_duplicate_and_weak_registration(app, alice):
    c = TestClient(app)
    dup = c.post("/api/auth/register", json={"email": "alice@example.com", "display_name": "A", "password": "a long password 1"})
    assert dup.status_code == 409
    weak = c.post("/api/auth/register", json={"email": "z@example.com", "display_name": "Z", "password": "short"})
    assert weak.status_code == 422


def test_login_rate_limited(app, alice):
    c = TestClient(app)
    codes = [c.post("/api/auth/login", json={"email": "alice@example.com", "password": "nope nope"}).status_code for _ in range(12)]
    assert codes[-1] == 429


def test_tampered_token_rejected(app, alice):
    alice.cookies.set("hih_session", alice.cookies.get("hih_session") + "x")
    assert alice.get("/api/auth/me").status_code == 401


def test_admin_from_env_and_admin_routes(app, alice, admin):
    assert admin.get("/api/auth/me").json()["role"] == "admin"
    assert alice.get("/api/admin/users").status_code == 403
    users = admin.get("/api/admin/users").json()
    alice_id = next(u["id"] for u in users if u["email"] == "alice@example.com")
    assert admin.patch(f"/api/admin/users/{alice_id}", json={"is_active": False}).json()["is_active"] is False
    assert alice.get("/api/auth/me").status_code == 401  # disabled users are logged out


def test_signup_can_be_closed(app, monkeypatch):
    from hideinhue_api import config

    monkeypatch.setenv("HIH_ALLOW_SIGNUP", "false")
    config.get_settings.cache_clear()
    c = TestClient(app)
    r = c.post("/api/auth/register", json={"email": "q@example.com", "display_name": "Q", "password": "a long password 1"})
    assert r.status_code == 403
