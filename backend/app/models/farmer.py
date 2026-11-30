from datetime import datetime

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin


class Farmer(TimestampMixin, Base):
    __tablename__ = "farmers"

    id: Mapped[int] = mapped_column(primary_key=True)
    phone: Mapped[str] = mapped_column(String(16), unique=True, index=True)  # E.164, e.g. +919876543210
    name: Mapped[str | None] = mapped_column(String(120))
    preferred_language: Mapped[str] = mapped_column(String(5), default="te")

    state: Mapped[str | None] = mapped_column(String(40))  # "AP" | "TG"
    district: Mapped[str | None] = mapped_column(String(80))
    mandal: Mapped[str | None] = mapped_column(String(80))
    village: Mapped[str | None] = mapped_column(String(120))
    village_code: Mapped[int | None] = mapped_column(Integer, index=True)  # LGD code, when matched to the list
    latitude: Mapped[float | None] = mapped_column(Float)
    longitude: Mapped[float | None] = mapped_column(Float)

    primary_crop_code: Mapped[str | None] = mapped_column(ForeignKey("crops.code"))

    # From farmer lists Annadata imports (Kisan Sabha cards and similar). Aadhaar is stored encrypted.
    card_number: Mapped[str | None] = mapped_column(String(40), unique=True)
    family_members: Mapped[int | None] = mapped_column(Integer)
    problems: Mapped[str | None] = mapped_column(Text)  # what the farmer said they struggle with
    pesticide_company: Mapped[str | None] = mapped_column(String(160))
    aadhaar_enc: Mapped[str | None] = mapped_column(Text)
    aadhaar_hash: Mapped[str | None] = mapped_column(String(64), index=True)  # to find the same number twice
    aadhaar_valid: Mapped[bool | None] = mapped_column(Boolean)  # passes the Aadhaar check digit
    source: Mapped[str] = mapped_column(String(10), default="app", server_default="app")  # app | import
    # Imported without a usable phone (missing, invalid, shared with another farmer): `phone` holds a placeholder
    # (NO_LOGIN_PREFIX…) until an admin sets the real number; this says why.
    phone_note: Mapped[str | None] = mapped_column(String(200))
    # An imported farmer said "Yes, this is me" in the app (until then the app asks).
    confirmed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Demo password login only (settings.demo_password_login). Argon2 hash; null → the demo default password.
    password_hash: Mapped[str | None] = mapped_column(String(255))
    # DEV_SHOW_PASSWORDS only: the demo password, encrypted, so the Super Admin can read it.
    password_view_enc: Mapped[str | None] = mapped_column(Text)
    # Demo only: a farmer who registered with a name instead of a phone logs in with this (lower case, single spaces;
    # see services/auth.username_key). Their `phone` is then a placeholder starting with NAME_ACCOUNT_PREFIX.
    username: Mapped[str | None] = mapped_column(String(60), unique=True, index=True)
    import_id: Mapped[int | None] = mapped_column(ForeignKey("farmer_imports.id", ondelete="SET NULL"))

    # Set by an Annadata admin. A blocked farmer can't log in or use the app until unblocked.
    blocked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    blocked_reason: Mapped[str | None] = mapped_column(String(300))
    # "Sign out of all phones": access tokens issued before this stop working at once.
    sessions_revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    fields: Mapped[list["Field"]] = relationship(  # noqa: F821
        back_populates="farmer", cascade="all, delete-orphan", passive_deletes=True
    )
