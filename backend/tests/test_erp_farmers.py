from datetime import timedelta

import pytest

from app.models import AuditLog, Farmer, OtpChallenge, RefreshToken
from tests.erp_helpers import API, headers

FARMERS = f"{API}/admin/farmers"


@pytest.fixture
def farmer(client, login):
    """A farmer with a name, a place and a paddy farm. Returns (app headers, login body, farmer id)."""
    h, body = login("9876543210")
    client.patch(
        "/api/v1/farmers/me",
        headers=h,
        json={
            "name": "Ramesh",
            "preferred_language": "te",
            "location": {"state": "AP", "district": "Guntur", "village": "Kolakaluru"},
        },
    )
    client.post(
        "/api/v1/fields",
        headers=h,
        json={"name": "East", "crop_code": "paddy", "acreage": 2, "growth_stage": "flowering"},
    )
    return h, body, client.get("/api/v1/farmers/me", headers=h).json()["id"]


def age_codes(db_session):
    """Lets a phone ask for another login code right away (the app makes farmers wait between codes)."""
    with db_session() as db:
        for c in db.query(OtpChallenge):
            c.created_at = c.created_at - timedelta(hours=2)
        db.commit()


@pytest.fixture
def admin(super_admin):
    return headers(super_admin.login())


def test_list_and_search_show_full_phones(client, admin, farmer, login):
    login("9123456780")  # a second farmer with nothing filled in
    page = client.get(FARMERS, headers=admin).json()
    assert page["total"] == 2
    ramesh = next(r for r in page["items"] if r["name"] == "Ramesh")
    assert ramesh["phone"] == "+919876543210" and ramesh["district"] == "Guntur" and ramesh["crops"] == ["Paddy"]
    assert ramesh["last_seen"] and not ramesh["blocked"] and not ramesh["guest"]

    for q in ("rame", "kolak", "543210", "9876"):
        assert [r["name"] for r in client.get(FARMERS, headers=admin, params={"q": q}).json()["items"]] == ["Ramesh"], q
    assert client.get(FARMERS, headers=admin, params={"district": "Krishna"}).json()["total"] == 0
    assert client.get(FARMERS, headers=admin, params={"crop": "paddy"}).json()["total"] == 1


def test_stats(client, admin, farmer, login):
    login("9123456780")
    s = client.get(f"{FARMERS}/stats", headers=admin).json()
    assert s["total"] == 2 and s["new_7d"] == 2 and s["active_30d"] == 2 and s["blocked"] == 0
    assert {"key": "Guntur", "label": "Guntur", "count": 1} in s["by_district"]
    assert s["by_crop"] == [{"key": "paddy", "label": "Paddy", "count": 1}]
    assert {c["key"] for c in s["by_language"]} >= {"te"}


def test_detail_shows_everything(client, admin, farmer):
    _, _, fid = farmer
    d = client.get(f"{FARMERS}/{fid}", headers=admin).json()
    assert d["name"] == "Ramesh" and d["phone"] == "+919876543210" and d["village"] == "Kolakaluru"
    assert d["farms"] == [
        {"id": d["farms"][0]["id"], "name": "East", "crop": "Paddy", "acres": "2.00", "stage": "flowering"}
    ]
    assert d["counts"] == {"farms": 1, "crop_history": 0, "diagnoses": 0, "orders": 0, "chats": 0}
    assert d["signed_in_phones"] == 1 and d["blocked"] is False
    assert client.get(f"{FARMERS}/99999", headers=admin).status_code == 404


def test_full_phone_is_logged(client, admin, farmer, db_session):
    _, _, fid = farmer
    assert client.post(f"{FARMERS}/{fid}/phone", headers=admin).json() == {"phone": "+919876543210"}
    with db_session() as db:
        assert db.query(AuditLog).filter_by(action="farmer.phone_view", target_id=fid).count() == 1


def test_edit_and_move_to_new_number(client, admin, farmer, login, sms, db_session):
    h, body, fid = farmer
    res = client.patch(
        f"{FARMERS}/{fid}", headers=admin, json={"name": " Ramesh Babu ", "mandal": "Tenali", "language": "en"}
    )
    assert res.status_code == 200, res.text
    assert (res.json()["name"], res.json()["mandal"], res.json()["language"]) == ("Ramesh Babu", "Tenali", "en")

    # Lost SIM: the account moves to the new number; the old phone is logged out.
    login("9123456780")  # another farmer already has this number
    taken = client.patch(f"{FARMERS}/{fid}", headers=admin, json={"phone": "9123456780"})
    assert taken.status_code == 409 and taken.json()["error"]["code"] == "phone_taken"
    assert client.patch(f"{FARMERS}/{fid}", headers=admin, json={"phone": "12345"}).status_code == 422
    moved = client.patch(f"{FARMERS}/{fid}", headers=admin, json={"phone": "9000011111"})
    assert moved.json()["phone"] == "+919000011111" and moved.json()["signed_in_phones"] == 0
    assert client.get("/api/v1/farmers/me", headers=h).status_code == 401
    assert client.post("/api/v1/auth/refresh", json={"refresh_token": body["refresh_token"]}).status_code == 401
    h2, _ = login("9000011111")
    assert client.get("/api/v1/farmers/me", headers=h2).json()["id"] == fid  # same account, new number
    with db_session() as db:
        entry = db.query(AuditLog).filter_by(action="farmer.edit", target_id=fid).order_by(AuditLog.id.desc()).first()
        assert entry.detail == {"fields": ["phone"], "old_phone": "98xxxxx210", "new_phone": "90xxxxx111"}


