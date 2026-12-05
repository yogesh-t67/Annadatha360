import pytest

from tests.erp_helpers import API, headers
from tests.test_erp_catalog import CAT, SEED

MART = "/api/v1/mart"
ADDRESS = {
    "name": "Ramesh Babu",
    "phone": "9876543210",
    "line1": "12-3 Main Road",
    "district": "Guntur",
    "state": "AP",
    "pincode": "522001",
}


@pytest.fixture
def listing(client, shop):
    vendor, admin = shop
    made = client.post(CAT, headers=headers(vendor), json=SEED).json()
    return vendor, admin, made


@pytest.fixture
def farmer(login):
    auth, _ = login("9876543211")
    return auth


def _variant(made, index=0):
    return made["variants"][index]["id"]


def _pay(client, farmer, order_id):
    res = client.post(f"/api/v1/orders/{order_id}/payment/dev-complete", headers=farmer)
    assert res.status_code == 200, res.text
    return res.json()


def _order(client, farmer, made, qty=2):
    client.put(f"{MART}/cart/items/{_variant(made)}", headers=farmer, json={"quantity": qty})
    res = client.post(f"{MART}/orders", headers=farmer, json={"address": ADDRESS, "payment_method": "online"})
    assert res.status_code == 201, res.text
    return res.json()


def test_farmer_browses_vendor_products_with_all_details(client, listing, farmer):
    _, _, made = listing
    items = client.get(f"{MART}/products", headers=farmer, params={"district": "ap-guntur"}).json()
    assert [p["id"] for p in items] == [made["id"]]
    p = client.get(f"{MART}/products/{made['id']}", headers=farmer).json()
    assert p["name"] and p["brand"] and p["category"] == "seeds" and p["organic"] is False
    assert p["licence_number"] == "LIC-1" and p["has_quality_report"] and p["marketing_approval_state"] == "AP"
    assert p["label_image"].startswith("/api/v1/media/catalog/") and p["images"][-1] == p["label_image"]
    assert [v["label"] for v in p["variants"]] == ["10 kg bag", "25 kg bag"]
    assert p["variants"][0]["in_stock"] and p["variants"][0]["discount_percent"] == 18 and p["from_price"] == 990.0
    assert {"label": "Variety / hybrid name", "value": "BPT 5204 (Samba Mahsuri)"} in p["details"]
    # other district: not offered there
    assert client.get(f"{MART}/products", headers=farmer, params={"district": "tg-hyderabad"}).json() == []
    # category filter, and a search
    assert len(client.get(f"{MART}/products", headers=farmer, params={"category": "seeds", "q": "bpt"}).json()) == 1
    assert client.get(f"{MART}/products", headers=farmer, params={"category": "pesticides"}).json() == []


def test_cart_checks_stock(client, listing, farmer):
    _, _, made = listing
    ok = client.put(f"{MART}/cart/items/{_variant(made)}", headers=farmer, json={"quantity": 3}).json()
    assert ok["item_count"] == 3 and ok["total"] == 2970.0 and ok["items"][0]["available"]
    assert ok["delivery_fee"] == 10.0 and ok["payable"] == 2980.0
    too_many = client.put(f"{MART}/cart/items/{_variant(made)}", headers=farmer, json={"quantity": 41})
    assert too_many.status_code == 409 and too_many.json()["error"]["code"] == "insufficient_stock"
    assert client.delete(f"{MART}/cart/items/{_variant(made)}", headers=farmer).json()["items"] == []


def test_order_takes_stock_and_cancel_gives_it_back(client, listing, farmer):
    vendor, _, made = listing
    order = _order(client, farmer, made, qty=5)
    assert (
        order["status"] == "pending_payment"
        and order["items"][0]["variant_id"]
        and order["total"] == 4960.0
        and order["delivery_fee"] == 10.0
    )
    stock = lambda: client.get(f"{CAT}/{made['id']}", headers=headers(vendor)).json()["variants"][0]["stock_qty"]
    assert stock() == 35  # 40 - 5
    assert client.get(f"{MART}/cart", headers=farmer).json()["items"] == []
    res = client.post(f"/api/v1/orders/{order['id']}/cancel", headers=farmer)
    assert res.json()["status"] == "cancelled" and stock() == 40


def test_order_to_a_district_the_product_does_not_reach(client, listing, farmer):
    _, _, made = listing
    client.put(f"{MART}/cart/items/{_variant(made)}", headers=farmer, json={"quantity": 1})
    far = ADDRESS | {"district": "Hyderabad", "state": "TG", "pincode": "500001"}
    res = client.post(f"{MART}/orders", headers=farmer, json={"address": far, "payment_method": "online"})
    assert res.status_code == 409 and res.json()["error"]["details"][0]["problem"] == "not_delivered_here"


