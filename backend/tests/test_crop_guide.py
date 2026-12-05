"""The crop guide: every step from sowing to harvest, with what's due now and next."""

from datetime import timedelta

import pytest

from app.modules.croprules.guide_tips import GUIDE_TIPS, add_guide_tips, remove_guide_tips
from app.services.crop_history import today_ist
from tests.test_crop_passport import add, days_ago, farmer, rules  # noqa: F401  (fixtures)

GUIDE = "/api/v1/farm/guide"


@pytest.fixture
def guide_tips(db_session, rules):  # noqa: F811
    with db_session() as db:
        assert add_guide_tips(db) == len(GUIDE_TIPS)
        assert add_guide_tips(db) == 0  # run again: nothing doubled
        db.commit()


def test_guide_from_sowing_to_harvest(client, farmer, guide_tips):  # noqa: F811
    h, field = farmer
    add(client, h, kind="sowing", field_id=field, happened_on=days_ago(22))
    [guide] = client.get(GUIDE, headers=h).json()
    assert guide["crop"]["code"] == "paddy" and guide["field_name"] == "East"
    assert guide["day"] == 22 and guide["sowing_date"] == days_ago(22)

    steps = guide["steps"]
    assert [s["from_day"] for s in steps] == sorted(s["from_day"] for s in steps)
    by_title = {s["title"]: s for s in steps}
    assert by_title["Keep shallow water after transplanting"]["state"] == "done"  # day 0–7
    assert by_title["First urea top dressing"]["state"] == "now"  # day 20–30
    assert by_title["Second urea at panicle initiation"]["state"] == "later"  # day 40: more than 2 weeks away
    assert by_title["Harvest when most grains are golden"]["state"] == "later"
    urea = by_title["First urea top dressing"]
    sown = today_ist() - timedelta(days=22)
    assert urea["start_on"] == (sown + timedelta(days=20)).isoformat()
    assert guide["harvest_day"] == max(s["to_day"] for s in steps)


def test_guide_in_telugu_and_without_a_sowing_date(client, farmer, guide_tips):  # noqa: F811
    h, field = farmer
    add(client, h, kind="fertilizer", name="DAP", field_id=field)  # a season, but no sowing recorded
    client.patch("/api/v1/farmers/me", headers=h, json={"preferred_language": "te"})
    [guide] = client.get(GUIDE, headers=h).json()
    assert guide["sowing_date"] is None and guide["day"] is None
    assert all(s["state"] == "later" and s["start_on"] is None for s in guide["steps"])
    assert any(s["title"] == "కలుపు తీయండి" for s in guide["steps"])


def test_no_season_no_guide_and_undo(client, farmer, guide_tips, db_session):  # noqa: F811
    h, _ = farmer
    assert client.get(GUIDE, headers=h).json() == []
    with db_session() as db:
        remove_guide_tips(db)
        db.commit()
        assert add_guide_tips(db) == len(GUIDE_TIPS)
