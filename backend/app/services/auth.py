import hmac
import secrets
from datetime import UTC, datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import AppError
from app.core.security import (
    create_access_token,
    generate_otp,
    generate_refresh_token,
    hash_secret,
    utcnow,
)
from app.models import Farmer, OtpChallenge, RefreshToken
from app.schemas.common import normalize_indian_mobile
from app.services import password_view
from app.services.sms import SmsSender


def _as_utc(value: datetime) -> datetime:
    # SQLite drops tzinfo; Postgres keeps it. Normalise before comparing.
    return value if value.tzinfo else value.replace(tzinfo=UTC)


def is_test_number(phone: str) -> bool:
    """Closed-beta allowlist (OTP_TEST_NUMBERS). Needs OTP_TEST_CODE too; never active in production."""
    settings = get_settings()
    if settings.is_production or not settings.otp_test_code or not settings.otp_test_numbers:
        return False
    allowed = set()
    for raw in settings.otp_test_numbers:
        try:
            allowed.add(normalize_indian_mobile(raw))
        except ValueError:
            continue
    return phone in allowed


def request_otp(db: Session, phone: str, sms: SmsSender) -> OtpChallenge:
    settings = get_settings()
    now = utcnow()

    latest = db.scalar(
        select(OtpChallenge).where(OtpChallenge.phone == phone).order_by(OtpChallenge.created_at.desc()).limit(1)
    )
    if latest is not None:
        wait = settings.otp_resend_cooldown_seconds - (now - _as_utc(latest.created_at)).total_seconds()
        if wait > 0:
            raise AppError(429, "otp_cooldown", f"Please wait {int(wait) + 1} seconds before requesting another OTP")

    sent_last_hour = db.scalar(
        select(func.count())
        .select_from(OtpChallenge)
        .where(OtpChallenge.phone == phone, OtpChallenge.created_at > now - timedelta(hours=1))
    )
    if sent_last_hour >= settings.otp_max_sends_per_hour:
        raise AppError(429, "otp_rate_limited", "Too many OTP requests. Try again later.")

    test_number = is_test_number(phone)
    code = settings.otp_test_code if test_number else generate_otp()
    challenge = OtpChallenge(
        phone=phone,
        code_hash=hash_secret(code),
        expires_at=now + timedelta(seconds=settings.otp_ttl_seconds),
        attempts=0,
        created_at=now,
    )
    db.add(challenge)
    db.commit()
    if test_number:
        return challenge  # closed-beta tester: fixed code, no SMS
    try:
        sms.send_otp(phone, code)
    except Exception:
        # Don't let an undelivered OTP count towards cooldown / hourly limits.
        db.delete(challenge)
        db.commit()
        raise
    return challenge


def verify_otp(db: Session, phone: str, code: str) -> tuple[Farmer, bool]:
    settings = get_settings()
    now = utcnow()
    challenge = db.scalar(
        select(OtpChallenge)
        .where(OtpChallenge.phone == phone, OtpChallenge.consumed_at.is_(None))
        .order_by(OtpChallenge.created_at.desc())
        .limit(1)
    )
    if challenge is None or _as_utc(challenge.expires_at) < now:
        raise AppError(400, "otp_expired", "OTP expired or not requested. Request a new one.")
    if challenge.attempts >= settings.otp_max_attempts:
        raise AppError(400, "otp_attempts_exceeded", "Too many wrong attempts. Request a new OTP.")

    if challenge.code_hash != hash_secret(code):
        challenge.attempts += 1
        db.commit()
        raise AppError(400, "otp_invalid", "Incorrect OTP")

    challenge.consumed_at = now
    db.commit()

    farmer = db.scalar(select(Farmer).where(Farmer.phone == phone))
    if farmer is not None:
        if farmer.blocked_at is not None:
            raise AppError(403, "account_blocked", "This account is blocked. Contact Annadata.")
        return farmer, False
    try:
        farmer = Farmer(phone=phone)
        db.add(farmer)
        db.commit()
        return farmer, True
    except IntegrityError:
        # A concurrent verify for the same phone created the farmer first.
        db.rollback()
        return db.scalar(select(Farmer).where(Farmer.phone == phone)), False


def create_guest(db: Session, language: str) -> Farmer:
    """Closed-beta account without a phone number. The phone column gets a placeholder that can never be a real
    E.164 number ("+0" prefix), so a guest can't collide with, or be logged into as, a real farmer."""
    settings = get_settings()
    if not settings.guest_login_enabled or settings.is_production:
        raise AppError(403, "guest_login_disabled", "Guest login is not enabled on this server")
    for _ in range(5):
        farmer = Farmer(
            phone="+0" + "".join(secrets.choice("0123456789") for _ in range(14)), preferred_language=language
        )
        db.add(farmer)
        try:
            db.commit()
            return farmer
        except IntegrityError:  # placeholder collision (1 in 10^14): try another
            db.rollback()
    raise AppError(503, "guest_login_failed", "Could not create a guest account")


