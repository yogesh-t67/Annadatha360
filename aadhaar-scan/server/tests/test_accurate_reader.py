"""The accurate reader (PaddleOCR-VL) next to the fast one: field-by-field merge, failures, the switch. No network:
both readers are fakes."""

import pytest

from app.reader import vl
from app.reader.aadhaar_capture import Quality
from app.reader.aadhaar_scan import Scan
from app.reader.merge import merge
from app.reader.pan import PanField
from app.routers import scan
from tests.conftest import valid_number
from tests.test_records import switch

NUMBER = valid_number("23456789012")  # passes the check digit
WRONG = NUMBER[:11] + str((int(NUMBER[11]) + 1) % 10)  # one digit misread: fails it


def spaced(n: str) -> str:
    return f"{n[:4]} {n[4:8]} {n[8:]}"


def front_text(number: str, gender: str = "MALE") -> str:
    return "\n".join(["Government of India", "Ravi Kumar Konda", "DOB: 07/05/1987", gender, spaced(number)])


def reader(text: str):
    """A fake OCR that 'reads' the given text, laid out the way the accurate reader's lines are."""
    return lambda img, **_: vl.as_lines(text)


@pytest.fixture
def readers():
    """Install a fast and an accurate fake reader; returns a dict to set their texts and count accurate calls."""
    from app.main import app

    state = {"fast": front_text(WRONG), "accurate": front_text(NUMBER), "calls": 0, "fail": False}

    def accurate_factory(photo, card_found, box=None):
        def read(img, **_):
            state["calls"] += 1
            if state["fail"]:
                raise vl.Failed
            return vl.as_lines(state["accurate"])

        return read

    app.dependency_overrides[scan.get_ocr] = lambda: (lambda img, **_: vl.as_lines(state["fast"]))
    app.dependency_overrides[scan.get_accurate_ocr] = lambda: accurate_factory
    return state


def scan_front(client, staff):
    from tests.test_records import qr_photo

    r = client.post("/api/scan/front", files={"file": ("f.jpg", qr_photo("x"), "image/jpeg")}, headers=staff)
    assert r.status_code == 200, r.text
    return r.json()


def test_the_number_that_passes_the_check_digit_wins(client, staff, readers):
    body = scan_front(client, staff)
    assert body["number"]["value"].replace(" ", "") == NUMBER and body["number_valid"] is True
    assert "number" in body["accurate_reader"] and readers["calls"] == 1
    assert body["name"]["value"] == "Ravi Kumar Konda" and body["verdict"] == "aadhaar"


def test_a_detail_the_fast_reader_missed_comes_from_the_accurate_one(client, staff, readers):
    readers["fast"] = "\n".join(["Government of India", "Ravi Kumar Konda", "DOB: 07/05/1987", spaced(NUMBER)])
    body = scan_front(client, staff)
    assert body["gender"]["value"] == "Male" and body["accurate_reader"] == ["gender"]
    assert body["ok"] is True and body["problems"] == []  # "Gender isn't readable" no longer holds


def test_when_the_accurate_reader_fails_the_fast_reading_stands(client, staff, readers):
    readers["fail"] = True
    body = scan_front(client, staff)
    assert body["number"]["value"].replace(" ", "") == WRONG and body["accurate_reader"] == []


def test_switched_off_the_accurate_reader_is_not_used(client, admin, staff, readers):
    switch(client, admin, "smart_reader", False)
    body = scan_front(client, staff)
    assert readers["calls"] == 0 and body["accurate_reader"] == []


def test_another_card_is_turned_away_without_the_accurate_reader(client, staff, readers):
    readers["fast"] = "\n".join(["INCOME TAX DEPARTMENT", "GOVT. OF INDIA", "Permanent Account Number Card", "ABCPK1234F",
                                 "RAVI KUMAR KONDA"])  # fmt: skip
    body = scan_front(client, staff)
    assert body["verdict"] == "not_aadhaar" and readers["calls"] == 0 and body["name"] is None


def test_without_a_reader_url_nothing_changes(client, staff):
    assert scan.get_accurate_ocr() is None  # READER_URL not set: the fast reader only


# --- The merge on its own ------------------------------------------------------------------------------------------


def a_scan(side="back", **kw) -> Scan:
    base = dict(
        side=side, detected_side=None, ok=True, problems=[], tips=[], quality=Quality(120, 300, 0), corners=[],
        card_found=True, card_image="", number=PanField(None, 0, False), number_valid=False, masked=False, last4=None,
    )  # fmt: skip
    base.update(kw)
    return Scan(**base)


