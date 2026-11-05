"""Approved vendors asking to sell more (vendor), and Annadata's decision on it (admin)."""

from datetime import date, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import select

from app.api.deps import DbSession
from app.modules.audit.service import record
from app.modules.documents.models import ErpDocument
from app.modules.iam.deps import Principal, require
from app.modules.iam.permissions import P
from app.modules.iam.router import Email
from app.modules.vendors import licences, offerings, rules
from app.modules.vendors.models import Vendor, VendorCapability
from app.modules.vendors.review import get_vendor, owner_emails
from app.modules.vendors.router import Editor, saved
from app.modules.vendors.schemas import OfferingRequestIn, VendorOut
from app.modules.vendors.service import attach_document, my_vendor

router = APIRouter(tags=["erp-offerings"])

Viewer = Annotated[Principal, Depends(require(P.VENDORS_VIEW))]
Reviewer = Annotated[Principal, Depends(require(P.VENDORS_REVIEW))]


# ---------- Vendor ----------


@router.post("/erp/vendor/offerings/requests", response_model=VendorOut, status_code=status.HTTP_201_CREATED)
def ask_to_sell_more(body: OfferingRequestIn, principal: Editor, db: DbSession, request: Request, mail: Email):
    """For approved vendors: start selling something new. Annadata checks it, with any licence it needs, first."""
    vendor = my_vendor(db, principal)
    new = [
        (
            lic.licence_type,
            lic.number,
            lic.issuing_authority,
            lic.valid_from,
            lic.valid_until,
            attach_document(db, principal, vendor, lic.document_id, lic.licence_type),
        )
        for lic in body.licences
    ]
    offerings.ask(vendor, body.codes, body.labour_team_size, new)
    codes = sorted(set(body.codes))
    out = saved(db, principal, vendor, request, "erp.vendor.offerings.request", codes=codes)
    names = ", ".join(rules.CAPABILITIES[c].name for c in codes)
    for email in licences.super_admin_emails(db):
        mail.send(
            email,
            f"New offering to check: {vendor.trade_name}",
            f"{vendor.trade_name} asked to start selling: {names}. Check it in the ERP under Vendors.",
        )
    return out


# ---------- Annadata ----------


class RequestLicence(BaseModel):
    id: str
    licence_type: str
    licence_name: str
    number: str
    issuing_authority: str | None
    valid_from: date | None
    valid_until: date
    document_id: str | None


class OfferingRequestRow(BaseModel):
    vendor_id: str
    vendor_name: str
    code: str
    name: str
    requested_at: datetime | None
    licences: list[RequestLicence]  # new licences sent with it, to check before approving


class OfferingApproveIn(BaseModel):
    documents_checked: bool = False


class OfferingRejectIn(BaseModel):
    reason: str = Field(min_length=10, max_length=2000)


def _rows(db, vendors: list[Vendor]) -> list[OfferingRequestRow]:
    pairs = [(v, c) for v in vendors for c in offerings.requests(v)]
    doc_ids = [lic.document_id for v, c in pairs for lic in offerings.new_licences_for(v, c.code) if lic.document_id]
    docs = (
        {d.id: d.public_id for d in db.scalars(select(ErpDocument).where(ErpDocument.id.in_(doc_ids)))}
        if doc_ids
        else {}
    )
    rows = [
        OfferingRequestRow(
            vendor_id=v.public_id,
            vendor_name=v.trade_name,
            code=c.code,
            name=rules.CAPABILITIES[c.code].name,
            requested_at=c.requested_at,
            licences=[
                RequestLicence(
                    id=lic.public_id,
                    licence_type=lic.licence_type,
                    licence_name=rules.LICENCE_TYPES.get(lic.licence_type, lic.licence_type),
                    number=lic.number,
                    issuing_authority=lic.issuing_authority,
                    valid_from=lic.valid_from,
                    valid_until=lic.valid_until,
                    document_id=docs.get(lic.document_id),
                )
                for lic in offerings.new_licences_for(v, c.code)
            ],
        )
        for v, c in pairs
    ]
    return sorted(rows, key=lambda r: r.requested_at or datetime.min)


@router.get("/erp/admin/offering-requests", response_model=list[OfferingRequestRow])
def list_requests(_: Viewer, db: DbSession):
    """Approved vendors waiting for a decision on something new they want to sell, oldest first."""
    vendors = db.scalars(
        select(Vendor)
        .where(
            Vendor.deleted_at.is_(None),
            Vendor.status.in_(("approved", "suspended")),
            Vendor.id.in_(select(VendorCapability.vendor_id).where(VendorCapability.status == "pending")),
        )
        .order_by(Vendor.id)
    ).all()
    return _rows(db, list(vendors))


@router.post("/erp/admin/vendors/{vendor_id}/offerings/{code}/approve", response_model=list[OfferingRequestRow])
def approve_request(
    vendor_id: str,
    code: str,
    body: OfferingApproveIn,
    principal: Reviewer,
    db: DbSession,
    request: Request,
    mail: Email,
):
    vendor = get_vendor(db, vendor_id, for_update=True)
    offerings.approve(db, vendor, code, principal.user.id, body.documents_checked)
    record(
        db, "erp.vendor.offering.approve", "vendor", vendor.id, actor_id=principal.user.id, request=request, code=code
    )
    db.commit()
    for email in owner_emails(db, vendor):
        mail.send(
            email,
            "Annadata 360: you can now sell more",
            f"Annadata approved {rules.CAPABILITIES[code].name} for {vendor.trade_name}. "
            "You can add those listings in Annadata 360 now.",
        )
    return _rows(db, [vendor])


@router.post("/erp/admin/vendors/{vendor_id}/offerings/{code}/reject", response_model=list[OfferingRequestRow])
def reject_request(
    vendor_id: str, code: str, body: OfferingRejectIn, principal: Reviewer, db: DbSession, request: Request, mail: Email
):
    vendor = get_vendor(db, vendor_id, for_update=True)
    cap = offerings.reject(vendor, code, principal.user.id, body.reason.strip())
    record(
        db, "erp.vendor.offering.reject", "vendor", vendor.id, actor_id=principal.user.id, request=request, code=code
    )
    db.commit()
    for email in owner_emails(db, vendor):
        mail.send(
            email,
            "Annadata 360: request to sell more needs changes",
            f"Annadata didn't approve {rules.CAPABILITIES[code].name} for {vendor.trade_name}:\n\n{cap.review_reason}"
            "\n\nYou can ask again from the Licences page in Annadata 360.",
        )
    return _rows(db, [vendor])
