"""Mandals and villages of AP and Telangana, for the farmer's location (registration and profile).

The data is villages.json, built from the Local Government Directory by build-villages.mjs. Public and the same for
everyone, so the app can cache it.
"""

import json
from functools import lru_cache
from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, Query, Response
from pydantic import BaseModel

from app.core.errors import not_found
from app.modules.vendors.rules import DISTRICT_CODES, district_code

router = APIRouter(tags=["places"])

DATA = Path(__file__).parent / "villages.json"
CACHE = "public, max-age=86400"


class PlaceOut(BaseModel):
    code: int  # LGD code
    name: str
    name_te: str | None  # LGD doesn't have every name in Telugu; show `name` then


@lru_cache
def _data() -> tuple[dict[str, list[PlaceOut]], dict[int, list[PlaceOut]]]:
    """(district code → mandals, mandal code → villages)."""
    mandals: dict[str, list[PlaceOut]] = {}
    villages: dict[int, list[PlaceOut]] = {}
    for district, rows in json.loads(DATA.read_text(encoding="utf-8"))["districts"].items():
        mandals[district] = [PlaceOut(code=code, name=name, name_te=te) for code, name, te, _ in rows]
        for code, _, _, vs in rows:
            villages[code] = [PlaceOut(code=c, name=n, name_te=t) for c, n, t in vs]
    return mandals, villages


@router.get("/places/mandals", response_model=list[PlaceOut])
def mandals(
    response: Response,
    state: Annotated[str, Query(pattern=r"^(AP|TG)$")],
    district: Annotated[str, Query(max_length=80, description="English district name, as in the farmer profile")],
):
    """Empty for a district too new to be in LGD yet: the app then lets the farmer type it."""
    code = district_code(district, state)
    if code not in DISTRICT_CODES:
        raise not_found("district")
    response.headers["Cache-Control"] = CACHE
    return _data()[0].get(code, [])


@router.get("/places/villages", response_model=list[PlaceOut])
def villages(response: Response, mandal: Annotated[int, Query(description="Mandal code from /places/mandals")]):
    found = _data()[1].get(mandal)
    if found is None:
        raise not_found("mandal")
    response.headers["Cache-Control"] = CACHE
    return found


@lru_cache
def _mandal_by_village() -> dict[int, int]:
    return {v.code: mandal for mandal, vs in _data()[1].items() for v in vs}


def mandal_of_village(village_code: int) -> int | None:
    return _mandal_by_village().get(village_code)