def test_the_fuller_address_with_a_pincode_wins_and_brings_its_details():
    fast = a_scan(address=PanField("Guntur", 0.9, False), pincode=None, ok=False,
                  problems=["The pincode isn't readable."])  # fmt: skip
    accurate = a_scan(
        address=PanField("4-12, Main Road, Brodipet, Guntur, Andhra Pradesh - 522002", 0.95, False), pincode="522002",
        district="Guntur", state="Andhra Pradesh", father_name=PanField("Satyanarayana", 0.95, False),
    )  # fmt: skip
    out, used = merge(fast, accurate)
    assert out.pincode == "522002" and out.district == "Guntur" and out.father_name.value == "Satyanarayana"
    assert set(used) == {"address", "pincode"} and out.ok and out.problems == []


def test_a_confident_fast_reading_is_kept():
    fast = a_scan("front", name=PanField("Ravi Kumar", 0.97, False))
    out, used = merge(fast, a_scan("front", name=PanField("Ravl Kumar", 0.95, False)))
    assert out.name.value == "Ravi Kumar" and used == []


def test_an_unsure_fast_reading_gives_way():
    fast = a_scan("front", name=PanField("R4vi Kumar", 0.3, True))
    out, used = merge(fast, a_scan("front", name=PanField("Ravi Kumar", 0.95, False)))
    assert out.name.value == "Ravi Kumar" and used == ["name"]


def test_nothing_is_taken_from_a_reading_that_saw_another_card():
    fast = a_scan("front", name=None)
    out, used = merge(fast, a_scan("front", name=PanField("X", 0.95, False), not_aadhaar=True))
    assert out.name is None and used == []


def test_a_clean_address_beats_one_with_junk_from_the_regional_column():
    fast = a_scan(address=PanField("4-12, Main Road, Brodipet, o)5), 0 5S5 - 522002Guntur, Andhra Pradesh - 522002",
                                   0.9, False), pincode="522002")  # fmt: skip
    accurate = a_scan(address=PanField("4-12, Main Road, Brodipet, Guntur, Andhra Pradesh - 522002", 0.95, False),
                      pincode="522002", district="Guntur")  # fmt: skip
    out, used = merge(fast, accurate)
    assert out.address.value.startswith("4-12, Main Road, Brodipet, Guntur") and "address" in used


def test_a_much_shorter_or_pincode_less_accurate_address_is_not_taken():
    fast = a_scan(address=PanField("4-12, Main Road, Brodipet, Guntur, Andhra Pradesh - 522002", 0.9, False),
                  pincode="522002")  # fmt: skip
    assert merge(fast, a_scan(address=PanField("Guntur", 0.95, False), pincode="522002"))[1] == []
    fast2 = a_scan(address=PanField("Main Road, Guntur - 522002", 0.9, False), pincode="522002")
    no_pin = a_scan(address=PanField("Main Road, Brodipet, Guntur, Andhra Pradesh", 0.95, False), pincode=None)
    assert merge(fast2, no_pin)[1] == []


# --- Skipping the accurate reader when the fast reading is already clean ----------------------------------------------

from app.reader.merge import fast_is_enough  # noqa: E402

SURE = dict(confidence=0.95, check=False)


def clean_front(**kw):
    base = dict(
        number=PanField(spaced(NUMBER), **SURE), number_valid=True, name=PanField("Ravi Kumar Konda", **SURE),
        dob=PanField("07-05-1987", **SURE), gender=PanField("Male", **SURE),
    )  # fmt: skip
    base.update(kw)
    return a_scan("front", **base)


def clean_back(address="4-12, Main Road, Brodipet, Guntur, Andhra Pradesh - 522002", **kw):
    base = dict(address=PanField(address, **SURE), pincode="522002", district="Guntur", state="Andhra Pradesh")
    base.update(kw)
    return a_scan("back", **base)


def test_a_clean_fast_reading_skips_the_accurate_reader():
    assert fast_is_enough(clean_front()) and fast_is_enough(clean_back())


@pytest.mark.parametrize(
    "scan",
    [
        clean_front(number=PanField(spaced(WRONG), **SURE)),  # number fails the check digit
        clean_front(name=PanField(None, 0.0, True)),  # a detail missing
        clean_front(gender=PanField("Male", 0.9, True)),  # read loosely ("MAIE"): flagged to check
        clean_front(dob=PanField("07-05-1987", 0.3, False)),  # low confidence
        clean_front(card_found=False),  # card edges not found: the photo is squeezed
        clean_front(problems=["Name isn't readable."]),
        clean_back(district=None),
        clean_back(pincode=None),
        clean_back(address="o)5), 0 5S5, Main Road, Guntur, Andhra Pradesh - 522002"),  # misread Telugu
        clean_back(address="Guntur - 522002"),  # too short to be the whole address
    ],
)
def test_anything_doubtful_still_goes_to_the_accurate_reader(scan):
    assert not fast_is_enough(scan)


# --- Reading only the English address on the back ---------------------------------------------------------------------

