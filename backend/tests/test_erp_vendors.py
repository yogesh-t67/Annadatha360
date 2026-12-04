from datetime import date, timedelta

import pytest
from sqlalchemy import select

from app.modules.vendors import rules
from app.modules.vendors.models import VendorBankAccount
from tests.erp_helpers import API, GSTIN, NEXT_YEAR, PAN, complete_application, headers, licence, profile, upload


@pytest.fixture(autouse=True)
def _documents(storage):
    """Every test here uploads documents."""


# ---------- Identifier checks ----------


def test_gstin_checksum():
    assert rules.valid_gstin("27AAPFU0939F1ZV")  # a published sample GSTIN
    assert not rules.valid_gstin("27AAPFU0939F1ZX")  # one character changed
    assert rules.valid_gstin(GSTIN)


def test_pan_ifsc_pincode():
    assert rules.valid_pan("AAACK1234F") and rules.valid_pan("ABCPK1234F")
    assert not rules.valid_pan("ABCDE1234F")  # 4th letter must be a holder type
    assert rules.pan_is_individual("ABCPK1234F") and not rules.pan_is_individual(PAN)
    assert rules.valid_ifsc("SBIN0001234") and not rules.valid_ifsc("SBIN1001234")
    assert rules.valid_pincode("522001") and rules.valid_pincode("500001") and not rules.valid_pincode("400001")


# ---------- Sign-up ----------


def test_signup_sends_a_verify_link_and_starts_a_draft(client, register, mail):
    _, session = register()
    assert session["user"]["roles"] == ["vendor_owner"]
    assert "vendor.kyc.submit" in session["user"]["permissions"]
    assert "kyc.documents.view" not in session["user"]["permissions"]
    vendor = client.get(f"{API}/vendor", headers=headers(session)).json()
    assert vendor["status"] == "draft" and vendor["editable"]
    assert vendor["trade_name"] == "Sri Lakshmi Agro"
    assert {m["code"] for m in vendor["missing"]} >= {"gstin", "pan", "capabilities", "service_areas", "bank_account"}


def test_signup_with_an_existing_email_looks_the_same(client, register, mail):
    register()
    body = {
        "email": "SHOP@vendor.test",
        "full_name": "Someone Else",
        "phone": "9876543211",
        "kind": "individual",
        "trade_name": "Another Shop",
    }
    res = client.post(f"{API}/vendors/register", json=body)
    assert res.status_code == 202
    assert "already have an account" in mail.sent[-1][1]


def test_vendor_cannot_use_admin_endpoints_and_staff_have_no_vendor(client, register, super_admin):
    _, vendor = register()
    assert client.get(f"{API}/users", headers=headers(vendor)).status_code == 403
    assert client.get(f"{API}/audit", headers=headers(vendor)).status_code == 403
    admin = super_admin.login()
    assert client.get(f"{API}/vendor", headers=headers(admin)).json()["error"]["code"] == "not_a_vendor"


# ---------- The application ----------


def test_complete_application_can_be_submitted_and_then_locks(client, register, mail):
    _, s = register()
    complete_application(client, s)
    vendor = client.get(f"{API}/vendor", headers=headers(s)).json()
    assert vendor["missing"] == []
    assert vendor["state"] == "AP"
    assert [c["code"] for c in vendor["capabilities"]] == ["drone_spraying", "seeds"]
    assert [a["name"] for a in vendor["service_areas"]] == ["Guntur", "Krishna"]
    assert vendor["bank_account"]["account_masked"] == "XXXXXX9012"
    assert vendor["bank_account"]["ifsc"] == "SBIN0001234"
    assert vendor["gst_certificate_document"]["kind"] == "gst_certificate"

    res = client.post(f"{API}/vendor/submit", headers=headers(s))
    assert res.status_code == 200, res.text
    assert res.json()["status"] == "submitted" and not res.json()["editable"]
    assert "application received" in mail.sent[-1][1]
    # Locked while Annadata reviews it
    assert profile(client, s).json()["error"]["code"] == "application_locked"
    assert client.post(f"{API}/vendor/submit", headers=headers(s)).json()["error"]["code"] == "application_locked"
    # Attached documents can't be deleted any more
    doc_id = vendor["pan_card_document"]["id"]
    assert client.delete(f"{API}/documents/{doc_id}", headers=headers(s)).json()["error"]["code"] == "document_locked"


def test_incomplete_application_lists_what_is_missing(client, register):
    _, s = register()
    res = client.post(f"{API}/vendor/submit", headers=headers(s))
    assert res.json()["error"]["code"] == "application_incomplete"
    assert any(item["code"] == "pan" for item in res.json()["error"]["details"])


