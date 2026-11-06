"""Approved vendors asking to sell more (pesticides, drone spraying, …), with the licences that needs.

A request is a pending vendor_capabilities row on an approved vendor, plus a pending_review licence (with no
renews_id) for each licence the new offering needs that the vendor doesn't hold. Annadata approves or refuses the
offering and its new licences together; until then nothing changes for what the vendor already sells.
"""

from datetime import date

from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.core.security import utcnow
from app.modules.vendors import licences, rules
from app.modules.vendors.models import Vendor, VendorCapability, VendorLicence


def is_request(vendor: Vendor, cap: VendorCapability) -> bool:
    return cap.status == "pending" and vendor.status in ("approved", "suspended")


def requests(vendor: Vendor) -> list[VendorCapability]:
    return [c for c in vendor.capabilities if is_request(vendor, c)]


def needed_licences(vendor: Vendor, codes: list[str], on: date | None = None) -> dict[str, str]:
    """Licence type → offering name, for licences these offerings need that the vendor doesn't hold today."""
    out: dict[str, str] = {}
    for code in codes:
        for licence_type in licences.required_licences(vendor, code):
            if licences.current_licence(vendor, licence_type, on) is None:
                out.setdefault(licence_type, rules.CAPABILITIES[code].name)
    return out


def new_licences_for(vendor: Vendor, code: str) -> list[VendorLicence]:
    """The licences sent with a request for this offering, still waiting for Annadata."""
    types = set(licences.required_licences(vendor, code))
    return [
        lic
        for lic in vendor.licences
        if lic.status == "pending_review" and lic.renews_id is None and lic.licence_type in types
    ]


def request_for_licence(vendor: Vendor, licence: VendorLicence) -> VendorCapability | None:
    """The offering request a new licence came with, if any (it is then checked with that request)."""
    if licence.status != "pending_review" or licence.renews_id is not None:
        return None
    return next(
        (c for c in requests(vendor) if licence.licence_type in licences.required_licences(vendor, c.code)), None
    )


def ask(
    vendor: Vendor,
    codes: list[str],
    labour_team_size: int | None,
    new_licences: list[tuple[str, str, str | None, date | None, date, int]],
) -> None:
    """codes: offerings to add · new_licences: (type, number, authority, valid_from, valid_until, document id)."""
    if vendor.status == "suspended":
        raise AppError(409, "vendor_suspended", "Your account is suspended. Contact Annadata first.")
    if vendor.status != "approved":
        raise AppError(409, "not_approved_yet", "Add what you offer to your application instead")
    errors: dict[str, str] = {}
    have = {c.code: c for c in vendor.capabilities}
    wanted = list(dict.fromkeys(codes))
    if not wanted:
        errors["codes"] = "Choose at least one thing to sell"
    for code in wanted:
        if code not in rules.CAPABILITIES:
            errors["codes"] = f"Unknown offering: {code}"
        elif code in have and have[code].status == "approved":
            errors["codes"] = f"You already sell {rules.CAPABILITIES[code].name}"
        elif code in have and have[code].status == "pending":
            errors["codes"] = f"Annadata is already checking {rules.CAPABILITIES[code].name}"
    if "labour" in wanted:
        team = labour_team_size or vendor.labour_team_size
        if not team:
            errors["labour_team_size"] = "How many workers are in your labour team?"
        else:
            vendor.labour_team_size = team
    if errors:
        raise AppError(422, "invalid_request", "Some details need fixing", errors)

    # Licences already sent and waiting (a renewal, or another request) count as sent.
    waiting = {lic.licence_type for lic in vendor.licences if lic.status == "pending_review"}
    needed = {t: name for t, name in needed_licences(vendor, wanted).items() if t not in waiting}
    given = {}
    today = rules.today()
    for licence_type, number, authority, valid_from, valid_until, doc_id in new_licences:
        key = f"licences.{licence_type}"
        if licence_type not in needed:
            errors[key] = "This licence isn't needed for what you chose"
        elif licence_type in given:
            errors[key] = "Add each licence once"
        elif valid_until <= today:
            errors[key] = "This licence has already expired"
        elif valid_from is not None and valid_from > valid_until:
            errors[key] = "'Valid from' is after 'valid until'"
        given[licence_type] = (number, authority, valid_from, valid_until, doc_id)
    for licence_type, offering in needed.items():
        if licence_type not in given:
            errors[f"licences.{licence_type}"] = f"{rules.LICENCE_TYPES[licence_type]} is needed for {offering}"
    if errors:
        raise AppError(422, "invalid_request", "Some details need fixing", errors)

    now = utcnow()
    for licence_type, (number, authority, valid_from, valid_until, doc_id) in given.items():
        vendor.licences.append(
            VendorLicence(
                vendor_id=vendor.id,
                licence_type=licence_type,
                number=number.strip().upper(),
                issuing_authority=(authority or "").strip() or None,
                valid_from=valid_from,
                valid_until=valid_until,
                document_id=doc_id,
                status="pending_review",
            )
        )
    for code in wanted:
        cap = have.get(code)  # one refused before can be asked for again
        if cap is None:
            cap = VendorCapability(code=code)
            vendor.capabilities.append(cap)
        cap.status, cap.requested_at = "pending", now
        cap.reviewed_at = cap.reviewed_by_id = cap.review_reason = None


def _request(vendor: Vendor, code: str) -> VendorCapability:
    cap = next((c for c in vendor.capabilities if c.code == code), None)
    if cap is None or not is_request(vendor, cap):
        raise AppError(409, "not_pending", "This vendor isn't waiting for a decision on that")
    return cap


def approve(db: Session, vendor: Vendor, code: str, actor_id: int, documents_checked: bool) -> VendorCapability:
    cap = _request(vendor, code)
    new = new_licences_for(vendor, code)
    if new and not documents_checked:
        raise AppError(422, "checks_required", "Confirm that you checked the uploaded licence copies")
    for lic in new:
        licences.approve_renewal(db, lic, actor_id, documents_checked=True)
    missing = needed_licences(vendor, [code])
    if missing:
        names = ", ".join(rules.LICENCE_TYPES[t] for t in missing)
        raise AppError(409, "licence_missing", f"The vendor doesn't hold a valid {names}. Check its renewal first.")
    cap.status = "approved"
    cap.reviewed_at, cap.reviewed_by_id, cap.review_reason = utcnow(), actor_id, None
    return cap


def reject(vendor: Vendor, code: str, actor_id: int, reason: str) -> VendorCapability:
    cap = _request(vendor, code)
    others = [c.code for c in requests(vendor) if c is not cap]
    for lic in new_licences_for(vendor, code):
        if not any(lic.licence_type in licences.required_licences(vendor, o) for o in others):
            licences.reject_renewal(lic, actor_id, reason)
    cap.status = "rejected"
    cap.reviewed_at, cap.reviewed_by_id, cap.review_reason = utcnow(), actor_id, reason
    return cap
