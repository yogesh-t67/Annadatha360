"""News and success stories: written and approved by Annadata's admins in the ERP, shown in the farmer app."""

from datetime import timedelta

import pytest

from app.core.config import get_settings
from app.modules.promotions.service import today_ist
from tests.erp_helpers import API, headers
from tests.test_farmer_ads import _farmer

ADMIN = f"{API}/admin/posts"
APP = "/api/v1/posts"

NEWS = {
    "kind": "news",
    "title_en": "Paddy MSP raised to ₹2,369 a quintal",
    "title_te": "వరి కనీస మద్దతు ధర ₹2,369కి పెంపు",
    "summary_en": "The new price applies to this kharif's crop.",
    "body_en": "The Government of India has raised the minimum support price.\n\nSell at a procurement centre.",
    "source_name": "Press Information Bureau",
    "source_url": "https://pib.gov.in/",
}

STORY = {
    "kind": "story",
    "title_en": "Drip irrigation doubled my chilli yield",
    "summary_en": "Ramesh switched to drip and saved water too.",
    "body_en": "Two years ago Ramesh moved his chilli to drip irrigation.",
    "farmer_name": "Ramesh",
    "farmer_place": "Tenali, Guntur",
    "consent_note": "Signed consent form, 2 Dec 2026, collected by field officer",
    "crop_code": "chilli",
    "district_codes": ["ap-guntur"],
}


@pytest.fixture
def admins(client, super_admin, invite, media):
    root = super_admin.login()
    writer = invite(root, "news@annadata.test", role="admin").login()
    return root, writer


def _publish(client, writer, approver, body) -> dict:
    res = client.post(ADMIN, headers=headers(writer), json=body)
    assert res.status_code == 201, res.text
    post = res.json()
    assert post["status"] == "in_review" and not post["live"]
    res = client.post(f"{ADMIN}/{post['id']}/approve", headers=headers(approver))
    assert res.status_code == 200, res.text
    assert res.json()["live"]
    return res.json()


def test_news_and_story_reach_the_app_in_the_right_districts(client, admins, login):
    root, writer = admins
    news = _publish(client, writer, root, NEWS)
    story = _publish(client, writer, root, STORY)

    # Nothing is shown before approval; both now are. The Guntur-only story isn't shown in Warangal.
    guntur = client.get(APP, params={"state": "AP", "district": "Guntur"}).json()
    assert [p["id"] for p in guntur] == [story["id"], news["id"]]
    warangal = client.get(APP, params={"state": "TG", "district": "Warangal"}).json()
    assert [p["id"] for p in warangal] == [news["id"]]
    assert [p["id"] for p in client.get(APP).json()] == [news["id"]]  # no district known: everywhere-posts only

    # A signed-in farmer's profile district is used when the app sends none.
    farmer = _farmer(client, login, "Guntur")
    assert [p["kind"] for p in client.get(APP, headers=farmer, params={"kind": "story"}).json()] == ["story"]

    # Telugu where the admin gave it, English otherwise.
    te = client.get(f"{APP}/{news['id']}", headers={"X-App-Language": "te"}).json()
    assert te["title"] == NEWS["title_te"] and te["summary"] == NEWS["summary_en"]
    assert te["source_url"] == "https://pib.gov.in/" and te["body"].startswith("The Government")

    card = client.get(f"{APP}/{story['id']}").json()
    assert (card["farmer_name"], card["farmer_place"], card["crop"]["code"]) == ("Ramesh", "Tenali, Guntur", "chilli")
    assert card["sample"] is False
    assert "consent_note" not in card  # the consent record stays in the ERP


def test_rules_for_what_a_post_needs(client, admins):
    _, writer = admins

    def make(**changes):
        return client.post(
            ADMIN, headers=headers(writer), json=(STORY if changes.get("kind") == "story" else NEWS) | changes
        )

    assert make(source_name="").json()["error"]["code"] == "source_needed"
    assert make(kind="story", consent_note=" ").json()["error"]["code"] == "consent_needed"
    assert make(kind="story", farmer_name=None).json()["error"]["code"] == "farmer_needed"
    assert make(district_codes=["ap-nowhere"]).json()["error"]["code"] == "unknown_district"
    assert make(source_url="javascript:alert(1)").status_code == 422
    yesterday = (today_ist() - timedelta(days=1)).isoformat()
    assert make(expires_on=yesterday).json()["error"]["code"] == "expires_in_past"


def test_reject_edit_take_down_and_expiry(client, admins, monkeypatch):
    root, writer = admins
    post = client.post(ADMIN, headers=headers(writer), json=NEWS).json()

    res = client.post(f"{ADMIN}/{post['id']}/reject", headers=headers(root), json={"reason": "Check the price"})
    assert res.json()["status"] == "rejected" and res.json()["review_note"] == "Check the price"
    assert client.get(f"{APP}/{post['id']}").status_code == 404

    # Fixing it sends it back for approval.
    edited = client.put(f"{ADMIN}/{post['id']}", headers=headers(writer), json=NEWS | {"title_en": "Paddy MSP ₹2,369"})
    assert edited.json()["status"] == "in_review"
    assert client.post(f"{ADMIN}/{post['id']}/approve", headers=headers(root)).json()["status"] == "published"
    assert client.get(f"{APP}/{post['id']}").json()["title"] == "Paddy MSP ₹2,369"

    # A live post can't be deleted; taken down, it leaves the app and then can be.
    assert client.delete(f"{ADMIN}/{post['id']}", headers=headers(writer)).status_code == 409
    assert client.post(f"{ADMIN}/{post['id']}/archive", headers=headers(writer)).json()["status"] == "archived"
    assert client.get(APP).json() == []
    assert client.delete(f"{ADMIN}/{post['id']}", headers=headers(writer)).status_code == 204
    assert client.get(f"{ADMIN}/{post['id']}", headers=headers(writer)).status_code == 404

    # Past its last day a post leaves the app by itself.
    today = today_ist()
    short = _publish(client, writer, root, NEWS | {"expires_on": today.isoformat()})
    assert [p["id"] for p in client.get(APP).json()] == [short["id"]]
    monkeypatch.setattr("app.modules.posts.service.today_ist", lambda: today + timedelta(days=1))
    assert client.get(APP).json() == []
    assert client.get(f"{APP}/{short['id']}").status_code == 404


