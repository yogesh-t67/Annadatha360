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
    PASSWORDS_MANAGE = "passwords.manage"  # set or reset anyone's password (and, in development, see it)
    POSTS_MANAGE = "posts.manage"  # write, edit, take down and delete news and success stories for the farmer app
    POSTS_APPROVE = "posts.approve"  # approve a news item or story before it goes in the app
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

# Sensitive: only the Super Admin.
SUPER_ADMIN_ONLY = frozenset(
    {
        P.USERS_MANAGE,
        P.PASSWORDS_MANAGE,
        P.AUDIT_VIEW,
        P.PROMOTIONS_RATES,
        P.FARMERS_CONTACT,
    }
)

ROLES: dict[str, Role] = {
    r.code: r
    for r in (
        # Everything Annadata staff can do, including all of Admin's work.
        Role("super_admin", "platform", "Super Admin", _PLATFORM),
        # Day-to-day work: vendors (review, approve, with their KYC documents), products, ads (make, approve, run,
        # remove), farmers with masked phones, rule book, Mandi. Not: staff accounts, passwords, the rate card,
        # farmers' full phone / Aadhaar, Aadhaar/PAN reading or the audit log (Super Admin only).
        Role("admin", "platform", "Admin", frozenset(_PLATFORM - SUPER_ADMIN_ONLY)),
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
