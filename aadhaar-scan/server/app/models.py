"""Tables. Personal details are stored encrypted (app/crypto.py); only what is needed to list and search records
is kept readable: name, last 4 digits, gender, district, state.
"""

import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, LargeBinary, String, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base, JSONType


def new_public_id() -> str:
    return str(uuid.uuid4())


class User(Base):
    """A staff member who scans cards, or an admin."""

    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    public_id: Mapped[str] = mapped_column(String(36), unique=True, default=new_public_id)
    name: Mapped[str] = mapped_column(String(120))
    username: Mapped[str] = mapped_column(String(254), unique=True)  # what they log in with; stored lower-case
    phone: Mapped[str | None] = mapped_column(String(20))
    role: Mapped[str] = mapped_column(String(20))  # admin | staff
    password_hash: Mapped[str] = mapped_column(String(255))
    must_change_password: Mapped[bool] = mapped_column(Boolean, default=True)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    # Raised to sign a user out everywhere (turned off, password reset): older tokens stop working.
    token_version: Mapped[int] = mapped_column(Integer, default=0)
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class PermissionOverride(Base):
    """A permission turned on or off for one user, on top of what their role gives."""

    __tablename__ = "permission_overrides"
    __table_args__ = (UniqueConstraint("user_id", "permission"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    permission: Mapped[str] = mapped_column(String(60))
    allowed: Mapped[bool] = mapped_column(Boolean)


class RolePermission(Base):
    """A permission turned on or off for a whole role, replacing the built-in default."""

    __tablename__ = "role_permissions"
    __table_args__ = (UniqueConstraint("role", "permission"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    role: Mapped[str] = mapped_column(String(20))
    permission: Mapped[str] = mapped_column(String(60))
    allowed: Mapped[bool] = mapped_column(Boolean)


class Switch(Base):
    """A feature turned on or off for everyone (see access.SWITCHES)."""

    __tablename__ = "switches"

    key: Mapped[str] = mapped_column(String(60), primary_key=True)
    on: Mapped[bool] = mapped_column(Boolean)
    updated_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class Record(Base):
    """One scanned Aadhaar card."""

    __tablename__ = "records"

    id: Mapped[int] = mapped_column(primary_key=True)
    public_id: Mapped[str] = mapped_column(String(36), unique=True, default=new_public_id)

    # Readable, for lists and search
    name: Mapped[str] = mapped_column(String(160), index=True)
    last4: Mapped[str] = mapped_column(String(4), index=True)
    gender: Mapped[str | None] = mapped_column(String(15))
    district: Mapped[str | None] = mapped_column(String(80), index=True)
    state: Mapped[str | None] = mapped_column(String(80))

    # The full number: encrypted, plus its fingerprint for search and repeat checks
    number_fingerprint: Mapped[str] = mapped_column(String(64), index=True)
    # Encrypted JSON: number, care_of, dob, address, pincode, mobile, notes, sources
    details_enc: Mapped[bytes] = mapped_column(LargeBinary)
    photo_enc: Mapped[bytes | None] = mapped_column(LargeBinary)  # the holder's photo from the QR
    front_enc: Mapped[bytes | None] = mapped_column(LargeBinary)  # the flattened front of the card (JPEG)
    back_enc: Mapped[bytes | None] = mapped_column(LargeBinary)  # the flattened back of the card (JPEG)

    # UIDAI's signature on the QR, as the server itself checked it: verified | not_verified | unsigned | none
    qr_check: Mapped[str] = mapped_column(String(15), default="none")
    qr_signed_by: Mapped[str | None] = mapped_column(String(120))
    qr_mismatch: Mapped[bool] = mapped_column(Boolean, default=False)  # the printed card disagreed with its own QR

    consent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))  # None: not asked
    scanned_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class AuditEvent(Base):
    """Who did what, and when. Never holds an Aadhaar number or other personal details."""

    __tablename__ = "audit_events"

    id: Mapped[int] = mapped_column(primary_key=True)
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)
    actor_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), index=True)
    action: Mapped[str] = mapped_column(String(60), index=True)
    record_id: Mapped[int | None] = mapped_column(Integer, index=True)  # not a foreign key: kept after a delete
    target_user_id: Mapped[int | None] = mapped_column(Integer)
    detail: Mapped[dict] = mapped_column(JSONType, default=dict)
    ip: Mapped[str | None] = mapped_column(String(64))
