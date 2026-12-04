from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Request, Response, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.api.deps import DbSession
from app.core.config import get_settings
from app.modules.audit.service import client_ip, record
from app.modules.documents.models import ErpDocument
from app.modules.iam import service as iam_service
from app.modules.iam.deps import CurrentPrincipal, Principal, require
from app.modules.iam.permissions import P
from app.modules.iam.router import Email, open_session, send_verification
from app.modules.iam.schemas import SessionOut
from app.modules.vendors import review, rules, service
from app.modules.vendors.models import AREAS_EDITABLE_STATUSES, EDITABLE_STATUSES, Vendor
from app.modules.vendors.schemas import (
    AreaOut,
    BankIn,
    BankOut,
    CapabilitiesIn,
    CapabilityOut,
    DocumentRef,
    GoogleIn,
    LicenceIn,
    LicenceOut,
    ProfileIn,
    RegisterIn,
    ServiceAreasIn,
    VendorOut,
)
from app.modules.vendors.verification import KycVerifier, Lookups, get_kyc_verifier, get_lookups
from app.services.captcha import Captcha, get_captcha
from app.services.google_auth import GoogleVerifier, get_google

router = APIRouter(prefix="/erp", tags=["erp-vendor"])

Editor = Annotated[Principal, Depends(require(P.VENDOR_PROFILE_EDIT))]
Submitter = Annotated[Principal, Depends(require(P.VENDOR_KYC_SUBMIT))]
Lookup = Annotated[Lookups, Depends(get_lookups)]
Verifier = Annotated[KycVerifier, Depends(get_kyc_verifier)]


def vendor_out(db: Session, vendor: Vendor) -> VendorOut:
    docs = service.documents_by_id(db, vendor)

    def ref(doc_id: int | None) -> DocumentRef | None:
        doc: ErpDocument | None = docs.get(doc_id) if doc_id is not None else None
        return DocumentRef(id=doc.public_id, kind=doc.kind, filename=doc.original_filename) if doc else None

    bank = vendor.bank_account
    today = rules.today()
    return VendorOut(
        id=vendor.public_id,
        kind=vendor.kind,
        status=vendor.status,
        editable=vendor.status in EDITABLE_STATUSES,
        areas_editable=vendor.status in AREAS_EDITABLE_STATUSES,
        trade_name=vendor.trade_name,
        legal_name=vendor.legal_name,
        business_type=vendor.business_type,
        gstin=vendor.gstin,
        gstin_verified=vendor.gstin_verified_at is not None,
        gst_certificate_document=ref(vendor.gst_certificate_doc_id),
        pan=vendor.pan,
        pan_card_document=ref(vendor.pan_card_doc_id),
        address_line=vendor.address_line,
        state=vendor.state,
        district_code=vendor.district_code,
        pincode=vendor.pincode,
        postal_district=vendor.postal_district,
        is_manufacturer=vendor.is_manufacturer,
        factory_address_line=vendor.factory_address_line,
        factory_state=vendor.factory_state,
        factory_district_code=vendor.factory_district_code,
        factory_pincode=vendor.factory_pincode,
        contact_phone=vendor.contact_phone,
        contact_email=vendor.contact_email,
        labour_team_size=vendor.labour_team_size,
        capabilities=[
            CapabilityOut(
                code=c.code,
                name=rules.CAPABILITIES[c.code].name,
                status=c.status,
                requested_at=c.requested_at,
                review_reason=c.review_reason,
            )
            for c in vendor.capabilities
            if not rules.CAPABILITIES[c.code].retired
        ],
        service_areas=[
            AreaOut(
                code=a.district_code,
                name=rules.DISTRICT_CODES[a.district_code][0],
                state=rules.DISTRICT_CODES[a.district_code][1],
            )
            for a in vendor.service_areas
            if a.district_code in rules.DISTRICT_CODES
        ],
        bank_account=BankOut(
            holder_name=bank.holder_name,
            ifsc=bank.ifsc,
            account_masked="XXXXXX" + bank.account_last4,
            bank_name=bank.bank_name,
            branch=bank.branch,
            cheque_document=ref(bank.cheque_doc_id),
            verified=bank.verified_at is not None,
        )
        if bank
        else None,
        licences=[
            LicenceOut(
                id=lic.public_id,
                licence_type=lic.licence_type,
                licence_name=lic.other_name or rules.LICENCE_TYPES.get(lic.licence_type, lic.licence_type),
                number=lic.number,
                issuing_authority=lic.issuing_authority,
                valid_from=lic.valid_from,
                valid_until=lic.valid_until,
                expired=lic.valid_until <= today,
                document=ref(lic.document_id),
                other_name=lic.other_name,
                test_report=ref(lic.test_report_doc_id),
                status=lic.status,
                days_left=(lic.valid_until - today).days,
                review_reason=lic.review_reason,
                is_renewal=lic.renews_id is not None,
            )
            for lic in vendor.licences
        ],
        missing=service.missing_items(vendor),
        submitted_at=vendor.submitted_at,
        rejection_reason=vendor.rejection_reason,
    )


