"""Public Play Store account-deletion page — no auth required to view."""

import pytest
from django.test import Client


@pytest.mark.django_db
def test_account_deletion_page_is_public_and_identifies_yala_apps():
    client = Client()
    response = client.get("/yala-account-deletion/")

    assert response.status_code == 200
    html = response.content.decode()
    lowered = html.lower()
    # Branding is written "YALA …"; compare case-insensitively.
    assert "yala technologies" in lowered
    assert "yala rider" in lowered
    assert "yala driver" in lowered
    assert "yala delivery" in lowered
    assert "support@yalataxi.live" in html
    assert "https://www.yalataxi.live/privacy" in html
    # Deletion is completed after ownership verification, not by an anonymous
    # instant-delete API call.
    assert "after verification, our team" in lowered


@pytest.mark.django_db
def test_account_deletion_page_does_not_require_login():
    client = Client()
    response = client.get("/yala-account-deletion/")
    assert response.status_code == 200
    assert "login" not in (response.get("Location") or "").lower()


@pytest.mark.django_db
def test_delete_account_path_used_by_play_console_is_served():
    """Play Console points at https://www.yalataxi.live/delete-account."""
    client = Client()
    response = client.get("/delete-account/")

    assert response.status_code == 200
    assert "Delete your YALA account" in response.content.decode()


@pytest.mark.django_db
def test_delete_account_without_trailing_slash_redirects_to_canonical_path():
    client = Client()
    response = client.get("/delete-account")

    assert response.status_code in (301, 302)
    assert response["Location"].endswith("/delete-account/")


@pytest.mark.django_db
@pytest.mark.parametrize(
    "path",
    ["/delete-account/", "/account-deletion/", "/yala-account-deletion/"],
)
def test_every_public_account_deletion_alias_returns_200(path):
    client = Client()
    assert client.get(path).status_code == 200


@pytest.mark.django_db
def test_account_deletion_page_answers_head_requests():
    """Link checkers and Play Console crawlers may send HEAD, not just GET."""
    client = Client()
    assert client.head("/delete-account/").status_code == 200


@pytest.mark.django_db
def test_account_deletion_page_sets_csrf_cookie_and_form_token():
    """The request/verify POSTs need a usable CSRF token in a browser session."""
    client = Client()
    response = client.get("/delete-account/")

    assert response.status_code == 200
    assert "csrftoken" in response.cookies
    assert 'name="csrfmiddlewaretoken"' in response.content.decode()


@pytest.mark.django_db
def test_account_deletion_page_documents_verification_and_retention():
    client = Client()
    html = client.get("/delete-account/").content.decode()

    # Ownership verification before deletion.
    assert "Verification code" in html
    assert "6-digit" in html
    # What is deleted vs. legally retained, with periods.
    assert "What gets deleted" in html
    assert "Retained for legal reasons" in html
    assert "3 years" in html
    # No hidden self-serve API that would let a third party delete an account.
    assert "anonymized" in html.lower()

