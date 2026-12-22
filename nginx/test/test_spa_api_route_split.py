"""SPA pages must not be swallowed by Django API prefixes."""

import re
from pathlib import Path

CONF = Path(__file__).resolve().parents[1] / "nginx.conf"


def test_api_shadowed_admin_pages_are_exact_spa_routes():
    text = CONF.read_text(encoding="utf-8")
    shadowed = ("approvals", "documents", "accounts", "withdrawal-accounts")
    for name in shadowed:
        for suffix in ("", "/"):
            path = f"/admin/{name}{suffix}"
            assert re.search(
                rf"location = {re.escape(path)}\s+{{", text
            ), f"missing exact-match SPA block for {path}"
        assert f"location ^~ /admin/{name}/ {{" in text
    # Exact-match blocks must appear before the ^~ API proxy blocks so they
    # are evaluated first; browser navigations are discriminated by Accept.
    assert text.index("location = /admin/approvals/") < text.index(
        "location ^~ /admin/approvals/"
    )
