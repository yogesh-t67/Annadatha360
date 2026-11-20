import gzip
import io

import pytest
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import padding, rsa
from sqlalchemy import select, text

from app.models import AuditEvent, Record
from app.reader import aadhaar
from app.reader.aadhaar import UidaiKey
from app.routers import scan
from tests.conftest import login, make_user, valid_number

NUMBER = valid_number("23456789012")
SPACED = f"{NUMBER[:4]} {NUMBER[4:8]} {NUMBER[8:]}"


def card(**overrides) -> dict:
    body = {
        "number": SPACED,
        "name": "Ravi Kumar Konda",
        "care_of": "S/O Satyanarayana",
        "dob": "07-05-1987",
        "gender": "Male",
        "address": "4-12, Main Road, Brodipet, Guntur",
        "district": "Guntur",
        "state": "Andhra Pradesh",
        "pincode": "522002",
        "mobile": "9876543210",
        "consent": True,
    }
    body.update(overrides)
    return body


def save(client, headers, **overrides):
    return client.post("/api/records", json=card(**overrides), headers=headers)


# --- Saving and who can see what -----------------------------------------------------------------------------------


def test_staff_saves_a_card_and_sees_the_full_number(client, staff):
    r = save(client, staff)
    assert r.status_code == 201, r.text
    rec = r.json()
    assert rec["number"] == SPACED and rec["masked_number"] == f"XXXX XXXX {NUMBER[-4:]}"
    assert rec["scanned_by"]["name"] == "Ravi Staff" and rec["qr_check"] == "none"

    again = client.get(f"/api/records/{rec['id']}", headers=staff).json()
    assert again["number"] == SPACED and again["address"].startswith("4-12")

    mine = client.get("/api/records/mine", headers=staff).json()
    assert mine["total"] == 1 and mine["items"][0]["masked_number"].startswith("XXXX")


def test_staff_cannot_see_another_staff_members_scans(client, staff, other_staff):
    rec = save(client, staff).json()
    assert client.get(f"/api/records/{rec['id']}", headers=other_staff).status_code == 404
    assert client.get("/api/records/mine", headers=other_staff).json()["total"] == 0
    assert client.get("/api/admin/records", headers=other_staff).status_code == 403


def test_admin_sees_every_scan(client, admin, staff, other_staff):
    save(client, staff)
    save(client, other_staff, number=valid_number("34567890123"), name="Lakshmi Devi", gender="Female")
    page = client.get("/api/admin/records", headers=admin).json()
    assert page["total"] == 2
    one = client.get(f"/api/records/{page['items'][0]['id']}", headers=admin).json()
    assert len(one["number"].replace(" ", "")) == 12 and one["can_delete"] is True


def test_search_by_full_number_last4_and_name(client, admin, staff):
    save(client, staff)
    save(client, staff, number=valid_number("34567890123"), name="Lakshmi Devi", allow_repeat=False)
    for q, expected in ((SPACED, "Ravi Kumar Konda"), (NUMBER[-4:], "Ravi Kumar Konda"), ("laksh", "Lakshmi Devi")):
        items = client.get("/api/admin/records", params={"q": q}, headers=admin).json()["items"]
        assert [i["name"] for i in items] == [expected], q


def test_saved_without_consent_says_so(client, staff):
    r = save(client, staff, consent=False)
    assert r.status_code == 201 and r.json()["consent_at"] is None
    assert save(client, staff, number=valid_number("34567890123")).json()["consent_at"] is not None


def test_mobile_number_is_found_on_the_card():
    from app.routers.scan import find_mobile

    spaced = f"{NUMBER[:4]} {NUMBER[4:8]} {NUMBER[8:]}"
    assert find_mobile(["Ravi Kumar", "Mobile No: 98765 43210", spaced]).value == "9876543210"
    assert find_mobile(["मोबाइल", "9876543210"]).value == "9876543210"
    lone = find_mobile(["Ravi Kumar", "DOB: 07/05/1987", "9123456789", spaced])
    assert lone.value == "9123456789" and lone.check is True
    assert find_mobile(["VID : 9123 4567 8901 2345", spaced, "PIN 522002"]) is None


def test_a_wrong_digit_is_caught(client, staff):
    wrong = NUMBER[:-1] + str((int(NUMBER[-1]) + 1) % 10)
    r = save(client, staff, number=wrong)
    assert r.status_code == 422 and r.json()["error"]["code"] == "bad_number"


