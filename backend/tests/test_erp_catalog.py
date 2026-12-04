import pytest

from app.core.config import get_settings
from tests.erp_helpers import API, PASSWORD, Account, headers

CAT = f"{API}/catalog/listings"
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64

SEED = {
    "category": "seeds",
    "name": {"en": "BPT 5204 Paddy Seed", "te": "బీపీటీ 5204 వరి విత్తనం"},
    "brand": "Sri Lakshmi",
    "attributes": {"variety": "BPT 5204 (Samba Mahsuri)", "crop": "Paddy"},
    "crop_codes": ["paddy"],
    "variants": [
        {"label": "10 kg bag", "unit": "pack", "mrp_paise": 120000, "price_paise": 99000, "stock_qty": 40},
        {"label": "25 kg bag", "unit": "pack", "mrp_paise": 280000, "price_paise": 240000, "stock_qty": 10},
    ],
}
DRONE = {
    "category": "drone_spraying",
    "item_type": "drone_spraying",
    "name": {"en": "Drone spraying for paddy and cotton"},
    "district_codes": ["ap-guntur"],
    "variants": [{"label": "Per acre", "unit": "acre", "price_paise": 50000, "daily_capacity": 30}],
}


def test_listing_goes_live_at_once(client, shop):
    vendor, _ = shop
    res = client.post(CAT, headers=headers(vendor), json=SEED)
    assert res.status_code == 201, res.text
    listing = res.json()
    assert listing["kind"] == "product" and listing["approval_status"] == "live"
    assert listing["visible_to_farmers"] and not listing["enquiry_only"]
    assert listing["district_codes"] == ["ap-guntur", "ap-krishna"]  # default: everywhere the vendor serves
    assert [v["discount_percent"] for v in listing["variants"]] == [18, 14]
    assert listing["name"] == {"en": "BPT 5204 Paddy Seed", "te": "బీపీటీ 5204 వరి విత్తనం"}
    assert [x["name"]["en"] for x in client.get(CAT, headers=headers(vendor)).json()] == ["BPT 5204 Paddy Seed"]


def test_services_have_rates_not_stock(client, shop):
    vendor, _ = shop
    listing = client.post(CAT, headers=headers(vendor), json=DRONE).json()
    assert listing["kind"] == "service" and listing["item_type_name"] == "Drone spraying"
    assert listing["variants"][0] == listing["variants"][0] | {
        "unit": "acre",
        "mrp_paise": None,
        "stock_qty": None,
        "daily_capacity": 30,
    }


def test_only_approved_offerings_can_be_listed(client, shop):
    vendor, _ = shop
    res = client.post(CAT, headers=headers(vendor), json=SEED | {"category": "pesticides"})
    assert res.json()["error"]["code"] == "category_not_approved"
    options = client.get(f"{API}/catalog/options", headers=headers(vendor)).json()
    assert [c["code"] for c in options["categories"]] == ["drone_spraying", "seeds"]
    assert {a["key"] for a in options["categories"][1]["attributes"]} >= {"variety", "crop"}


def test_vendor_must_be_approved_first(client, register, storage, media):
    _, draft = register("new@vendor.test")
    assert client.post(CAT, headers=headers(draft), json=SEED).json()["error"]["code"] == "vendor_not_approved"


