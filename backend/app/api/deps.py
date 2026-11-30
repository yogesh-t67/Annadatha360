from datetime import UTC
from typing import Annotated

from fastapi import Depends, Header, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.core.security import access_token_payload, decode_access_token
from app.db.session import get_db
from app.models import Crop, Farmer

_bearer = HTTPBearer(auto_error=False)

DbSession = Annotated[Session, Depends(get_db)]


APP_LANGUAGES = ("en", "te")


def get_current_farmer(
    request: Request,
    db: DbSession,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)],
    x_app_language: Annotated[str | None, Header()] = None,
) -> Farmer:
    if credentials is None:
        raise AppError(401, "unauthorized", "Missing bearer token")
    payload = access_token_payload(credentials.credentials)
    farmer = db.get(Farmer, int(payload["sub"])) if payload else None
    if farmer is None:
        raise AppError(401, "invalid_token", "Invalid or expired access token")
    if farmer.blocked_at is not None:  # before the sign-out check: the app can then tell the farmer why
        raise AppError(403, "account_blocked", "This account is blocked. Contact Annadata.")
    if signed_out(farmer, payload.get("iat_ms") or payload.get("iat", 0) * 1000):
        raise AppError(401, "invalid_token", "Invalid or expired access token")
    request.state.audit_farmer_id = farmer.id  # who did it, for the audit log (modules/audit/middleware.py)
    # The app sends the language its UI is showing on every request. Follow it, so content and AI replies
    # match the screen even if an earlier preferred_language update was lost (offline, server restart).
    lang = (x_app_language or "").strip().lower()
    if lang in APP_LANGUAGES and farmer.preferred_language != lang:
        farmer.preferred_language = lang
        db.commit()
    return farmer


CurrentFarmer = Annotated[Farmer, Depends(get_current_farmer)]


def signed_out(farmer: Farmer, issued_at_ms) -> bool:
    """True when an admin signed the farmer out of every phone after this token was issued."""
    revoked = farmer.sessions_revoked_at
    if revoked is None or not issued_at_ms:
        return False
    if revoked.tzinfo is None:  # SQLite (tests) gives back naive UTC
        revoked = revoked.replace(tzinfo=UTC)
    return int(issued_at_ms) < int(revoked.timestamp() * 1000)  # milliseconds


def get_optional_farmer(
    request: Request,
    db: DbSession,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)],
    x_app_language: Annotated[str | None, Header()] = None,
) -> Farmer | None:
    """The signed-in farmer, or None for anyone else (no token, or one that expired): for public endpoints that
    only use the account when there is one."""
    if credentials is None or decode_access_token(credentials.credentials) is None:
        return None
    return get_current_farmer(request, db, credentials, x_app_language)


OptionalFarmer = Annotated[Farmer | None, Depends(get_optional_farmer)]


def app_language(x_app_language: Annotated[str | None, Header()] = None) -> str:
    """The language the app's screen is showing (X-App-Language), English when missing or unknown."""
    lang = (x_app_language or "").strip().lower()
    return lang if lang in APP_LANGUAGES else "en"


AppLanguage = Annotated[str, Depends(app_language)]


def ensure_crop_exists(db: Session, code: str | None) -> None:
    if code is not None and db.get(Crop, code) is None:
        raise AppError(422, "unknown_crop", f"Unknown crop code: {code}")
