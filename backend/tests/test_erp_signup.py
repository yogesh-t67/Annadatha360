"""Vendor sign-up with a password (ready at once) and 'Continue with Google'."""

import pytest

from app.core.errors import AppError
from app.main import app
from app.services.google_auth import GoogleUser, get_google
from tests.erp_helpers import API, PASSWORD

SIGNUP = {
    "email": "Shop@Vendor.test",
    "full_name": "Ravi Kumar",
    "phone": "9876543210",
    "kind": "business",
    "trade_name": "Sri Lakshmi Agro",
    "password": PASSWORD,
}


class FakeGoogle:
    """Accepts "good:<sub>:<email>" as a credential, like a checked Google ID token."""

    def verify(self, credential: str) -> GoogleUser:
        kind, sub, email = (credential.split(":") + ["", "", ""])[:3]
        if kind != "good":
            raise AppError(401, "google_invalid", "Google sign-in didn't work. Please try again.")
        return GoogleUser(sub=sub, email=email, name="Ravi Kumar")


@pytest.fixture
def google(client):
    app.dependency_overrides[get_google] = lambda: FakeGoogle()


def me(client, session):
    return client.get(f"{API}/me", headers={"Authorization": f"Bearer {session['access_token']}"}).json()


def test_signup_with_password_logs_in_at_once(client, mail, monkeypatch):
    from app.core.config import get_settings

    monkeypatch.setattr(get_settings(), "erp_mfa_required", False)  # this test is about the password alone
    res = client.post(f"{API}/vendors/register", json=SIGNUP)
    assert res.status_code == 201, res.text
    out = res.json()
    assert out["stage"] == "done" and out["session"]["access_token"]
    assert me(client, out["session"])["email"] == "shop@vendor.test"
    vendor = client.get(f"{API}/vendor", headers={"Authorization": f"Bearer {out['session']['access_token']}"}).json()
    assert vendor["status"] == "draft" and vendor["trade_name"] == "Sri Lakshmi Agro"
    assert [s for _, s, _ in mail.sent] == ["Verify your email for Annadata 360"]  # but they are already in
    # The same password logs in later
    login = client.post(f"{API}/auth/login", json={"email": "shop@vendor.test", "password": PASSWORD})
    assert login.json()["stage"] == "done"


def test_signup_with_password_rules(client):
    weak = client.post(f"{API}/vendors/register", json=SIGNUP | {"password": "password1"})
    assert weak.status_code == 422 and weak.json()["error"]["code"] == "weak_password"
    assert client.post(f"{API}/vendors/register", json=SIGNUP).status_code == 201
    taken = client.post(f"{API}/vendors/register", json=SIGNUP | {"trade_name": "Other"})
    assert taken.status_code == 409 and taken.json()["error"]["code"] == "email_taken"


def test_signup_with_password_and_required_authenticator(client, monkeypatch):
    from app.core.config import get_settings

    monkeypatch.setattr(get_settings(), "erp_mfa_required", True)
    out = client.post(f"{API}/vendors/register", json=SIGNUP).json()
    assert out["stage"] == "mfa_setup" and out["mfa_token"] and out["session"] is None


def test_google_new_vendor_then_login(client, google):
    first = client.post(f"{API}/auth/google", json={"credential": "good:g-1:new@vendor.test"})
    assert first.status_code == 200, first.text
    assert first.json()["stage"] == "register"
    assert first.json()["email"] == "new@vendor.test"

    details = {
        "credential": "good:g-1:new@vendor.test",
        "kind": "individual",
        "trade_name": "Ravi Tractors",
        "phone": "9876543210",
    }
    res = client.post(f"{API}/auth/google", json=details).json()
    assert res["stage"] == "done"
    token = res["session"]["access_token"]
    vendor = client.get(f"{API}/vendor", headers={"Authorization": f"Bearer {token}"}).json()
    assert vendor["kind"] == "individual" and vendor["status"] == "draft"

    again = client.post(f"{API}/auth/google", json={"credential": "good:g-1:new@vendor.test"}).json()
    assert again["stage"] == "done"
    other = client.post(f"{API}/auth/google", json={"credential": "good:g-2:new@vendor.test"})
    assert other.json()["error"]["code"] == "google_mismatch"
    bad = client.post(f"{API}/auth/google", json={"credential": "forged-token-xxxxxxxxxxxx"})
    assert bad.status_code == 401


def test_google_links_a_password_account_and_refuses_staff(client, google, super_admin):
    assert client.post(f"{API}/vendors/register", json=SIGNUP).status_code == 201
    res = client.post(f"{API}/auth/google", json={"credential": "good:g-9:shop@vendor.test"}).json()
    assert res["stage"] == "done"
    staff = client.post(f"{API}/auth/google", json={"credential": "good:g-7:root@annadata.test"})
    assert staff.status_code == 403 and staff.json()["error"]["code"] == "staff_use_password"


def test_google_off_without_client_id(client):
    res = client.post(f"{API}/auth/google", json={"credential": "good:g-1:new@vendor.test"})
    assert res.status_code == 404 and res.json()["error"]["code"] == "google_not_enabled"


def _auth(session):
    return {"Authorization": f"Bearer {session['access_token']}"}


def test_verify_email_before_submitting(client, mail, monkeypatch):
    from app.core.config import get_settings

    monkeypatch.setattr(get_settings(), "erp_mfa_required", False)
    session = client.post(f"{API}/vendors/register", json=SIGNUP).json()["session"]
    assert me(client, session)["email_verified"] is False
    blocked = client.post(f"{API}/vendor/submit", headers=_auth(session))
    assert blocked.status_code == 409 and blocked.json()["error"]["code"] == "email_not_verified"

    old = mail.last_token("shop@vendor.test")
    res = client.post(f"{API}/auth/verify-email/resend", headers=_auth(session))
    assert res.status_code == 202
    new = mail.last_token("shop@vendor.test")
    assert client.post(f"{API}/auth/verify-email", json={"token": old}).status_code == 400  # replaced
    ok = client.post(f"{API}/auth/verify-email", json={"token": new})
    assert ok.status_code == 200 and ok.json() == {"email": "shop@vendor.test"}
    assert me(client, session)["email_verified"] is True
    assert client.post(f"{API}/auth/verify-email", json={"token": new}).status_code == 400  # works once
    again = client.post(f"{API}/auth/verify-email/resend", headers=_auth(session))
    assert again.json()["error"]["code"] == "already_verified"
    # Past the email check: Submit now only asks for the missing application details
    assert (
        client.post(f"{API}/vendor/submit", headers=_auth(session)).json()["error"]["code"] == "application_incomplete"
    )


def test_google_and_invited_accounts_are_verified(client, google, register):
    res = client.post(
        f"{API}/auth/google",
        json={
            "credential": "good:g-5:g@vendor.test",
            "kind": "business",
            "trade_name": "G Agro",
            "phone": "9876543210",
        },
    ).json()
    assert me(client, res["session"])["email_verified"] is True
    _, session = register("link@vendor.test")  # signed up the older way: set the password from the emailed link
    assert me(client, session)["email_verified"] is True