@pytest.mark.parametrize(
    ("change", "field"),
    [
        ({"attributes": {"crop": "Paddy"}}, "attributes.variety"),  # required detail missing
        ({"attributes": {"variety": "x", "crop": "y", "colour": "red"}}, "attributes.colour"),
        (
            {"variants": [{"label": "1 kg", "unit": "pack", "mrp_paise": 100, "price_paise": 200, "stock_qty": 1}]},
            "variants.0.price_paise",
        ),
        (
            {"variants": [{"label": "1 kg", "unit": "acre", "mrp_paise": 100, "price_paise": 50, "stock_qty": 1}]},
            "variants.0.unit",
        ),
        ({"variants": [{"label": "1 kg", "unit": "pack", "price_paise": 50, "stock_qty": 1}]}, "variants.0.mrp_paise"),
        ({"district_codes": ["tg-hyderabad"]}, "district_codes"),  # vendor doesn't serve Hyderabad
        ({"crop_codes": ["dragonfruit"]}, "crop_codes"),
        ({"item_type": "tractor"}, "item_type"),
    ],
)
def test_listing_checks(client, shop, change, field):
    vendor, _ = shop
    res = client.post(CAT, headers=headers(vendor), json=SEED | change)
    assert res.status_code == 422, res.text
    assert field in res.json()["error"]["details"]


def test_pesticides_need_registration_number():
    # A pesticide vendor would also need the licence; here we only check the listing rule.
    from app.modules.catalog.rules import ATTRIBUTES

    required = {a.key for a in ATTRIBUTES["pesticides"] if a.required}
    assert required == {"cib_registration_number", "technical_name"}


def test_expensive_products_become_enquiry_only(client, shop):
    vendor, _ = shop
    body = SEED | {
        "variants": [
            {"label": "1 unit", "unit": "pack", "mrp_paise": 9_000_000, "price_paise": 8_500_000, "stock_qty": 1}
        ]
    }
    assert client.post(CAT, headers=headers(vendor), json=body).json()["enquiry_only"]


def test_edit_keeps_variant_ids_and_hide_show_delete(client, shop):
    vendor, _ = shop
    listing = client.post(CAT, headers=headers(vendor), json=SEED).json()
    small = listing["variants"][0]
    edited = SEED | {"variants": [{**SEED["variants"][0], "id": small["id"], "price_paise": 95000, "stock_qty": 0}]}
    res = client.put(f"{CAT}/{listing['id']}", headers=headers(vendor), json=edited).json()
    assert [(v["id"], v["price_paise"]) for v in res["variants"]] == [(small["id"], 95000)]  # 25 kg bag removed
    hidden = client.post(f"{CAT}/{listing['id']}/hide", headers=headers(vendor)).json()
    assert not hidden["active"] and not hidden["visible_to_farmers"]
    assert client.post(f"{CAT}/{listing['id']}/show", headers=headers(vendor)).json()["visible_to_farmers"]
    assert client.delete(f"{CAT}/{listing['id']}", headers=headers(vendor)).status_code == 204
    assert client.get(f"{CAT}/{listing['id']}", headers=headers(vendor)).status_code == 404


def test_photos_are_public(client, shop, media, tmp_path):
    vendor, _ = shop
    listing = client.post(CAT, headers=headers(vendor), json=SEED).json()
    res = client.post(
        f"{CAT}/{listing['id']}/images", headers=headers(vendor), files={"file": ("p.png", PNG, "image/png")}
    )
    assert res.status_code == 201, res.text
    image = res.json()["images"][0]
    photo = client.get(image["url"])  # no login needed
    assert photo.status_code == 200 and photo.content == PNG
    assert "immutable" in photo.headers["cache-control"]
    pdf = client.post(
        f"{CAT}/{listing['id']}/images", headers=headers(vendor), files={"file": ("x.pdf", b"%PDF-1.7", "image/png")}
    )
    assert pdf.json()["error"]["code"] == "unsupported_file_type"
    assert client.get("/api/v1/media/catalog/..%2F..%2F.env").status_code == 404
    client.delete(f"{CAT}/{listing['id']}/images/{image['key']}", headers=headers(vendor))
    assert client.get(image["url"]).status_code == 404


def test_vendors_cannot_touch_each_others_listings(client, shop, register):
    vendor, _ = shop
    listing = client.post(CAT, headers=headers(vendor), json=SEED).json()
    _, other = register("other@vendor.test")
    assert client.get(f"{CAT}/{listing['id']}", headers=headers(other)).status_code == 403  # not approved yet
    assert client.get(f"{CAT}/{listing['id']}", headers={}).status_code == 401


