"""The English address on the back of the card, read by where it sits (two columns, merged lines, no label)."""

from app.reader.aadhaar_capture import read_address
from app.reader.pan import OcrLine


def line(text, top, left, right, score=0.95):
    return OcrLine(text, score, top, left, right)


def ordered(lines):
    # The way the reader hands lines over: row by row, left to right, the two columns mixed.
    return sorted(lines, key=lambda ln: (round(ln.top / 12), ln.left))


TWO_COLUMNS = [
    line("భారత విశిష్ట గుర్తింపు ప్రాధికార సంస్థ", 60, 80, 700),
    line("Unique Identification Authority of India", 110, 80, 900),
    line("చిరునామా:", 300, 80, 300),
    line("Address:", 300, 520, 640),
    line("S/O సత్యనారాయణ, 4-12,", 360, 80, 450),
    line("S/O: Satyanarayana, 4-12,", 360, 520, 900),
    line("మెయిన్ రోడ్, బ్రోడీపేట,", 420, 80, 450),
    line("Main Road, Brodipet,", 420, 520, 860),
    line("గుంటూరు, ఆంధ్ర ప్రదేశ్ - 522002", 480, 80, 450),
    line("Guntur, Andhra Pradesh - 522002", 480, 520, 960),
    line("2345 6789 0124", 760, 330, 680),
    line("VID : 9123 4567 8901 2345", 830, 250, 760),
    line("help@uidai.gov.in | www.uidai.gov.in", 930, 80, 900),
]


def test_two_columns_side_by_side():
    a = read_address(ordered(TWO_COLUMNS))
    assert a.address.value == "4-12, Main Road, Brodipet, Guntur, Andhra Pradesh - 522002"
    assert a.care_of == "Satyanarayana" and a.pincode == "522002" and a.state == "Andhra Pradesh"


def test_a_regional_and_an_english_line_run_together_are_kept():
    merged = [ln for ln in TWO_COLUMNS if ln.top != 420] + [line("మెయిన్ రోడ్, బ్రోడీపేట, Main Road, Brodipet,", 420, 80, 860)]
    a = read_address(ordered(merged))
    assert "Main Road, Brodipet" in a.address.value and a.address.value.endswith("522002")
    assert "మెయిన్" not in a.address.value


def test_every_english_line_merged_still_reads_the_whole_address():
    # The case that came back as "only the pincode": each English line run into its regional twin.
    merged = [
        line("Unique Identification Authority of India", 110, 80, 900),
        line("చిరునామా: Address:", 300, 80, 640),
        line("S/O సత్యనారాయణ, S/O: Satyanarayana, 4-12,", 360, 80, 900),
        line("మెయిన్ రోడ్, Main Road, Brodipet,", 420, 80, 860),
        line("గుంటూరు - 522002 Guntur, Andhra Pradesh - 522002", 480, 80, 960),
    ]
    a = read_address(ordered(merged))
    assert a.address.value == "4-12, Main Road, Brodipet, Guntur, Andhra Pradesh - 522002"
    assert a.pincode == "522002"


def test_no_address_label():
    no_label = [ln for ln in TWO_COLUMNS if "Address" not in ln.text and "చిరునామా" not in ln.text]
    a = read_address(ordered(no_label))
    assert a.address.value == "4-12, Main Road, Brodipet, Guntur, Andhra Pradesh - 522002"
    assert a.care_of == "Satyanarayana"


def test_one_column_letter_layout():
    letter = [
        line("To", 200, 60, 120),
        line("Ravi Kumar Konda", 240, 60, 420),
        line("S/O: Satyanarayana", 280, 60, 420),
        line("4-12, Main Road", 320, 60, 420),
        line("Brodipet, Guntur", 360, 60, 420),
        line("Andhra Pradesh - 522002", 400, 60, 460),
        line("Mobile: 9876543210", 440, 60, 420),
    ]
    a = read_address(ordered(letter))
    assert a.pincode == "522002" and "Main Road" in a.address.value and "Brodipet, Guntur" in a.address.value


# --- The district -------------------------------------------------------------------------------------------------

import pytest  # noqa: E402

from app.reader.districts import find_district  # noqa: E402


@pytest.mark.parametrize(
    ("address", "state", "district"),
    [
        # No label: UIDAI's order ends "…, District, State - PIN"
        ("4-12, Main Road, Brodipet, Guntur, Andhra Pradesh - 522002", "Andhra Pradesh", "Guntur"),
        ("Flat 201, Ameerpet, Hyderabad, Telangana - 500016", "Telangana", "Hyderabad"),
        # Labelled, with the mandal as "Sub District" (never taken for the district)
        ("VTC: Pedakakani, PO: Pedakakani, Sub District: Pedakakani, District: Guntur, State: Andhra Pradesh, "
         "PIN Code: 522509", "Andhra Pradesh", "Guntur"),
        ("H.No 3-45, Tenali Mandal, Guntur Dist, Andhra Pradesh - 522201", "Andhra Pradesh", "Guntur"),
        # OCR slips and old names are matched to the known district, as printed
        ("2-1, Gandhi Nagar, Gunfur, Andhra Pradesh - 522002", "Andhra Pradesh", "Guntur"),
        ("Main Bazar, Kadiri, Anantapur, Andhra Pradesh - 515591", "Andhra Pradesh", "Anantapur"),
        ("Plot 9, Shamshabad, Rangareddi, Telangana 501218", "Telangana", "Rangareddi"),
        # The district nearest the state wins over a village with a district's name
        ("Medak Road, Kowdipally, Medak, Telangana - 502316", "Telangana", "Medak"),
        # Another state: the part just before it
        ("12 MG Road, Indiranagar, Bengaluru Urban, Karnataka - 560038", "Karnataka", "Bengaluru Urban"),
        # Nothing to go by
        ("", None, None),
    ],
)
def test_the_district_is_found(address, state, district):
    assert find_district(address, state) == district


def test_the_two_column_card_has_its_district():
    assert read_address(ordered(TWO_COLUMNS)).district == "Guntur"


def test_rows_merged_by_the_accurate_reader():
    # The accurate reader returns each Telugu line and its English twin as one row, in reading order, no positions.
    from app.reader import vl

    rows = [
        "Unique Identification Authority of India",
        "చిరునీవు: Address:",
        "S/O సత్యనరయణ, 4-12, S/O: Satyanarayana, 4-12,",
        "మెయిన్ రేడ్, బ్రోడీపేట, Main Road, Brodipet,",
        "గుంటూరు, ఆంధ్ర ప్రదేశ్ - 522002 Guntur, Andhra Pradesh - 522002",
        "2345 6789 0124",
        "VID : 9123 4567 8901 2345",
    ]
    a = read_address(vl.as_lines("\n".join(rows)))
    assert a.address.value == "4-12, Main Road, Brodipet, Guntur, Andhra Pradesh - 522002"
    assert a.care_of == "Satyanarayana" and a.pincode == "522002" and a.district == "Guntur"
