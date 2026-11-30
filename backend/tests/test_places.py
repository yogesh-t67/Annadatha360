PLACES = "/api/v1/places"


def test_mandals_and_villages_of_a_district(client):
    res = client.get(f"{PLACES}/mandals", params={"state": "AP", "district": "Guntur"})
    assert res.status_code == 200 and "max-age" in res.headers["cache-control"]
    mandals = res.json()
    chebrolu = next(m for m in mandals if m["name"] == "Chebrolu")
    assert chebrolu["name_te"] == "చేబ్రోలు"
    assert [m["name"] for m in mandals] == sorted(m["name"] for m in mandals)

    villages = client.get(f"{PLACES}/villages", params={"mandal": chebrolu["code"]}).json()
    assert "Chebrolu" in [v["name"] for v in villages]


def test_every_app_district_has_mandals(client):
    from app.services.districts import DISTRICTS

    empty = [
        name
        for name, state, _, _ in DISTRICTS
        if not client.get(f"{PLACES}/mandals", params={"state": state, "district": name}).json()
    ]
    assert empty == []


def test_every_place_has_a_telugu_name():
    """The Telugu app shows name_te; LGD's gaps are filled from names_te.json, so nothing falls back to English."""
    from app.modules.places.router import _data

    mandals, villages = _data()
    places = [p for rows in [*mandals.values(), *villages.values()] for p in rows]
    missing = [p.name for p in places if not p.name_te]
    assert missing == []
    latin = [p.name_te for p in places if any("a" <= ch.lower() <= "z" for ch in p.name_te or "")]
    assert latin == []


def test_unknown_places(client):
    assert client.get(f"{PLACES}/mandals", params={"state": "AP", "district": "Atlantis"}).status_code == 404
    assert client.get(f"{PLACES}/mandals", params={"state": "TG", "district": "Guntur"}).status_code == 404
    assert client.get(f"{PLACES}/villages", params={"mandal": 1}).status_code == 404