def test_admin_takes_a_listing_down_and_vendor_is_told(client, shop, mail):
    vendor, admin = shop
    listing = client.post(CAT, headers=headers(vendor), json=SEED).json()
    url = f"{API}/admin/catalog/listings/{listing['id']}"
    res = client.post(f"{url}/remove", headers=headers(admin), json={"reason": "Photo shows a different brand"})
    assert res.json()["removed"] and not res.json()["visible_to_farmers"]
    assert res.json()["vendor_name"] == "Sri Lakshmi Agro"
    assert "taken down" in mail.sent[-1][1] and "different brand" in mail.sent[-1][2]
    mine = client.get(f"{CAT}/{listing['id']}", headers=headers(vendor)).json()
    assert mine["removed"] and mine["removed_reason"] == "Photo shows a different brand"
    # Editing doesn't bring it back; only Annadata can
    assert not client.put(f"{CAT}/{listing['id']}", headers=headers(vendor), json=SEED).json()["visible_to_farmers"]
    assert client.post(f"{url}/restore", headers=headers(admin)).json()["visible_to_farmers"]
    assert client.get(f"{API}/admin/catalog/listings", headers=headers(vendor)).status_code == 403


def test_admin_sees_products_vendor_by_vendor(client, shop):
    vendor, admin = shop
    seed = client.post(CAT, headers=headers(vendor), json=SEED).json()
    client.post(CAT, headers=headers(vendor), json=DRONE)
    client.post(
        f"{API}/admin/catalog/listings/{seed['id']}/remove",
        headers=headers(admin),
        json={"reason": "Photo shows a different brand"},
    )
    url = f"{API}/admin/catalog/vendors"
    [row] = client.get(url, headers=headers(admin)).json()
    assert row | {"vendor_id": None} == {
        "vendor_id": None,
        "vendor_name": "Sri Lakshmi Agro",
        "vendor_status": "approved",
        "district_code": row["district_code"],
        "total": 2,
        "pending": 0,
        "removed": 1,
    }
    assert client.get(url, headers=headers(admin), params={"q": "lakshmi"}).json()[0]["total"] == 2
    assert client.get(url, headers=headers(admin), params={"q": "nobody"}).json() == []
    assert client.get(url, headers=headers(admin), params={"pending": True}).json() == []
    assert len(client.get(url, headers=headers(admin), params={"removed": True}).json()) == 1
    # The vendor's own products: the existing list, filtered by vendor
    mine = client.get(f"{API}/admin/catalog/listings", headers=headers(admin), params={"vendor": row["vendor_id"]})
    assert len(mine.json()) == 2
    assert client.get(url, headers=headers(vendor)).status_code == 403


def test_approval_can_be_switched_on(client, shop, monkeypatch):
    vendor, admin = shop
    monkeypatch.setattr(get_settings(), "catalog_requires_approval", True)
    listing = client.post(CAT, headers=headers(vendor), json=SEED).json()
    assert listing["approval_status"] == "pending" and not listing["visible_to_farmers"]
    queue = client.get(f"{API}/admin/catalog/listings", headers=headers(admin), params={"pending": True}).json()
    assert [x["id"] for x in queue] == [listing["id"]]
    res = client.post(f"{API}/admin/catalog/listings/{listing['id']}/approve", headers=headers(admin))
    assert res.json()["visible_to_farmers"]


