"""AgriMart products suggested after a photo diagnosis."""

from types import SimpleNamespace

import pytest

from app.models import Diagnosis
from app.modules.croprules.models import AgroProduct
from app.modules.mart import recommend

URL = "/api/v1/mart/for-diagnosis"


def _listing(id_, name, category="pesticides", **attrs):
    return SimpleNamespace(id=id_, name={"en": name}, brand=None, category=category, attributes=attrs)


def _result(category="pest", search=(), health="problem_found", actions=()):
    return {
        "health_status": health,
        "issue": {"name": "కాండం తొలుచు పురుగు", "category": category, "confidence": "high"},
        "product_search": list(search),
        "actions": [{"step": "x", "type": t} for t in actions],
    }


@pytest.fixture
def shelf(monkeypatch):
    """Stand-in AgriMart: whatever is put on it is 'sold in the farmer's district for the crop'."""
    items: dict[str, list] = {}
    asked = []

    def browse(db, *, category=None, crop=None, district=None, limit=None, **_):
        asked.append((category, crop))
        return [(lst, "vendor") for lst in items.get(category, [])]

    monkeypatch.setattr(recommend.service, "browse", browse)
    monkeypatch.setattr(recommend.service, "district_of", lambda farmer: "ap-guntur")
    monkeypatch.setattr(
        recommend.rank, "rank_all", lambda db, rows, crop=None: {lst.id: SimpleNamespace(score=0) for lst in rows}
    )
    return items, asked


def _suggest(db, result, crop="paddy"):
    return recommend.for_diagnosis(db, SimpleNamespace(), SimpleNamespace(result=result, crop_code=crop))


def test_matches_the_problem_and_advised_products_first(db_session, shelf):
    items, asked = shelf
    borer = _listing(
        1, "Coragen", technical_name="Chlorantraniliprole 18.5% SC", target_pests="Stem borer, leaf folder"
    )
    other = _listing(2, "Some insecticide", technical_name="Something else")
    items["pesticides"] = [other, borer]
    with db_session() as db:
        found = _suggest(db, _result(search=["stem borer", "chlorantraniliprole"]))
    assert asked == [("pesticides", "paddy")]
    assert found.matched and [lst.id for lst, _, _ in found.products] == [1]
    assert (
        found.products[0][2] == ["stem borer", "chlorantraniliprole", "borer"] or "stem borer" in found.products[0][2]
    )


def test_no_match_offers_the_category_best_and_says_so(db_session, shelf):
    items, _ = shelf
    items["fertilizers"] = [_listing(3, "Urea", category="fertilizers", grade="46% N")]
    with db_session() as db:
        found = _suggest(db, _result(category="nutrient_deficiency", search=["zinc sulphate"]))
    assert not found.matched and [lst.id for lst, _, _ in found.products] == [3]


def test_never_a_banned_or_restricted_pesticide(db_session, shelf):
    items, _ = shelf
    items["pesticides"] = [
        _listing(4, "Old stock", technical_name="Monocrotophos 36% SL", target_pests="stem borer"),
        _listing(5, "Safe one", technical_name="Chlorantraniliprole", target_pests="stem borer"),
    ]
    with db_session() as db:
        db.add(AgroProduct(name="Monocrotophos", kind="insecticide", status="restricted"))
        db.flush()
        found = _suggest(db, _result(search=["stem borer"]))
    assert [lst.id for lst, _, _ in found.products] == [5]


def test_organic_first_when_the_advice_starts_organic(db_session, shelf):
    items, _ = shelf
    items["pesticides"] = [
        _listing(6, "Chemical", technical_name="Imidacloprid", target_pests="aphids"),
        _listing(7, "Neem oil", category="pesticides_organic", ingredients="Azadirachtin", target_pests="aphids"),
    ]
    with db_session() as db:
        found = _suggest(db, _result(search=["aphids"], actions=["organic", "chemical"]))
    assert [lst.id for lst, _, _ in found.products] == [7, 6]


def test_healthy_or_nothing_to_buy(db_session, shelf):
    items, asked = shelf
    items["pesticides"] = [_listing(8, "Anything")]
    with db_session() as db:
        assert _suggest(db, _result(health="healthy")).products == []
        assert _suggest(db, _result(category="water_stress")).products == []
        assert _suggest(db, _result(category="weather_damage")).products == []
    assert asked == []


