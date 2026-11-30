import io
import json
from datetime import date, timedelta

import pytest
from PIL import Image

from app.models import CropRecord, FarmerPhoto
from app.services.crop_history import season_of
from tests.test_diagnosis import RESULT, claude  # noqa: F401  (fixture)
from tests.test_shop import ADDRESS, catalogue, gateway  # noqa: F401  (fixtures)

API = "/api/v1/crop-history"


def jpeg(w=2400, h=1200, color=(30, 140, 60), exif=False) -> bytes:
    img = Image.new("RGB", (w, h), color)
    out = io.BytesIO()
    kwargs = {}
    if exif:
        e = Image.Exif()
        e[0x0110] = "Secret Phone"  # model
        e[0x8825] = {1: "N", 2: (16.0, 18.0, 0.0)}  # GPS
        kwargs["exif"] = e.tobytes()
    img.save(out, "JPEG", **kwargs)
    return out.getvalue()


@pytest.fixture
def farmer(login, client, storage):
    headers, _ = login()
    client.patch("/api/v1/farmers/me", headers=headers, json={"preferred_language": "en"})
    fid = client.post(
        "/api/v1/fields",
        headers=headers,
        json={"name": "East plot", "crop_code": "paddy", "acreage": 2, "growth_stage": "flowering"},
    ).json()["id"]
    return headers, fid


def _add(client, headers, photos=(), **form):
    files = [("photos", (f"p{i}.jpg", data, "image/jpeg")) for i, data in enumerate(photos)]
    return client.post(API, headers=headers, data=form, files=files or None)


def test_seasons():
    assert season_of(date(2026, 7, 1)) == ("kharif", 2026)
    assert season_of(date(2026, 11, 5)) == ("rabi", 2026)
    assert season_of(date(2027, 2, 10)) == ("rabi", 2026)
    assert season_of(date(2027, 4, 1)) == ("summer", 2027)


def test_fertilizer_entry_with_photos(client, farmer, storage):
    headers, fid = farmer
    res = _add(
        client,
        headers,
        photos=[jpeg(exif=True), jpeg(300, 600)],
        kind="fertilizer",
        name="Urea",
        quantity="2",
        unit="bag",
        happened_on="2026-08-10",
        field_id=str(fid),
    )
    assert res.status_code == 201, res.text
    r = res.json()
    assert r["kind"] == "fertilizer" and r["name"] == "Urea" and r["quantity"] == "2.00" and r["unit"] == "bag"
    assert r["crop"] == {"code": "paddy", "name": "Paddy"}  # from the farm
    assert r["season"] == "kharif" and r["season_year"] == 2026
    assert r["source"] == "farmer" and r["verified"] is False and r["treatment"] is None
    assert len(r["photos"]) == 2

    p = r["photos"][0]
    assert (p["width"], p["height"]) == (1280, 640)  # shrunk to a decent size
    full = client.get(p["url"], headers=headers)
    assert full.status_code == 200 and full.headers["content-type"] == "image/jpeg"
    assert "private" in full.headers["cache-control"]
    img = Image.open(io.BytesIO(full.content))
    assert img.size == (1280, 640) and not img.getexif()  # no phone model, no GPS
    thumb = Image.open(io.BytesIO(client.get(p["thumb_url"], headers=headers).content))
    assert max(thumb.size) == 320


def test_disease_entry_and_edits(client, farmer):
    headers, fid = farmer
    r = _add(client, headers, kind="disease", name="Leaf blast", treatment="Sprayed tricyclazole").json()
    assert r["treatment"] == "Sprayed tricyclazole" and r["field_id"] is None and r["happened_on"]

    res = client.patch(f"{API}/{r['id']}", headers=headers, json={"field_id": fid, "notes": " half the plot "})
    assert res.status_code == 200
    assert res.json()["crop"]["code"] == "paddy" and res.json()["notes"] == "half the plot"

    res = client.post(f"{API}/{r['id']}/photos", headers=headers, files={"photo": ("a.png", _png(), "image/png")})
    assert res.status_code == 201 and len(res.json()["photos"]) == 1
    pid = res.json()["photos"][0]["id"]
    assert client.delete(f"{API}/photos/{pid}", headers=headers).status_code == 204
    assert client.get(f"{API}/{r['id']}", headers=headers).json()["photos"] == []

    listed = client.get(API, headers=headers, params={"kind": "disease"}).json()
    assert [x["id"] for x in listed] == [r["id"]]
    assert client.get(API, headers=headers, params={"kind": "fertilizer"}).json() == []