def issue_tokens(db: Session, farmer_id: int) -> dict:
    access, expires_in = create_access_token(farmer_id)
    refresh = generate_refresh_token()
    db.add(
        RefreshToken(
            farmer_id=farmer_id,
            token_hash=hash_secret(refresh),
            expires_at=utcnow() + timedelta(days=get_settings().refresh_token_ttl_days),
        )
    )
    db.commit()
    return {"access_token": access, "refresh_token": refresh, "expires_in": expires_in}


def rotate_refresh_token(db: Session, refresh_token: str) -> dict:
    row = db.scalar(select(RefreshToken).where(RefreshToken.token_hash == hash_secret(refresh_token)))
    if row is None or row.revoked_at is not None or _as_utc(row.expires_at) < utcnow():
        raise AppError(401, "invalid_refresh_token", "Session expired. Please log in again.")
    farmer = db.get(Farmer, row.farmer_id)
    if farmer is None or farmer.blocked_at is not None:
        raise AppError(401, "invalid_refresh_token", "Session expired. Please log in again.")
    row.revoked_at = utcnow()
    db.commit()
    return issue_tokens(db, row.farmer_id)


def revoke_refresh_token(db: Session, refresh_token: str) -> None:
    row = db.scalar(select(RefreshToken).where(RefreshToken.token_hash == hash_secret(refresh_token)))
    if row is not None and row.revoked_at is None:
        row.revoked_at = utcnow()
        db.commit()


# ---------- demo: phone + password ----------


def _demo_enabled() -> None:
    if not get_settings().demo_password_login:
        raise AppError(403, "password_login_disabled", "Log in with the SMS code")


NAME_ACCOUNT_PREFIX = "nm"  # placeholder `phone` of a name account (never a real number: those start with +91)


def username_key(name: str) -> str:
    """How a login name is stored and matched: case and extra spaces don't matter ("Ramesh  Kumar" = "ramesh kumar")."""
    return " ".join(name.split()).casefold()


def _looks_like_phone(text: str) -> bool:
    compact = text.replace(" ", "").replace("-", "")
    digits = sum(c.isdigit() for c in compact)
    return digits >= 10 and digits >= len(compact) - 1  # digits, maybe a leading +


def password_login(db: Session, phone: str | None, password: str, login: str | None = None) -> Farmer:
    """`login` is a name (name accounts) or a mobile number; `phone` is the older field for the number."""
    from app.modules.iam.service import _hasher

    _demo_enabled()
    if phone is None and login and _looks_like_phone(login):
        try:
            phone = normalize_indian_mobile(login)
        except ValueError as exc:
            raise AppError(422, "invalid_phone", "Enter a valid 10-digit Indian mobile number") from exc
    if phone is not None:
        farmer = db.scalar(select(Farmer).where(Farmer.phone == phone))
        if farmer is None:
            raise AppError(404, "no_account", "No farmer is registered with this number")
    else:
        farmer = db.scalar(select(Farmer).where(Farmer.username == username_key(login or "")))
        if farmer is None:
            raise AppError(404, "no_account_name", "No farmer is registered with this name")
    if farmer.password_hash:
        try:
            ok = _hasher.verify(farmer.password_hash, password)
        except Exception:
            ok = False
    elif farmer.source == "import":
        # Only farmers Annadata imported from a village list (who never chose a password) use the shared default.
        ok = hmac.compare_digest(password, get_settings().demo_default_password)
    else:
        # Farmers who joined in the app (SMS code or guest) have no password: the shared default must not open them.
        ok = False
    if not ok:
        raise AppError(401, "wrong_password", "Wrong password")
    if farmer.blocked_at is not None:
        raise AppError(403, "account_blocked", "This account is blocked. Contact Annadata.")
    return farmer


def password_register(db: Session, phone: str | None, password: str, name: str | None, language: str) -> Farmer:
    """With a phone: a phone account. Without: a name account (testing only) - the name is the login."""
    from app.modules.iam.service import hash_password

    _demo_enabled()
    display_name = " ".join((name or "").split()) or None
    username = None
    if phone is not None:
        if db.scalar(select(Farmer.id).where(Farmer.phone == phone)) is not None:
            raise AppError(409, "phone_registered", "This number already has an account. Log in instead.")
    else:
        username = username_key(display_name or "")
        if not username:
            raise AppError(422, "name_required", "Give your name")
        if db.scalar(select(Farmer.id).where(Farmer.username == username)) is not None:
            raise AppError(409, "name_taken", "This name is already used. Pick another or log in.")
        phone = f"{NAME_ACCOUNT_PREFIX}{secrets.token_hex(6)}"
    farmer = Farmer(
        phone=phone,
        username=username,
        name=display_name,
        preferred_language=language,
        password_hash=hash_password(password),
    )
    password_view.remember(farmer, password)
    db.add(farmer)
    db.commit()
    db.refresh(farmer)
    return farmer
