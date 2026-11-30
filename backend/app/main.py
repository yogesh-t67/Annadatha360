from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1.router import api_router
from app.core.config import get_settings
from app.core.errors import register_error_handlers
from app.modules.audit.middleware import AuditMiddleware


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(title="Annadata 360 API", version="0.1.0")
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    register_error_handlers(app)
    app.include_router(api_router)
    # Every change and every look at sensitive data goes into the audit log (who, what, when, from where).
    app.add_middleware(AuditMiddleware, fastapi_app=app)

    @app.get("/health", tags=["meta"])
    def health():
        return {"status": "ok"}

    return app


app = create_app()