def test_a_repeat_number_is_flagged_without_showing_the_earlier_card(client, staff, other_staff):
    save(client, staff)
    r = save(client, other_staff)
    assert r.status_code == 409
    err = r.json()["error"]
    assert err["code"] == "already_saved" and set(err["details"]) == {"scanned_at", "by_you"}
    assert err["details"]["by_you"] is False
    assert save(client, other_staff, allow_repeat=True).status_code == 201


def test_numbers_and_details_are_encrypted_in_the_database(client, staff, db):
    save(client, staff)
    raw = db.execute(text("select details_enc, number_fingerprint from records")).one()
    blob = bytes(raw[0])
    assert NUMBER.encode() not in blob and b"Brodipet" not in blob and b"9876543210" not in blob
    assert NUMBER not in raw[1]


def test_the_activity_log_never_holds_the_number(client, staff, admin, db):
    rec = save(client, staff).json()
    client.get(f"/api/records/{rec['id']}", headers=admin)
    client.get("/api/admin/records/export.csv", headers=admin)
    for e in db.scalars(select(AuditEvent)):
        assert NUMBER not in str(e.detail) and NUMBER[:8] not in str(e.detail)
    actions = {e.action for e in db.scalars(select(AuditEvent))}
    assert {"record.create", "record.view", "records.export"} <= actions


def test_staff_can_correct_only_with_permission(client, staff, admin):
    rec = save(client, staff).json()
    assert client.patch(f"/api/records/{rec['id']}", json={"name": "Ravi K"}, headers=staff).status_code == 403
    staff_id = client.get("/api/admin/users", headers=admin).json()
    staff_id = next(u["id"] for u in staff_id if u["username"] == "ravi@example.com")
    client.put(f"/api/admin/access/users/{staff_id}/records.edit_own", json={"allowed": True}, headers=admin)
    r = client.patch(f"/api/records/{rec['id']}", json={"name": "Ravi K", "pincode": "522003"}, headers=staff)
    assert r.status_code == 200 and r.json()["name"] == "Ravi K" and r.json()["sources"]["pincode"] == "typed"


def test_admin_deletes_for_good(client, staff, admin, db):
    rec = save(client, staff).json()
    assert client.delete(f"/api/records/{rec['id']}", headers=staff).status_code == 405
    assert client.delete(f"/api/admin/records/{rec['id']}", headers=staff).status_code == 403
    assert client.delete(f"/api/admin/records/{rec['id']}", headers=admin).status_code == 204
    assert db.scalar(select(Record)) is None


def test_export_has_the_full_number(client, staff, admin):
    save(client, staff)
    r = client.get("/api/admin/records/export.csv", headers=admin)
    assert r.status_code == 200 and SPACED in r.text and "Ravi Staff" in r.text
    assert client.get("/api/admin/records/export.csv", headers=staff).status_code == 403


# --- Switches and permissions --------------------------------------------------------------------------------------


def switch(client, admin, key, on):
    r = client.put(f"/api/admin/switches/{key}", json={"on": on}, headers=admin)
    assert r.status_code == 200, r.text


def test_saving_switched_off(client, admin, staff):
    switch(client, admin, "saving", False)
    r = save(client, staff)
    assert r.status_code == 503 and r.json()["error"]["code"] == "saving_off"


def test_staff_app_switched_off_keeps_admins_in(client, admin, staff):
    switch(client, admin, "staff_app", False)
    assert client.get("/api/me", headers=staff).status_code == 503
    assert (
        client.post("/api/auth/login", json={"username": "ravi@example.com", "password": "Scan2026pass"}).status_code
        == 503
    )
    assert client.get("/api/me", headers=admin).status_code == 200


def test_staff_history_switched_off(client, admin, staff):
    rec = save(client, staff).json()
    switch(client, admin, "staff_history", False)
    assert client.get("/api/records/mine", headers=staff).status_code == 503
    assert client.get(f"/api/records/{rec['id']}", headers=staff).status_code == 404


def test_card_photos_not_kept_when_switched_off(client, admin, staff, db):
    switch(client, admin, "card_images", False)
    save(
        client, staff, front_image="data:image/jpeg;base64," + __import__("base64").b64encode(b"\xff\xd8jpeg").decode()
    )
    assert db.scalar(select(Record)).front_enc is None