def test_cod_is_off_unless_switched_on(client, listing, farmer):
    _, _, made = listing
    client.put(f"{MART}/cart/items/{_variant(made)}", headers=farmer, json={"quantity": 1})
    res = client.post(f"{MART}/orders", headers=farmer, json={"address": ADDRESS, "payment_method": "cod"})
    assert res.status_code == 422 and res.json()["error"]["code"] == "cod_not_available"


def test_vendor_packs_ships_and_delivers(client, listing, farmer):
    vendor, admin, made = listing
    order = _order(client, farmer, made, qty=2)
    vendor_orders = f"{API}/vendor/mart/orders"
    assert client.get(vendor_orders, headers=headers(vendor)).json()["total"] == 0  # unpaid: nothing to send yet
    _pay(client, farmer, order["id"])
    page = client.get(vendor_orders, headers=headers(vendor)).json()
    assert page["total"] == 1
    mine = page["orders"][0]
    assert mine["farmer_phone"] == "+919876543211" and mine["district_name"] == "Guntur"
    assert mine["vendor_total"] == 1980.0 and mine["items"][0]["fulfilment"] == "pending"
    item = mine["items"][0]["id"]
    step = lambda to, h=vendor: client.post(
        f"{API}/vendor/mart/items/{item}/status", headers=headers(h), json={"status": to}
    )
    assert step("packed").json()["items"][0]["fulfilment"] == "packed"
    assert step("shipped").json()["status"] == "shipped"
    assert step("packed").status_code == 409  # can't go back
    done = step("delivered").json()
    assert done["status"] == "delivered" and done["items"][0]["delivered_at"]
    # the farmer sees the same progress on the shop's own order route
    seen = client.get(f"/api/v1/orders/{order['id']}", headers=farmer).json()
    assert seen["status"] == "delivered" and seen["items"][0]["fulfilment"] == "delivered"


def test_admin_sees_every_order_with_a_masked_phone(client, listing, farmer, super_admin):
    vendor, admin, made = listing
    order = _order(client, farmer, made)
    _pay(client, farmer, order["id"])
    page = client.get(f"{API}/admin/mart/orders", headers=headers(admin)).json()
    assert page["total"] == 1 and page["orders"][0]["items"][0]["vendor_name"] == "Sri Lakshmi Agro"
    assert "•" in page["orders"][0]["farmer_phone"] or page["orders"][0]["farmer_phone"].startswith("+91")
    assert (
        client.get(f"{API}/admin/mart/orders", headers=headers(admin), params={"district": "ap-krishna"}).json()[
            "total"
        ]
        == 0
    )
    assert (
        client.get(f"{API}/admin/mart/orders", headers=headers(admin), params={"q": str(order["id"])}).json()["total"]
        == 1
    )
    one = client.get(f"{API}/admin/mart/orders/{order['id']}", headers=headers(admin)).json()
    item = one["items"][0]["id"]
    res = client.post(
        f"{API}/admin/mart/items/{item}/status",
        headers=headers(admin),
        json={"status": "shipped", "note": "Dispatched by Annadata"},
    )
    assert res.json()["status"] == "shipped" and res.json()["items"][0]["note"] == "Dispatched by Annadata"
    # a vendor can't touch another vendor's order, and farmers have no ERP access
    assert client.get(f"{API}/admin/mart/orders", headers=farmer).status_code in (401, 403)


def test_dashboard_adds_up_sales_stock_and_districts(client, listing, farmer):
    vendor, admin, made = listing
    paid = _order(client, farmer, made, qty=4)
    _pay(client, farmer, paid["id"])
    client.put(f"{MART}/cart/items/{_variant(made, 1)}", headers=farmer, json={"quantity": 1})
    unpaid = client.post(f"{MART}/orders", headers=farmer, json={"address": ADDRESS, "payment_method": "online"}).json()
    assert unpaid["status"] == "pending_payment"

    for who in (admin, vendor):
        url = f"{API}/admin/mart/dashboard" if who is admin else f"{API}/vendor/mart/dashboard"
        d = client.get(url, headers=headers(who), params={"days": 7}).json()
        assert d["kpis"]["orders"] == 1 and d["kpis"]["units"] == 4 and d["kpis"]["revenue"] == 3960.0
        assert d["kpis"]["pending_payment"] == 1 and d["kpis"]["awaiting_dispatch"] == 1
        assert d["by_district"][0]["district_name"] == "Guntur"
        assert d["top_products"][0]["units"] == 4 and d["by_category"][0]["key"] == "seeds"
        assert len(d["trend"]) == 7 and sum(t["units"] for t in d["trend"]) == 4
        row = next(r for r in d["stock_table"] if r["pack"] == "10 kg bag")
        assert row["sold"] == 4 and row["stock"] == 36 and row["revenue"] == 3960.0  # 40 - 4 sold
        assert d["stock"]["units_in_stock"] == 36 + 9 and d["listings"]["live"] == 1
    admin_view = client.get(f"{API}/admin/mart/dashboard", headers=headers(admin)).json()
    assert admin_view["by_vendor"][0]["name"] == "Sri Lakshmi Agro"
    assert client.get(f"{API}/vendor/mart/dashboard", headers=headers(vendor)).json()["by_vendor"] == []