def _png() -> bytes:
    out = io.BytesIO()
    Image.new("RGB", (50, 50), (200, 10, 10)).save(out, "PNG")
    return out.getvalue()


@pytest.mark.parametrize(
    ("form", "photos", "status", "code"),
    [
        ({"kind": "fertilizer"}, [], 422, "name_required"),
        ({"kind": "fertilizer", "name": "DAP", "unit": "barrel"}, [], 422, "invalid_unit"),
        ({"kind": "fertilizer", "name": "DAP", "happened_on": "2099-01-01"}, [], 422, "date_in_future"),
        ({"kind": "spaceship", "name": "x"}, [], 422, "validation_error"),
        ({"kind": "fertilizer", "name": "DAP"}, [b"not an image"], 415, "unsupported_image"),
        ({"kind": "fertilizer", "name": "DAP"}, [jpeg(10, 10)] * 5, 422, "too_many_photos"),
        ({"kind": "fertilizer", "name": "DAP", "field_id": "99999"}, [], 404, "field_not_found"),
    ],
)
def test_validation(client, farmer, db_session, form, photos, status, code):
    headers, _ = farmer
    res = _add(client, headers, photos=photos, **form)
    assert res.status_code == status, res.text
    assert res.json()["error"]["code"] == code
    with db_session() as db:
        assert db.query(CropRecord).count() == 0 and db.query(FarmerPhoto).count() == 0


def test_privacy_between_farmers(client, farmer, login, storage):
    headers, _ = farmer
    r = _add(client, headers, photos=[jpeg(100, 100)], kind="fertilizer", name="Potash").json()
    other, _ = login("9123456780")
    pid = r["photos"][0]["id"]
    assert client.get(API, headers=other).json() == []
    assert client.get(f"{API}/{r['id']}", headers=other).status_code == 404
    assert client.patch(f"{API}/{r['id']}", headers=other, json={"name": "x"}).status_code == 404
    assert client.get(f"{API}/photos/{pid}", headers=other).status_code == 404
    assert client.delete(f"{API}/photos/{pid}", headers=other).status_code == 404
    assert client.delete(f"{API}/{r['id']}", headers=other).status_code == 404
    assert client.get(f"{API}/photos/{pid}").status_code == 401


def test_delete_removes_the_files(client, farmer, storage, db_session):
    headers, _ = farmer
    r = _add(client, headers, photos=[jpeg(100, 100)], kind="fertilizer", name="Potash").json()
    with db_session() as db:
        p = db.get(FarmerPhoto, r["photos"][0]["id"])
        keys = [p.storage_key, p.thumb_key]
    assert all(storage._path(k).exists() for k in keys)
    assert storage._path(keys[0]).read_bytes()[:3] != b"\xff\xd8\xff"  # encrypted on disk
    assert client.delete(f"{API}/{r['id']}", headers=headers).status_code == 204
    assert not any(storage._path(k).exists() for k in keys)
    with db_session() as db:
        assert db.query(FarmerPhoto).count() == 0


# ---------- from Crop Diagnosis ----------


def _diagnose(client, headers, fid, image):
    return client.post(
        "/api/v1/diagnoses", headers=headers, files={"image": ("leaf.jpg", image, "image/jpeg")}, data={"field_id": fid}
    )


def test_problem_found_goes_into_history_with_photo(client, claude, farmer):  # noqa: F811
    headers, fid = farmer
    res = _diagnose(client, headers, fid, jpeg(800, 600))
    assert res.status_code == 201, res.text
    rid = res.json()["history_record_id"]
    assert rid is not None
    r = client.get(f"{API}/{rid}", headers=headers).json()
    assert r["kind"] == "disease" and r["source"] == "diagnosis" and r["name"] == RESULT["issue"]["name"]
    assert r["notes"] == RESULT["summary"] and r["crop"]["code"] == "paddy" and len(r["photos"]) == 1
    assert r["diagnosis_id"] == res.json()["id"]
    # Listing diagnoses shows the link too.
    assert client.get("/api/v1/diagnoses", headers=headers).json()[0]["history_record_id"] == rid