from app.reader.aadhaar_layout import CardLine  # noqa: E402


def card(*rows):
    return [CardLine(t, 0.95, x0, x1, y) for t, x0, x1, y in rows]


TWO_COLUMN_BACK = card(
    ("Unique Identification Authority of India", 0.05, 0.9, 0.06),
    ("చిరునామా:", 0.05, 0.25, 0.25), ("Address:", 0.52, 0.64, 0.25),
    ("S/O సత్యనారాయణ, 4-12,", 0.05, 0.45, 0.33), ("S/O: Satyanarayana, 4-12,", 0.52, 0.9, 0.33),
    ("గుంటూరు - 522002", 0.05, 0.45, 0.49), ("Guntur, Andhra Pradesh - 522002", 0.52, 0.96, 0.49),
    ("2345 6789 0124", 0.33, 0.68, 0.78), ("VID : 9123 4567 8901 2345", 0.25, 0.76, 0.88),
)  # fmt: skip


def test_the_english_address_is_boxed_from_its_label_to_its_pincode():
    x0, y0, x1, y1 = vl.address_box(TWO_COLUMN_BACK)
    assert 0.45 <= x0 <= 0.5 and x1 == 1.0  # the English column only, not the Telugu one
    assert y0 < 0.25 < 0.49 < y1 < 0.6  # the label to the pincode, not the number or VID below


def test_without_a_label_the_right_hand_pincode_line_places_it():
    rows = [ln for ln in TWO_COLUMN_BACK if "Address" not in ln.text]
    x0, y0, x1, y1 = vl.address_box(rows)
    assert 0.4 <= x0 <= 0.5 and y0 < 0.33 and 0.49 < y1 < 0.6


def test_no_pincode_no_box():
    assert vl.address_box([ln for ln in TWO_COLUMN_BACK if "5220" not in ln.text]) is None


def test_the_box_is_read_and_a_reading_without_pincode_falls_back_to_the_whole_card(monkeypatch):
    from PIL import Image

    sent = []

    def fake_read_text(url, img, width, budget_s=0):
        sent.append(img.size)
        return "Address:\nGuntur - 522002" if len(sent) == 1 else "whole card"

    monkeypatch.setattr(vl, "read_text", fake_read_text)
    flat = Image.new("RGB", (1600, 1008))
    lines = vl.ocr_for("http://reader", flat, True, (0.5, 0.2, 1.0, 0.6))(flat)
    assert sent[0] == (800, 403) and lines[-1].text == "Guntur - 522002"  # only the box was read

    sent.clear()
    monkeypatch.setattr(vl, "read_text", lambda url, img, width, budget_s=0: sent.append(img.size) or "no pin")
    vl.ocr_for("http://reader", flat, True, (0.5, 0.2, 1.0, 0.6))(flat)
    assert sent == [(800, 403), (1600, 1008)]  # no pincode in the box's reading: the whole card next


def test_a_pincode_row_merged_with_the_telugu_one_keeps_the_box_in_the_english_column():
    merged = [ln for ln in TWO_COLUMN_BACK if "522002" not in ln.text] + card(
        ("o)5), 0 5S5 - 522002Guntur, Andhra Pradesh - 522002", 0.04, 0.98, 0.48)
    )
    x0, _, _, _ = vl.address_box(merged)
    assert x0 >= 0.45


def test_an_address_part_alone_is_not_taken_for_another_card():
    from PIL import Image

    from app.reader import aadhaar_scan

    text = (
        "చిరునవు: Address:\nS/O సత్యనరయణ, 4-12, S/O: Satyanarayana, 4-12,\nమెయిన్ రేడ్, బ్రోడీపేట, Main Road, Brodipet,\n"
        "గుంటూరు, ఆంధ్ర ప్రదేశ్ - 522002 Guntur, Andhra Pradesh - 522002"
    )
    flat = Image.new("RGB", (1600, 1008), "white")
    corners = [(0, 0), (1600, 0), (1600, 1008), (0, 1008)]
    r = aadhaar_scan.scan_side("back", flat, corners, lambda img, **_: vl.as_lines(text), judge_card=False)
    assert not r.not_aadhaar and r.address.value == "4-12, Main Road, Brodipet, Guntur, Andhra Pradesh - 522002"
    assert r.district == "Guntur" and r.father_name.value == "Satyanarayana"


def test_a_pincode_sliced_by_the_cut_edge_is_dropped():
    assert vl._trim_cut_edge("Main Road, Brodipet,\n002Guntur, Andhra Pradesh - 522002") == (
        "Main Road, Brodipet,\nGuntur, Andhra Pradesh - 522002"
    )
    assert vl._trim_cut_edge("4-12, Main Road\n12 MG Road") == "4-12, Main Road\n12 MG Road"  # real numbers stay
