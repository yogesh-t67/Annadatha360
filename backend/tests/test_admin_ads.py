"""Ads made and run by Annadata's team in the admin panel: a second admin approves, the payment is collected offline."""

import pytest

from app.core.config import get_settings
from tests.erp_helpers import API, headers
from tests.test_farmer_ads import ADS, PROMO, _farmer
from tests.test_promotions import _seed

ADMIN = f"{API}/admin/promotions"


@pytest.fixture(autouse=True)
def two_person(monkeypatch):
    """Most tests here cover the stricter mode (a second admin approves); the default is off (see below)."""
    monkeypatch.setattr(get_settings(), "ads_two_person_approval", True)


@pytest.fixture
def team(client, shop, invite):
    """(vendor session, the vendor's public id, its paddy listing, Super Admin, an Ads team member)."""
    vendor, admin = shop
    listing = _seed(client, vendor)
    vendor_id = client.get(f"{API}/vendor", headers=headers(vendor)).json()["id"]
    ads = invite(admin, "ads@annadata.test", role="admin").login()
    return vendor, vendor_id, listing, admin, ads


def _make(client, session, vendor_id, listing, **body):
    return client.post(
        ADMIN,
        headers=headers(session),
        json={
            "vendor_id": vendor_id,
            "listing_id": listing["id"],
            "variant_id": listing["variants"][0]["id"],
            "placement": "top_banner",
            "plan": "weekly",
            "quantity": 1,
            "district_codes": ["ap-guntur"],
        }
        | body,
    )


def test_vendors_dont_buy_ads_when_annadata_runs_them(client, shop, monkeypatch):
    vendor, _ = shop
    monkeypatch.setattr(get_settings(), "vendor_self_promote", False)
    assert "vendor.promote" not in client.get(f"{API}/me", headers=headers(vendor)).json()["permissions"]
    assert client.get(f"{PROMO}/options", headers=headers(vendor)).status_code == 403
    assert client.post(PROMO, headers=headers(vendor), json={}).status_code == 403


def test_made_by_the_team_approved_by_another_then_paid_offline(client, team, login, mail):
    vendor, vendor_id, listing, admin, ads = team
    farmer = _farmer(client, login, "Guntur")

    vendors = client.get(f"{ADMIN}/vendors", headers=headers(ads)).json()
    assert [v["id"] for v in vendors] == [vendor_id]
    opts = client.get(f"{ADMIN}/options", headers=headers(ads), params={"vendor_id": vendor_id}).json()
    assert opts["vendor_name"] == "Sri Lakshmi Agro" and opts["listings"][0]["id"] == listing["id"]

    res = _make(client, ads, vendor_id, listing, headline="Kharif special")
    assert res.status_code == 201, res.text
    ad = res.json()
    assert ad["status"] == "in_review" and ad["total_paise"] == 59_900 * 118 // 100 and ad["created_by_name"]
    assert client.get(f"{ADMIN}/summary", headers=headers(admin)).json()["review_count"] == 1
    assert client.get(ADS, headers=farmer).json() == []

    # Whoever made it can't approve it, and nothing can be paid before approval.
    own = client.post(f"{ADMIN}/{ad['id']}/approve", headers=headers(ads))
    assert own.status_code == 403 and own.json()["error"]["code"] == "own_ad"
    early = client.post(f"{ADMIN}/{ad['id']}/payment", headers=headers(ads), json={"method": "cash"})
    assert early.json()["error"]["code"] == "not_approved"

    res = client.post(f"{ADMIN}/{ad['id']}/approve", headers=headers(admin))
    assert res.status_code == 200, res.text
    assert res.json()["status"] == "pending_payment" and res.json()["reviewed_by_name"]
    assert client.get(ADS, headers=farmer).json() == []

    # UPI, bank transfer and cheque need the reference number; cash doesn't.
    res = client.post(f"{ADMIN}/{ad['id']}/payment", headers=headers(ads), json={"method": "upi"})
    assert res.status_code == 422 and res.json()["error"]["code"] == "reference_required"
    sent = len(mail.sent)
    res = client.post(
        f"{ADMIN}/{ad['id']}/payment", headers=headers(ads), json={"method": "upi", "reference": "UTR 4471"}
    )
    assert res.status_code == 200, res.text
    paid = res.json()
    assert paid["status"] == "live"
    assert (
        paid["payment"] | {"method_name": "UPI", "method_detail": "UTR 4471", "gateway": "offline"} == paid["payment"]
    )
    assert paid["payment"]["amount_paise"] == ad["total_paise"] and paid["payment"]["receipt_no"].startswith("ANP-")

    assert [a["id"] for a in client.get(ADS, headers=farmer).json()] == [ad["id"]]
    assert "your ad is on" in mail.sent[sent][1] and "Guntur" in mail.sent[sent][2]
    summary = client.get(f"{ADMIN}/summary", headers=headers(admin)).json()
    assert summary["revenue_paise"] == ad["total_paise"] and summary["live_count"] == 1
    assert summary["review_count"] == 0 and summary["two_person_approval"] is True