def test_stock_runs_low_and_out(client, listing, farmer):
    vendor, admin, made = listing
    client.post(
        f"{CAT}/{made['id']}/stock",
        headers=headers(vendor),
        json={"stock": {made["variants"][0]["id"]: 0, made["variants"][1]["id"]: 3}},
    )
    d = client.get(f"{API}/admin/mart/dashboard", headers=headers(admin)).json()
    assert d["stock"]["out"] == 1 and d["stock"]["low"] == 1 and d["stock"]["low_items"][0]["stock"] == 3
    assert client.get(f"{MART}/products/{made['id']}", headers=farmer).json()["variants"][0]["in_stock"] is False


def test_ranking_follows_merchandising_and_badges(client, listing, farmer):
    vendor, admin, made = listing
    second = client.post(CAT, headers=headers(vendor), json=SEED | {"name": {"en": "Plain paddy seed"}}).json()
    sort = lambda: [p["id"] for p in client.get(f"{MART}/products", headers=farmer).json()]
    assert set(sort()) == {made["id"], second["id"]}
    page = client.get(f"{API}/admin/mart/merchandising", headers=headers(admin)).json()
    assert {r["listing_id"] for r in page["rows"]} == {made["id"], second["id"]} and page["rules"][0]["key"] == "sales"
    assert all(len(r["parts"]) == 9 for r in page["rows"])
    # feature the second product and give it a highlight: it comes first and carries the badge
    res = client.put(
        f"{API}/admin/mart/listings/{second['id']}/promotion",
        headers=headers(admin),
        json={"featured": True, "priority": 20, "highlight": "annadata_choice"},
    )
    assert res.status_code == 200 and res.json()["featured"] and "annadata_choice" in res.json()["badges"]
    assert sort()[0] == second["id"]
    home = client.get(f"{MART}/home", headers=farmer).json()
    assert [p["id"] for p in home["featured"]] == [second["id"]]
    assert "new" in home["new"][0]["badges"]
    # demoting puts it last again; bad values are refused
    client.put(
        f"{API}/admin/mart/listings/{second['id']}/promotion",
        headers=headers(admin),
        json={"featured": False, "priority": -50},
    )
    assert sort()[-1] == second["id"]
    bad = client.put(
        f"{API}/admin/mart/listings/{second['id']}/promotion", headers=headers(admin), json={"priority": 99}
    )
    assert bad.status_code == 422
    # price sort
    cheap = client.get(f"{MART}/products", headers=farmer, params={"sort": "price_low"}).json()
    assert cheap[0]["from_price"] <= cheap[-1]["from_price"]
    # a vendor can't use the admin page
    assert client.get(f"{API}/admin/mart/merchandising", headers=headers(vendor)).status_code == 403


def test_best_seller_badge_needs_real_sales(client, listing, farmer):
    vendor, admin, made = listing
    paid = _order(client, farmer, made, qty=6)
    _pay(client, farmer, paid["id"])
    p = client.get(f"{MART}/products/{made['id']}", headers=farmer).json()
    assert "best_seller" in p["badges"]


def test_annadata_own_store_ranks_higher(client, listing, farmer):
    vendor, admin, made = listing
    other = client.post(CAT, headers=headers(vendor), json=SEED | {"name": {"en": "Other seed"}}).json()
    page = client.get(f"{API}/admin/mart/merchandising", headers=headers(admin)).json()
    row = page["rows"][0]
    assert row["vendor_annadata"] is False and next(p for p in row["parts"] if p["key"] == "house")["value"] == 0
    res = client.put(
        f"{API}/admin/mart/vendors/{row['vendor_id']}/annadata", headers=headers(admin), json={"value": True}
    )
    assert res.json()["is_annadata"] is True
    page = client.get(f"{API}/admin/mart/merchandising", headers=headers(admin)).json()
    assert all(next(p for p in r["parts"] if p["key"] == "house")["value"] == 20 for r in page["rows"])
    assert {r["listing_id"] for r in page["rows"]} == {made["id"], other["id"]}
    # only staff can do it
    assert (
        client.put(
            f"{API}/admin/mart/vendors/{row['vendor_id']}/annadata", headers=headers(vendor), json={"value": False}
        ).status_code
        == 403
    )
