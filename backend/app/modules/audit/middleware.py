"""Every action in the audit log: each change (POST / PUT / PATCH / DELETE) and each look at sensitive data.

Endpoints keep writing their own detailed entries (audit.service.record, e.g. "erp.vendor.approve" with the
reason); this adds one entry per request on top, so nothing is missed: who (ERP account or farmer), what (method and
route), the values sent (never passwords, codes or tokens), the result (status) and the address.

Not logged, to keep the log readable: token refreshes, the assistant and voice (farmers' questions), price previews,
and plain page reads. Logging never breaks the request it describes: a failure is only written to the server log.
"""

import json
import logging
import re
from typing import Any

from starlette.requests import Request
from starlette.routing import Match
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.db.session import get_db
from app.models import AuditLog
from app.modules.audit.service import client_ip

log = logging.getLogger("annadata.audit")

API = "/api/v1"
WRITE_METHODS = {"POST", "PUT", "PATCH", "DELETE"}
MAX_BODY = 64 * 1024  # bytes read for the log; bigger requests (uploads) are noted, not stored

# Writes that happen all the time or carry farmers' own questions: not logged.
SKIP = (
    re.compile(r"^/api/v1/(erp/)?auth/refresh$"),
    re.compile(r"^/api/v1/assistant(/|$)"),
    re.compile(r"^/api/v1/tts(/|$)"),
    re.compile(r"^/api/v1/erp/(admin/)?promotions/quote$"),
)

# Reads of sensitive data: logged like changes (route templates, without /api/v1).
SENSITIVE_READS = {
    "/erp/documents/{document_id}",
    "/erp/files/{token}",
    "/erp/admin/farmers",
    "/erp/admin/farmers/{farmer_id}",
    "/erp/admin/farmers/{farmer_id}/conversation",
    "/erp/admin/farmers/{farmer_id}/photos/{photo_id}",
    "/erp/admin/vendors/{vendor_id}",
    "/erp/admin/id-verify/records",
    "/erp/admin/id-verify/records/{public_id}",
    "/erp/audit",
    "/erp/audit/export",
    "/erp/users/{user_id}/password",
    "/erp/vendor-users/{user_id}/password",
    "/erp/admin/farmers/{farmer_id}/password",
}

# Never stored: the value is replaced by "(hidden)". Matched on the key, at any depth.
SECRET_KEYS = re.compile(
    r"pass(word)?|token|^code$|^otp$|secret|credential|captcha|account_number|aadhaar|cvv|card_number",
    re.IGNORECASE,
)
# Requests whose body is all sensitive (ID cards): only that a request was made is logged.
NO_BODY = re.compile(r"^/erp/admin/id-verify/")


def _clean(value: Any, depth: int = 0) -> Any:
    if depth > 4:
        return "…"
    if isinstance(value, dict):
        return {
            k: "(hidden)" if SECRET_KEYS.search(str(k)) else _clean(v, depth + 1) for k, v in list(value.items())[:40]
        }
    if isinstance(value, list):
        return [_clean(v, depth + 1) for v in value[:20]] + (["…"] if len(value) > 20 else [])
    if isinstance(value, str) and len(value) > 300:
        return value[:300] + "…"
    return value


def _route_template(app, scope: Scope) -> str | None:
    for route in getattr(app, "routes", []):
        match, _ = route.matches(scope)
        if match == Match.FULL:
            return getattr(route, "path", None)
    return None


class AuditMiddleware:
    def __init__(self, app: ASGIApp, fastapi_app) -> None:
        self.app = app
        self.fastapi_app = fastapi_app  # for the route templates and the (test) database

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or not scope["path"].startswith(API + "/"):
            await self.app(scope, receive, send)
            return
        method = scope["method"]
        path = scope["path"]
        if method in WRITE_METHODS and any(p.match(path) for p in SKIP):
            await self.app(scope, receive, send)
            return

        body = bytearray()
        too_big = False

        async def receive_and_keep() -> Message:
            nonlocal too_big
            message = await receive()
            if message["type"] == "http.request" and not too_big:
                chunk = message.get("body", b"")
                if len(body) + len(chunk) > MAX_BODY:
                    too_big = True
                else:
                    body.extend(chunk)
            return message

        status = 500

        async def send_and_note(message: Message) -> None:
            nonlocal status
            if message["type"] == "http.response.start":
                status = message["status"]
            await send(message)

        try:
            await self.app(scope, receive_and_keep, send_and_note)
        finally:
            try:
                self._record(scope, method, status, bytes(body), too_big)
            except Exception:  # never let the log break the request it describes
                log.exception("audit entry not written for %s %s", method, path)

    def _record(self, scope: Scope, method: str, status: int, body: bytes, too_big: bool) -> None:
        template = _route_template(self.fastapi_app, scope) or scope["path"]
        route = template.removeprefix(API)
        if method not in WRITE_METHODS and route not in SENSITIVE_READS:
            return
        if status == 404 and template == scope["path"]:
            return  # no such endpoint: not an action

        request = Request(scope)
        state = scope.get("state") or {}
        detail: dict[str, Any] = {"status": status, "route": route}
        params = {k: v for k, v in (scope.get("path_params") or {}).items() if not SECRET_KEYS.search(k)}
        if params:
            detail["params"] = params
        if state.get("audit_farmer_id"):
            detail["farmer_id"] = state["audit_farmer_id"]
        if request.query_params:
            detail["query"] = _clean(dict(request.query_params))
        content_type = request.headers.get("content-type", "")
        if NO_BODY.match(route):
            pass
        elif too_big:
            detail["body"] = "(too large to keep)"
        elif body and "json" in content_type:
            try:
                detail["body"] = _clean(json.loads(body))
            except ValueError:
                detail["body"] = "(not JSON)"
        elif body and "multipart" in content_type:
            detail["body"] = "(file upload)"

        target_id = next((int(v) for v in params.values() if str(v).isdigit()), None)
        entry = AuditLog(
            actor_user_id=state.get("audit_user_id"),
            ip=client_ip(request),
            action=f"{method} {route}"[:60],
            target_type="request",
            target_id=target_id,
            detail=detail,
        )
        get = self.fastapi_app.dependency_overrides.get(get_db, get_db)
        sessions = get()
        db = next(sessions)
        try:
            db.add(entry)
            db.commit()
        finally:
            sessions.close()
