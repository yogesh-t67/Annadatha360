"""Logging in (staff app and admin website), and who I am."""

from datetime import UTC, date, datetime, timedelta, timezone

from fastapi import APIRouter, Request
from pydantic import AliasChoices, BaseModel, Field
from sqlalchemy import func, select

from app import access
from app.db import DbSession
from app.deps import Me, audit, client_ip
from app.errors import AppError
from app.models import Record, User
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
    # "email" is still accepted from app builds made before usernames
    username: str = Field(max_length=254, validation_alias=AliasChoices("username", "email"))
    password: str = Field(max_length=200)


class MeOut(BaseModel):
    id: str
    name: str
    username: str
    role: str
    must_change_password: bool  # always False now: the admin sets passwords; kept for older app builds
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
        username=user.username,
        role=user.role,
        must_change_password=user.must_change_password,
        permissions=sorted(str(p) for p in perms),
        switches=access.switches(db),
    )


@router.post("/auth/login", response_model=LoginOut)
def login(body: LoginIn, db: DbSession, request: Request):
    username = body.username.strip().lower()
    keys = (f"user:{username}", f"ip:{client_ip(request)}")
    check_login_allowed(*keys)
    user = db.scalar(select(User).where(User.username == username))
    if user is None or not check_password(body.password, user.password_hash):
        note_failed_login(*keys)
        audit(db, "login.failed", user, request)
        db.commit()
        raise AppError(401, "wrong_login", "Wrong username or password")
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


IST = timezone(timedelta(hours=5, minutes=30))  # days start at midnight in India


class DayCount(BaseModel):
    day: date
    count: int


class MyStatsOut(BaseModel):
    """How many cards I have scanned: counts only, no personal details."""

    today: int
    week: int  # the last 7 days, today included
    month: int  # since the 1st of this month
    total: int
    last_scan_at: datetime | None
    days: list[DayCount]  # the last 7 days, oldest first
    member_since: datetime


@router.get("/me/stats", response_model=MyStatsOut)
def my_stats(me: Me, db: DbSession):
    now = datetime.now(IST)
    today = datetime.combine(now.date(), datetime.min.time(), IST)
    week = today - timedelta(days=6)
    month = today.replace(day=1)
    mine = Record.scanned_by_id == me.user.id

    def count(*where) -> int:
        return db.scalar(select(func.count(Record.id)).where(mine, *where)) or 0

    by_day: dict[date, int] = {}
    for at in db.scalars(select(Record.created_at).where(mine, Record.created_at >= week)):
        day = (at if at.tzinfo else at.replace(tzinfo=UTC)).astimezone(IST).date()
        by_day[day] = by_day.get(day, 0) + 1
    return MyStatsOut(
        today=count(Record.created_at >= today),
        week=count(Record.created_at >= week),
        month=count(Record.created_at >= month),
        total=count(),
        last_scan_at=db.scalar(select(func.max(Record.created_at)).where(mine)),
        days=[DayCount(day=d, count=by_day.get(d, 0)) for d in ((week + timedelta(days=i)).date() for i in range(7))],
        member_since=me.user.created_at,
    )


@router.post("/me/password", response_model=LoginOut)
def change_password(body: PasswordIn, me: Me, db: DbSession, request: Request):
    """Admins only: staff passwords are set by the admin. Also signs out every other device."""
    if me.user.role != "admin":
        raise AppError(403, "admin_sets_passwords", "Only the admin can change passwords. Ask your admin.")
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