def test_second_admin_approves_when_two_person_is_on(client, admins, monkeypatch):
    root, writer = admins
    monkeypatch.setattr(get_settings(), "posts_two_person_approval", True)
    post = client.post(ADMIN, headers=headers(writer), json=NEWS).json()
    assert client.post(f"{ADMIN}/{post['id']}/approve", headers=headers(writer)).json()["error"]["code"] == "own_post"
    assert client.post(f"{ADMIN}/{post['id']}/approve", headers=headers(root)).status_code == 200

    # Changing a live post sends it back for a second look.
    assert client.put(f"{ADMIN}/{post['id']}", headers=headers(root), json=NEWS).json()["status"] == "in_review"
    assert client.get(APP).json() == []
    assert client.post(f"{ADMIN}/{post['id']}/approve", headers=headers(writer)).status_code == 200


def test_only_annadata_admins_write_posts(client, admins, register):
    _, vendor = register()
    assert client.get(ADMIN, headers=headers(vendor)).status_code == 403
    assert client.post(ADMIN, headers=headers(vendor), json=NEWS).status_code == 403
    assert client.get(ADMIN).status_code == 401


def test_cover_picture_and_telugu_suggestion(client, admins, monkeypatch):
    _, writer = admins
    opts = client.get(f"{ADMIN}/options", headers=headers(writer)).json()
    assert {"code": "ap-guntur", "name": "Guntur", "state": "AP"} in opts["districts"]
    assert {"code": "chilli", "name": "Chilli"} in opts["crops"]
    png = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
    res = client.post(f"{ADMIN}/image", headers=headers(writer), files={"file": ("cover.png", png, "image/png")})
    assert res.status_code == 201, res.text
    post = client.post(ADMIN, headers=headers(writer), json=NEWS | {"image_key": res.json()["key"]}).json()
    assert post["image_url"] == res.json()["url"]

    monkeypatch.setattr("app.modules.posts.service.suggest_telugu", lambda db, texts: None)
    res = client.post(f"{ADMIN}/translate", headers=headers(writer), json={"title": "Hello"})
    assert res.json()["error"]["code"] == "translation_unavailable"
    monkeypatch.setattr("app.modules.posts.service.suggest_telugu", lambda db, texts: {"title": "నమస్కారం"})
    assert client.post(f"{ADMIN}/translate", headers=headers(writer), json={"title": "Hello"}).json() == {
        "title": "నమస్కారం",
        "summary": None,
        "body": None,
    }


def test_sample_posts_are_labelled_and_removable(client, db_session):
    from app.jobs import seed_sample_posts

    with db_session() as db:
        assert seed_sample_posts.add(db) == 6
        assert seed_sample_posts.add(db) == 6  # run again: replaced, not doubled
    posts = client.get(APP, params={"state": "AP", "district": "Guntur"}).json()
    assert len(posts) == 6 and all(p["sample"] for p in posts)
    assert {p["kind"] for p in posts} == {"news", "story"}
    te = client.get(f"{APP}/{posts[0]['id']}", headers={"X-App-Language": "te"}).json()
    assert "నమూనా" in te["body"]  # "sample", in the text itself too
    with db_session() as db:
        assert seed_sample_posts.remove(db) == 6
    assert client.get(APP).json() == []


def test_crop_news_reaches_farmers_at_the_right_stage(client, admins, login):
    root, writer = admins
    late = {
        **NEWS,
        "title_en": "Protect harvested cotton from rain",
        "crop_code": "cotton",
        "stages": ["harvested", "maturity"],
    }
    cotton_any = {**NEWS, "title_en": "Cotton seed subsidy", "crop_code": "cotton"}
    paddy = {**NEWS, "title_en": "Paddy procurement opens", "crop_code": "paddy"}
    late_id = _publish(client, writer, root, late)["id"]
    any_id = _publish(client, writer, root, cotton_any)["id"]
    paddy_id = _publish(client, writer, root, paddy)["id"]
    general_id = _publish(client, writer, root, NEWS)["id"]
    admin_view = client.get(f"{ADMIN}/{late_id}", headers=headers(root)).json()
    assert admin_view["stages"] == ["harvested", "maturity"]

    farmer = _farmer(client, login, "Guntur")
    field = client.post(
        "/api/v1/fields",
        headers=farmer,
        json={"name": "Farm 2", "crop_code": "cotton", "acreage": 1.5, "growth_stage": "sowing"},
    ).json()

    def seen():
        return {p["id"] for p in client.get(APP, headers=farmer).json()}

    # Sowing cotton: cotton news for any stage and general news; not "harvested cotton", not paddy.
    assert seen() == {any_id, general_id}
    client.patch(f"/api/v1/fields/{field['id']}", headers=farmer, json={"growth_stage": "maturity"})
    assert seen() == {late_id, any_id, general_id}
    # Not signed in: everything (the app doesn't know the crops).
    assert {late_id, paddy_id} <= {p["id"] for p in client.get(APP).json()}


def test_stages_without_a_crop_are_dropped(client, admins):
    root, writer = admins
    post = _publish(client, writer, root, {**NEWS, "stages": ["harvested"]})
    assert post["stages"] == []
