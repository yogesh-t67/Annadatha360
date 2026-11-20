"""Annadata Aadhaar Scan: the server for the staff scanner app and the admin website.

Runs on its own, with its own database. The admin website is served from /admin when it has been built
(admin/dist, copied into the image as /app/admin).
"""

import logging
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import func, select, text
from sqlalchemy.exc import IntegrityError

from app import crypto
from app.config import get_settings
from app.db import session_factory
from app.errors import register_error_handlers
from app.models import User
from app.routers import admin, auth, records, scan
from app.security import hash_password

log = logging.getLogger("aadhaar_scan")
ADMIN_SITE = Path(__file__).resolve().parent.parent / "admin"


def create_first_admin() -> None:
    s = get_settings()
    with session_factory()() as db:
        if (db.scalar(select(func.count(User.id))) or 0) > 0:
            return
        username = (s.first_admin_username or s.first_admin_email).strip().lower()
        if not (username and s.first_admin_password):
            log.warning("No users yet: set FIRST_ADMIN_USERNAME and FIRST_ADMIN_PASSWORD to create the first admin")
            return
        db.add(
            User(
                name=s.first_admin_name,
                username=username,
                role="admin",
                password_hash=hash_password(s.first_admin_password),
                must_change_password=False,
            )
        )
        try:
            db.commit()
        except IntegrityError:  # another worker created it at the same moment
            db.rollback()
            return
        log.warning("Created the first admin %s", username)


@asynccontextmanager
async def lifespan(_: FastAPI):
    s = get_settings()
    crypto.check_keys()
    if not s.is_dev and (s.jwt_secret == "dev-only-change-me" or len(s.jwt_secret) < 32):
        raise RuntimeError("Set JWT_SECRET to a random value of at least 32 characters")
    create_first_admin()
    yield


def create_app() -> FastAPI:
    s = get_settings()
    app = FastAPI(
        title="Annadata Aadhaar Scan",
        lifespan=lifespan,
        docs_url="/api/docs" if s.is_dev else None,
        redoc_url=None,
        openapi_url="/api/openapi.json" if s.is_dev else None,
    )
    register_error_handlers(app)
    if s.cors_origins:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=[o.strip() for o in s.cors_origins.split(",") if o.strip()],
            allow_methods=["*"],
            allow_headers=["*"],
        )

    @app.middleware("http")
    async def no_store(request: Request, call_next):
        response = await call_next(request)
        if request.url.path.startswith("/api/"):
            response.headers["Cache-Control"] = "no-store"  # personal data must not sit in any cache
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["X-Frame-Options"] = "DENY"
        return response

    for r in (auth.router, scan.router, records.router, admin.router):
        app.include_router(r)

    @app.get("/health", include_in_schema=False)
    def health():
        with session_factory()() as db:
            db.execute(text("select 1"))
        return {"ok": True}

    if ADMIN_SITE.is_dir():
        app.mount("/admin/assets", StaticFiles(directory=ADMIN_SITE / "assets"), name="admin-assets")

        @app.get("/admin/{path:path}", include_in_schema=False)
        def admin_site(path: str):
            file = (ADMIN_SITE / path).resolve()
            if path and file.is_file() and ADMIN_SITE in file.parents:
                return FileResponse(file)
            return FileResponse(ADMIN_SITE / "index.html")  # the website handles its own pages

        @app.get("/", include_in_schema=False)
        def home():
            return RedirectResponse("/admin/")

    return app


app = create_app()
