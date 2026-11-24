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
    assert client.get("/api/v1/auth/methods").json() == {"password": False, "otp": True}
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
        db.add(Farmer(phone="+919876500002", name="X", blocked_at=utcnow()))
        db.commit()
    assert client.post(LOGIN, json={"phone": "9876500002", "password": "1234"}).status_code == 403
