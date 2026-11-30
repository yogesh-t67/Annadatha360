import csv
import io
import json
from datetime import UTC, date, datetime, time, timedelta, timezone
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from fastapi.responses import Response
from pydantic import BaseModel
from sqlalchemy import Select, select

from app.api.deps import DbSession
from app.models import AuditLog
from app.modules.iam.deps import Principal, require
from app.modules.iam.models import ErpUser
from app.modules.iam.permissions import P

router = APIRouter(prefix="/erp/audit", tags=["erp-audit"])

IST = timezone(timedelta(hours=5, minutes=30))
Auditor = Annotated[Principal, Depends(require(P.AUDIT_VIEW))]


class AuditEntry(BaseModel):
    id: int
    action: str
    target_type: str
    target_id: int | None
    actor_email: str | None  # ERP account that did it
    staff_farmer_id: int | None  # app staff account (older admin API)
    farmer_id: int | None  # farmer (app) that did it
    ip: str | None
    detail: dict
    created_at: datetime


def _query(
    action: str | None,
    contains: str | None,
    actor: str | None,
    target_type: str | None,
    target_id: int | None,
    since: date | None,
    until: date | None,
    requests: bool,
) -> Select:
    q = select(AuditLog, ErpUser.email).outerjoin(ErpUser, ErpUser.id == AuditLog.actor_user_id)
    if action:
        q = q.where(AuditLog.action.startswith(action, autoescape=True))
    if contains:
        q = q.where(AuditLog.action.icontains(contains, autoescape=True))
    if actor:
        q = q.where(ErpUser.email.icontains(actor, autoescape=True))
    if target_type:
        q = q.where(AuditLog.target_type == target_type)
    if target_id is not None:
        q = q.where(AuditLog.target_id == target_id)
    if since:
        q = q.where(AuditLog.created_at >= datetime.combine(since, time.min, IST))
    if until:
        q = q.where(AuditLog.created_at < datetime.combine(until + timedelta(days=1), time.min, IST))
    if not requests:
        q = q.where(AuditLog.target_type != "request")  # only the named events (erp.vendor.approve …)
    return q


def _entry(a: AuditLog, email: str | None) -> AuditEntry:
    detail = a.detail or {}
    return AuditEntry(
        id=a.id,
        action=a.action,
        target_type=a.target_type,
        target_id=a.target_id,
        actor_email=email,
        staff_farmer_id=a.staff_farmer_id,
        farmer_id=detail.get("farmer_id"),
        ip=a.ip,
        detail=detail,
        created_at=a.created_at,
    )


@router.get("", response_model=list[AuditEntry])
def list_audit(
    _: Auditor,
    db: DbSession,
    action: Annotated[str | None, Query(max_length=60, description="Prefix, e.g. 'erp.user'")] = None,
    contains: Annotated[str | None, Query(max_length=60, description="Any part of the action")] = None,
    actor: Annotated[str | None, Query(max_length=120, description="Any part of the staff/vendor email")] = None,
    target_type: Annotated[str | None, Query(max_length=40)] = None,
    target_id: int | None = None,
    since: Annotated[date | None, Query(description="From this day (IST)")] = None,
    until: Annotated[date | None, Query(description="Up to and including this day (IST)")] = None,
    requests: Annotated[bool, Query(description="Also every request (each change and sensitive look)")] = True,
    before_id: Annotated[int | None, Query(description="For paging: entries older than this id")] = None,
    limit: Annotated[int, Query(ge=1, le=500)] = 100,
):
    """Newest first. The log can only be read: nobody can change or delete an entry."""
    q = _query(action, contains, actor, target_type, target_id, since, until, requests)
    if before_id is not None:
        q = q.where(AuditLog.id < before_id)
    rows = db.execute(q.order_by(AuditLog.id.desc()).limit(limit)).all()
    return [_entry(a, email) for a, email in rows]


@router.get("/export")
def export_audit(
    _: Auditor,
    db: DbSession,
    action: Annotated[str | None, Query(max_length=60)] = None,
    contains: Annotated[str | None, Query(max_length=60)] = None,
    actor: Annotated[str | None, Query(max_length=120)] = None,
    target_type: Annotated[str | None, Query(max_length=40)] = None,
    target_id: int | None = None,
    since: date | None = None,
    until: date | None = None,
    requests: bool = True,
):
    """The same filters as the list, as a CSV file (opens in Excel), newest first, up to 50,000 entries."""
    q = _query(action, contains, actor, target_type, target_id, since, until, requests)
    rows = db.execute(q.order_by(AuditLog.id.desc()).limit(50_000)).all()
    out = io.StringIO()
    out.write("﻿")  # Excel reads UTF-8 (Telugu names) correctly with this mark
    w = csv.writer(out)
    w.writerow(["id", "time (IST)", "who", "farmer id", "action", "target", "target id", "ip", "detail"])
    for a, email in rows:
        e = _entry(a, email)
        stamp = e.created_at if e.created_at.tzinfo else e.created_at.replace(tzinfo=UTC)
        w.writerow(
            [
                e.id,
                stamp.astimezone(IST).strftime("%Y-%m-%d %H:%M:%S"),
                e.actor_email or "",
                e.farmer_id or "",
                e.action,
                e.target_type,
                e.target_id or "",
                e.ip or "",
                json.dumps(e.detail, ensure_ascii=False),
            ]
        )
    name = f"audit-log-{date.today().isoformat()}.csv"
    return Response(
        out.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{name}"', "Cache-Control": "no-store"},
    )
