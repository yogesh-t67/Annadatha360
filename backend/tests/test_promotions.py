from app.modules.promotions import rules
from tests.erp_helpers import API, headers
from tests.test_erp_catalog import SEED
from tests.test_farmer_ads import CAT, PROMO, promote

ADMIN = f"{API}/admin/promotions"


def _seed(client, vendor) -> dict:
    return client.post(CAT, headers=headers(vendor), json=SEED).json()


def _create(client, vendor, listing, **body):
    return client.post(
        PROMO,
        headers=headers(vendor),
        json={
            "listing_id": listing["id"],
            "variant_id": listing["variants"][0]["id"],
            "placement": "top_banner",
            "plan": "daily",
            "quantity": 3,
            "district_codes": ["ap-guntur"],
        }
        | body,
    )


def test_price_is_rate_times_quantity_times_districts():
    r = rules.DEFAULT_RATES
    q = rules.quote(r, "top_banner", "daily", 3, 2)
    assert (q.days, q.subtotal_paise, q.discount_paise) == (3, 9_900 * 6, 0)
    assert q.gst_paise == round(9_900 * 6 * 0.18) and q.total_paise == q.subtotal_paise + q.gst_paise
    both = rules.quote(r, "both", "weekly", 2, 1)
    assert both.days == 14 and both.subtotal_paise == (59_900 + 29_900) * 2
    assert both.discount_paise == both.subtotal_paise * 15 // 100


def test_options_list_my_listings_with_rates(client, shop):
    vendor, _ = shop
    _seed(client, vendor)
    opts = client.get(f"{PROMO}/options", headers=headers(vendor)).json()
    assert [p["code"] for p in opts["placements"]] == ["top_banner", "home_feed"]
    assert opts["placements"][0]["rates"] == rules.DEFAULT_RATES["top_banner"]
    listing = opts["listings"][0]
    assert listing["name"] == "BPT 5204 Paddy Seed" and listing["hidden_reason"] is None
    assert listing["variants"][0] | {"mrp_paise": 120000, "price_paise": 99000} == listing["variants"][0]
    assert listing["districts"] == [{"code": "ap-guntur", "name": "Guntur"}, {"code": "ap-krishna", "name": "Krishna"}]


def test_pay_then_live_with_receipt(client, shop):
    vendor, _ = shop
    res = _create(client, vendor, _seed(client, vendor))
    assert res.status_code == 201, res.text
    p = res.json()
    assert (
        p["status"] == "pending_payment"
        and p["total_paise"] == rules.quote(rules.DEFAULT_RATES, "top_banner", "daily", 3, 1).total_paise
    )

    res = client.post(
        f"{PROMO}/{p['id']}/pay",
        headers=headers(vendor),
        json={
            "method": "card",
            "card_number": "4111 1111 1111 1234",
            "card_name": "Ravi",
            "card_expiry": "12/29",
            "card_cvv": "123",
        },
    )
    assert res.status_code == 200, res.text
    paid = res.json()
    assert paid["status"] == "live" and paid["payment"]["method_detail"] == "Visa •••• 1234"
    assert paid["payment"]["amount_paise"] == p["total_paise"] and paid["payment"]["receipt_no"].startswith("ANP-")
    assert paid["payment"]["gateway_payment_id"].startswith("pay_")
    # Paying twice is refused.
    again = client.post(f"{PROMO}/{p['id']}/pay", headers=headers(vendor), json={"method": "upi", "upi_id": "x@y"})
    assert again.status_code == 409


def test_any_details_pay_but_something_must_be_entered(client, shop):
    vendor, _ = shop
    p = _create(client, vendor, _seed(client, vendor)).json()
    assert client.post(f"{PROMO}/{p['id']}/pay", headers=headers(vendor), json={"method": "upi"}).status_code == 422
    res = client.post(
        f"{PROMO}/{p['id']}/pay", headers=headers(vendor), json={"method": "netbanking", "bank": "State Bank of India"}
    )
    assert res.status_code == 200 and res.json()["payment"]["method_detail"] == "State Bank of India"


def test_checks_offer_districts_and_length(client, shop):
    vendor, _ = shop
    seed = _seed(client, vendor)
    assert _create(client, vendor, seed, tag="offer").json()["error"]["code"] == "offer_price_required"
    assert (
        _create(client, vendor, seed, tag="offer", offer_price_paise=130000).json()["error"]["code"]
        == "offer_above_mrp"
    )
    assert (
        _create(client, vendor, seed, district_codes=["ap-kurnool"]).json()["error"]["code"] == "district_not_offered"
    )
    assert _create(client, vendor, seed, plan="monthly", quantity=4).json()["error"]["code"] == "too_long"
    assert _create(client, vendor, seed, start_date="2020-01-01").json()["error"]["code"] == "bad_start_date"