def test_stock_update_keeps_listing_live(client, shop, monkeypatch):
    vendor, admin = shop
    listing = client.post(CAT, headers=headers(vendor), json=SEED).json()
    monkeypatch.setattr(get_settings(), "catalog_requires_approval", True)
    small, large = (v["id"] for v in listing["variants"])
    res = client.post(f"{CAT}/{listing['id']}/stock", headers=headers(vendor), json={"stock": {small: 0, large: 75}})
    assert res.status_code == 200, res.text
    out = res.json()
    assert [v["stock_qty"] for v in out["variants"]] == [0, 75]
    assert out["approval_status"] == "live" and out["visible_to_farmers"]  # stock alone needs no re-approval

    bad = client.post(f"{CAT}/{listing['id']}/stock", headers=headers(vendor), json={"stock": {"nope": 1}})
    assert bad.status_code == 422 and "stock.nope" in bad.json()["error"]["details"]
    drone = client.post(CAT, headers=headers(vendor), json=DRONE).json()
    rate = drone["variants"][0]["id"]
    res = client.post(f"{CAT}/{drone['id']}/stock", headers=headers(vendor), json={"stock": {rate: 5}})
    assert res.status_code == 422


def test_suspended_vendor_listings_disappear(client, shop):
    vendor, admin = shop
    listing = client.post(CAT, headers=headers(vendor), json=SEED).json()
    vendor_id = client.get(f"{API}/vendor", headers=headers(vendor)).json()["id"]
    client.post(
        f"{API}/admin/vendors/{vendor_id}/suspend", headers=headers(admin), json={"reason": "Fake seed complaints"}
    )
    admin_view = client.get(f"{API}/admin/catalog/listings", headers=headers(admin)).json()
    assert admin_view[0]["id"] == listing["id"] and not admin_view[0]["visible_to_farmers"]
    assert client.get(CAT, headers=headers(vendor)).json()["error"]["code"] == "vendor_not_approved"


# ---------- Vendor team ----------


def test_owner_invites_staff_who_can_list_but_not_see_kyc(client, shop, mail, clock):
    vendor, _ = shop
    res = client.post(
        f"{API}/vendor/team", headers=headers(vendor), json={"email": "helper@vendor.test", "full_name": "Shop Helper"}
    )
    assert res.status_code == 201, res.text
    assert [m["role"] for m in res.json()] == ["vendor_owner", "vendor_staff"]
    token = mail.last_token("helper@vendor.test")
    assert client.post(f"{API}/auth/invite/accept", json={"token": token, "password": PASSWORD}).status_code == 204
    staff = Account(client, clock, "helper@vendor.test").login()
    assert staff["user"]["roles"] == ["vendor_staff"]

    assert client.post(CAT, headers=headers(staff), json=SEED).status_code == 201
    mine = client.get(f"{API}/vendor", headers=headers(staff)).json()
    # Staff don't see the tax IDs, bank account or KYC documents (audit WEB-01)
    assert mine["pan"] is None and mine["gstin"] is None and mine["bank_account"] is None
    assert mine["pan_card_document"] is None and mine["trade_name"]
    pan_doc = client.get(f"{API}/vendor", headers=headers(vendor)).json()["pan_card_document"]["id"]
    assert client.get(f"{API}/documents/{pan_doc}", headers=headers(staff)).status_code == 404  # KYC: owner only
    assert client.get(f"{API}/documents/{pan_doc}", headers=headers(vendor)).status_code == 200
    assert client.put(f"{API}/vendor/bank-account", headers=headers(staff), json={}).status_code in (403, 422)
    assert client.get(f"{API}/vendor/team", headers=headers(staff)).status_code == 403

    staff_id = res.json()[1]["id"]
    client.post(f"{API}/vendor/team/{staff_id}/disable", headers=headers(vendor))
    assert client.get(CAT, headers=headers(staff)).status_code == 401  # logged out at once


def test_owner_cannot_disable_themselves_through_team(client, shop):
    vendor, _ = shop
    owner_id = vendor["user"]["id"]
    assert client.post(f"{API}/vendor/team/{owner_id}/disable", headers=headers(vendor)).status_code == 404