def test_a_permission_turned_on_for_one_staff_member(client, admin, staff):
    users = client.get("/api/admin/users", headers=admin).json()
    ravi = next(u["id"] for u in users if u["username"] == "ravi@example.com")
    assert client.get("/api/admin/records", headers=staff).status_code == 403
    client.put(f"/api/admin/access/users/{ravi}/records.view_all", json={"allowed": True}, headers=admin)
    assert client.get("/api/admin/records", headers=staff).status_code == 200
    client.put(f"/api/admin/access/users/{ravi}/records.view_all", json={"allowed": None}, headers=admin)
    assert client.get("/api/admin/records", headers=staff).status_code == 403


def test_a_permission_turned_off_for_the_staff_role(client, admin, staff):
    client.put("/api/admin/access/roles/staff/records.create", json={"allowed": False}, headers=admin)
    assert save(client, staff).status_code == 403
    access = client.get("/api/admin/access", headers=admin).json()
    staff_role = next(r for r in access["roles"] if r["role"] == "staff")
    assert staff_role["allowed"]["records.create"] is False and staff_role["defaults"]["records.create"] is True


def test_admins_cannot_lock_everyone_out(client, admin):
    r = client.put("/api/admin/access/roles/admin/access.manage", json={"allowed": False}, headers=admin)
    assert r.status_code == 422
    me = client.get("/api/admin/users", headers=admin).json()[0]
    assert client.patch(f"/api/admin/users/{me['id']}", json={"active": False}, headers=admin).status_code == 422


# --- Accounts ------------------------------------------------------------------------------------------------------


def test_admin_chooses_the_username_and_any_password(client, admin):
    r = client.post(
        "/api/admin/users", json={"name": "Gopal", "username": "Gopal.K", "password": "1"}, headers=admin
    )
    assert r.status_code == 201 and r.json()["username"] == "gopal.k"
    login_r = client.post("/api/auth/login", json={"username": "GOPAL.K", "password": "1"})  # any case
    assert login_r.status_code == 200 and login_r.json()["me"]["must_change_password"] is False
    again = client.post("/api/admin/users", json={"name": "G", "username": "gopal.k", "password": "x"}, headers=admin)
    assert again.status_code == 409


def test_older_app_builds_can_still_log_in_with_email_field(client, staff):
    r = client.post("/api/auth/login", json={"email": "ravi@example.com", "password": "Scan2026pass"})
    assert r.status_code == 200


def test_only_the_admin_changes_passwords(client, admin, staff):
    r = client.post("/api/me/password", json={"current_password": "Scan2026pass", "new_password": "abc"}, headers=staff)
    assert r.status_code == 403 and r.json()["error"]["code"] == "admin_sets_passwords"

    users = client.get("/api/admin/users", headers=admin).json()
    ravi = next(u["id"] for u in users if u["username"] == "ravi@example.com")
    assert client.put(f"/api/admin/users/{ravi}/password", json={"password": "ab"}, headers=admin).status_code == 200
    assert client.get("/api/me", headers=staff).status_code == 401  # signed out everywhere
    new = client.post("/api/auth/login", json={"username": "ravi@example.com", "password": "ab"})
    old = client.post("/api/auth/login", json={"username": "ravi@example.com", "password": "Scan2026pass"})
    assert new.status_code == 200 and old.status_code == 401
    assert client.put(f"/api/admin/users/{ravi}/password", json={"password": ""}, headers=admin).status_code == 422


def test_admin_renames_a_username(client, admin, staff):
    users = client.get("/api/admin/users", headers=admin).json()
    ravi = next(u["id"] for u in users if u["username"] == "ravi@example.com")
    assert client.patch(f"/api/admin/users/{ravi}", json={"username": "ravi"}, headers=admin).json()["username"] == "ravi"
    assert client.post("/api/auth/login", json={"username": "ravi", "password": "Scan2026pass"}).status_code == 200


def test_switching_a_user_off_ends_their_session(client, admin, staff):
    users = client.get("/api/admin/users", headers=admin).json()
    ravi = next(u["id"] for u in users if u["username"] == "ravi@example.com")
    client.patch(f"/api/admin/users/{ravi}", json={"active": False}, headers=admin)
    assert client.get("/api/me", headers=staff).status_code == 401