def test_healthy_crop_adds_no_entry_but_the_photo_is_kept(client, claude, farmer, db_session):  # noqa: F811
    headers, fid = farmer
    healthy = {**RESULT, "health_status": "healthy", "issue": {"name": "", "category": "none", "confidence": "high"}}
    claude.responses[0].content[1].text = json.dumps(healthy)
    res = _diagnose(client, headers, fid, jpeg(3000, 2000))
    assert res.status_code == 201 and res.json()["history_record_id"] is None
    with db_session() as db:
        assert db.query(CropRecord).count() == 0  # nothing in the farmer's own history
        photo = db.query(FarmerPhoto).one()  # but the photo is kept, compressed, for admins and buyers
        assert photo.record_id is None and photo.diagnosis_id is not None
        assert max(photo.width, photo.height) <= 1280


def test_history_save_failure_never_fails_the_diagnosis(client, claude, farmer, db_session):  # noqa: F811
    headers, fid = farmer
    res = _diagnose(client, headers, fid, b"\xff\xd8\xff\xe0" + b"\x00" * 100)  # passes the sniff, not a real image
    assert res.status_code == 201 and res.json()["history_record_id"] is None
    with db_session() as db:
        assert db.query(CropRecord).count() == 0


# ---------- verified shop purchases ----------


def _buy(client, headers, gateway, product_id, qty=2):  # noqa: F811
    client.put(f"/api/v1/cart/items/{product_id}", headers=headers, json={"quantity": qty})
    order = client.post("/api/v1/orders", headers=headers, json={"address": ADDRESS}).json()
    rzp = order["payment"]["provider_order_id"]
    body = {
        "razorpay_order_id": rzp,
        "razorpay_payment_id": f"pay_{order['id']}",
        "razorpay_signature": gateway.sign(rzp, f"pay_{order['id']}"),
    }
    assert client.post(f"/api/v1/orders/{order['id']}/payment/verify", headers=headers, json=body).status_code == 200
    return order


def test_shop_fertilizer_becomes_verified_entry(client, farmer, catalogue, gateway, login):  # noqa: F811
    headers, fid = farmer
    _buy(client, headers, gateway, catalogue["UREA"])
    _buy(client, headers, gateway, catalogue["NEEM"], qty=1)  # a pesticide: not offered
    bought = client.get(f"{API}/shop-purchases", headers=headers).json()
    assert [b["name"] for b in bought] == ["Product UREA"] and bought[0]["quantity"] == 2

    item = bought[0]["order_item_id"]
    res = _add(client, headers, kind="fertilizer", order_item_id=str(item), name="Something else", field_id=str(fid))
    assert res.status_code == 201, res.text
    r = res.json()
    assert r["verified"] is True and r["source"] == "shop"
    assert r["name"] == "Product UREA (1 unit)"  # from the order, not from the app
    assert r["quantity"] == "2.00" and r["unit"] == "packet"

    assert client.get(f"{API}/shop-purchases", headers=headers).json() == []  # once only
    again = _add(client, headers, kind="fertilizer", order_item_id=str(item))
    assert again.status_code == 404 and again.json()["error"]["code"] == "purchase_not_found"
    res = client.patch(f"{API}/{r['id']}", headers=headers, json={"name": "Gold"})
    assert res.json()["error"]["code"] == "verified_name_locked"
    assert client.patch(f"{API}/{r['id']}", headers=headers, json={"quantity": "1.5"}).json()["quantity"] == "1.50"

    other, _ = login("9123456780")
    other_res = _add(client, other, kind="fertilizer", order_item_id=str(item))
    assert other_res.status_code == 404  # someone else's purchase


def test_unpaid_order_is_not_a_purchase(client, farmer, catalogue, gateway):  # noqa: F811
    headers, _ = farmer
    client.put(f"/api/v1/cart/items/{catalogue['UREA']}", headers=headers, json={"quantity": 1})
    client.post("/api/v1/orders", headers=headers, json={"address": ADDRESS})
    assert client.get(f"{API}/shop-purchases", headers=headers).json() == []


def test_dates_default_to_today_and_list_is_newest_first(client, farmer):
    headers, _ = farmer
    a = _add(client, headers, kind="fertilizer", name="Old", happened_on=str(date.today() - timedelta(days=40))).json()
    b = _add(client, headers, kind="fertilizer", name="New").json()
    assert [x["id"] for x in client.get(API, headers=headers).json()] == [b["id"], a["id"]]