def saved(db, principal: Principal, vendor: Vendor, request: Request, action: str, **detail) -> VendorOut:
    record(db, action, "vendor", vendor.id, actor_id=principal.user.id, request=request, **detail)
    db.commit()
    db.refresh(vendor)
    return vendor_out(db, vendor)


# ---------- Public ----------


@router.get("/vendor-options")
def vendor_options():
    """Everything the registration form needs to show its choices."""
    return {
        "capabilities": [
            {"code": c.code, "name": c.name, "group": c.group, "licences": list(c.licences)}
            for c in rules.CAPABILITIES.values()
            if not c.retired
        ],
        "licence_types": {k: v for k, v in rules.LICENCE_TYPES.items() if k not in rules.RETIRED_LICENCE_TYPES},
        "contract_labour_threshold": rules.CONTRACT_LABOUR_THRESHOLD,
        "business_types": list(rules.BUSINESS_TYPES),
        "districts": [{"code": code, "name": n, "state": s} for code, (n, s) in rules.DISTRICT_CODES.items()],
    }


class SignedIn(BaseModel):
    """After sign-up or Google: logged in (done), the authenticator code is needed (mfa / mfa_setup), or — Google
    only — a new person whose business details the form must ask for first (register)."""

    stage: Literal["done", "mfa", "mfa_setup", "register"]
    session: SessionOut | None = None
    mfa_token: str | None = None
    email: str | None = None  # register: from Google, shown on the form
    full_name: str | None = None


def _signed_in(db, user, request: Request, mail, method: str, mfa_setup: bool) -> SignedIn:
    if user.totp_enabled_at is not None:
        db.commit()
        return SignedIn(stage="mfa", mfa_token=iam_service.create_mfa_token(user))
    if mfa_setup:
        db.commit()
        return SignedIn(stage="mfa_setup", mfa_token=iam_service.create_mfa_token(user))
    return SignedIn(stage="done", session=open_session(db, user, request, method, mail))


@router.post("/vendors/register", status_code=status.HTTP_202_ACCEPTED, response_model=SignedIn | dict)
def register(
    body: RegisterIn,
    db: DbSession,
    request: Request,
    response: Response,
    mail: Email,
    captcha: Annotated[Captcha, Depends(get_captcha)],
):
    """With a password: the account is ready and the vendor is logged in (201). Without (older flow): always the
    same answer and an email link to set the password, so the form can't be used to find out which emails exist."""
    captcha.verify(body.captcha_token, client_ip(request))
    if body.password is not None:
        user = service.register_with_password(db, body, client_ip(request))
        record(db, "erp.vendor.register", "erp_user", user.id, actor_id=user.id, request=request, kind=body.kind)
        response.status_code = status.HTTP_201_CREATED
        out = _signed_in(db, user, request, mail, "password", get_settings().erp_mfa_required)
        send_verification(db, user, mail)  # they can start the application now; Submit waits for the email check
        return out
    created = service.register(db, body, client_ip(request))
    if created is None:
        db.commit()
        mail.send(
            body.email,
            "Annadata 360: you already have an account",
            "Someone (hopefully you) tried to register this email again.\n"
            "Log in instead, or use 'Forgot password' if you can't remember it.",
        )
    else:
        user, link = created
        record(db, "erp.vendor.register", "erp_user", user.id, actor_id=user.id, request=request, kind=body.kind)
        db.commit()
        hours = get_settings().erp_invite_ttl_hours
        mail.send(
            user.email,
            "Verify your email for Annadata 360",
            f"Welcome, {user.full_name}!\nConfirm your email and set your password here "
            f"(link works once, for {hours} hours):\n{link}",
        )
    return {"message": "Check your email for a link to continue."}


@router.post("/auth/google", response_model=SignedIn)
def google_sign_in(
    body: GoogleIn,
    db: DbSession,
    request: Request,
    mail: Email,
    google: Annotated[GoogleVerifier, Depends(get_google)],
):
    """'Continue with Google' for vendors: logs in, or signs up a new vendor (send the business details too).
    Google has already confirmed the email, so no email link and no authenticator set-up are needed."""
    person = google.verify(body.credential)
    iam_service.count_public_request(db, person.email, client_ip(request), "google")
    user, created = service.google_account(db, person, body)
    if user is None:
        db.commit()
        return SignedIn(stage="register", email=person.email, full_name=person.name)
    if created:
        record(db, "erp.vendor.register", "erp_user", user.id, actor_id=user.id, request=request, method="google")
    return _signed_in(db, user, request, mail, "google", mfa_setup=False)