def test_organic_products_always_wait_for_admin_approval(client, shop, db_session):
    from sqlalchemy import select

    from app.modules.vendors.models import Vendor, VendorCapability

    vendor, admin = shop
    vendor_id = client.get(f"{API}/vendor", headers=headers(vendor)).json()["id"]
    with db_session() as db:
        row = db.scalar(select(Vendor).where(Vendor.public_id == vendor_id))
        row.capabilities.append(VendorCapability(code="pesticides_organic", status="approved"))
        db.commit()
    body = {
        "category": "pesticides_organic",
        "name": {"en": "Neem oil 1500 ppm"},
        "attributes": {"product_type": "Neem-based"},
        "variants": [{"label": "1 L", "unit": "pack", "mrp_paise": 60000, "price_paise": 50000, "stock_qty": 20}],
    }
    res = client.post(CAT, headers=headers(vendor), json=body)
    assert res.status_code == 422  # every detail is required, there is no licence to vouch for it
    body["attributes"] = {
        "product_type": "Neem-based",
        "ingredients": "Azadirachtin 1500 ppm",
        "formulation": "Liquid",
        "target_pests": "Aphids, whitefly",
        "usage": "3 ml per litre, spray",
        "manufacturer": "Green Agro",
        "shelf_life": "2 years",
    }
    listing = client.post(CAT, headers=headers(vendor), json=body).json()
    assert (
        listing["approval_status"] == "pending" and not listing["visible_to_farmers"]
    )  # even with approval switched off
    res = client.post(f"{API}/admin/catalog/listings/{listing['id']}/approve", headers=headers(admin))
    assert res.json()["visible_to_farmers"]


def test_product_needs_brand_and_label_image(client, shop):
    vendor, _ = shop
    no_label = client.post(CAT, headers=headers(vendor), json=SEED | {"label_image_key": None})
    assert no_label.status_code == 422 and "label_image_key" in no_label.json()["error"]["details"]
    no_brand = client.post(CAT, headers=headers(vendor), json=SEED | {"brand": None})
    assert "brand" in no_brand.json()["error"]["details"]
    # drone spraying is a service: no brand, no label
    assert client.post(CAT, headers=headers(vendor), json=DRONE).status_code == 201


def test_licensed_seeds_need_licence_number_and_both_documents(client, shop):
    vendor, _ = shop
    label = client.post(
        f"{API}/catalog/label-image", headers=headers(vendor), files={"file": ("l.png", PNG, "image/png")}
    ).json()["key"]
    bare = SEED | {"label_image_key": label}
    details = client.post(CAT, headers=headers(vendor), json=bare).json()["error"]["details"]
    assert {"product_licence_number", "marketing_approval_document_id", "quality_report_document_id"} <= set(details)


def test_saved_product_shows_label_licence_and_documents(client, shop):
    vendor, _ = shop
    listing = client.post(CAT, headers=headers(vendor), json=SEED).json()
    assert listing["label_image"]["url"].startswith("/api/v1/media/catalog/")
    assert listing["product_licence_number"] == "LIC-1"
    assert listing["marketing_approval_document"]["filename"] and listing["quality_report_document"]["filename"]
    # Editing without sending the documents again keeps the ones on file
    edit = client.put(
        f"{CAT}/{listing['id']}",
        headers=headers(vendor),
        json=SEED | {"label_image_key": listing["label_image"]["key"], "product_licence_number": "LIC-2"},
    ).json()
    assert (
        edit["product_licence_number"] == "LIC-2"
        and edit["quality_report_document"]["id"] == listing["quality_report_document"]["id"]
    )


def test_options_name_the_marketing_approval_after_the_state(client, shop):
    vendor, _ = shop
    options = client.get(f"{API}/catalog/options", headers=headers(vendor)).json()
    assert options["marketing_approval_name"] == "Andhra Pradesh marketing approval"  # the test vendor is in Guntur
    assert {c["code"]: c["needs_compliance"] for c in options["categories"]}["seeds"] is True
