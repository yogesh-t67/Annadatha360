"""Passwords (Argon2), login tokens (JWT), and a simple limit on wrong passwords."""

import time
from collections import defaultdict, deque
from datetime import UTC, datetime, timedelta
from threading import Lock

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerifyMismatchError

from app.config import get_settings
from app.errors import AppError
from app.models import User

_hasher = PasswordHasher()
ALGORITHM = "HS256"
MIN_PASSWORD = 8


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def check_password(password: str, hashed: str) -> bool:
    try:
        return _hasher.verify(hashed, password)
    except (VerifyMismatchError, InvalidHashError):
        return False


def validate_new_password(password: str) -> None:
    if len(password) < MIN_PASSWORD:
        raise AppError(422, "weak_password", f"Use at least {MIN_PASSWORD} characters")
    if password.isdigit() or password.isalpha():
        raise AppError(422, "weak_password", "Use both letters and numbers")


def issue_token(user: User) -> tuple[str, datetime]:
    s = get_settings()
    expires = datetime.now(UTC) + timedelta(hours=s.token_hours)
    payload = {"sub": user.public_id, "v": user.token_version, "exp": expires}
    return jwt.encode(payload, s.jwt_secret, algorithm=ALGORITHM), expires


def read_token(token: str) -> dict:
    try:
        return jwt.decode(token, get_settings().jwt_secret, algorithms=[ALGORITHM])
    except jwt.ExpiredSignatureError:
        raise AppError(401, "session_expired", "Your session has ended. Log in again.") from None
    except jwt.PyJWTError:
        raise AppError(401, "unauthorized", "Log in to continue") from None


# --- Wrong-password limit: 5 tries per account (and per address) in 15 minutes ----------------------------------

WINDOW_S = 15 * 60
MAX_TRIES = 5
_failures: dict[str, deque] = defaultdict(deque)
_lock = Lock()


def _recent(key: str, now: float) -> deque:
    q = _failures[key]
    while q and q[0] < now - WINDOW_S:
        q.popleft()
    return q


def check_login_allowed(*keys: str) -> None:
    now = time.monotonic()
    with _lock:
        if any(len(_recent(k, now)) >= MAX_TRIES for k in keys):
            raise AppError(429, "too_many_tries", "Too many wrong passwords. Wait 15 minutes and try again.")


def note_failed_login(*keys: str) -> None:
    now = time.monotonic()
    with _lock:
        for k in keys:
            _recent(k, now).append(now)


def clear_failed_logins(*keys: str) -> None:
    with _lock:
        for k in keys:
            _failures.pop(k, None)
