import hashlib
import hmac
import secrets
from datetime import UTC, datetime, timedelta

import jwt

from app.core.config import get_settings


def utcnow() -> datetime:
    return datetime.now(UTC)


def hash_secret(value: str) -> str:
    """Keyed hash for OTP codes and refresh tokens — never store them in plaintext."""
    key = get_settings().jwt_secret.encode()
    return hmac.new(key, value.encode(), hashlib.sha256).hexdigest()


def generate_otp() -> str:
    return f"{secrets.randbelow(1_000_000):06d}"


def generate_refresh_token() -> str:
    return secrets.token_urlsafe(48)


def create_access_token(farmer_id: int) -> tuple[str, int]:
    settings = get_settings()
    ttl = settings.access_token_ttl_minutes * 60
    now = utcnow()
    payload = {
        "sub": str(farmer_id),
        "iat": now,
        "iat_ms": int(now.timestamp() * 1000),  # to the millisecond: "sign out of all phones" (api/deps.signed_out)
        "exp": now + timedelta(seconds=ttl),
        "typ": "access",
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm), ttl


def decode_access_token(token: str) -> int | None:
    payload = access_token_payload(token)
    return int(payload["sub"]) if payload else None


def access_token_payload(token: str) -> dict | None:
    """The token's claims (sub, iat, exp) when it is a valid access token, else None."""
    settings = get_settings()
    try:
        payload = jwt.decode(token, settings.jwt_secret, algorithms=[settings.jwt_algorithm])
    except jwt.PyJWTError:
        return None
    return payload if payload.get("typ") == "access" else None
