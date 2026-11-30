"""Importing farmer lists from Excel (made-up people; the layout copies a real Kisan Sabha list)."""

import io

import openpyxl
import pytest

from app.models import Farmer
from app.modules.farmers_admin.importer import _D, _P, aadhaar_valid
from tests.erp_helpers import API, headers

FARMERS = f"{API}/admin/farmers"
HEADER = ["S.NO", "Card serial number ", "Name", "Phone number ", "Aadhar number ", "Pesticides company name",
          "Feedback", "Crop", "Family member", "Village name"]  # fmt: skip


def make_aadhaar(first11: str) -> str:
    """Adds the Verhoeff check digit, like a real Aadhaar number."""
    inv = [0, 4, 3, 2, 1, 5, 6, 7, 8, 9]
    c = 0
    for i, ch in enumerate(reversed(first11)):
        c = _D[c][_P[(i + 1) % 8][int(ch)]]
    return first11 + str(inv[c])


def workbook(blocks) -> bytes:
    wb = openpyxl.Workbook()
    ws = wb.active
    for i, (title, rows) in enumerate(blocks):
        ws.append([title] + [None] * 9)
        # Later blocks of the real list spell the phone column "Ph number"
        ws.append(HEADER if i == 0 else [h.replace("Phone", "Ph") for h in HEADER])
        for r in rows:
            ws.append(r)
        ws.append([None] * 10)
    out = io.BytesIO()
    wb.save(out)
    return out.getvalue()


GOOD = make_aadhaar("23456789012")
FILE = workbook(
    [
        ("Viravada Gramam(Test Coordinator)", [
            [1, "002_000001", "Kota Ramana", 9876500001, int(GOOD), "UPL Limited", "Canal Desilting", "వరి", 4, "Viravada Gramam"],
            [2, "002_000002", "Gudala Sita", "98765 00002", "1234 5678 9012", "Bayer", "Paddy Blast", "నిమ్మ", 45, "Viravada Gramam"],
            [3, "002_000003", "Bad Phone", 98765000, None, None, None, "వరి", 3, "Viravada Gramam"],
            [4, "002_000004", "Same Phone", 9876500001, None, None, None, "కందులు", 2, "Viravada Gramam"],
            [5, "002_000005", None, None, None, None, None, None, None, None],
        ]),
        ("Patharla gadda(9154800000)", [
            [1, "002_000101", "Nowhere Village", 9876500010, None, None, None, "Unknown crop", 5, "Atlantis"],
            [2, "002_000102", "Patharla Farmer", 9876500011, None, "Dhanuka", None, "మామిడి", 5, "Patharlagadda"],
        ]),
    ]
)  # fmt: skip


@pytest.fixture
def admin(super_admin):
    return headers(super_admin.login())


