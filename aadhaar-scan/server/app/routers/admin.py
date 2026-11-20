"""The admin website: every record, staff accounts, permissions and switches, the activity log, and numbers."""

import csv
import io
from datetime import UTC, date, datetime, timedelta, timezone
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app import access, crypto
from app.access import ADMIN_LOCKED, PERMISSION_LABELS, ROLE_LABELS, ROLES, SWITCHES, P
from app.db import DbSession
from app.deps import Current, audit, require
from app.errors import AppError, not_found
from app.models import AuditEvent, PermissionOverride, Record, RolePermission, Switch, User
from app.reader import aadhaar_front
from app.routers.records import RecordPage, find_record, paged, search_filter
from app.security import hash_password

router = APIRouter(prefix="/api/admin", tags=["admin"])


def _as(*perms: P):
    return Annotated[Current, Depends(require(*perms))]


# --- Records ------------------------------------------------------------------------------------------------------


def _records_query(q: str | None, scanned_by: str | None, since: date | None, until: date | None, db: Session):
    stmt = select(Record)
    if q and q.strip():
        stmt = stmt.where(search_filter(q))
    if scanned_by:
        user = db.scalar(select(User).where(User.public_id == scanned_by))
        stmt = stmt.where(Record.scanned_by_id == (user.id if user else -1))
    if since:
        stmt = stmt.where(Record.created_at >= datetime.combine(since, datetime.min.time(), UTC))
    if until:
        stmt = stmt.where(Record.created_at < datetime.combine(until + timedelta(days=1), datetime.min.time(), UTC))
    return stmt


@router.get("/records", response_model=RecordPage)
def all_records(
    db: DbSession,
    me: _as(P.RECORDS_VIEW_ALL),
    q: Annotated[str | None, Query(max_length=80)] = None,
    scanned_by: Annotated[str | None, Query(max_length=36)] = None,
    since: date | None = None,
    until: date | None = None,
    page: Annotated[int, Query(ge=1)] = 1,
):
    return paged(db, _records_query(q, scanned_by, since, until, db), page, me)


@router.delete("/records/{public_id}", status_code=204)
def delete_record(public_id: str, db: DbSession, request: Request, me: _as(P.RECORDS_DELETE)):
    """Deleted for good: the encrypted details and photos go; the activity log keeps only that it happened."""
    r = find_record(db, public_id)
    audit(db, "record.delete", me.user, request, record_id=r.id, last4=r.last4)
    db.delete(r)
    db.commit()


EXPORT_COLUMNS = [
    "Aadhaar number", "Name", "Father / guardian", "Date of birth", "Gender", "Address", "District", "State",
    "Pincode", "Mobile", "UIDAI QR check", "Card and QR disagree", "Scanned by", "Scanned at", "Notes",
]  # fmt: skip


@router.get("/records/export.csv")
def export_records(
    db: DbSession,
    request: Request,
    me: _as(P.RECORDS_VIEW_ALL, P.RECORDS_EXPORT),
    q: Annotated[str | None, Query(max_length=80)] = None,
    scanned_by: Annotated[str | None, Query(max_length=36)] = None,
    since: date | None = None,
    until: date | None = None,
):
    if not access.switch_on(db, "export"):
        raise AppError(503, "export_off", "Downloads are switched off.")
    rows = list(db.scalars(_records_query(q, scanned_by, since, until, db).order_by(Record.created_at)))
    names = {u.id: u.name for u in db.scalars(select(User))}
    buf = io.StringIO()
    buf.write("﻿")  # so Excel opens Telugu and ₹ correctly
    w = csv.writer(buf)
    w.writerow(EXPORT_COLUMNS)
    for r in rows:
        d = crypto.open_json(r.details_enc)
        w.writerow([
            aadhaar_front.fmt(d["number"]), r.name, d.get("care_of"), d.get("dob"), r.gender, d.get("address"),
            r.district, r.state, d.get("pincode"), d.get("mobile"), r.qr_check, "yes" if r.qr_mismatch else "",
            names.get(r.scanned_by_id, ""), r.created_at.astimezone(UTC).strftime("%Y-%m-%d %H:%M UTC"), d.get("notes"),
        ])  # fmt: skip
    audit(db, "records.export", me.user, request, count=len(rows), q=bool(q), scanned_by=scanned_by)
    db.commit()
    name = f"aadhaar-scans-{datetime.now(UTC):%Y%m%d-%H%M}.csv"
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{name}"', "Cache-Control": "no-store"},
    )


