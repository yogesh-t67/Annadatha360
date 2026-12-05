from app.modules.iam.permissions import P, ROLES, SUPER_ADMIN_ONLY


def test_super_admin_holds_every_staff_permission():
    staff = {p for p in P if not p.startswith("vendor.")}
    assert ROLES["super_admin"].permissions == staff


def test_admin_is_the_super_admin_minus_the_sensitive_ones():
    assert ROLES["admin"].permissions == ROLES["super_admin"].permissions - SUPER_ADMIN_ONLY
    assert {str(p) for p in SUPER_ADMIN_ONLY} == {
        "users.manage",
        "passwords.manage",
        "audit.view",
        "id.verify",
        "farmers.contact",
        "promotions.rates",
    }


def test_vendor_roles_hold_only_vendor_permissions():
    for code in ("vendor_owner", "vendor_staff"):
        assert all(p.startswith("vendor.") for p in ROLES[code].permissions)
