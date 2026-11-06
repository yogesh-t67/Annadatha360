from tests.erp_helpers import API, headers
from tests.test_erp_catalog import DRONE, SEED

CAT = f"{API}/catalog/listings"
PROMO = f"{API}/promotions"
ADS = "/api/v1/ads"


def _farmer(client, login, district: str, state: str = "AP") -> dict:
    farmer, _ = login()
    farmer["X-App-Language"] = "en"
    res = client.patch("/api/v1/farmers/me", headers=farmer, json={"location": {"state": state, "district": district}})
    assert res.status_code == 200, res.text
    return farmer


def promote(client, vendor, listing: dict, **body) -> dict:
    """Buys a promotion for the listing and pays for it (demo payment)."""
    body = {
        "listing_id": listing["id"],
        "variant_id": listing["variants"][0]["id"],
        "placement": "top_banner",
        "plan": "weekly",
        "quantity": 1,
        "district_codes": listing["district_codes"],
    } | body
    res = client.post(PROMO, headers=headers(vendor), json=body)
    assert res.status_code == 201, res.text
    res = client.post(
        f"{PROMO}/{res.json()['id']}/pay", headers=headers(vendor), json={"method": "upi", "upi_id": "ravi@okhdfc"}
    )
    assert res.status_code == 200, res.text
    return res.json()


def test_only_paid_promotions_are_advertised(client, shop, login):
    vendor, _ = shop
    seed = client.post(CAT, headers=headers(vendor), json=SEED).json()  # Guntur + Krishna
    client.post(CAT, headers=headers(vendor), json=DRONE)  # listed, but not promoted
    farmer = _farmer(client, login, "Krishna")
    assert client.get(ADS, headers=farmer).json() == []

    promo = promote(client, vendor, seed, district_codes=["ap-krishna"])
    ads = client.get(ADS, headers=farmer).json()
    assert [a["title"] for a in ads] == ["BPT 5204 Paddy Seed"]
    assert (
        ads[0]
        | {
            "id": promo["id"],
            "listing_id": seed["id"],
            "vendor_name": "Sri Lakshmi Agro",
            "price_paise": 99000,
            "discount_percent": 18,
            "unit": "10 kg bag",
            "placements": ["top_banner"],
        }
        == ads[0]
    )

    # Only in the districts paid for. The district on screen wins over the saved profile.
    assert client.get(ADS, headers=farmer, params={"state": "AP", "district": "Guntur"}).json() == []
    assert client.get(ADS, headers=farmer, params={"state": "TG", "district": "Hyderabad"}).json() == []


def test_offer_price_tag_and_placements(client, shop, login):
    vendor, _ = shop
    seed = client.post(CAT, headers=headers(vendor), json=SEED).json()
    promote(client, vendor, seed, placement="both", tag="offer", offer_price_paise=89000, headline="Kharif special")
    ad = client.get(ADS, headers=_farmer(client, login, "Guntur")).json()[0]
    assert (ad["price_paise"], ad["mrp_paise"], ad["discount_percent"]) == (89000, 120000, 26)
    assert (ad["tag"], ad["headline"], ad["placements"]) == ("offer", "Kharif special", ["top_banner", "home_feed"])


def test_ads_follow_farmer_language(client, shop, login):
    vendor, _ = shop
    promote(client, vendor, client.post(CAT, headers=headers(vendor), json=SEED).json())
    farmer = _farmer(client, login, "Guntur")
    assert client.get(ADS, headers=farmer | {"X-App-Language": "te"}).json()[0]["title"] == "బీపీటీ 5204 వరి విత్తనం"


def test_hidden_or_sold_out_listings_are_not_advertised(client, shop, login):
    vendor, _ = shop
    hidden = client.post(CAT, headers=headers(vendor), json=SEED).json()
    promote(client, vendor, hidden)
    client.post(f"{CAT}/{hidden['id']}/hide", headers=headers(vendor))
    sold = client.post(CAT, headers=headers(vendor), json=SEED | {"name": {"en": "Sold out seed"}}).json()
    promote(client, vendor, sold)
    body = SEED | {
        "name": {"en": "Sold out seed"},
        "variants": [v | {"id": sold["variants"][i]["id"], "stock_qty": 0} for i, v in enumerate(SEED["variants"])],
    }
    assert client.put(f"{CAT}/{sold['id']}", headers=headers(vendor), json=body).status_code == 200
    farmer = _farmer(client, login, "Guntur")
    assert client.get(ADS, headers=farmer).json() == []
    # The vendor is told why their paid ad isn't showing.
    reasons = {p["product_name"]: p["showing_reason"] for p in client.get(PROMO, headers=headers(vendor)).json()}
    assert reasons == {"BPT 5204 Paddy Seed": "Hidden by you", "Sold out seed": "'10 kg bag' is out of stock"}


