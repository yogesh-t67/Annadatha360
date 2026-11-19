"""The logged-in user on each request, and the checks routes ask for: a permission, a switch."""

from dataclasses import dataclass
from typing import Annotated

from fastapi import Depends, Header, Request
from sqlalchemy import select

from app import access
from app.access import P
from app.db import DbSession
from app.errors import AppError, forbidden
from app.models import AuditEvent, User
from app.security import read_token


@dataclass
class Current:
    user: User
    permissions: set[P]

    def can(self, p: P) -> bool:
        return p in self.permissions

    @property
    def is_admin(self) -> bool:
        return self.user.role == "admin"


def current_user(db: DbSession, authorization: Annotated[str | None, Header()] = None) -> Current:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise AppError(401, "unauthorized", "Log in to continue")
    claims = read_token(authorization[7:].strip())
    user = db.scalar(select(User).where(User.public_id == claims.get("sub")))
    if user is None or not user.active or claims.get("v") != user.token_version:
        raise AppError(401, "unauthorized", "Your session has ended. Log in again.")
    if user.role != "admin" and not access.switch_on(db, "staff_app"):
        raise AppError(503, "staff_app_off", "The scanner app is switched off by the admin for now.")
    return Current(user, access.permissions_of(db, user))


Me = Annotated[Current, Depends(current_user)]


def require(*perms: P):
    """The user needs every one of these permissions."""

    def check(me: Me) -> Current:
        if not all(me.can(p) for p in perms):
            raise forbidden()
        return me

    return check


def require_any(*perms: P):
    def check(me: Me) -> Current:
        if not any(me.can(p) for p in perms):
            raise forbidden()
        return me

    return check


def require_switch(key: str, message: str):
    def check(db: DbSession) -> None:
        if not access.switch_on(db, key):
            raise AppError(503, f"{key}_off", message)

    return Depends(check)


def client_ip(request: Request) -> str | None:
    forwarded = request.headers.get("x-forwarded-for")
    return (forwarded.split(",")[0].strip() if forwarded else None) or (request.client.host if request.client else None)


def audit(
    db,
    action: str,
    actor: User | None,
    request: Request | None = None,
    *,
    record_id: int | None = None,
    target_user_id: int | None = None,
    **detail,
) -> None:
    """Adds an activity-log entry (committed with the caller's change). Never pass personal details here."""
    db.add(
        AuditEvent(
            action=action,
            actor_id=actor.id if actor else None,
            record_id=record_id,
            target_user_id=target_user_id,
            detail=detail,
            ip=client_ip(request) if request else None,
        )
    )