# ---------- My application ----------


@router.get("/vendor", response_model=VendorOut)
def get_my_vendor(principal: CurrentPrincipal, db: DbSession):
    out = vendor_out(db, service.my_vendor(db, principal))
    if not principal.has(P.VENDOR_PROFILE_EDIT):
        # Vendor staff manage products only: no tax IDs, bank account or KYC documents (Team page promise).
        out = out.model_copy(
            update={
                "gstin": None,
                "pan": None,
                "gst_certificate_document": None,
                "pan_card_document": None,
                "bank_account": None,
            }
        )
    return out


@router.put("/vendor/profile", response_model=VendorOut)
def put_profile(body: ProfileIn, principal: Editor, db: DbSession, request: Request, lookups: Lookup):
    vendor = service.editable_vendor(db, principal)
    service.update_profile(db, principal, vendor, body, lookups)
    return saved(db, principal, vendor, request, "erp.vendor.profile.update")


@router.put("/vendor/capabilities", response_model=VendorOut)
def put_capabilities(body: CapabilitiesIn, principal: Editor, db: DbSession, request: Request):
    vendor = service.editable_vendor(db, principal)
    service.update_capabilities(db, principal, vendor, body)
    return saved(db, principal, vendor, request, "erp.vendor.capabilities.update", codes=sorted(set(body.codes)))


@router.put("/vendor/service-areas", response_model=VendorOut)
def put_service_areas(body: ServiceAreasIn, principal: Editor, db: DbSession, request: Request):
    """Also after approval. A district taken off is taken off the vendor's listings too."""
    vendor = service.areas_vendor(db, principal)
    service.update_service_areas(db, principal, vendor, body.district_codes)
    return saved(db, principal, vendor, request, "erp.vendor.areas.update", count=len(set(body.district_codes)))


@router.put("/vendor/bank-account", response_model=VendorOut)
def put_bank(body: BankIn, principal: Editor, db: DbSession, request: Request, lookups: Lookup):
    vendor = service.editable_vendor(db, principal)
    service.update_bank(db, principal, vendor, body, lookups)
    return saved(db, principal, vendor, request, "erp.vendor.bank.update")  # never log the account number


@router.post("/vendor/licences", response_model=VendorOut, status_code=status.HTTP_201_CREATED)
def add_licence(body: LicenceIn, principal: Editor, db: DbSession, request: Request):
    vendor = service.editable_vendor(db, principal)
    service.save_licence(db, principal, vendor, body)
    return saved(db, principal, vendor, request, "erp.vendor.licence.add", licence_type=body.licence_type)


@router.put("/vendor/licences/{licence_id}", response_model=VendorOut)
def update_licence(licence_id: str, body: LicenceIn, principal: Editor, db: DbSession, request: Request):
    vendor = service.editable_vendor(db, principal)
    service.save_licence(db, principal, vendor, body, service.get_licence(vendor, licence_id))
    return saved(db, principal, vendor, request, "erp.vendor.licence.update", licence_type=body.licence_type)


@router.delete("/vendor/licences/{licence_id}", response_model=VendorOut)
def delete_licence(licence_id: str, principal: Editor, db: DbSession, request: Request):
    vendor = service.editable_vendor(db, principal)
    licence = service.get_licence(vendor, licence_id)
    vendor.licences.remove(licence)
    return saved(db, principal, vendor, request, "erp.vendor.licence.delete", licence_type=licence.licence_type)


@router.post("/vendor/submit", response_model=VendorOut)
def submit(principal: Submitter, db: DbSession, request: Request, mail: Email, verifier: Verifier):
    vendor = service.editable_vendor(db, principal)
    service.submit(db, principal, vendor)
    service.run_kyc_checks(db, vendor, verifier)
    if get_settings().vendor_auto_approve:
        review.auto_approve(db, vendor)
        record(db, "erp.vendor.auto_approve", "vendor", vendor.id, request=request)
    out = saved(db, principal, vendor, request, "erp.vendor.submit")
    if vendor.status == "approved":
        mail.send(
            principal.user.email,
            "Annadata 360: application approved",
            f"{vendor.trade_name} is approved on Annadata 360. You can now add your products and services.",
        )
    else:
        mail.send(
            principal.user.email,
            "Annadata 360: application received",
            f"Thank you. We have received the application for {vendor.trade_name} and will review it soon.",
        )
    return out