def test_ended_promotions_stop(client, shop, login, db_session):
    from datetime import timedelta

    from app.core.security import utcnow
    from app.modules.promotions.models import Promotion

    vendor, _ = shop
    promote(client, vendor, client.post(CAT, headers=headers(vendor), json=SEED).json())
    with db_session() as db:
        p = db.query(Promotion).one()
        p.starts_at, p.ends_at = utcnow() - timedelta(days=8), utcnow() - timedelta(days=1)
        db.commit()
    assert client.get(ADS, headers=_farmer(client, login, "Guntur")).json() == []
    assert client.get(PROMO, headers=headers(vendor)).json()[0]["status"] == "ended"


def test_no_district_no_ads(client, shop, login):
    vendor, _ = shop
    promote(client, vendor, client.post(CAT, headers=headers(vendor), json=SEED).json())
    farmer, _ = login()
    assert client.get(ADS, headers=farmer).json() == []
    assert client.get(ADS).json() == []  # no login and no district: nothing to match on


def test_one_vendor_still_fills_the_carousel(client, shop, login):
    vendor, _ = shop
    for i in range(4):
        promote(
            client, vendor, client.post(CAT, headers=headers(vendor), json=SEED | {"name": {"en": f"Seed {i}"}}).json()
        )
    assert len(client.get(ADS, headers=_farmer(client, login, "Guntur")).json()) == 4


def test_telugu_farmers_see_the_whole_ad_in_telugu(client, shop, login, monkeypatch):
    from app.modules.promotions import translate

    asked: list[dict] = []

    def fake_translate(db, texts):
        asked.append(dict(texts))
        return {k: f"తె:{v}" for k, v in texts.items()}

    monkeypatch.setattr(translate, "machine_translate", fake_translate)
    vendor, _ = shop
    seed = client.post(CAT, headers=headers(vendor), json=SEED).json()  # has a Telugu product name
    promo = promote(client, vendor, seed, headline="Limited stock", telugu={"vendor_name": "శ్రీ లక్ష్మి ఆగ్రో"})
    assert asked == [{"brand": "Sri Lakshmi", "unit": "10 kg bag"}]  # typed + suggested headline need no AI
    assert promo["telugu"] == {
        "vendor_name": "శ్రీ లక్ష్మి ఆగ్రో",
        "brand": "తె:Sri Lakshmi",
        "unit": "తె:10 kg bag",
        "headline": "పరిమిత స్టాక్",
    }
    assert promo["telugu_typed"] == ["vendor_name"]

    farmer = _farmer(client, login, "Guntur")
    ad = client.get(ADS, headers=farmer | {"X-App-Language": "te"}).json()[0]
    assert (ad["title"], ad["vendor_name"], ad["brand"], ad["unit"], ad["headline"]) == (
        "బీపీటీ 5204 వరి విత్తనం",
        "శ్రీ లక్ష్మి ఆగ్రో",
        "తె:Sri Lakshmi",
        "తె:10 kg bag",
        "పరిమిత స్టాక్",
    )
    en = client.get(ADS, headers=farmer).json()[0]
    assert (en["vendor_name"], en["unit"], en["headline"]) == ("Sri Lakshmi Agro", "10 kg bag", "Limited stock")

    # The vendor corrects the brand; emptying their shop name box goes back to the automatic translation.
    res = client.put(
        f"{PROMO}/{promo['id']}/telugu", headers=headers(vendor), json={"brand": "శ్రీ లక్ష్మి", "vendor_name": ""}
    )
    assert res.status_code == 200, res.text
    assert res.json()["telugu"]["brand"] == "శ్రీ లక్ష్మి" and res.json()["telugu_typed"] == ["brand"]
    assert res.json()["telugu"]["vendor_name"] == "తె:Sri Lakshmi Agro"


def test_untranslated_custom_headline_is_left_out_in_telugu(client, shop, login, monkeypatch):
    from app.modules.promotions import translate

    monkeypatch.setattr(translate, "machine_translate", lambda db, texts: {})  # AI not set up
    vendor, _ = shop
    promote(client, vendor, client.post(CAT, headers=headers(vendor), json=SEED).json(), headline="Diwali dhamaka")
    ad = client.get(ADS, headers=_farmer(client, login, "Guntur") | {"X-App-Language": "te"}).json()[0]
    assert ad["headline"] is None  # the app shows the Telugu "x% off" line instead
    assert ad["vendor_name"] == "Sri Lakshmi Agro"  # names fall back to English


