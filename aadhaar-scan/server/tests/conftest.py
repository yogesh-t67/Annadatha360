import base64
import os
import tempfile

# Settings are read once, so the test environment is set before the app is imported.
_db = tempfile.NamedTemporaryFile(suffix=".sqlite", delete=False)
os.environ.update(
    {
        "APP_ENV": "development",
        "DATABASE_URL": f"sqlite:///{_db.name}",
        "DATA_KEY": base64.b64encode(b"d" * 32).decode(),
        "LOOKUP_KEY": base64.b64encode(b"l" * 32).decode(),
        "JWT_SECRET": "test-secret-that-is-at-least-32-characters",
        "FIRST_ADMIN_EMAIL": "",
        "FIRST_ADMIN_PASSWORD": "",
    }
)

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app import security  # noqa: E402
from app.db import Base, engine, session_factory  # noqa: E402
from app.main import app  # noqa: E402
from app.models import User  # noqa: E402
from app.reader import aadhaar_front  # noqa: E402
from app.security import hash_password  # noqa: E402

PASSWORD = "Scan2026pass"


def valid_number(first11: str) -> str:
    """12 digits with a correct check digit, like every real Aadhaar number."""
    return next(first11 + d for d in "0123456789" if aadhaar_front.verhoeff_ok(first11 + d))


@pytest.fixture(autouse=True)
def fresh_db():
    Base.metadata.drop_all(engine())
    Base.metadata.create_all(engine())
    security._failures.clear()
    app.dependency_overrides.clear()
    yield


@pytest.fixture
def client():
    with TestClient(app) as c:
        yield c


@pytest.fixture
def db():
    with session_factory()() as s:
        yield s


def make_user(username: str, role: str = "staff", name: str | None = None) -> User:
    with session_factory()() as s:
        u = User(
            name=name or username.split("@")[0].title(),
            username=username,
            role=role,
            password_hash=hash_password(PASSWORD),
            must_change_password=False,
        )
        s.add(u)
        s.commit()
        s.refresh(u)
        return u


def login(client, username: str) -> dict:
    r = client.post("/api/auth/login", json={"username": username, "password": PASSWORD})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}


@pytest.fixture
def admin(client):
    make_user("admin@example.com", "admin", "Asha Admin")
    return login(client, "admin@example.com")


@pytest.fixture
def staff(client):
    make_user("ravi@example.com", "staff", "Ravi Staff")
    return login(client, "ravi@example.com")


@pytest.fixture
def other_staff(client):
    make_user("sita@example.com", "staff", "Sita Staff")
    return login(client, "sita@example.com")