def test_cancel_only_before_paying(client, shop):
    vendor, _ = shop
    seed = _seed(client, vendor)
    p = _create(client, vendor, seed).json()
    assert client.post(f"{PROMO}/{p['id']}/cancel", headers=headers(vendor)).json()["status"] == "cancelled"
    assert (
        client.post(
            f"{PROMO}/{p['id']}/pay", headers=headers(vendor), json={"method": "upi", "upi_id": "a@b"}
        ).status_code
        == 409
    )
    paid = promote(client, vendor, seed)
    assert client.post(f"{PROMO}/{paid['id']}/cancel", headers=headers(vendor)).status_code == 409


def test_admin_sees_who_paid_how_much_for_what(client, shop):
    vendor, admin = shop
    promote(client, vendor, _seed(client, vendor), placement="both")
    rows = client.get(ADMIN, headers=headers(admin)).json()
    assert len(rows) == 1
    row = rows[0]
    assert row["vendor_name"] == "Sri Lakshmi Agro" and row["product_name"] == "BPT 5204 Paddy Seed"
    assert row["placement_name"] == "Top Banner + Home Feed" and row["payment"]["method_detail"] == "ravi@okhdfc"
    assert row["payment"]["paid_by_email"]
    summary = client.get(f"{ADMIN}/summary", headers=headers(admin)).json()
    assert (
        summary | {"paid_count": 1, "live_count": 1, "revenue_paise": row["total_paise"], "vendors_count": 1} == summary
    )
    assert client.get(ADMIN, headers=headers(admin), params={"state": "ended"}).json() == []
    assert len(client.get(ADMIN, headers=headers(admin), params={"q": "lakshmi"}).json()) == 1
    # Vendors can't see the admin list.
    assert client.get(ADMIN, headers=headers(vendor)).status_code == 403


def test_admin_changes_rates_for_new_promotions(client, shop):
    vendor, admin = shop
    body = [{"placement": "top_banner", "daily_paise": 20000, "weekly_paise": 100000, "monthly_paise": 300000}]
    res = client.put(f"{ADMIN}/rates", headers=headers(admin), json=body)
    assert res.status_code == 200, res.text
    assert res.json()[0]["daily_paise"] == 20000 and res.json()[1]["daily_paise"] == 4900
    p = _create(client, vendor, _seed(client, vendor), quantity=1).json()
    assert p["subtotal_paise"] == 20000
    assert client.put(f"{ADMIN}/rates", headers=headers(vendor), json=body).status_code == 403


def test_admin_removes_an_ad_and_it_stays_in_the_history(client, shop, login, mail):
    from tests.test_farmer_ads import ADS, _farmer

    vendor, admin = shop
    paid = promote(client, vendor, _seed(client, vendor))
    farmer = _farmer(client, login, "Guntur")
    assert len(client.get(ADS, headers=farmer).json()) == 1

    # Vendors and Operations can't remove; a reason is required.
    assert (
        client.post(f"{ADMIN}/{paid['id']}/remove", headers=headers(vendor), json={"reason": "Fake offer"}).status_code
        == 403
    )
    assert client.post(f"{ADMIN}/{paid['id']}/remove", headers=headers(admin), json={"reason": ""}).status_code == 422

    res = client.post(f"{ADMIN}/{paid['id']}/remove", headers=headers(admin), json={"reason": "Misleading price"})
    assert res.status_code == 200, res.text
    row = res.json()
    assert row["status"] == "removed" and row["removed_reason"] == "Misleading price" and row["removed_by_name"]
    assert row["payment"]["amount_paise"] == paid["total_paise"]  # the payment record stays

    assert client.get(ADS, headers=farmer).json() == []  # gone from the app at once
    assert [r["id"] for r in client.get(ADMIN, headers=headers(admin), params={"state": "removed"}).json()] == [
        paid["id"]
    ]
    assert client.get(ADMIN, headers=headers(admin), params={"state": "live"}).json() == []
    summary = client.get(f"{ADMIN}/summary", headers=headers(admin)).json()
    assert (summary["live_count"], summary["removed_count"], summary["revenue_paise"]) == (0, 1, paid["total_paise"])
    # The vendor sees why, and is emailed.
    mine = client.get(f"{PROMO}/{paid['id']}", headers=headers(vendor)).json()
    assert (mine["status"], mine["removed_reason"]) == ("removed", "Misleading price")
    assert any("taken down" in subject for _, subject, _ in mail.sent)
    assert (
        client.post(f"{ADMIN}/{paid['id']}/remove", headers=headers(admin), json={"reason": "again"}).status_code == 409
    )
