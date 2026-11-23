"""Seasons, the rule book's advice, Crop Passport, and farmers selling to buyers."""

from datetime import date, timedelta

import pytest

from app.modules.croprules.seed import seed
from app.modules.vendors.models import Vendor, VendorCapability
from app.services.crop_history import today_ist
from tests.erp_helpers import API, headers

HIST = "/api/v1/crop-history"


@pytest.fixture
def rules(db_session):
    with db_session() as db:
        seed(db)
        db.commit()


@pytest.fixture
def farmer(client, login, rules):
    """A farmer with a paddy farm. Returns (headers, field id)."""
    h, _ = login("9876543210")
    client.patch(
        "/api/v1/farmers/me",
        headers=h,
        json={
            "name": "Ramesh Babu",
            "preferred_language": "en",
            "location": {"state": "AP", "district": "Guntur", "village": "Kolakaluru"},
        },
    )
    field = client.post("/api/v1/fields", headers=h, json={"name": "East", "crop_code": "paddy", "acreage": 2}).json()
    return h, field["id"]


def add(client, h, **form):
    res = client.post(HIST, headers=h, data=form)
    assert res.status_code == 201, res.text
    return res.json()


def days_ago(n: int) -> str:
    return (today_ist() - timedelta(days=n)).isoformat()


def test_entries_go_into_one_season(client, farmer):
    h, field = farmer
    sow = add(client, h, kind="sowing", name="BPT 5204", field_id=field, happened_on=days_ago(30))
    fert = add(client, h, kind="fertilizer", name="Urea", field_id=field, happened_on=days_ago(5))
    assert sow["plan_id"] and sow["plan_id"] == fert["plan_id"]
    seasons = client.get("/api/v1/seasons", headers=h).json()
    assert len(seasons) == 1
    assert seasons[0]["sowing_date"] == days_ago(30)
    assert seasons[0]["day"] == 30
    # Without a farm, an entry is history only (no season)
    assert add(client, h, kind="disease", name="Blast")["plan_id"] is None


def test_pesticide_waiting_period(client, farmer):
    h, field = farmer
    rec = add(client, h, kind="pesticide", name="Coragen 60 ml", field_id=field, happened_on=days_ago(2))
    assert rec["product"] == "Chlorantraniliprole 18.5% SC"
    assert rec["safe_from"] == (today_ist() - timedelta(days=2) + timedelta(days=40)).isoformat()
    assert [a["code"] for a in rec["advice"]] == ["waiting"]
    assert rec["advice"][0]["reviewed"] is False  # sample data until an agronomist checks it

    advice = client.get("/api/v1/farm/advice", headers=h).json()
    assert advice["alerts"][0]["code"] == "wait_countdown"

    # Harvesting before the safe date is flagged, and buyers will see it
    harvest = add(client, h, kind="harvest", field_id=field)
    assert any(a["code"] == "harvest_too_early" for a in harvest["advice"])
    season = client.get(f"/api/v1/seasons/{rec['plan_id']}", headers=h).json()
    assert season["safety"]["waiting_respected"] == "fail"


def test_banned_and_wrong_crop(client, farmer):
    h, field = farmer
    banned = add(client, h, kind="pesticide", name="Endosulfan", field_id=field)
    assert banned["advice"][0]["level"] == "danger"
    wrong = add(client, h, kind="pesticide", name="Spinosad", field_id=field)  # approved on cotton / chilli only
    assert wrong["advice"][0]["code"] == "not_for_crop"
    unknown = add(client, h, kind="pesticide", name="Some local mix", field_id=field)
    assert unknown["advice"][0]["code"] == "unknown"
    safety = client.get(f"/api/v1/seasons/{banned['plan_id']}", headers=h).json()["safety"]
    assert safety["no_banned"] == "fail" and safety["approved_only"] == "fail"


def test_product_picker(client, farmer):
    h, _ = farmer
    rows = client.get("/api/v1/rules/products", headers=h, params={"crop": "paddy", "kind": "pesticide"}).json()
    assert rows[0]["for_crop"] is True
    assert all(r["status"] != "banned" for r in rows)
    found = client.get("/api/v1/rules/products", headers=h, params={"q": "endosulfan"}).json()
    assert found[0]["status"] == "banned"
    # Picking a product by id names the entry
    rec = add(client, h, kind="pesticide", product_id=str(rows[0]["id"]), field_id=farmer[1])
    assert rec["name"] == rows[0]["name"]


def test_stage_tips(client, farmer):
    h, field = farmer
    add(client, h, kind="sowing", field_id=field, happened_on=days_ago(22))
    tips = client.get("/api/v1/farm/advice", headers=h).json()["tips"]
    assert any(t["title"] == "First urea top dressing" and not t["upcoming"] for t in tips)


def test_share_link_and_lock(client, farmer):
    h, field = farmer
    rec = add(client, h, kind="fertilizer", name="DAP", field_id=field, notes="my private note")
    plan = rec["plan_id"]
    url = client.post(f"/api/v1/seasons/{plan}/share", headers=h).json()["share_url"]
    token = url.rsplit("/", 1)[1]
    public = client.get(f"/api/v1/passport/{token}").json()
    assert public["farmer_name"] == "Ramesh"
    assert public["entries"][0]["notes"] is None  # the farmer's notes stay private
    assert "phone" not in str(public).lower()

    client.post(f"/api/v1/seasons/{plan}/finish", headers=h)
    assert client.patch(f"{HIST}/{rec['id']}", headers=h, json={"name": "Urea"}).json()["error"]["code"] == (
        "season_locked"
    )
    # A new entry on the farm starts a new season
    assert add(client, h, kind="fertilizer", name="Urea", field_id=field)["plan_id"] != plan

    client.delete(f"/api/v1/seasons/{plan}/share", headers=h)
    assert client.get(f"/api/v1/passport/{token}").status_code == 404


