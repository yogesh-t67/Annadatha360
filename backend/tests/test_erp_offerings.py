"""Approved vendors asking to sell more, and Annadata deciding on it."""

from tests.erp_helpers import API, NEXT_YEAR, headers, upload

ASK = f"{API}/vendor/offerings/requests"
PESTICIDE = {
    "category": "pesticides",
    "name": {"en": "Imidacloprid 17.8% SL"},
    "attributes": {"cib_registration_number": "CIR-1234", "technical_name": "Imidacloprid"},
    "variants": [{"label": "100 ml", "unit": "pack", "mrp_paise": 30000, "price_paise": 25000, "stock_qty": 10}],
}


def _licence(client, vendor, licence_type="pesticide_licence", **extra):
    return {
        "licence_type": licence_type,
        "number": "pl-2026-77",
        "issuing_authority": "Joint Director of Agriculture, Guntur",
        "valid_until": NEXT_YEAR,
        "document_id": upload(client, vendor, licence_type),
        **extra,
    }


def _vendor(client, session):
    return client.get(f"{API}/vendor", headers=headers(session)).json()


def test_ask_needs_the_licence_and_then_waits(client, shop, mail):
    vendor, admin = shop
    res = client.post(ASK, headers=headers(vendor), json={"codes": ["pesticides"]})
    assert res.status_code == 422 and "licences.pesticide_licence" in res.json()["error"]["details"]
    res = client.post(ASK, headers=headers(vendor), json={"codes": ["seeds"]})
    assert "already sell" in res.json()["error"]["details"]["codes"]

    res = client.post(
        ASK, headers=headers(vendor), json={"codes": ["pesticides"], "licences": [_licence(client, vendor)]}
    )
    assert res.status_code == 201, res.text
    me = res.json()
    cap = next(c for c in me["capabilities"] if c["code"] == "pesticides")
    assert cap["status"] == "pending" and cap["requested_at"]
    lic = next(x for x in me["licences"] if x["licence_type"] == "pesticide_licence")
    assert lic["status"] == "pending_review" and not lic["is_renewal"] and lic["number"] == "PL-2026-77"
    assert any("New offering to check" in s for _, s, _ in mail.sent)
    # Not open yet, and asking twice is refused
    assert (
        client.post(f"{API}/catalog/listings", headers=headers(vendor), json=PESTICIDE).json()["error"]["code"]
        == "category_not_approved"
    )
    again = client.post(ASK, headers=headers(vendor), json={"codes": ["pesticides"]})
    assert "already checking" in again.json()["error"]["details"]["codes"]

    # Checked with the request, not in the renewals queue
    assert client.get(f"{API}/admin/licences", headers=headers(admin)).json() == []
    summary = client.get(f"{API}/admin/licences/summary", headers=headers(admin)).json()
    assert summary["renewals_to_check"] == 0 and summary["offerings_to_check"] == 1
    assert (
        client.post(
            f"{API}/admin/licences/{lic['id']}/approve", headers=headers(admin), json={"documents_checked": True}
        ).json()["error"]["code"]
        == "part_of_request"
    )

    rows = client.get(f"{API}/admin/offering-requests", headers=headers(admin)).json()
    assert [(r["code"], [x["licence_type"] for x in r["licences"]]) for r in rows] == [
        ("pesticides", ["pesticide_licence"])
    ]
    assert rows[0]["licences"][0]["document_id"]
    url = f"{API}/admin/vendors/{me['id']}/offerings/pesticides/approve"
    assert client.post(url, headers=headers(admin), json={}).json()["error"]["code"] == "checks_required"
    res = client.post(url, headers=headers(admin), json={"documents_checked": True})
    assert res.status_code == 200, res.text
    assert res.json() == []
    assert any("you can now sell more" in s for _, s, _ in mail.sent)

    me = _vendor(client, vendor)
    assert next(c for c in me["capabilities"] if c["code"] == "pesticides")["status"] == "approved"
    assert next(x for x in me["licences"] if x["licence_type"] == "pesticide_licence")["status"] == "valid"
    res = client.post(f"{API}/catalog/listings", headers=headers(vendor), json=PESTICIDE)
    assert res.status_code == 201, res.text
    assert res.json()["visible_to_farmers"]


def test_offering_without_licence_and_refusal(client, shop, mail):
    vendor, admin = shop
    res = client.post(
        ASK, headers=headers(vendor), json={"codes": ["tools", "pesticides"], "licences": [_licence(client, vendor)]}
    )
    assert res.status_code == 201, res.text
    me = res.json()
    reason = {"reason": "The licence copy is not readable"}
    res = client.post(
        f"{API}/admin/vendors/{me['id']}/offerings/pesticides/reject", headers=headers(admin), json=reason
    )
    assert res.status_code == 200 and [r["code"] for r in res.json()] == ["tools"]
    assert "not readable" in mail.sent[-1][2]
    me = _vendor(client, vendor)
    cap = next(c for c in me["capabilities"] if c["code"] == "pesticides")
    assert cap["status"] == "rejected" and cap["review_reason"] == "The licence copy is not readable"
    assert next(x for x in me["licences"] if x["licence_type"] == "pesticide_licence")["status"] == "rejected"

    # Tools need no licence: approved without document checks
    assert (
        client.post(
            f"{API}/admin/vendors/{me['id']}/offerings/tools/approve", headers=headers(admin), json={}
        ).status_code
        == 200
    )
    # A refused offering can be asked for again
    res = client.post(
        ASK, headers=headers(vendor), json={"codes": ["pesticides"], "licences": [_licence(client, vendor)]}
    )
    assert res.status_code == 201, res.text
    assert next(c for c in res.json()["capabilities"] if c["code"] == "pesticides")["review_reason"] is None


def test_request_rules(client, shop, register):
    vendor, _ = shop
    extra = _licence(client, vendor, licence_type="seed_licence")
    res = client.post(ASK, headers=headers(vendor), json={"codes": ["tools"], "licences": [extra]})
    assert "licences.seed_licence" in res.json()["error"]["details"]  # not needed for tools
    res = client.post(ASK, headers=headers(vendor), json={"codes": ["labour"]})
    assert "codes" in res.json()["error"]["details"]  # labour teams are no longer offered
    res = client.post(ASK, headers=headers(vendor), json={"codes": ["fertilizers_organic"]})
    assert res.status_code == 201  # organic / bio: no licence to send

    _, draft = register("draft@vendor.test")
    res = client.post(ASK, headers=headers(draft), json={"codes": ["tools"]})
    assert res.json()["error"]["code"] == "not_approved_yet"