# ---------- one-tap photos ----------


class LabelAI:
    """Answers the photo-label and voice-note calls like the AI would."""

    def __init__(self, label=None, transcript="రెండు రోజులు మందు కొట్టాను", error=None):
        from tests.test_assistant import FakeClaude, _response

        self.label = label or {"kind": "fertilizer", "name": "Coromandel 10-26-26"}
        self.fake = FakeClaude(_response(text=json.dumps(self.label, ensure_ascii=False)), error=error)
        self.transcript = transcript


@pytest.fixture
def label_ai():
    from app.api.v1.crop_history import optional_ai_client
    from app.main import app
    from app.services.ai.claude import get_ai_client

    ai = LabelAI()
    app.dependency_overrides[optional_ai_client] = lambda: ai.fake
    app.dependency_overrides[get_ai_client] = lambda: ai.fake
    return ai


def _snap(client, headers, image=None, **form):
    return client.post(
        f"{API}/snap", headers=headers, files={"photo": ("p.jpg", image or jpeg(800, 600), "image/jpeg")}, data=form
    )


def test_snap_names_a_fertilizer_bag(client, farmer, label_ai):
    headers, fid = farmer
    res = _snap(client, headers, field_id=str(fid), client_id="phone-1")
    assert res.status_code == 201, res.text
    r = res.json()
    assert r["kind"] == "fertilizer" and r["name"] == "Coromandel 10-26-26" and r["source"] == "snap"
    assert r["crop"]["code"] == "paddy" and len(r["photos"]) == 1 and r["happened_on"]
    req = label_ai.fake.requests[0]
    assert (
        req["messages"][0]["content"][0]["type"] == "image"
        and "paddy" in req["messages"][0]["content"][1]["text"].lower()
    )

    # The same upload again (the phone retried after a dropped connection): no second entry.
    again = _snap(client, headers, field_id=str(fid), client_id="phone-1")
    assert again.status_code == 200 and again.json()["id"] == r["id"]
    assert len(client.get(API, headers=headers).json()) == 1


def test_snap_names_a_disease_and_unclear_photos_stay_unnamed(client, farmer, label_ai):
    headers, _ = farmer
    label_ai.fake.responses[0].content[1].text = json.dumps({"kind": "disease", "name": "అగ్గి తెగులు"})
    assert _snap(client, headers).json()["kind"] == "disease"
    label_ai.fake.responses[0].content[1].text = json.dumps({"kind": "other", "name": "Green field"})
    r = _snap(client, headers).json()
    assert r["kind"] == "photo" and r["name"] == ""


def test_snap_keeps_the_photo_when_ai_fails(client, farmer, db_session):
    from app.api.v1.crop_history import optional_ai_client
    from app.main import app

    headers, _ = farmer
    app.dependency_overrides[optional_ai_client] = lambda: None  # AI not set up
    r = _snap(client, headers).json()
    assert r["kind"] == "photo" and len(r["photos"]) == 1

    import anthropic
    import httpx

    err = anthropic.APIConnectionError(request=httpx.Request("POST", "https://x"))
    ai = LabelAI(error=err)
    app.dependency_overrides[optional_ai_client] = lambda: ai.fake
    r = _snap(client, headers).json()
    assert r["kind"] == "photo" and len(r["photos"]) == 1


def test_snap_offline_details(client, farmer, label_ai, login):
    headers, _ = farmer
    # Taken offline yesterday on a farm that has since been deleted; the phone's clock may run ahead.
    yesterday = str(date.today() - timedelta(days=1))
    r = _snap(client, headers, taken_on=yesterday, field_id="99999").json()
    assert r["happened_on"] == yesterday and r["field_id"] is None
    future = _snap(client, headers, taken_on="2099-01-01").json()
    assert future["happened_on"] <= str(date.today() + timedelta(days=1))
    # Another farmer can't reuse (or read through) someone's client_id.
    _snap(client, headers, client_id="mine")
    other, _ = login("9123456780")
    assert _snap(client, other, client_id="mine").status_code == 409


