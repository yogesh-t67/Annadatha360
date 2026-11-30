"""Every ERP permission, and what each built-in role gets.

Roles live in code (reviewed in git, the same on every server); the database only stores who has which role.
The server checks a permission on every request — the web app hiding a button is never the protection.
"""

from dataclasses import dataclass
from enum import StrEnum

from app.core.config import get_settings


class P(StrEnum):
    # Platform (Annadata staff)
    USERS_MANAGE = "users.manage"
    AUDIT_VIEW = "audit.view"
    VENDORS_VIEW = "vendors.view"
    VENDORS_REVIEW = "vendors.review"
    KYC_DOCUMENTS_VIEW = "kyc.documents.view"
    CATALOG_REVIEW = "catalog.review"
    ID_VERIFY = "id.verify"  # read Aadhaar / PAN cards (verify only, nothing stored)
    PROMOTIONS_VIEW = "promotions.view"  # every paid promotion and payment
    PROMOTIONS_RATES = "promotions.rates"  # change the promotion rate card
    PROMOTIONS_REMOVE = "promotions.remove"  # take a paid ad down (kept in the history)
    FARMERS_VIEW = "farmers.view"  # farmers, their farms and history (phone numbers masked)
    FARMERS_CONTACT = "farmers.contact"  # see a farmer's full phone number (each look is logged)
    FARMERS_EDIT = "farmers.edit"  # edit a farmer, change their phone, sign them out, block them
    RULES_MANAGE = "rules.manage"  # the crop rule book: pesticides, waiting periods, crop-stage tips
    PRODUCE_VIEW = "produce.view"  # every crop farmers are selling, and buyers' offers
    PROMOTIONS_MANAGE = "promotions.manage"  # make ads for vendors, record offline payments, pause and edit ads
    PROMOTIONS_APPROVE = "promotions.approve"  # approve an ad before it goes live
    # Vendor portal
    VENDOR_PROFILE_EDIT = "vendor.profile.edit"
    VENDOR_KYC_SUBMIT = "vendor.kyc.submit"
    VENDOR_TEAM_MANAGE = "vendor.team.manage"
    VENDOR_CATALOG_EDIT = "vendor.catalog.edit"
    VENDOR_PROMOTE = "vendor.promote"  # buy promotions (spends money: owner only)
    VENDOR_BUY_CROPS = "vendor.buy_crops"  # see farmers' crops for sale with their Crop Passport, make offers


@dataclass(frozen=True)
class Role:
    code: str
    scope: str  # "platform" (Annadata staff) | "vendor" (a vendor's own people)
    name: str
    permissions: frozenset[P]


_PLATFORM = frozenset(p for p in P if not p.startswith("vendor."))

ROLES: dict[str, Role] = {
    r.code: r
    for r in (
        Role("super_admin", "platform", "Super Admin", _PLATFORM),
        # Ops can see vendors and approve products, but not KYC documents or vendor approval (Super Admin only).
        Role(
            "ops",
            "platform",
            "Operations",
            frozenset({P.VENDORS_VIEW, P.CATALOG_REVIEW, P.PROMOTIONS_VIEW, P.FARMERS_VIEW, P.PRODUCE_VIEW}),
        ),
        # Sells and runs the farmer-app ads: no KYC documents, vendor approval or staff management.
        Role(
            "ads",
            "platform",
            "Ads team",
            frozenset({P.VENDORS_VIEW, P.PROMOTIONS_VIEW, P.PROMOTIONS_MANAGE, P.PROMOTIONS_APPROVE}),
        ),
        Role(
            "vendor_owner",
            "vendor",
            "Vendor owner",
            frozenset(
                {
                    P.VENDOR_PROFILE_EDIT,
                    P.VENDOR_KYC_SUBMIT,
                    P.VENDOR_TEAM_MANAGE,
                    P.VENDOR_CATALOG_EDIT,
                    P.VENDOR_PROMOTE,
                    P.VENDOR_BUY_CROPS,
                }
            ),
        ),
        Role("vendor_staff", "vendor", "Vendor staff", frozenset({P.VENDOR_CATALOG_EDIT, P.VENDOR_BUY_CROPS})),
    )
}

PLATFORM_ROLES = tuple(code for code, r in ROLES.items() if r.scope == "platform")


def permissions_for(role_codes: list[str]) -> set[P]:
    permissions = {p for code in role_codes if code in ROLES for p in ROLES[code].permissions}
    if not get_settings().vendor_self_promote:
        permissions.discard(P.VENDOR_PROMOTE)  # Annadata's team runs the ads: vendors don't buy them themselves
    return permissions