def test_endpoint_only_for_the_farmers_own_diagnosis(client, login, db_session):
    me, _ = login("9876543210")
    other, _ = login("9876543299")
    with db_session() as db:
        d = Diagnosis(
            farmer_id=1,
            model="test",
            language="en",
            image_sha256="0" * 64,
            image_bytes=1,
            image_media_type="image/jpeg",
            result=_result(health="healthy"),
        )
        db.add(d)
        db.commit()
        diag_id = d.id
    res = client.get(f"{URL}/{diag_id}", headers=me)
    assert res.status_code == 200 and res.json() == {"category": "pest", "matched": False, "products": []}
    assert client.get(f"{URL}/{diag_id}", headers=other).status_code == 404
    assert client.get(f"{URL}/999", headers=me).status_code == 404


# ---------- Products named in advice text (Ask answers, crop guide steps) ----------


def _te_listing(id_, en, te, category="fertilizers", **attrs):
    return SimpleNamespace(id=id_, name={"en": en, "te": te}, brand=None, category=category, attributes=attrs)


def _from_text(db, text, topic=None, crop="paddy"):
    return recommend.for_text(db, SimpleNamespace(), text, crop=crop, topic=topic)


def test_answer_naming_a_product_shows_it_and_nothing_else(db_session, shelf):
    items, asked = shelf
    urea = _te_listing(1, "Neem Coated Urea", "వేప పూత యూరియా", grade="46% N")
    dap = _te_listing(2, "DAP Fertiliser 18:46:0", "డీఏపీ ఎరువు 18:46:0", grade="18:46:0")
    seed = _te_listing(3, "Bt Cotton Hybrid Seed", "బీటీ పత్తి హైబ్రిడ్ విత్తనం", category="seeds")
    items[None] = [dap, seed, urea]
    with db_session() as db:
        found = _from_text(db, "Yellow leaves in paddy are often nitrogen deficiency. Top-dress with urea.")
    assert asked == [(None, "paddy")]
    assert found.matched and [lst.id for lst, _, _ in found.products] == [1]


def test_generic_words_never_match_and_no_guess_without_a_topic(db_session, shelf):
    items, _ = shelf
    items[None] = [
        _te_listing(1, "Neem Coated Urea", "వేప పూత యూరియా"),
        _te_listing(3, "Bt Cotton Hybrid Seed", "బీటీ పత్తి హైబ్రిడ్ విత్తనం", category="seeds"),
    ]
    with db_session() as db:
        found = _from_text(db, "Spray neem oil on your cotton plants in the evening.")
    assert found.products == []


def test_telugu_answer_matches_the_telugu_name(db_session, shelf):
    items, _ = shelf
    items[None] = [_te_listing(1, "Neem Coated Urea", "వేప పూత యూరియా")]
    with db_session() as db:
        found = _from_text(db, "ఆకులు పసుపు రంగులో ఉంటే ఎకరానికి 25 కిలోల యూరియాను వేయండి.")
    assert [lst.id for lst, _, _ in found.products] == [1]


def test_guide_step_topic_falls_back_to_the_kinds_best(db_session, shelf):
    items, asked = shelf
    items["fertilizers"] = [_te_listing(2, "DAP Fertiliser 18:46:0", "డీఏపీ ఎరువు 18:46:0")]
    with db_session() as db:
        named = _from_text(db, "Basal dose: apply 18:46:0 before sowing", topic="fertilizer")
        unnamed = _from_text(db, "Give the second dose of fertiliser", topic="fertilizer")
        harvest = _from_text(db, "Harvest when 80% of grains are golden", topic="harvest")
    assert asked == [("fertilizers", "paddy"), ("fertilizers", "paddy")]
    assert named.matched and not unnamed.matched and [lst.id for lst, _, _ in unnamed.products] == [2]
    assert harvest.products == []


def test_named_banned_pesticide_is_never_offered(db_session, shelf):
    items, _ = shelf
    items["pesticides"] = [_listing(4, "Old stock", technical_name="Monocrotophos 36% SL")]
    with db_session() as db:
        db.add(AgroProduct(name="Monocrotophos", kind="insecticide", status="banned"))
        db.flush()
        found = _from_text(db, "Some farmers use monocrotophos", topic="pest")
    assert found.products == []


def test_for_text_endpoint_needs_login_and_text(client):
    assert client.post("/api/v1/mart/for-text", json={"text": "urea"}).status_code == 401