# --- Numbers for the dashboard --------------------------------------------------------------------------------------


class StaffCount(BaseModel):
    id: str
    name: str
    active: bool
    today: int
    week: int
    total: int
    last_scan_at: datetime | None


class DayCount(BaseModel):
    day: date
    count: int


class StatsOut(BaseModel):
    total: int
    today: int
    week: int
    verified: int  # UIDAI signature checked out
    not_verified: int  # signature didn't check out, or an old unsigned QR
    no_qr: int
    mismatches: int  # the printed card disagreed with its own QR
    staff: list[StaffCount]
    days: list[DayCount]  # the last 14 days


IST = timezone(timedelta(hours=5, minutes=30))  # days start at midnight in India (no daylight saving)


@router.get("/stats", response_model=StatsOut)
def stats(db: DbSession, _: _as(P.RECORDS_VIEW_ALL)):
    now = datetime.now(IST)
    today = datetime.combine(now.date(), datetime.min.time(), IST)
    week = today - timedelta(days=6)
    first_day = today - timedelta(days=13)

    def count(*where) -> int:
        return db.scalar(select(func.count(Record.id)).where(*where)) or 0

    per_user = {
        uid: (t, wk, td, last)
        for uid, t, wk, td, last in db.execute(
            select(
                Record.scanned_by_id,
                func.count(Record.id),
                func.count(Record.id).filter(Record.created_at >= week),
                func.count(Record.id).filter(Record.created_at >= today),
                func.max(Record.created_at),
            ).group_by(Record.scanned_by_id)
        )
    }
    staff = [
        StaffCount(
            id=u.public_id,
            name=u.name,
            active=u.active,
            total=per_user.get(u.id, (0,))[0],
            week=per_user.get(u.id, (0, 0))[1],
            today=per_user.get(u.id, (0, 0, 0))[2],
            last_scan_at=per_user.get(u.id, (0, 0, 0, None))[3],
        )  # fmt: skip
        for u in db.scalars(select(User).order_by(User.name))
        if u.role == "staff" or u.id in per_user
    ]
    by_day: dict[date, int] = {}
    for at in db.scalars(select(Record.created_at).where(Record.created_at >= first_day)):
        day = (at if at.tzinfo else at.replace(tzinfo=UTC)).astimezone(IST).date()
        by_day[day] = by_day.get(day, 0) + 1
    days = [
        DayCount(day=d, count=by_day.get(d, 0)) for d in ((first_day + timedelta(days=i)).date() for i in range(14))
    ]
    return StatsOut(
        total=count(),
        today=count(Record.created_at >= today),
        week=count(Record.created_at >= week),
        verified=count(Record.qr_check == "verified"),
        not_verified=count(Record.qr_check.in_(("not_verified", "unsigned"))),
        no_qr=count(Record.qr_check == "none"),
        mismatches=count(Record.qr_mismatch.is_(True)),
        staff=sorted(staff, key=lambda s: -s.total),
        days=days,
    )


# --- Staff accounts -------------------------------------------------------------------------------------------------


class UserOut(BaseModel):
    id: str
    name: str
    username: str
    phone: str | None
    role: str
    active: bool
    must_change_password: bool
    last_login_at: datetime | None
    created_at: datetime
    scans: int


USERNAME = r"^[A-Za-z0-9._@\-]{3,40}$"  # letters, digits and . _ - @ (older accounts used their email)


class UserIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    username: str = Field(pattern=USERNAME)
    password: str = Field(min_length=1, max_length=200)  # anything the admin chooses
    phone: str | None = Field(default=None, pattern=r"^[6-9]\d{9}$")
    role: Literal["admin", "staff"] = "staff"


class UserEdit(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    username: str | None = Field(default=None, pattern=USERNAME)
    phone: str | None = Field(default=None, pattern=r"^[6-9]\d{9}$")
    role: Literal["admin", "staff"] | None = None
    active: bool | None = None


class PasswordSet(BaseModel):
    password: str = Field(min_length=1, max_length=200)  # anything the admin chooses


def _user_out(db: Session, u: User) -> UserOut:
    scans = db.scalar(select(func.count(Record.id)).where(Record.scanned_by_id == u.id)) or 0
    return UserOut(
        id=u.public_id, name=u.name, username=u.username, phone=u.phone, role=u.role, active=u.active,
        must_change_password=u.must_change_password, last_login_at=u.last_login_at, created_at=u.created_at,
        scans=scans,
    )  # fmt: skip


def _find_user(db: Session, public_id: str) -> User:
    u = db.scalar(select(User).where(User.public_id == public_id))
    if u is None:
        raise not_found("user")
    return u


def _username_free(db: Session, username: str, but: User | None = None) -> str:
    username = username.strip().lower()
    other = db.scalar(select(User).where(User.username == username))
    if other is not None and other is not but:
        raise AppError(409, "username_taken", "Someone already has this username")
    return username


def _active_admins(db: Session) -> int:
    return db.scalar(select(func.count(User.id)).where(User.role == "admin", User.active.is_(True))) or 0


@router.get("/users", response_model=list[UserOut])
def list_users(db: DbSession, _: _as(P.USERS_MANAGE)):
    return [_user_out(db, u) for u in db.scalars(select(User).order_by(User.role, User.name))]


@router.post("/users", response_model=UserOut, status_code=201)
def create_user(body: UserIn, db: DbSession, request: Request, me: _as(P.USERS_MANAGE)):
    """The admin chooses the username and the password; the person just logs in with them."""
    u = User(
        name=body.name.strip(), username=_username_free(db, body.username), phone=body.phone, role=body.role,
        password_hash=hash_password(body.password), must_change_password=False,
    )  # fmt: skip
    db.add(u)
    db.flush()
    audit(db, "user.create", me.user, request, target_user_id=u.id, role=u.role)
    db.commit()
    db.refresh(u)
    return _user_out(db, u)


@router.patch("/users/{public_id}", response_model=UserOut)
def edit_user(public_id: str, body: UserEdit, db: DbSession, request: Request, me: _as(P.USERS_MANAGE)):
    u = _find_user(db, public_id)
    changes = body.model_dump(exclude_unset=True)
    losing_admin = u.role == "admin" and u.active and (changes.get("role") == "staff" or changes.get("active") is False)
    if losing_admin and u.id == me.user.id:
        raise AppError(422, "not_yourself", "You can't remove your own admin access or switch yourself off")
    if losing_admin and _active_admins(db) <= 1:
        raise AppError(422, "last_admin", "There must always be at least one active admin")
    if "username" in changes:
        changes["username"] = _username_free(db, changes["username"], but=u)
    for key, value in changes.items():
        setattr(u, key, value)
    if changes.get("active") is False or "role" in changes:
        u.token_version += 1  # signed out everywhere
    audit(db, "user.edit", me.user, request, target_user_id=u.id, fields=sorted(changes))
    db.commit()
    return _user_out(db, u)


@router.put("/users/{public_id}/password", response_model=UserOut)
def set_password(public_id: str, body: PasswordSet, db: DbSession, request: Request, me: _as(P.USERS_MANAGE)):
    """A new password chosen by the admin. The person is signed out everywhere and logs in with the new one."""
    u = _find_user(db, public_id)
    u.password_hash = hash_password(body.password)
    u.must_change_password = False
    u.token_version += 1
    audit(db, "user.set_password", me.user, request, target_user_id=u.id)
    db.commit()
    return _user_out(db, u)


@router.post("/users/{public_id}/sign-out", response_model=UserOut)
def sign_out_everywhere(public_id: str, db: DbSession, request: Request, me: _as(P.USERS_MANAGE)):
    u = _find_user(db, public_id)
    u.token_version += 1
    audit(db, "user.sign_out", me.user, request, target_user_id=u.id)
    db.commit()
    return _user_out(db, u)


# --- Permissions and switches ---------------------------------------------------------------------------------------


class PermissionDef(BaseModel):
    key: str
    label: str


class RoleAccess(BaseModel):
    role: str
    label: str
    allowed: dict[str, bool]
    defaults: dict[str, bool]
    locked: list[str]  # can't be turned off for this role


class UserAccess(BaseModel):
    id: str
    name: str
    role: str
    active: bool
    overrides: dict[str, bool]  # only what differs from the role
    effective: dict[str, bool]
    locked: list[str]


class SwitchOut(BaseModel):
    key: str
    label: str
    description: str
    on: bool


class AccessOut(BaseModel):
    permissions: list[PermissionDef]
    roles: list[RoleAccess]
    users: list[UserAccess]
    switches: list[SwitchOut]


class Toggle(BaseModel):
    allowed: bool | None  # None: back to the role's setting (users) or the built-in default (roles)


class SwitchIn(BaseModel):
    on: bool


def _user_access(db: Session, u: User, roles: dict[str, set[P]], perms: list[P]) -> UserAccess:
    overrides = db.scalars(select(PermissionOverride).where(PermissionOverride.user_id == u.id))
    effective = access.permissions_of(db, u, roles)
    return UserAccess(
        id=u.public_id,
        name=u.name,
        role=u.role,
        active=u.active,
        overrides={o.permission: o.allowed for o in overrides},
        effective={p: p in effective for p in perms},
        locked=sorted(ADMIN_LOCKED) if u.role == "admin" else [],
    )


def _access(db: Session) -> AccessOut:
    roles = access.role_permissions(db)
    perms = list(P)
    on = access.switches(db)
    return AccessOut(
        permissions=[PermissionDef(key=p, label=PERMISSION_LABELS[p]) for p in perms],
        roles=[
            RoleAccess(
                role=r,
                label=ROLE_LABELS[r],
                allowed={p: p in roles[r] for p in perms},
                defaults={p: p in access.DEFAULTS[r] for p in perms},
                locked=sorted(ADMIN_LOCKED) if r == "admin" else [],
            )  # fmt: skip
            for r in ROLES
        ],
        users=[_user_access(db, u, roles, perms) for u in db.scalars(select(User).order_by(User.role, User.name))],
        switches=[SwitchOut(key=k, label=s.label, description=s.description, on=on[k]) for k, s in SWITCHES.items()],
    )


def _permission(key: str) -> P:
    if key not in P._value2member_map_:
        raise not_found("permission")
    return P(key)


@router.get("/access", response_model=AccessOut)
def get_access(db: DbSession, _: _as(P.ACCESS_MANAGE)):
    return _access(db)


@router.put("/access/roles/{role}/{permission}", response_model=AccessOut)
def set_role_permission(
    role: str, permission: str, body: Toggle, db: DbSession, request: Request, me: _as(P.ACCESS_MANAGE)
):
    if role not in ROLES:
        raise not_found("role")
    p = _permission(permission)
    if role == "admin" and p in ADMIN_LOCKED and body.allowed is False:
        raise AppError(422, "locked", "Admins always keep this, so nobody can be locked out")
    db.execute(delete(RolePermission).where(RolePermission.role == role, RolePermission.permission == p))
    if body.allowed is not None and body.allowed != (p in access.DEFAULTS[role]):
        db.add(RolePermission(role=role, permission=p, allowed=body.allowed))
    audit(db, "access.role", me.user, request, role=role, permission=p, allowed=body.allowed)
    db.commit()
    return _access(db)


@router.put("/access/users/{public_id}/{permission}", response_model=AccessOut)
def set_user_permission(
    public_id: str, permission: str, body: Toggle, db: DbSession, request: Request, me: _as(P.ACCESS_MANAGE)
):
    u = _find_user(db, public_id)
    p = _permission(permission)
    if u.role == "admin" and p in ADMIN_LOCKED and body.allowed is False:
        raise AppError(422, "locked", "Admins always keep this, so nobody can be locked out")
    db.execute(delete(PermissionOverride).where(PermissionOverride.user_id == u.id, PermissionOverride.permission == p))
    if body.allowed is not None:
        db.add(PermissionOverride(user_id=u.id, permission=p, allowed=body.allowed))
    audit(db, "access.user", me.user, request, target_user_id=u.id, permission=p, allowed=body.allowed)
    db.commit()
    return _access(db)


@router.put("/switches/{key}", response_model=AccessOut)
def set_switch(key: str, body: SwitchIn, db: DbSession, request: Request, me: _as(P.ACCESS_MANAGE)):
    if key not in SWITCHES:
        raise not_found("switch")
    row = db.get(Switch, key)
    if row is None:
        db.add(Switch(key=key, on=body.on, updated_by_id=me.user.id))
    else:
        row.on, row.updated_by_id = body.on, me.user.id
    audit(db, "switch", me.user, request, switch=key, on=body.on)
    db.commit()
    return _access(db)


# --- Activity log ---------------------------------------------------------------------------------------------------


ACTION_LABELS = {
    "login": "Logged in",
    "login.failed": "Wrong password",
    "password.change": "Changed password",
    "scan": "Scanned a card side",
    "record.create": "Saved a card",
    "record.view": "Opened a card",
    "record.edit": "Corrected a card",
    "record.delete": "Deleted a card",
    "records.export": "Downloaded cards",
    "user.create": "Added a user",
    "user.edit": "Changed a user",
    "user.reset_password": "Reset a password",
    "user.sign_out": "Signed a user out",
    "access.role": "Changed a role's permission",
    "access.user": "Changed a user's permission",
    "switch": "Turned a feature on/off",
}


class EventOut(BaseModel):
    at: datetime
    action: str
    label: str
    actor: str | None
    target_user: str | None
    record_id: str | None  # gone if the card was deleted since
    detail: dict
    ip: str | None


class EventPage(BaseModel):
    items: list[EventOut]
    total: int
    page: int
    pages: int


@router.get("/audit", response_model=EventPage)
def activity_log(
    db: DbSession,
    _: _as(P.AUDIT_VIEW),
    action: Annotated[str | None, Query(max_length=60)] = None,
    actor: Annotated[str | None, Query(max_length=36)] = None,
    page: Annotated[int, Query(ge=1)] = 1,
):
    stmt = select(AuditEvent)
    if action:
        stmt = stmt.where(AuditEvent.action == action)
    if actor:
        user = db.scalar(select(User).where(User.public_id == actor))
        stmt = stmt.where(AuditEvent.actor_id == (user.id if user else -1))
    total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    rows = list(db.scalars(stmt.order_by(AuditEvent.at.desc(), AuditEvent.id.desc()).limit(50).offset((page - 1) * 50)))
    names = {u.id: u.name for u in db.scalars(select(User))}
    record_ids = {
        r.id: r.public_id
        for r in db.scalars(select(Record).where(Record.id.in_({e.record_id for e in rows if e.record_id})))
    }
    return EventPage(
        items=[
            EventOut(
                at=e.at,
                action=e.action,
                label=ACTION_LABELS.get(e.action, e.action),
                actor=names.get(e.actor_id),
                target_user=names.get(e.target_user_id),
                record_id=record_ids.get(e.record_id),
                detail=e.detail or {},
                ip=e.ip,
            )  # fmt: skip
            for e in rows
        ],
        total=total,
        page=page,
        pages=max(1, -(-total // 50)),
    )