def upload(client, admin, save=False, data=FILE):
    return client.post(
        f"{FARMERS}/import",
        headers=admin,
        data={"district_code": "ap-kakinada", "save": str(save).lower()},
        files={"file": ("kisan.xlsx", data, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
    )


def test_aadhaar_check_digit():
    assert aadhaar_valid(GOOD)
    assert not aadhaar_valid("123456789012")


def test_preview_saves_nothing(client, admin, db_session):
    res = upload(client, admin)
    assert res.status_code == 200, res.text
    p = res.json()
    rows = {r["card_number"]: r for r in p["rows"]}
    assert rows["002_000001"]["status"] == "new"
    assert rows["002_000001"]["village"] == "Viravada" and rows["002_000001"]["mandal"] == "Pithapuram"
    assert rows["002_000001"]["crop_code"] == "paddy" and rows["002_000001"]["aadhaar_valid"] is True
    assert rows["002_000002"]["crop_code"] == "lemon" and rows["002_000002"]["family_members"] is None
    assert any("check digit" in m for m in rows["002_000002"]["messages"])
    assert rows["002_000003"]["status"] == "no_login"  # 8-digit phone: saved without a login
    assert rows["002_000004"]["status"] == "no_login"  # shares a phone with Kota Ramana
    assert "Kota Ramana" in rows["002_000004"]["phone_note"]
    assert rows["002_000005"]["status"] == "skip"  # empty card
    assert rows["002_000101"]["status"] == "new" and any("not found" in m for m in rows["002_000101"]["messages"])
    assert rows["002_000102"]["mandal"] == "Karapa"
    assert p["summary"] == {"new": 4, "update": 0, "no_login": 2, "error": 0, "skip": 1, "warnings": 2}
    assert p["villages"][0]["coordinator_name"] == "Test Coordinator"
    assert p["villages"][1]["coordinator_phone"] == "+919154800000"
    with db_session() as db:
        assert db.query(Farmer).count() == 0


def test_save_then_browse_and_reimport(client, admin, db_session):
    saved = upload(client, admin, save=True).json()
    assert saved["import_id"]
    with db_session() as db:
        f = db.query(Farmer).filter_by(card_number="002_000001").one()
        assert f.aadhaar_enc and GOOD not in f.aadhaar_enc  # stored encrypted
        assert f.source == "import" and f.district == "Kakinada" and f.village_code

    # Admins see everything in full
    page = client.get(FARMERS, headers=admin, params={"village": "Viravada"}).json()
    ramana = next(r for r in page["items"] if r["name"] == "Kota Ramana")
    assert ramana["phone"] == "+919876500001"
    assert ramana["aadhaar"].replace(" ", "") == GOOD and ramana["on_app"] is False
    detail = client.get(f"{FARMERS}/{ramana['id']}", headers=admin).json()
    assert detail["problems"] == "Canal Desilting" and detail["pesticide_company"] == "UPL Limited"
    assert detail["coordinator_name"] == "Test Coordinator" and detail["imported_from"].startswith("kisan.xlsx")

    # District → mandal → village
    districts = client.get(f"{FARMERS}/places", headers=admin).json()
    assert districts["items"][0] == {"name": "Kakinada", "farmers": 6, "on_app": 0,
                                     "coordinator_name": None, "coordinator_phone": None}  # fmt: skip
    mandals = client.get(f"{FARMERS}/places", headers=admin, params={"district": "Kakinada"}).json()
    assert {m["name"]: m["farmers"] for m in mandals["items"]}["Pithapuram"] == 4
    villages = client.get(f"{FARMERS}/places", headers=admin, params={"district": "Kakinada", "mandal": "Pithapuram"})
    assert villages.json()["items"][0]["coordinator_name"] == "Test Coordinator"

    stats = client.get(f"{FARMERS}/stats", headers=admin).json()
    assert stats["imported"] == 6 and stats["not_joined"] == 6

    # The same file again updates, never duplicates
    again = upload(client, admin).json()
    assert again["summary"]["update"] == 4 and again["summary"]["new"] == 0 and again["summary"]["no_login"] == 2
    assert client.get(f"{FARMERS}/imports", headers=admin).json()[0]["created"] == 6


def test_imported_farmer_logs_in_to_the_same_profile(client, admin, sms):
    upload(client, admin, save=True)
    assert client.post("/api/v1/auth/otp/request", json={"phone": "9876500001"}).status_code == 200
    res = client.post("/api/v1/auth/otp/verify", json={"phone": "9876500001", "code": sms.sent["+919876500001"]})
    me = client.get("/api/v1/farmers/me", headers={"Authorization": f"Bearer {res.json()['access_token']}"}).json()
    assert me["name"] == "Kota Ramana"
    joined = client.get(FARMERS, headers=admin, params={"status": "on_app"}).json()
    assert [r["name"] for r in joined["items"]] == ["Kota Ramana"]


def test_edit_aadhaar_and_card(client, admin):
    upload(client, admin, save=True)
    fid = client.get(FARMERS, headers=admin, params={"q": "002_000102"}).json()["items"][0]["id"]
    res = client.patch(f"{FARMERS}/{fid}", headers=admin, json={"aadhaar": GOOD, "family_members": 6})
    assert res.json()["aadhaar"].replace(" ", "") == GOOD and res.json()["aadhaar_valid"] is True
    assert client.patch(f"{FARMERS}/{fid}", headers=admin, json={"card_number": "002_000001"}).status_code == 409


def test_not_excel(client, admin):
    assert upload(client, admin, data=b"hello").json()["error"]["code"] == "not_excel"


def test_admin_can_view_not_import(client, super_admin, invite):
    """The import carries full phone and Aadhaar numbers: Super Admin only."""
    ops = invite(super_admin.login(), "ops@annadata.test", role="admin").login()
    assert upload(client, headers(ops)).status_code == 403
    assert client.get(f"{FARMERS}/places", headers=headers(ops)).status_code == 200


def test_no_login_farmer_gets_a_login_when_the_admin_fixes_the_phone(client, admin, sms):
    upload(client, admin, save=True)
    row = client.get(FARMERS, headers=admin, params={"status": "no_login"}).json()["items"]
    assert len(row) == 2 and all(r["phone"].startswith("No login:") for r in row)
    fid = next(r["id"] for r in row if r["name"] == "Same Phone")
    fixed = client.patch(f"{FARMERS}/{fid}", headers=admin, json={"phone": "9876500099"}).json()
    assert fixed["phone"] == "+919876500099"
    assert client.post("/api/v1/auth/otp/request", json={"phone": "9876500099"}).status_code == 200
    res = client.post("/api/v1/auth/otp/verify", json={"phone": "9876500099", "code": sms.sent["+919876500099"]})
    assert res.json()["farmer"]["name"] == "Same Phone"


def _login(client, sms, phone):
    assert client.post("/api/v1/auth/otp/request", json={"phone": phone}).status_code == 200
    body = client.post("/api/v1/auth/otp/verify", json={"phone": phone, "code": sms.sent["+91" + phone]}).json()
    return body, {"Authorization": f"Bearer {body['access_token']}"}


def test_is_this_you_yes(client, admin, sms):
    upload(client, admin, save=True)
    body, h = _login(client, sms, "9876500001")
    f = body["farmer"]
    assert body["is_new_user"] is False and f["needs_confirmation"] is True
    assert f["location"]["village"] == "Viravada" and f["village_code"] and f["mandal_code"]
    assert f["primary_crop"]["code"] == "paddy"
    assert client.post("/api/v1/farmers/me/confirm", headers=h).json()["needs_confirmation"] is False


def test_is_this_you_not_me(client, admin, sms):
    upload(client, admin, save=True)
    _, h = _login(client, sms, "9876500001")
    fresh = client.post("/api/v1/farmers/me/not-me", headers=h)
    assert fresh.status_code == 200, fresh.text
    body = fresh.json()
    assert body["is_new_user"] is True and body["farmer"]["name"] is None
    assert body["farmer"]["phone"] == "+919876500001"
    assert client.get("/api/v1/farmers/me", headers=h).status_code == 401  # the old login is gone
    new_h = {"Authorization": f"Bearer {body['access_token']}"}
    assert client.get("/api/v1/farmers/me", headers=new_h).json()["needs_confirmation"] is False
    # The imported profile stays for the admins, without a login, with the reason
    row = client.get(FARMERS, headers=admin, params={"q": "Kota"}).json()["items"][0]
    assert row["phone"].startswith("No login: The owner of +919876500001 said this isn't them")


def test_moving_village_in_the_app_drops_the_old_code(client, admin, sms):
    upload(client, admin, save=True)
    _, h = _login(client, sms, "9876500001")
    assert client.get("/api/v1/farmers/me", headers=h).json()["village_code"]
    client.patch("/api/v1/farmers/me", headers=h, json={"location": {"village": "Somewhere else"}})
    assert client.get("/api/v1/farmers/me", headers=h).json()["village_code"] is None