def test_relabel_and_voice_note(client, farmer, label_ai, monkeypatch):
    from app.core.config import get_settings

    monkeypatch.setattr(get_settings(), "ai_provider", "gemini")  # voice notes need an AI that hears audio
    headers, _ = farmer
    label_ai.fake.responses[0].content[1].text = json.dumps({"kind": "other", "name": ""})
    r = _snap(client, headers).json()
    res = client.patch(f"{API}/{r['id']}", headers=headers, json={"kind": "disease", "name": "Leaf spot"})
    assert res.status_code == 200 and res.json()["kind"] == "disease" and res.json()["name"] == "Leaf spot"
    back = client.patch(f"{API}/{r['id']}", headers=headers, json={"kind": "photo"}).json()
    assert back["kind"] == "photo" and back["name"] == ""

    label_ai.fake.responses[0].content[1].text = json.dumps({"transcript": label_ai.transcript}, ensure_ascii=False)
    files = {"audio": ("note.m4a", b"\x00" * 2000, "audio/m4a")}
    res = client.post(f"{API}/{r['id']}/voice", headers=headers, files=files)
    assert res.status_code == 200, res.text
    assert res.json()["notes"] == label_ai.transcript
    req = label_ai.fake.requests[-1]
    assert req["messages"][0]["content"][1]["source"]["media_type"] == "audio/mp4"
    res = client.post(f"{API}/{r['id']}/voice", headers=headers, files=files)
    assert res.json()["notes"] == f"{label_ai.transcript}\n{label_ai.transcript}"


def test_voice_note_needs_speech(client, farmer, label_ai, monkeypatch):
    from app.core.config import get_settings

    monkeypatch.setattr(get_settings(), "ai_provider", "gemini")  # voice notes need an AI that hears audio
    headers, _ = farmer
    r = _snap(client, headers).json()
    label_ai.fake.responses[0].content[1].text = json.dumps({"transcript": ""})
    res = client.post(f"{API}/{r['id']}/voice", headers=headers, files={"audio": ("n.m4a", b"\x00" * 10, "audio/mp4")})
    assert res.status_code == 422 and res.json()["error"]["code"] == "no_speech"


def test_voice_note_needs_an_ai_that_hears(client, farmer, label_ai, monkeypatch):
    from app.core.config import get_settings

    monkeypatch.setattr(get_settings(), "ai_provider", "anthropic")
    headers, _ = farmer
    r = _snap(client, headers).json()
    res = client.post(f"{API}/{r['id']}/voice", headers=headers, files={"audio": ("n.m4a", b"\x00" * 10, "audio/mp4")})
    assert res.status_code == 422 and res.json()["error"]["code"] == "voice_not_supported"


def test_snap_with_the_farmers_details_skips_the_ai(client, farmer, label_ai):
    headers, fid = farmer
    r = _snap(client, headers, field_id=str(fid), kind="disease", name=" Leaf spot ", notes=" east corner ").json()
    assert (r["kind"], r["name"], r["notes"], r["crop"]["code"]) == ("disease", "Leaf spot", "east corner", "paddy")
    assert label_ai.fake.requests == []

    # Only the type chosen: the AI fills in the name if it agrees, otherwise the farmer's type stays, unnamed.
    r = _snap(client, headers, kind="fertilizer").json()
    assert (r["kind"], r["name"]) == ("fertilizer", "Coromandel 10-26-26")
    label_ai.fake.responses[0].content[1].text = json.dumps({"kind": "disease", "name": "Blast"})
    r = _snap(client, headers, kind="fertilizer").json()
    assert (r["kind"], r["name"]) == ("fertilizer", "")


def test_photo_links_work_without_login_but_only_as_given(client, farmer):
    import time as _time

    from app.services.crop_history import photo_url

    headers, _ = farmer
    r = _add(client, headers, photos=[jpeg(300, 300)], kind="fertilizer", name="DAP").json()
    p = r["photos"][0]
    assert "sig=" in p["url"] and "size=thumb" in p["thumb_url"]
    assert client.get(p["thumb_url"]).status_code == 200  # no Authorization header: phones load images this way
    assert client.get(p["url"]).status_code == 200
    # Changed size, another photo id, a bad signature, or an expired link: refused.
    assert client.get(p["thumb_url"].replace("size=thumb", "size=full")).status_code == 401
    assert client.get(p["url"].replace(f"/photos/{p['id']}?", f"/photos/{p['id'] + 1}?")).status_code == 401
    assert client.get(p["url"][:-4] + "0000").status_code == 401
    old = photo_url(p["id"], now=_time.time() - 3 * 86_400)
    assert client.get(old).status_code == 401