def test_sign_out_everywhere(client, admin, farmer, login, db_session):
    h, body, fid = farmer
    d = client.post(f"{FARMERS}/{fid}/sign-out", headers=admin).json()
    assert d["signed_in_phones"] == 0
    assert client.get("/api/v1/farmers/me", headers=h).status_code == 401
    assert client.post("/api/v1/auth/refresh", json={"refresh_token": body["refresh_token"]}).status_code == 401
    age_codes(db_session)
    h2, _ = login("9876543210")  # they can simply log in again
    assert client.get("/api/v1/farmers/me", headers=h2).status_code == 200


def test_block_and_unblock(client, admin, farmer, sms, db_session):
    h, _, fid = farmer
    assert (
        client.post(f"{FARMERS}/{fid}/block", headers=admin, json={"reason": "x"}).status_code == 422
    )  # reason needed
    d = client.post(f"{FARMERS}/{fid}/block", headers=admin, json={"reason": "Fake account"}).json()
    assert d["blocked"] and d["blocked_reason"] == "Fake account"
    assert client.get("/api/v1/farmers/me", headers=h).json()["error"]["code"] == "account_blocked"  # at once
    age_codes(db_session)
    assert client.post("/api/v1/auth/otp/request", json={"phone": "9876543210"}).status_code == 200
    res = client.post("/api/v1/auth/otp/verify", json={"phone": "9876543210", "code": sms.sent["+919876543210"]})
    assert res.status_code == 403 and res.json()["error"]["code"] == "account_blocked"
    assert client.get(FARMERS, headers=admin, params={"status": "blocked"}).json()["total"] == 1

    assert client.post(f"{FARMERS}/{fid}/unblock", headers=admin).json()["blocked"] is False
    age_codes(db_session)
    client.post("/api/v1/auth/otp/request", json={"phone": "9876543210"})
    res = client.post("/api/v1/auth/otp/verify", json={"phone": "9876543210", "code": sms.sent["+919876543210"]})
    assert res.status_code == 200
    with db_session() as db:
        actions = [
            a.action for a in db.query(AuditLog).filter_by(target_type="farmer", target_id=fid).order_by(AuditLog.id)
        ]
        assert actions == ["farmer.block", "farmer.unblock"]


def test_blocked_with_a_live_access_token(client, admin, farmer, db_session):
    """Even a token issued after the sign-out (impossible via the app) is refused while blocked."""
    h, _, fid = farmer
    with db_session() as db:
        f = db.get(Farmer, fid)
        from app.core.security import utcnow

        f.blocked_at = utcnow()
        db.commit()
    res = client.get("/api/v1/farmers/me", headers=h)
    assert res.status_code == 403 and res.json()["error"]["code"] == "account_blocked"


def test_permissions(client, super_admin, invite, farmer):
    _, _, fid = farmer
    root = super_admin.login()
    ops = headers(invite(root, "ops@annadata.test", role="admin").login())
    # An Admin works with farmers (edit, block, sign out) but sees phones masked and can't reveal full numbers.
    listed = client.get(FARMERS, headers=ops)
    assert listed.status_code == 200
    row = next(r for r in listed.json()["items"] if r["id"] == fid)
    assert "x" in row["phone"] and not row["phone"].startswith("+91")
    full = next(r for r in client.get(FARMERS, headers=headers(root)).json()["items"] if r["id"] == fid)
    assert full["phone"].startswith("+91")  # the Super Admin sees the full number
    assert client.get(f"{FARMERS}/{fid}", headers=ops).status_code == 200
    assert client.post(f"{FARMERS}/{fid}/phone", headers=ops).status_code == 403
    assert client.patch(f"{FARMERS}/{fid}", headers=ops, json={"name": "x y"}).status_code == 200
    assert client.post(f"{FARMERS}/{fid}/sign-out", headers=ops).status_code == 200
    assert client.get(FARMERS).status_code == 401


def test_guests_are_marked(client, admin, db_session):
    with db_session() as db:
        db.add(Farmer(phone="+012345678901234", preferred_language="en"))
        db.commit()
    page = client.get(FARMERS, headers=admin, params={"status": "guest"}).json()
    assert page["total"] == 1 and page["items"][0]["guest"] and page["items"][0]["phone"] == "Guest (no phone)"
    assert client.get(f"{FARMERS}/stats", headers=admin).json()["guests"] == 1
    gid = page["items"][0]["id"]
    assert client.post(f"{FARMERS}/{gid}/phone", headers=admin).status_code == 404


def test_tokens_rows_are_revoked(client, admin, farmer, db_session):
    _, _, fid = farmer
    client.post(f"{FARMERS}/{fid}/sign-out", headers=admin)
    with db_session() as db:
        assert db.query(RefreshToken).filter_by(farmer_id=fid, revoked_at=None).count() == 0


def test_admin_sees_crop_history_photos(client, admin, farmer, storage):
    import io as _io

    from PIL import Image

    h, _, fid = farmer
    buf = _io.BytesIO()
    Image.new("RGB", (600, 400), (20, 120, 40)).save(buf, "JPEG")
    client.post(
        "/api/v1/crop-history",
        headers=h,
        data={"kind": "fertilizer", "name": "Urea"},
        files=[("photos", ("p.jpg", buf.getvalue(), "image/jpeg"))],
    )
    d = client.get(f"{FARMERS}/{fid}", headers=admin).json()
    assert d["counts"]["crop_history"] == 1 and d["crop_history"][0]["name"] == "Urea"
    pid = d["crop_history"][0]["photos"][0]["id"]
    res = client.get(f"{FARMERS}/{fid}/photos/{pid}", headers=admin)
    assert res.status_code == 200 and res.headers["content-type"] == "image/jpeg"
    assert client.get(f"{FARMERS}/{fid + 1}/photos/{pid}", headers=admin).status_code == 404
    assert client.get(f"{FARMERS}/{fid}/photos/{pid}").status_code == 401