def test_a_free_ad_starts_when_approved_and_earns_nothing(client, team, login):
    _, vendor_id, listing, admin, ads = team
    ad = _make(client, ads, vendor_id, listing, complimentary_reason="Launch partner").json()
    assert ad["complimentary_reason"] == "Launch partner"
    res = client.post(f"{ADMIN}/{ad['id']}/approve", headers=headers(admin))
    assert res.status_code == 200, res.text
    assert res.json()["status"] == "live"
    assert res.json()["payment"] | {"method_name": "Free ad", "amount_paise": 0} == res.json()["payment"]
    assert len(client.get(ADS, headers=_farmer(client, login, "Guntur")).json()) == 1
    summary = client.get(f"{ADMIN}/summary", headers=headers(admin)).json()
    assert summary["revenue_paise"] == 0 and summary["gst_paise"] == 0 and summary["paid_count"] == 1


def test_rejected_with_a_reason_or_cancelled(client, team):
    _, vendor_id, listing, admin, ads = team
    ad = _make(client, ads, vendor_id, listing).json()
    assert client.post(f"{ADMIN}/{ad['id']}/reject", headers=headers(admin), json={"reason": ""}).status_code == 422
    res = client.post(f"{ADMIN}/{ad['id']}/reject", headers=headers(admin), json={"reason": "Wrong pack price"})
    assert res.json()["status"] == "rejected" and res.json()["review_note"] == "Wrong pack price"
    assert client.post(f"{ADMIN}/{ad['id']}/approve", headers=headers(admin)).status_code == 409
    assert [r["id"] for r in client.get(ADMIN, headers=headers(admin), params={"state": "rejected"}).json()] == [
        ad["id"]
    ]

    other = _make(client, ads, vendor_id, listing).json()
    assert client.post(f"{ADMIN}/{other['id']}/cancel", headers=headers(ads)).json()["status"] == "cancelled"