def test_wrong_passwords_are_limited(client):
    make_user("x@example.com")
    for _ in range(5):
        assert client.post("/api/auth/login", json={"username": "x@example.com", "password": "nope"}).status_code == 401
    r = client.post("/api/auth/login", json={"username": "x@example.com", "password": "Scan2026pass"})
    assert r.status_code == 429


def test_stats(client, admin, staff):
    save(client, staff)
    s = client.get("/api/admin/stats", headers=admin).json()
    assert s["total"] == 1 and s["today"] == 1 and s["no_qr"] == 1
    assert s["staff"][0]["name"] == "Ravi Staff" and s["staff"][0]["today"] == 1
    assert len(s["days"]) == 14 and s["days"][-1]["count"] == 1


# --- Scanning the back: UIDAI-signed QR, and the receipt that proves it -------------------------------------------

TEST_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
QR_FIELDS = [
    "3", f"{NUMBER[-4:]}05112020103015123", "Ravi Kumar Konda", "07-05-1987", "M", "S/O Satyanarayana", "Guntur",
    "Near Temple", "4-12", "Brodipet", "522002", "Guntur", "Andhra Pradesh", "Main Road", "Guntur", "Guntur",
]  # fmt: skip


def secure_qr(fields, photo=b"", key=TEST_KEY) -> str:
    body = b"\xff".join(f.encode("iso-8859-1") for f in fields) + b"\xff" + photo
    return str(int.from_bytes(gzip.compress(body + key.sign(body, padding.PKCS1v15(), hashes.SHA256())), "big"))


def qr_photo(text: str) -> bytes:
    import zxingcpp
    from PIL import Image

    qr = Image.fromarray(
        zxingcpp.create_barcode(text, zxingcpp.BarcodeFormat.QRCode).to_image(scale=3, add_quiet_zones=True)
    )
    card_img = Image.new("L", (qr.width + 400, qr.height + 300), 235)
    card_img.paste(qr, (300, 150))
    out = io.BytesIO()
    card_img.convert("RGB").save(out, "JPEG", quality=92)
    return out.getvalue()


@pytest.fixture
def uidai_test_key(monkeypatch):
    monkeypatch.setattr(aadhaar, "uidai_keys", lambda: (UidaiKey("test key", TEST_KEY.public_key()),))


@pytest.fixture
def no_ocr():
    from app.main import app

    app.dependency_overrides[scan.get_ocr] = lambda: lambda img, **_: []


def test_back_scan_verifies_the_qr_and_the_receipt_marks_the_record(client, staff, uidai_test_key, no_ocr):
    r = client.post(
        "/api/scan/back", files={"file": ("back.jpg", qr_photo(secure_qr(QR_FIELDS)), "image/jpeg")}, headers=staff
    )
    assert r.status_code == 200, r.text
    qr = r.json()["qr"]
    assert qr["signature"] == "verified" and qr["last4"] == NUMBER[-4:] and qr["name"] == "Ravi Kumar Konda"

    rec = save(client, staff, qr_receipt=qr["receipt"]).json()
    assert rec["qr_check"] == "verified" and rec["qr_mismatch"] is False


def test_a_number_that_does_not_match_the_qr_is_refused(client, staff, uidai_test_key, no_ocr):
    qr = client.post(
        "/api/scan/back", files={"file": ("b.jpg", qr_photo(secure_qr(QR_FIELDS)), "image/jpeg")}, headers=staff
    ).json()["qr"]
    r = save(client, staff, number=valid_number("34567890123"), qr_receipt=qr["receipt"])
    assert r.status_code == 422 and r.json()["error"]["code"] == "bad_number"


def test_a_forged_qr_is_not_verified(client, staff, uidai_test_key, no_ocr):
    forged = secure_qr(QR_FIELDS, key=rsa.generate_private_key(public_exponent=65537, key_size=2048))
    qr = client.post("/api/scan/back", files={"file": ("b.jpg", qr_photo(forged), "image/jpeg")}, headers=staff).json()[
        "qr"
    ]
    assert qr["signature"] == "not_verified"
    assert save(client, staff, qr_receipt=qr["receipt"]).json()["qr_check"] == "not_verified"


