"""Who may do what, and which features are on.

- Permissions: each role has defaults (below). An admin can turn any permission on or off for a whole role
  (role_permissions) or for one person (permission_overrides); the person's own setting wins.
- Switches: features turned on or off for everyone.

The server checks both on every request. Hiding a button in the app or the admin website is never the protection.
"""

from dataclasses import dataclass
from enum import StrEnum

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import PermissionOverride, RolePermission, Switch, User


class P(StrEnum):
    SCAN = "scan"  # scan Aadhaar cards
    RECORDS_CREATE = "records.create"  # save a scanned card
    RECORDS_VIEW_OWN = "records.view_own"  # see the cards one scanned oneself, with every detail
    RECORDS_EDIT_OWN = "records.edit_own"  # correct the cards one scanned oneself
    RECORDS_VIEW_ALL = "records.view_all"  # see every card, whoever scanned it
    RECORDS_EDIT = "records.edit"  # correct any card
    RECORDS_DELETE = "records.delete"  # delete any card for good
    RECORDS_EXPORT = "records.export"  # download records as a spreadsheet
    USERS_MANAGE = "users.manage"  # add staff, turn accounts on/off, reset passwords
    ACCESS_MANAGE = "access.manage"  # turn permissions and switches on/off
    AUDIT_VIEW = "audit.view"  # see the activity log


PERMISSION_LABELS: dict[P, str] = {
    P.SCAN: "Scan Aadhaar cards",
    P.RECORDS_CREATE: "Save scanned cards",
    P.RECORDS_VIEW_OWN: "See own scans (full details)",
    P.RECORDS_EDIT_OWN: "Correct own scans",
    P.RECORDS_VIEW_ALL: "See everyone's scans",
    P.RECORDS_EDIT: "Correct any scan",
    P.RECORDS_DELETE: "Delete scans",
    P.RECORDS_EXPORT: "Download scans",
    P.USERS_MANAGE: "Manage staff accounts",
    P.ACCESS_MANAGE: "Turn permissions and features on/off",
    P.AUDIT_VIEW: "See the activity log",
}

ROLES = ("admin", "staff")
ROLE_LABELS = {"admin": "Admin", "staff": "Staff"}

DEFAULTS: dict[str, frozenset[P]] = {
    "admin": frozenset(P),
    "staff": frozenset({P.SCAN, P.RECORDS_CREATE, P.RECORDS_VIEW_OWN}),
}

# An admin always keeps these, so nobody can lock every admin out of the system.
ADMIN_LOCKED = frozenset({P.USERS_MANAGE, P.ACCESS_MANAGE})


@dataclass(frozen=True)
class SwitchDef:
    key: str
    label: str
    description: str
    default: bool


SWITCHES: dict[str, SwitchDef] = {
    s.key: s
    for s in (
        SwitchDef(
            "staff_app", "Staff app", "Staff can log in and use the scanner app. Off: only admins can log in.", True
        ),
        SwitchDef("scanning", "Scanning", "Cards can be scanned.", True),
        SwitchDef("saving", "Saving", "Scanned cards can be saved.", True),
        SwitchDef("staff_history", "Staff see past scans", "Staff can open the cards they scanned before.", True),
        SwitchDef(
            "card_images",
            "Keep card photos",
            "Save the photos of the front and back with each card (off: details only).",
            False,
        ),
        SwitchDef("export", "Downloads", "Records can be downloaded as a spreadsheet.", True),
        SwitchDef(
            "smart_reader",
            "Accurate reader (slower)",
            "Each card side is also read by the accurate reader and the best answer for every detail is kept (about 15 s per side instead of 2). Off: the fast reader only.",
            True,
        ),
    )
}


def role_permissions(db: Session) -> dict[str, set[P]]:
    out = {role: set(DEFAULTS[role]) for role in ROLES}
    for row in db.scalars(select(RolePermission)):
        if row.role in out and row.permission in P._value2member_map_:
            (out[row.role].add if row.allowed else out[row.role].discard)(P(row.permission))
    out["admin"] |= ADMIN_LOCKED
    return out


def permissions_of(db: Session, user: User, roles: dict[str, set[P]] | None = None) -> set[P]:
    perms = set((roles or role_permissions(db)).get(user.role, set()))
    for row in db.scalars(select(PermissionOverride).where(PermissionOverride.user_id == user.id)):
        if row.permission in P._value2member_map_:
            (perms.add if row.allowed else perms.discard)(P(row.permission))
    if user.role == "admin":
        perms |= ADMIN_LOCKED
    return perms


def switches(db: Session) -> dict[str, bool]:
    stored = {row.key: row.on for row in db.scalars(select(Switch))}
    return {key: stored.get(key, s.default) for key, s in SWITCHES.items()}


def switch_on(db: Session, key: str) -> bool:
    row = db.get(Switch, key)
    return row.on if row else SWITCHES[key].default