def test_approved_vendor_changes_districts(client, shop, login):
    """Districts can change after approval; a district taken off leaves the listings and the ads there too."""
    vendor, _ = shop
    assert client.get(f"{API}/vendor", headers=headers(vendor)).json()["areas_editable"] is True
    seed = client.post(CAT, headers=headers(vendor), json=SEED).json()  # Guntur + Krishna
    promote(client, vendor, seed)
    krishna = _farmer(client, login, "Krishna")
    assert len(client.get(ADS, headers=krishna).json()) == 1

    res = client.put(f"{API}/vendor/service-areas", headers=headers(vendor), json={"district_codes": ["ap-guntur"]})
    assert res.status_code == 200, res.text
    assert [a["code"] for a in res.json()["service_areas"]] == ["ap-guntur"]
    assert client.get(f"{CAT}/{seed['id']}", headers=headers(vendor)).json()["district_codes"] == ["ap-guntur"]
    assert client.get(ADS, headers=krishna).json() == []
    assert len(client.get(ADS, headers=krishna, params={"state": "AP", "district": "Guntur"}).json()) == 1


def test_tapping_an_ad_opens_the_product_and_seller(client, shop, login, db_session):
    from datetime import timedelta

    from app.core.security import utcnow
    from app.modules.promotions.models import Promotion

    vendor, _ = shop
    seed = client.post(CAT, headers=headers(vendor), json=SEED).json()
    promo = promote(client, vendor, seed, tag="offer", offer_price_paise=89000)
    farmer = _farmer(client, login, "Guntur")

    res = client.get(f"{ADS}/{promo['id']}", headers=farmer)
    assert res.status_code == 200, res.text
    page = res.json()
    assert (page["title"], page["price_paise"], page["unit"]) == ("BPT 5204 Paddy Seed", 89000, "10 kg bag")
    assert {"label": "Variety / hybrid name", "value": "BPT 5204 (Samba Mahsuri)"} in page["details"]
    assert page["crop_codes"] == ["paddy"]
    # Every pack; the advertised one at the offer price.
    assert [(p["label"], p["price_paise"], p["advertised"]) for p in page["packs"]] == [
        ("10 kg bag", 89000, True),
        ("25 kg bag", 240000, False),
    ]
    assert (
        page["seller"]
        | {
            "name": "Sri Lakshmi Agro",
            "phone": "+919876543210",
            "address": "12-3 Main Road",
            "district": "Guntur",
            "state": "AP",
            "pincode": "522001",
        }
        == page["seller"]
    )

    # In the farmer's language.
    te = client.get(f"{ADS}/{promo['id']}", headers=farmer | {"X-App-Language": "te"}).json()
    assert te["title"] == "బీపీటీ 5204 వరి విత్తనం"

    # Unknown, ended or never-paid ads are not found.
    assert client.get(f"{ADS}/nope", headers=farmer).status_code == 404
    with db_session() as db:
        p = db.query(Promotion).one()
        p.ends_at = utcnow() - timedelta(days=1)
        db.commit()
    assert client.get(f"{ADS}/{promo['id']}", headers=farmer).status_code == 404


def test_ads_need_no_login_only_the_district(client, shop):
    """A farmer who hasn't signed in or verified a phone still sees the ads of the district they picked."""
    vendor, _ = shop
    promo = promote(
        client, vendor, client.post(CAT, headers=headers(vendor), json=SEED).json(), district_codes=["ap-guntur"]
    )

    ads = client.get(ADS, params={"state": "AP", "district": "Guntur"}, headers={"X-App-Language": "te"}).json()
    assert [a["id"] for a in ads] == [promo["id"]]
    assert ads[0]["title"] == "బీపీటీ 5204 వరి విత్తనం"
    assert client.get(ADS, params={"state": "AP", "district": "Krishna"}).json() == []
    assert client.get(ADS).json() == []  # no district, no account: nothing to match on

    page = client.get(f"{ADS}/{promo['id']}")
    assert page.status_code == 200, page.text
    assert page.json()["seller"]["name"] == "Sri Lakshmi Agro"

    # An expired or broken token is treated as no login, not refused.
    assert client.get(
        ADS, params={"state": "AP", "district": "Guntur"}, headers={"Authorization": "Bearer nope"}
    ).json()