def test_pause_resume_and_edit_a_running_ad(client, team, login):
    _, vendor_id, listing, admin, ads = team
    farmer = _farmer(client, login, "Guntur")
    ad = _make(client, ads, vendor_id, listing).json()

    # Unpaid: more districts cost more.
    res = client.patch(
        f"{ADMIN}/{ad['id']}", headers=headers(ads), json={"district_codes": ["ap-guntur", "ap-krishna"]}
    )
    assert res.status_code == 200, res.text
    assert res.json()["total_paise"] == 2 * ad["total_paise"]
    bad = client.patch(f"{ADMIN}/{ad['id']}", headers=headers(ads), json={"district_codes": ["ap-kurnool"]})
    assert bad.json()["error"]["code"] == "district_not_offered"

    client.post(f"{ADMIN}/{ad['id']}/approve", headers=headers(admin))
    paid = client.post(f"{ADMIN}/{ad['id']}/payment", headers=headers(ads), json={"method": "cash"}).json()
    assert paid["payment"]["method_detail"] == "Cash"

    res = client.post(f"{ADMIN}/{ad['id']}/pause", headers=headers(ads))
    assert res.json()["status"] == "paused"
    assert client.get(ADS, headers=farmer).json() == []
    assert client.get(f"{ADS}/{ad['id']}").status_code == 404
    assert [r["id"] for r in client.get(ADMIN, headers=headers(ads), params={"state": "paused"}).json()] == [ad["id"]]
    assert client.get(ADMIN, headers=headers(ads), params={"state": "live"}).json() == []
    assert client.post(f"{ADMIN}/{ad['id']}/resume", headers=headers(ads)).json()["status"] == "live"
    assert len(client.get(ADS, headers=farmer).json()) == 1

    # Paid: the headline and last day change, the receipt doesn't.
    last_day = paid["ends_at"][:10]
    res = client.patch(
        f"{ADMIN}/{ad['id']}", headers=headers(ads), json={"headline": "Stock arrived", "end_date": "2099-01-01"}
    )
    assert res.json()["error"]["code"] == "bad_end_date"
    res = client.patch(
        f"{ADMIN}/{ad['id']}", headers=headers(ads), json={"headline": "Stock arrived", "district_codes": ["ap-guntur"]}
    )
    assert res.status_code == 200, res.text
    assert res.json()["headline"] == "Stock arrived" and res.json()["total_paise"] == paid["total_paise"]
    assert res.json()["ends_at"][:10] == last_day
    assert client.get(ADS, headers=farmer).json()[0]["headline"] == "Stock arrived"
    offer = client.patch(f"{ADMIN}/{ad['id']}", headers=headers(ads), json={"offer_price_paise": 100})
    assert offer.json()["error"]["code"] == "not_an_offer"


def test_admins_and_the_super_admin_make_ads_vendors_dont(client, team, invite):
    vendor, vendor_id, listing, admin, _ = team
    other = invite(admin, "admin2@annadata.test").login()
    assert _make(client, other, vendor_id, listing).status_code == 201
    assert _make(client, admin, vendor_id, listing).status_code == 201
    assert _make(client, vendor, vendor_id, listing).status_code == 403
    assert client.get(f"{ADMIN}/vendors", headers=headers(vendor)).status_code == 403


def test_by_default_the_admin_who_made_an_ad_approves_it():
    from app.core.config import Settings

    assert Settings.model_fields["ads_two_person_approval"].default is False


def test_an_admin_can_run_an_ad_in_a_district_the_vendor_doesnt_serve_yet(client, team, login):
    vendor, vendor_id, listing, _, ads = team
    res = _make(client, ads, vendor_id, listing, district_codes=["ap-guntur", "ap-kurnool"])
    assert res.json()["error"]["code"] == "district_not_offered"  # asks first
    assert res.json()["error"]["details"]["districts"] == ["ap-kurnool"]
    res = _make(client, ads, vendor_id, listing, district_codes=["ap-guntur", "ap-kurnool"], add_districts=True)
    assert res.status_code == 201, res.text
    assert res.json()["district_codes"] == ["ap-guntur", "ap-kurnool"]
    served = [a["code"] for a in client.get(f"{API}/vendor", headers=headers(vendor)).json()["service_areas"]]
    assert "ap-kurnool" in served
    mine = client.get(f"{API}/catalog/listings/{listing['id']}", headers=headers(vendor)).json()
    assert "ap-kurnool" in mine["district_codes"]
    bad = _make(client, ads, vendor_id, listing, district_codes=["ap-nowhere"], add_districts=True)
    assert bad.json()["error"]["code"] == "unknown_district"


def test_one_admin_can_approve_their_own_when_two_person_approval_is_off(client, team, monkeypatch):
    _, vendor_id, listing, _, ads = team
    monkeypatch.setattr(get_settings(), "ads_two_person_approval", False)
    ad = _make(client, ads, vendor_id, listing).json()
    assert client.post(f"{ADMIN}/{ad['id']}/approve", headers=headers(ads)).json()["status"] == "pending_payment"
