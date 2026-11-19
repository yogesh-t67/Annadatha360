"""Logging in (staff app and admin website), and who I am."""

from datetime import UTC, datetime

from fastapi import APIRouter, Request
from pydantic import BaseModel, Field
from sqlalchemy import select

from app import access
from app.db import DbSession
from app.deps import Me, audit, client_ip
from app.errors import AppError
from app.models import User
from app.security import (
    check_login_allowed,
    check_password,
    clear_failed_logins,
    hash_password,
    issue_token,
    note_failed_login,
    validate_new_password,
)

router = APIRouter(prefix="/api", tags=["auth"])


class LoginIn(BaseModel):
    email: str = Field(max_length=254)
    password: str = Field(max_length=200)


class MeOut(BaseModel):
    id: str
    name: str
    email: str
    role: str
    must_change_password: bool
    permissions: list[str]
    switches: dict[str, bool]


class LoginOut(BaseModel):
    token: str
    expires_at: datetime
    me: MeOut


class PasswordIn(BaseModel):
    current_password: str = Field(max_length=200)
    new_password: str = Field(max_length=200)


def me_out(db, user: User, perms=None) -> MeOut:
    perms = perms if perms is not None else access.permissions_of(db, user)
    return MeOut(
        id=user.public_id,
        name=user.name,
        email=user.email,
        role=user.role,
        must_change_password=user.must_change_password,
        permissions=sorted(str(p) for p in perms),
        switches=access.switches(db),
    )


@router.post("/auth/login", response_model=LoginOut)
def login(body: LoginIn, db: DbSession, request: Request):
    email = body.email.strip().lower()
    keys = (f"email:{email}", f"ip:{client_ip(request)}")
    check_login_allowed(*keys)
    user = db.scalar(select(User).where(User.email == email))
    if user is None or not check_password(body.password, user.password_hash):
        note_failed_login(*keys)
        audit(db, "login.failed", user, request)
        db.commit()
        raise AppError(401, "wrong_login", "Wrong email or password")
    if not user.active:
        raise AppError(403, "account_off", "This account is switched off. Ask your admin.")
    if user.role != "admin" and not access.switch_on(db, "staff_app"):
        raise AppError(503, "staff_app_off", "The scanner app is switched off by the admin for now.")
    clear_failed_logins(*keys)
    user.last_login_at = datetime.now(UTC)
    audit(db, "login", user, request)
    db.commit()
    token, expires = issue_token(user)
    return LoginOut(token=token, expires_at=expires, me=me_out(db, user))


@router.get("/me", response_model=MeOut)
def who_am_i(me: Me, db: DbSession):
    return me_out(db, me.user, me.permissions)


@router.post("/me/password", response_model=LoginOut)
def change_password(body: PasswordIn, me: Me, db: DbSession, request: Request):
    """Also signs out every other device (the new token is the only one that works)."""
    if not check_password(body.current_password, me.user.password_hash):
        raise AppError(422, "wrong_password", "The current password is wrong")
    validate_new_password(body.new_password)
    me.user.password_hash = hash_password(body.new_password)
    me.user.must_change_password = False
    me.user.token_version += 1
    audit(db, "password.change", me.user, request)
    db.commit()
    token, expires = issue_token(me.user)
    return LoginOut(token=token, expires_at=expires, me=me_out(db, me.user, me.permissions))