def test_each_offering_asks_for_its_own_licence(client, register):
    _, s = register()
    client.put(f"{API}/vendor/capabilities", headers=headers(s), json={"codes": ["pesticides", "pesticides_organic"]})
    missing = {m["code"] for m in client.get(f"{API}/vendor", headers=headers(s)).json()["missing"]}
    assert "licence:pesticide_licence" in missing
    assert "licence:seed_licence" not in missing
    # Licence without a copy is still missing its document
    licence(client, s, "pesticide_licence", with_document=False)
    missing = {m["code"] for m in client.get(f"{API}/vendor", headers=headers(s)).json()["missing"]}
    assert "licence:pesticide_licence" not in missing and "licence_document:pesticide_licence" in missing
    # Organic / bio pesticides need no licence at all
    client.put(f"{API}/vendor/capabilities", headers=headers(s), json={"codes": ["pesticides_organic"]})
    missing = {m["code"] for m in client.get(f"{API}/vendor", headers=headers(s)).json()["missing"]}
    assert not any(code.startswith("licence") for code in missing)


def test_retired_offerings_cannot_be_chosen(client, register):
    _, s = register()
    for code in ("labour", "crop_buying", "equipment_rental", "farm_services"):
        res = client.put(f"{API}/vendor/capabilities", headers=headers(s), json={"codes": [code]})
        assert res.status_code == 422 and res.json()["error"]["code"] == "retired_capability"


def test_bank_proof_is_not_needed(client, register):
    _, s = register()
    complete_application(client, s)
    bank = {"holder_name": "Sri Lakshmi Agro", "ifsc": "sbin0001234", "account_number": "123456789012"}
    assert client.put(f"{API}/vendor/bank-account", headers=headers(s), json=bank).status_code == 200
    missing = {m["code"] for m in client.get(f"{API}/vendor", headers=headers(s)).json()["missing"]}
    assert "cancelled_cheque" not in missing


def test_factory_address_only_for_manufacturers(client, register):
    _, s = register()
    complete_application(client, s)

    def codes():
        return {m["code"] for m in client.get(f"{API}/vendor", headers=headers(s)).json()["missing"]}

    assert "factory_address" not in codes()
    assert profile(client, s, is_manufacturer=True).status_code == 200
    assert "factory_address" in codes()
    res = profile(
        client,
        s,
        is_manufacturer=True,
        factory_address_line="Plot 4, IDA",
        factory_district_code="tg-hyderabad",
        factory_pincode="500001",
    )
    assert res.status_code == 200 and res.json()["factory_state"] == "TG"
    assert "factory_address" not in codes()
    out = profile(client, s, is_manufacturer=False, factory_address_line="Plot 4").json()  # not a manufacturer: cleared
    assert out["factory_address_line"] is None and out["is_manufacturer"] is False


def test_other_licence_needs_name_and_testing_report_but_not_a_copy(client, register):
    _, s = register()
    body = {"licence_type": "other", "number": "x-1", "valid_until": NEXT_YEAR}
    res = client.post(f"{API}/vendor/licences", headers=headers(s), json=body)
    assert res.status_code == 422 and res.json()["error"]["code"] == "other_name_required"
    res = client.post(
        f"{API}/vendor/licences", headers=headers(s), json=body | {"other_name": "Bio-input registration"}
    )
    assert res.json()["error"]["code"] == "test_report_required"
    report = upload(client, s, "test_report")
    res = client.post(
        f"{API}/vendor/licences",
        headers=headers(s),
        json=body | {"other_name": "Bio-input registration", "test_report_document_id": report},
    )
    assert res.status_code == 201
    lic = res.json()["licences"][0]
    assert (
        lic["licence_name"] == "Bio-input registration"
        and lic["document"] is None
        and lic["test_report"]["kind"] == "test_report"
    )


@pytest.mark.parametrize(
    ("changes", "field"),
    [
        ({"gstin": GSTIN[:-1] + ("A" if GSTIN[-1] != "A" else "B")}, "gstin"),  # checksum wrong
        ({"gstin": "27" + GSTIN[2:14] + rules.gstin_checksum("27" + GSTIN[2:14])}, "gstin"),  # Maharashtra
        ({"pan": "AAACK9999F"}, "pan"),  # doesn't match the GSTIN
        ({"pan": "ABCDE1234F"}, "pan"),
        ({"pincode": "400001"}, "pincode"),
        ({"district_code": "ka-bengaluru"}, "district_code"),
        ({"kind": "individual"}, "gstin"),  # individuals have no GSTIN
        ({"kind": "individual", "gstin": None}, "pan"),  # and need a personal PAN
    ],
)
def test_profile_checks(client, register, changes, field):
    _, s = register()
    res = profile(client, s, **changes)
    assert res.status_code == 422, res.text
    assert field in res.json()["error"]["details"]


def test_individual_vendor_without_gstin(client, register):
    _, s = register(kind="individual", trade_name="Ramesh Tractor Services")
    res = profile(client, s, kind="individual", gstin=None, pan="ABCPK1234F", business_type=None)
    assert res.status_code == 200, res.text
    missing = {m["code"] for m in res.json()["missing"]}
    assert "gstin" not in missing and "gst_certificate" not in missing


def test_one_gstin_one_vendor(client, register):
    _, a = register("a@vendor.test")
    _, b = register("b@vendor.test")
    assert profile(client, a).status_code == 200
    assert profile(client, b).json()["error"]["code"] == "gstin_taken"