@pytest.fixture
def buyer(client, shop, db_session):
    """The approved test vendor, also approved to buy crops. Returns its session."""
    vendor, _ = shop
    with db_session() as db:
        v = db.query(Vendor).one()
        db.add(VendorCapability(vendor_id=v.id, code="crop_buying", status="approved"))
        db.commit()
    return vendor


def test_selling_to_a_buyer(client, farmer, buyer, shop):
    h, field = farmer
    rec = add(client, h, kind="fertilizer", name="Urea", field_id=field)
    listing = client.post(
        "/api/v1/produce/listings",
        headers=h,
        json={"plan_id": rec["plan_id"], "quantity": 20, "ready_on": date.today().isoformat(), "asking_price": 2300},
    )
    assert listing.status_code == 201, listing.text
    lid = listing.json()["public_id"]

    market = client.get(f"{API}/produce", headers=headers(buyer)).json()
    assert market[0]["public_id"] == lid
    assert market[0]["safety"]["no_banned"] == "ok"
    detail = client.get(f"{API}/produce/{lid}", headers=headers(buyer)).json()
    assert detail["passport"]["entries"][0]["name"] == "Urea"
    assert detail["farmer_phone"] is None

    res = client.post(
        f"{API}/produce/{lid}/offers", headers=headers(buyer), json={"price_per_unit": 2250, "quantity": 20}
    )
    assert res.status_code == 201, res.text
    mine = client.get("/api/v1/produce/listings", headers=h).json()[0]
    offer = mine["offers"][0]
    assert offer["buyer"] == "Sri Lakshmi Agro" and offer["contact_phone"] is None

    accepted = client.post(f"/api/v1/produce/offers/{offer['public_id']}/accept", headers=h).json()
    assert accepted["status"] == "agreed"
    assert accepted["offers"][0]["contact_phone"]
    assert client.get(f"{API}/produce/{lid}", headers=headers(buyer)).json()["farmer_phone"] == "+919876543210"

    # Staff see the market
    _, admin = shop
    rows = client.get(f"{API}/admin/produce", headers=headers(admin)).json()
    assert rows[0]["accepted_buyer"] == "Sri Lakshmi Agro"


def test_only_approved_buyers(client, shop, farmer):
    vendor, _ = shop
    res = client.get(f"{API}/produce", headers=headers(vendor))
    assert res.status_code == 403 and res.json()["error"]["code"] == "not_a_buyer"


def test_rule_book_admin(client, shop, rules):
    _, admin = shop
    h = headers(admin)
    summary = client.get(f"{API}/admin/rules/summary", headers=h).json()
    assert summary["products"] > 40 and summary["products_unreviewed"] == summary["products"]
    p = client.get(f"{API}/admin/rules/products", headers=h, params={"q": "coragen"}).json()[0]
    reviewed = client.post(f"{API}/admin/rules/products/{p['id']}/review", headers=h).json()
    assert reviewed["reviewed_at"] and reviewed["reviewed_by"] == "root@annadata.test"
    p["uses"][0]["waiting_days"] = 7
    body = {k: p[k] for k in ("name", "kind", "active_ingredient", "brands", "status", "status_note", "source", "uses")}
    edited = client.put(f"{API}/admin/rules/products/{p['id']}", headers=h, json=body).json()
    assert edited["reviewed_at"] is None  # a change needs a new review
    tip = client.post(
        f"{API}/admin/rules/tips",
        headers=h,
        json={
            "crop_code": "tomato",
            "from_day": 10,
            "to_day": 20,
            "topic": "pest",
            "title_en": "Watch",
            "title_te": "గమనించండి",
            "body_en": "Look",
            "body_te": "చూడండి",
        },  # fmt: skip
    )
    assert tip.status_code == 201, tip.text


def test_snap_with_product_and_quantity(client, farmer, storage):
    from tests.test_crop_history import jpeg

    h, field = farmer
    pid = client.get("/api/v1/rules/products", headers=h, params={"q": "coragen"}).json()[0]["id"]
    res = client.post(
        f"{HIST}/snap",
        headers=h,
        data={"kind": "pesticide", "product_id": str(pid), "field_id": str(field), "quantity": "60", "unit": "ml"},
        files={"photo": ("p.jpg", jpeg(100, 100), "image/jpeg")},
    )
    assert res.status_code == 201, res.text
    body = res.json()
    assert body["product"] == "Chlorantraniliprole 18.5% SC" and body["name"] == body["product"]
    assert body["safe_from"] and body["plan_id"]


def test_entry_without_photo_is_saved_once(client, farmer):
    h, field = farmer
    first = client.post(HIST, headers=h, data={"kind": "irrigation", "field_id": str(field), "client_id": "abc-1"})
    again = client.post(HIST, headers=h, data={"kind": "irrigation", "field_id": str(field), "client_id": "abc-1"})
    assert first.status_code == 201 and again.status_code == 200
    assert first.json()["id"] == again.json()["id"]
