from typing import Annotated

from fastapi import APIRouter, Depends, status

from app.api.deps import DbSession
from app.core.config import get_settings
from app.schemas.auth import (
    AuthMethods,
    GuestLoginIn,
    LoginOut,
    OtpRequest,
    OtpRequestOut,
    OtpVerify,
    PasswordLogin,
    PasswordRegister,
    RefreshIn,
    TokenPair,
)
from app.services import auth as auth_service
from app.services.serializers import farmer_out
from app.services.sms import SmsSender, get_sms_sender

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/otp/request", response_model=OtpRequestOut)
def request_otp(body: OtpRequest, db: DbSession, sms: Annotated[SmsSender, Depends(get_sms_sender)]):
    settings = get_settings()
    auth_service.request_otp(db, body.phone, sms)
    return OtpRequestOut(
        phone=body.phone,
        expires_in=settings.otp_ttl_seconds,
        resend_after=settings.otp_resend_cooldown_seconds,
    )


@router.post("/otp/verify", response_model=LoginOut)
def verify_otp(body: OtpVerify, db: DbSession):
    farmer, is_new = auth_service.verify_otp(db, body.phone, body.code)
    tokens = auth_service.issue_tokens(db, farmer.id)
    return LoginOut(**tokens, is_new_user=is_new, farmer=farmer_out(db, farmer))


@router.post("/guest", response_model=LoginOut, status_code=status.HTTP_201_CREATED)
def guest_login(db: DbSession, body: GuestLoginIn | None = None):
    """Closed beta only (GUEST_LOGIN_ENABLED): a new account without phone verification."""
    farmer = auth_service.create_guest(db, (body or GuestLoginIn()).language)
    tokens = auth_service.issue_tokens(db, farmer.id)
    return LoginOut(**tokens, is_new_user=True, farmer=farmer_out(db, farmer))


@router.post("/refresh", response_model=TokenPair)
def refresh(body: RefreshIn, db: DbSession):
    return TokenPair(**auth_service.rotate_refresh_token(db, body.refresh_token))


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(body: RefreshIn, db: DbSession):
    auth_service.revoke_refresh_token(db, body.refresh_token)


# ---------- demo: phone + password (DEMO_PASSWORD_LOGIN) ----------


@router.get("/methods", response_model=AuthMethods)
def methods():
    """How farmers log in on this server: the app shows the matching screens."""
    demo = get_settings().demo_password_login
    return AuthMethods(password=demo, otp=True, name=demo)


@router.post("/password/login", response_model=LoginOut)
def password_login(body: PasswordLogin, db: DbSession):
    """Demo only. A farmer without a password of their own (imported from a village list, or registered with OTP)
    logs in with the demo default password."""
    farmer = auth_service.password_login(db, body.phone, body.password, login=body.login)
    tokens = auth_service.issue_tokens(db, farmer.id)
    return LoginOut(**tokens, is_new_user=False, farmer=farmer_out(db, farmer))


@router.post("/password/register", response_model=LoginOut, status_code=status.HTTP_201_CREATED)
def password_register(body: PasswordRegister, db: DbSession):
    farmer = auth_service.password_register(db, body.phone, body.password, body.name, body.preferred_language)
    tokens = auth_service.issue_tokens(db, farmer.id)
    return LoginOut(**tokens, is_new_user=True, farmer=farmer_out(db, farmer))
