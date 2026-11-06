from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, LargeBinary, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, JSONType
from app.modules.iam.models import new_public_id


class IdRecord(Base):
    """A person's ID details as checked and saved by an admin.

    NEVER the full Aadhaar number: only its last 4 digits (UIDAI's own masking). The PAN and the photo from the
    Aadhaar QR are encrypted. Saved only with the person's consent; deleted for real (not hidden) when erased.
    """

    __tablename__ = "id_records"

    id: Mapped[int] = mapped_column(primary_key=True)
    public_id: Mapped[str] = mapped_column(String(36), unique=True, default=new_public_id)
    full_name: Mapped[str] = mapped_column(String(120), index=True)
    father_name: Mapped[str | None] = mapped_column(String(120))
    dob: Mapped[str | None] = mapped_column(String(10))  # DD-MM-YYYY, or YYYY when only the year is printed
    gender: Mapped[str | None] = mapped_column(String(15))
    address: Mapped[str | None] = mapped_column(Text)
    district: Mapped[str | None] = mapped_column(String(80))
    state: Mapped[str | None] = mapped_column(String(80))
    pincode: Mapped[str | None] = mapped_column(String(10))
    aadhaar_last4: Mapped[str | None] = mapped_column(String(4), index=True)
    # Aadhaar QR check, from the server's own signed receipt (never the app's word): verified | not_verified |
    # unsigned; None when no QR was scanned.
    aadhaar_check: Mapped[str | None] = mapped_column(String(15))
    aadhaar_signed_by: Mapped[str | None] = mapped_column(String(120))
    qr_mismatch: Mapped[bool] = mapped_column(Boolean, default=False)  # printed card disagreed with its own QR
    pan_encrypted: Mapped[str | None] = mapped_column(Text)
    pan_masked: Mapped[str | None] = mapped_column(String(10))
    photo_encrypted: Mapped[bytes | None] = mapped_column(LargeBinary)  # PNG from the Aadhaar QR
    # Where each field came from: aadhaar_qr (UIDAI-signed, unchanged) | aadhaar_qr_edited | aadhaar_front |
    # aadhaar_back | pan | typed
    field_sources: Mapped[dict] = mapped_column(JSONType, default=dict)
    notes: Mapped[str | None] = mapped_column(Text)
    consent_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    created_by_id: Mapped[int | None] = mapped_column(ForeignKey("erp_users.id", ondelete="SET NULL"), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)
