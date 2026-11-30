"""Every change and every look at sensitive data lands in the audit log, without passwords, codes or tokens."""

from tests.erp_helpers import API, PASSWORD, headers

AUDIT = f"{API}/audit"


def _requests(client, root, **params) -> list[dict]:
    return client.get(AUDIT, headers=headers(root), params={"target_type": "request", **params}).json()


def test_staff_changes_are_logged_with_who_and_what_but_no_password(client, super_admin):
    root = super_admin.login()
    client.post(
        f"{API}/users", headers=headers(root), json={"email": "a@annadata.test", "full_name": "Ann", "role": "admin"}
    )
    client.post(
        f"{API}/auth/password/change",
        headers=headers(root),
        json={"current_password": PASSWORD, "new_password": "Another-Strong-Pass-26"},
    )
    entries = _requests(client, root)
    invite = next(e for e in entries if e["action"] == "POST /erp/users")
    assert invite["actor_email"] == "root@annadata.test" and invite["detail"]["status"] == 201
    assert invite["detail"]["body"] == {"email": "a@annadata.test", "full_name": "Ann", "role": "admin"}
    change = next(e for e in entries if e["action"] == "POST /erp/auth/password/change")
    assert change["detail"]["body"] == {"current_password": "(hidden)", "new_password": "(hidden)"}
    assert PASSWORD not in str(entries) and "Another-Strong-Pass-26" not in str(entries)
    login = next(e for e in entries if e["action"] == "POST /erp/auth/login")
    assert login["detail"]["body"]["password"] == "(hidden)"


def test_farmer_actions_carry_the_farmer(client, super_admin, login):
    h, body = login("9876500011")
    client.patch("/api/v1/farmers/me", headers=h, json={"name": "Ravi"})
    root = super_admin.login()
    entry = next(e for e in _requests(client, root) if e["action"] == "PATCH /farmers/me")
    assert entry["farmer_id"] == body["farmer"]["id"] and entry["detail"]["body"] == {"name": "Ravi"}
    otp = next(e for e in _requests(client, root) if e["action"] == "POST /auth/otp/verify")
    assert otp["detail"]["body"]["code"] == "(hidden)"


def test_sensitive_looks_are_logged_plain_reads_and_refreshes_are_not(client, super_admin):
    root = super_admin.login()
    client.get(f"{API}/admin/farmers", headers=headers(root))
    client.get(f"{API}/me", headers=headers(root))
    client.post(f"{API}/auth/refresh", json={"refresh_token": root["refresh_token"]})
    actions = [e["action"] for e in _requests(client, root)]
    assert "GET /erp/admin/farmers" in actions
    assert "GET /erp/me" not in actions and "POST /erp/auth/refresh" not in actions


def test_refused_attempts_are_logged_too(client, super_admin, invite):
    root = super_admin.login()
    admin = invite(root, "plain@annadata.test").login()
    assert client.get(AUDIT, headers=headers(admin)).status_code == 403  # the audit log: Super Admin only
    client.post(
        f"{API}/users", headers=headers(admin), json={"email": "x@annadata.test", "full_name": "X", "role": "admin"}
    )
    refused = next(e for e in _requests(client, root, actor="plain@") if e["action"] == "POST /erp/users")
    assert refused["detail"]["status"] == 403


def test_filters_and_excel_export(client, super_admin):
    root = super_admin.login()
    client.post(
        f"{API}/users", headers=headers(root), json={"email": "b@annadata.test", "full_name": "Bo", "role": "admin"}
    )
    named = client.get(AUDIT, headers=headers(root), params={"requests": False}).json()
    assert named and all(e["target_type"] != "request" for e in named)
    assert client.get(AUDIT, headers=headers(root), params={"actor": "nobody@"}).json() == []
    res = client.get(f"{AUDIT}/export", headers=headers(root), params={"contains": "users"})
    assert res.status_code == 200 and res.headers["content-type"].startswith("text/csv")
    text = res.content.decode("utf-8-sig")
    assert text.splitlines()[0].startswith("id,time (IST),who") and "b@annadata.test" in text
