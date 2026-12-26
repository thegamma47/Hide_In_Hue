"""Settings read from the environment, written the ways people actually write them."""

import pytest

from hideinhue_api.config import Settings


@pytest.mark.parametrize(
    "raw",
    [
        '["me@example.com", "you@example.com"]',
        "me@example.com, you@example.com",
        "me@example.com,you@example.com",
        "\u201cme@example.com\u201d, \u201cyou@example.com\u201d",
        "[\u201cme@example.com\u201d, \u201cyou@example.com\u201d]",
        "[me@example.com, you@example.com]",
        "  me@example.com , you@example.com  ",
    ],
)
def test_admin_emails_in_any_common_form(monkeypatch, raw):
    monkeypatch.setenv("HIH_ADMIN_EMAILS", raw)
    assert Settings().admin_emails == ["me@example.com", "you@example.com"]


@pytest.mark.parametrize(("raw", "want"), [("", []), ("[]", []), ("me@example.com", ["me@example.com"])])
def test_short_lists(monkeypatch, raw, want):
    monkeypatch.setenv("HIH_ADMIN_EMAILS", raw)
    assert Settings().admin_emails == want


def test_cors_origins_too(monkeypatch):
    monkeypatch.setenv("HIH_CORS_ORIGINS", "https://a.example, https://b.example")
    assert Settings().cors_origins == ["https://a.example", "https://b.example"]