def test_another_users_receipt_is_refused(client, staff, other_staff, uidai_test_key, no_ocr):
    qr = client.post(
        "/api/scan/back", files={"file": ("b.jpg", qr_photo(secure_qr(QR_FIELDS)), "image/jpeg")}, headers=staff
    ).json()["qr"]
    r = save(client, other_staff, qr_receipt=qr["receipt"])
    assert r.status_code == 422 and r.json()["error"]["code"] == "bad_qr_receipt"


def test_scanning_switched_off(client, admin, staff, no_ocr):
    switch(client, admin, "scanning", False)
    r = client.post("/api/scan/back", files={"file": ("b.jpg", qr_photo("hello"), "image/jpeg")}, headers=staff)
    assert r.status_code == 503


def test_typed_number_check(client, staff):
    r = client.post("/api/scan/check-number", json={"number": SPACED}, headers=staff)
    assert r.json() == {"valid": True, "formatted": SPACED, "warnings": []}


def test_staff_app_needs_login(client):
    assert client.get("/api/records/mine").status_code == 401
    make_user("y@example.com")
    assert client.get("/api/admin/stats", headers=login(client, "y@example.com")).status_code == 403


def test_my_stats_count_only_my_scans(client, staff, other_staff):
    save(client, staff)
    save(client, staff, number=valid_number("34567890123"), name="Lakshmi Devi")
    save(client, other_staff, number=valid_number("45678901234"), name="Someone Else")
    s = client.get("/api/me/stats", headers=staff).json()
    assert (s["today"], s["week"], s["month"], s["total"]) == (2, 2, 2, 2)
    assert len(s["days"]) == 7 and s["days"][-1]["count"] == 2 and s["last_scan_at"]
    assert client.get("/api/me/stats", headers=other_staff).json()["total"] == 1


def fake_scan(**kw):
    from app.reader.aadhaar_capture import Quality
    from app.reader.aadhaar_scan import Scan
    from app.reader.pan import PanField

    base = dict(
        side="front",
        detected_side=None,
        ok=True,
        problems=[],
        tips=[],
        quality=Quality(120, 300, 0),
        corners=[],
        card_found=True,
        card_image="",
        number=PanField(None, 0, False),
        number_valid=False,
        masked=False,
        last4=None,
        lines=["Government of India", "Ravi Kumar", "DOB 07/05/1987", "MALE", "2345 6789 0124"],
    )
    base.update(kw)
    return Scan(**base)


def test_verdicts():
    from app.routers.scan import verdict

    assert verdict("front", fake_scan()) == ("aadhaar", None)
    kind, msg = verdict("front", fake_scan(not_aadhaar=True, looks_like="PAN card", lines=[]))
    assert kind == "not_aadhaar" and "PAN card" in msg and "Only Aadhaar" in msg
    assert verdict("front", fake_scan(not_aadhaar=True, looks_like=None, lines=[]))[0] == "not_aadhaar"
    assert verdict("front", fake_scan(lines=["blurry"]))[0] == "no_card"
    kind, msg = verdict("front", fake_scan(ok=False, detected_side="back"))
    assert kind == "wrong_side" and "back of the card" in msg
    assert verdict("back", fake_scan(ok=False, detected_side="front"))[0] == "wrong_side"
    assert verdict("front", fake_scan(ok=True, detected_side="back"))[0] == "aadhaar"  # readable anyway: keep it


def test_a_pan_card_photo_is_turned_away(client, staff):
    from app.main import app
    from app.reader import pan

    lines = [
        "INCOME TAX DEPARTMENT",
        "GOVT. OF INDIA",
        "Permanent Account Number Card",
        "ABCPK1234F",
        "RAVI KUMAR KONDA",
    ]
    app.dependency_overrides[scan.get_ocr] = lambda: (
        lambda img, **_: [pan.OcrLine(t, 0.95, 100 + i * 60, 50, 600) for i, t in enumerate(lines)]
    )
    r = client.post(
        "/api/scan/front", files={"file": ("pan.jpg", qr_photo("not aadhaar"), "image/jpeg")}, headers=staff
    )
    body = r.json()
    assert r.status_code == 200 and body["verdict"] == "not_aadhaar" and "PAN card" in body["verdict_message"]
    assert body["number"]["value"] is None and body["name"] is None