def test_bank_account_number_is_encrypted_and_never_shown(client, register, db_session):
    _, s = register()
    body = {"holder_name": "X Y", "ifsc": "SBIN0001234", "account_number": "123456789012"}
    res = client.put(f"{API}/vendor/bank-account", headers=headers(s), json=body)
    assert "123456789012" not in res.text
    with db_session() as db:
        stored = db.scalar(select(VendorBankAccount))
        assert "123456789012" not in stored.account_number_enc and stored.account_last4 == "9012"
    bad = client.put(f"{API}/vendor/bank-account", headers=headers(s), json=body | {"ifsc": "SBIN1001234"})
    assert "ifsc" in bad.json()["error"]["details"]


def test_licence_checks(client, register):
    _, s = register()
    yesterday = (date.today() - timedelta(days=1)).isoformat()
    assert licence(client, s, "seed_licence", valid_until=yesterday).json()["error"]["code"] == "licence_expired"
    wrong_doc = upload(client, s, "pan_card")
    body = {"licence_type": "seed_licence", "number": "SL-1", "valid_until": NEXT_YEAR, "document_id": wrong_doc}
    assert (
        client.post(f"{API}/vendor/licences", headers=headers(s), json=body).json()["error"]["code"]
        == "wrong_document_kind"
    )
    lic = licence(client, s, "seed_licence").json()["licences"][0]
    assert lic["number"] == "LIC-001" and not lic["expired"]
    res = client.delete(f"{API}/vendor/licences/{lic['id']}", headers=headers(s))
    assert res.json()["licences"] == []


def test_documents_are_private_to_their_vendor(client, register, super_admin):
    _, a = register("a@vendor.test")
    _, b = register("b@vendor.test")
    doc_a = upload(client, a, "pan_card")
    # Vendor B can't attach (or see) vendor A's document
    res = profile(client, b, pan_card_document_id=doc_a, gstin=None, kind="business")
    assert res.json()["error"]["code"] == "document_not_found"
    profile(client, a, gstin=None, pan_card_document_id=doc_a)
    assert client.get(f"{API}/documents/{doc_a}", headers=headers(b)).status_code == 404
    # Vendor A's team and Super Admin can
    assert client.get(f"{API}/documents/{doc_a}", headers=headers(a)).status_code == 200
    admin = super_admin.login()
    assert client.post(f"{API}/documents/{doc_a}/view-link", headers=headers(admin)).status_code == 200


def test_options_for_the_form(client):
    options = client.get(f"{API}/vendor-options").json()
    codes = {c["code"] for c in options["capabilities"]}
    assert {
        "seeds",
        "pesticides_organic",
        "fertilizers_organic",
        "drone_spraying",
        "animal_feed",
        "veterinary",
    } <= codes
    assert not codes & {"labour", "crop_buying", "equipment_rental", "farm_services"}
    assert len(options["districts"]) == len(rules.DISTRICT_CODES) >= 60
    assert {"code": "tg-hyderabad", "name": "Hyderabad", "state": "TG"} in options["districts"]


# ---------- Automatic approval (review switched off) ----------


def test_complete_application_is_approved_at_once_when_review_is_off(client, register, mail, monkeypatch, db_session):
    from app.core.config import get_settings

    monkeypatch.setattr(get_settings(), "vendor_auto_approve", True)
    _, s = register()
    complete_application(client, s)
    res = client.post(f"{API}/vendor/submit", headers=headers(s))
    assert res.status_code == 200, res.text
    v = res.json()
    assert v["status"] == "approved" and not v["editable"]
    assert {c["status"] for c in v["capabilities"]} == {"approved"}
    assert not v["gstin_verified"]  # nobody checked it
    assert "application approved" in mail.sent[-1][1]
    # Can list straight away
    assert client.get(f"{API}/catalog/options", headers=headers(s)).status_code == 200


def test_incomplete_application_is_still_refused_when_review_is_off(client, register, monkeypatch):
    from app.core.config import get_settings

    monkeypatch.setattr(get_settings(), "vendor_auto_approve", True)
    _, s = register()
    assert client.post(f"{API}/vendor/submit", headers=headers(s)).json()["error"]["code"] == "application_incomplete"


def test_auto_approved_vendor_shows_who_approved_and_can_be_suspended(client, register, super_admin, monkeypatch):
    from app.core.config import get_settings

    monkeypatch.setattr(get_settings(), "vendor_auto_approve", True)
    admin = super_admin.login()
    _, s = register()
    complete_application(client, s)
    vendor_id = client.post(f"{API}/vendor/submit", headers=headers(s)).json()["id"]
    detail = client.get(f"{API}/admin/vendors/{vendor_id}", headers=headers(admin)).json()
    last = detail["history"][-1]
    assert last["to_status"] == "approved" and last["by"] is None and "automatically" in last["reason"]
    res = client.post(
        f"{API}/admin/vendors/{vendor_id}/suspend", headers=headers(admin), json={"reason": "Checked later: fake GSTIN"}
    )
    assert res.json()["status"] == "suspended"
