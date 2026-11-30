"""The Super Admin sets, resets and (DEV_SHOW_PASSWORDS, development only) reads passwords; every step is logged."""

import pytest

from app.core.config import get_settings
from tests.erp_helpers import API, PASSWORD, headers

FARMERS = f"{API}/admin/farmers"


@pytest.fixture
def show(monkeypatch):
    monkeypatch.setattr(get_settings(), "dev_show_passwords", True)


def _user_id(client, root, email, user_type="platform"):
    users = client.get(f"{API}/users", headers=headers(root), params={"user_type": user_type}).json()
    return next(u["id"] for u in users if u["email"] == email)


def test_temporary_password_logs_them_out_and_must_be_changed(client, super_admin, invite):
    root = super_admin.login()
    account = invite(root, "staff@annadata.test")
    staff = account.login()
    uid = _user_id(client, root, "staff@annadata.test")
    made_up = client.post(f"{API}/users/{uid}/password", headers=headers(root), json={}).json()
    assert made_up["must_change"] is True and len(made_up["password"]) >= 12  # e.g. "Mango-4821-Field"
    assert client.get(f"{API}/me", headers=headers(staff)).status_code == 401  # logged out everywhere
    # A temporary password they then use (the test account logs in with PASSWORD and its authenticator)
    client.post(f"{API}/users/{uid}/password", headers=headers(root), json={"password": PASSWORD})
    session = account.login()
    assert session["user"]["must_change_password"] is True
    ok = client.post(
        f"{API}/auth/password/change",
        headers=headers(session),
        json={"current_password": PASSWORD, "new_password": "Another-Strong-Pass-26"},
    )
    assert ok.status_code == 204, ok.text
    assert client.get(f"{API}/me", headers=headers(session)).json()["must_change_password"] is False


def test_view_password_only_in_development_and_never_in_the_log(client, super_admin, invite, show):
    root = super_admin.login()
    invite(root, "staff@annadata.test")
    uid = _user_id(client, root, "staff@annadata.test")
    before = client.get(f"{API}/users/{uid}/password", headers=headers(root)).json()
    assert before["password"] == PASSWORD and before["readable"]  # the one they chose when accepting the invite
    client.post(
        f"{API}/users/{uid}/password", headers=headers(root), json={"password": "Farm@1234", "temporary": False}
    )
    seen = client.get(f"{API}/users/{uid}/password", headers=headers(root)).json()
    assert seen["password"] == "Farm@1234"
    log = client.get(f"{API}/audit", headers=headers(root), params={"limit": 500}).json()
    assert "Farm@1234" not in str(log)
    assert any(e["action"] == "erp.password.view" for e in log)


def test_switched_off_nothing_is_readable(client, super_admin, invite, monkeypatch):
    monkeypatch.setattr(get_settings(), "dev_show_passwords", False)
    root = super_admin.login()
    invite(root, "staff@annadata.test")
    uid = _user_id(client, root, "staff@annadata.test")
    client.post(f"{API}/users/{uid}/password", headers=headers(root), json={"password": "Farm@1234"})
    out = client.get(f"{API}/users/{uid}/password", headers=headers(root)).json()
    assert out == out | {"password": None, "readable": False}


def test_production_refuses_the_setting(monkeypatch):
    from app.core.config import get_settings as cached

    env = {
        "APP_ENV": "production",
        "JWT_SECRET": "x" * 48,
        "FIELD_ENCRYPTION_KEY": "k" * 44,
        "TURNSTILE_SECRET_KEY": "t",
        "ERP_MFA_REQUIRED": "true",
        "VENDOR_AUTO_APPROVE": "false",
        "AI_PROVIDER": "anthropic",
        "GUEST_LOGIN_ENABLED": "false",
        "DEMO_PASSWORD_LOGIN": "false",
        "DEV_SHOW_PASSWORDS": "true",
    }
    for k, v in env.items():
        monkeypatch.setenv(k, v)
    with pytest.raises(RuntimeError, match="DEV_SHOW_PASSWORDS"):
        cached.__wrapped__()


def test_admins_cannot_touch_passwords(client, super_admin, invite):
    root = super_admin.login()
    admin = invite(root, "admin@annadata.test").login()
    uid = _user_id(client, root, "root@annadata.test")
    assert client.post(f"{API}/users/{uid}/password", headers=headers(admin), json={}).status_code == 403
    assert client.get(f"{API}/users/{uid}/password", headers=headers(admin)).status_code == 403
    assert client.post(f"{API}/users/{uid}/send-reset", headers=headers(admin)).status_code == 403


def test_send_reset_link(client, super_admin, invite, mail):
    root = super_admin.login()
    invite(root, "staff@annadata.test").login()
    uid = _user_id(client, root, "staff@annadata.test")
    assert client.post(f"{API}/users/{uid}/send-reset", headers=headers(root)).status_code == 202
    token = mail.last_token("staff@annadata.test")
    assert (
        client.post(f"{API}/auth/password/reset", json={"token": token, "password": "Another-Strong-26"}).status_code
        == 204
    )


def test_farmer_password_set_and_seen(client, super_admin, login, show, monkeypatch):
    monkeypatch.setattr(get_settings(), "demo_password_login", True)
    _, body = login("9876500021")
    fid = body["farmer"]["id"]
    root = super_admin.login()
    res = client.post(f"{FARMERS}/{fid}/password", headers=headers(root), json={"password": "kisan123"})
    assert res.status_code == 200 and res.json()["password"] == "kisan123"
    assert client.get(f"{FARMERS}/{fid}/password", headers=headers(root)).json()["password"] == "kisan123"
    ok = client.post("/api/v1/auth/password/login", json={"phone": "9876500021", "password": "kisan123"})
    assert ok.status_code == 200
