"""Demo login with phone + password (DEMO_PASSWORD_LOGIN), used while SMS codes aren't live."""

import pytest

from app.core.config import get_settings
from app.models import Farmer

LOGIN = "/api/v1/auth/password/login"
REGISTER = "/api/v1/auth/password/register"


@pytest.fixture
def demo(monkeypatch):
    monkeypatch.setattr(get_settings(), "demo_password_login", True)


def test_switched_off_by_default(client):
    assert client.get("/api/v1/auth/methods").json() == {"password": False, "otp": True, "name": False}
    res = client.post(LOGIN, json={"phone": "9876543210", "password": "1234"})
    assert res.status_code == 403 and res.json()["error"]["code"] == "password_login_disabled"


def test_register_then_login(client, demo):
    assert client.get("/api/v1/auth/methods").json()["password"] is True
    res = client.post(REGISTER, json={"phone": "98765 43210", "password": "kisan1", "name": "Ravi"})
    assert res.status_code == 201, res.text
    assert res.json()["is_new_user"] is True and res.json()["farmer"]["name"] == "Ravi"
    assert client.post(REGISTER, json={"phone": "9876543210", "password": "other"}).json()["error"]["code"] == (
        "phone_registered"
    )
    ok = client.post(LOGIN, json={"phone": "+919876543210", "password": "kisan1"})
    assert ok.status_code == 200 and ok.json()["is_new_user"] is False
    me = client.get("/api/v1/farmers/me", headers={"Authorization": f"Bearer {ok.json()['access_token']}"})
    assert me.json()["name"] == "Ravi"
    assert client.post(LOGIN, json={"phone": "9876543210", "password": "1234"}).json()["error"]["code"] == (
        "wrong_password"
    )  # their own password, not the demo default
    assert client.post(LOGIN, json={"phone": "9000000001", "password": "1234"}).json()["error"]["code"] == (
        "no_account"
    )


def test_imported_farmer_uses_the_demo_default(client, demo, db_session):
    with db_session() as db:
        db.add(Farmer(phone="+919876500001", name="Kota Ramana", source="import"))
        db.commit()
    res = client.post(LOGIN, json={"phone": "9876500001", "password": "1234"})
    assert res.status_code == 200, res.text
    assert res.json()["farmer"]["needs_confirmation"] is True
    assert client.post(LOGIN, json={"phone": "9876500001", "password": "9999"}).status_code == 401


def test_blocked(client, demo, db_session):
    from app.core.security import utcnow

    with db_session() as db:
        db.add(Farmer(phone="+919876500002", name="X", source="import", blocked_at=utcnow()))
        db.commit()
    assert client.post(LOGIN, json={"phone": "9876500002", "password": "1234"}).status_code == 403


def test_demo_default_does_not_open_app_farmers(client, demo, db_session):
    """A farmer who joined with an SMS code (or as a guest) has no password; the shared default must not log in."""
    with db_session() as db:
        db.add(Farmer(phone="+919876500003", name="Joined in app"))  # source defaults to "app"
        db.commit()
    res = client.post(LOGIN, json={"phone": "9876500003", "password": "1234"})
    assert res.status_code == 401 and res.json()["error"]["code"] == "wrong_password"


# ---------- name + password accounts (testing: no phone number) ----------


def test_register_and_login_with_a_name(client, demo, db_session):
    assert client.get("/api/v1/auth/methods").json()["name"] is True
    res = client.post(REGISTER, json={"name": "  Ramesh   Kumar ", "password": "kisan1", "preferred_language": "en"})
    assert res.status_code == 201, res.text
    assert res.json()["farmer"]["name"] == "Ramesh Kumar"
    with db_session() as db:
        farmer = db.query(Farmer).one()
        assert farmer.username == "ramesh kumar" and farmer.phone.startswith("nm")
    # case and extra spaces don't matter
    ok = client.post(LOGIN, json={"login": "RAMESH kumar", "password": "kisan1"})
    assert ok.status_code == 200, ok.text
    assert client.post(LOGIN, json={"login": "ramesh kumar", "password": "1234"}).json()["error"]["code"] == (
        "wrong_password"
    )
    assert client.post(LOGIN, json={"login": "Suresh", "password": "1234"}).json()["error"]["code"] == "no_account_name"


def test_name_must_be_unique(client, demo):
    assert client.post(REGISTER, json={"name": "Ravi", "password": "1111"}).status_code == 201
    res = client.post(REGISTER, json={"name": "ravi", "password": "2222"})
    assert res.status_code == 409 and res.json()["error"]["code"] == "name_taken"


def test_name_or_phone_box_still_logs_in_phone_farmers(client, demo):
    client.post(REGISTER, json={"phone": "9876543210", "password": "kisan1"})
    assert client.post(LOGIN, json={"login": "98765 43210", "password": "kisan1"}).status_code == 200
    assert client.post(LOGIN, json={"login": "+91 98765 43210", "password": "kisan1"}).status_code == 200


def test_register_needs_a_phone_or_a_name(client, demo):
    assert client.post(REGISTER, json={"password": "1234"}).status_code == 422
    assert client.post(LOGIN, json={"password": "1234"}).status_code == 422


def test_name_accounts_switched_off_by_default(client):
    res = client.post(REGISTER, json={"name": "Ravi", "password": "1234"})
    assert res.status_code == 403 and res.json()["error"]["code"] == "password_login_disabled"
