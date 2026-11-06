import gzip
import io
import json
import os
from pathlib import Path

import pytest
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import padding, rsa
from sqlalchemy import select

from app.main import app
from app.models import AuditLog
from app.modules.idverify import (
    aadhaar,
    aadhaar_capture,
    aadhaar_front,
    aadhaar_layout,
    aadhaar_scan,
    card_geometry,
    pan,
)
from app.modules.idverify.aadhaar import UidaiKey, read_qr_text
from app.modules.idverify.aadhaar_layout import CardLine, read_back_card, read_front_card
from app.modules.idverify.models import IdRecord
from app.modules.idverify.pan import OcrLine, read_pan
from tests.erp_helpers import API, headers

URL = f"{API}/admin/id-verify"
SAMPLE = (Path(__file__).parent / "data" / "uidai_sample_secure_qr.txt").read_text().strip()
TEST_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
TEST_KEYS = (UidaiKey("test key", TEST_KEY.public_key()),)


def secure_qr(fields: list[str], photo: bytes = b"\x00\xffJP2-photo\xff", hashes_: bytes = b"", key=TEST_KEY) -> str:
    """Builds a Secure QR the way UIDAI does: fields split by byte 255, photo, hashes, signature; gzip; base-10."""
    body = b"\xff".join(f.encode("iso-8859-1") for f in fields) + b"\xff" + photo + hashes_
    signed = body + key.sign(body, padding.PKCS1v15(), hashes.SHA256())
    return str(int.from_bytes(gzip.compress(signed), "big"))


FIELDS = [
    "3", "123405112020103015123", "Ravi Kumar Konda", "07-05-1987", "M", "S/O Satyanarayana", "Guntur", "Near Temple",
    "4-12", "Brodipet", "522002", "Guntur", "Andhra Pradesh", "Main Road", "Guntur", "Guntur",
]  # fmt: skip


# --- Aadhaar QR ---------------------------------------------------------------------------------------------------


def test_reads_the_uidai_specification_sample():
    d = read_qr_text(SAMPLE)
    assert d.format == "secure_qr"
    assert (d.name, d.dob, d.gender) == ("Penumarthi Venkat", "07-05-1987", "Male")
    assert d.care_of == "S/O: Pattabhi Rama Rao"
    assert (d.district, d.state, d.pincode) == ("East Godavari", "Andhra Pradesh", "533016")
    assert d.masked_number and d.masked_number.startswith("XXXX XXXX ")
    # UIDAI signed the sample with a test key it never published, so it must NOT show as verified.
    assert d.signature == "not_verified" and d.signed_by is None


def test_a_correctly_signed_qr_is_verified():
    d = read_qr_text(secure_qr(FIELDS, hashes_=b"m" * 32 + b"e" * 32), keys=TEST_KEYS)
    assert d.signature == "verified" and d.signed_by == "test key"
    assert d.name == "Ravi Kumar Konda" and d.masked_number == "XXXX XXXX 1234"
    assert d.generated_at.isoformat() == "2020-11-05T10:30:15"
    assert d.address == "4-12, Main Road, Near Temple, Brodipet, Guntur"


def test_a_tampered_qr_is_not_verified():
    forged = read_qr_text(
        secure_qr(FIELDS, key=rsa.generate_private_key(public_exponent=65537, key_size=2048)), keys=TEST_KEYS
    )
    assert forged.signature == "not_verified"
    # Same details, signed properly, then one letter of the name changed: the signature no longer matches.
    body = b"\xff".join(f.encode() for f in FIELDS) + b"\xffphoto"
    signed = body + TEST_KEY.sign(body, padding.PKCS1v15(), hashes.SHA256())
    edited = signed.replace(b"Ravi", b"Rami")
    assert read_qr_text(str(int.from_bytes(gzip.compress(edited), "big")), keys=TEST_KEYS).signature == "not_verified"


def test_newer_versioned_format():
    d = read_qr_text(secure_qr(["V2", *FIELDS, "9876"]), keys=TEST_KEYS)
    assert d.signature == "verified" and d.name == "Ravi Kumar Konda" and d.pincode == "522002"


def test_photo_containing_byte_255_does_not_shift_fields():
    d = read_qr_text(secure_qr(FIELDS, photo=b"\xff\xff\x01\xff"), keys=TEST_KEYS)
    assert d.name == "Ravi Kumar Konda" and d.signature == "verified"


def test_old_unsigned_xml_qr_is_masked_and_never_verified():
    xml = (
        '<?xml version="1.0" encoding="UTF-8"?><PrintLetterBarcodeData uid="234567891234" name="Ravi Kumar" '
        'gender="M" yob="1987" co="S/O Satyanarayana" house="4-12" vtc="Brodipet" dist="Guntur" '
        'state="Andhra Pradesh" pc="522002"/>'
    )
    d = read_qr_text(xml)
    assert d.format == "old_xml" and d.signature == "unsigned"
    assert d.masked_number == "XXXX XXXX 1234" and d.dob == "1987"
    assert "234567891234" not in repr(d)


@pytest.mark.parametrize(
    "text",
    ["hello", "upi://pay?pa=x@ybl", "12345", '<!DOCTYPE x [<!ENTITY a "b">]><PrintLetterBarcodeData uid="1"/>'],
)
def test_other_qr_codes_are_rejected(text):
    with pytest.raises(Exception) as e:
        read_qr_text(text)
    assert getattr(e.value, "code", None) == "not_aadhaar_qr"


def test_published_uidai_certificates_load():
    labels = [k.label for k in aadhaar.uidai_keys()]
    assert len(labels) == 5 and labels[0].endswith("2029-02-03")  # newest first


# --- PAN ----------------------------------------------------------------------------------------------------------


def lines(*rows: tuple[str, float]) -> list[OcrLine]:
    return [OcrLine(text, score, top=i * 40) for i, (text, score) in enumerate(rows)]


def test_reads_a_new_style_pan_card():
    d = read_pan(
        lines(
            ("आयकर विभाग INCOME TAX DEPARTMENT", 0.97),
            ("भारत सरकार GOVT. OF INDIA", 0.98),
            ("स्थायी लेखा संख्या कार्ड Permanent Account Number Card", 0.95),
            ("ABCPK1234F", 0.99),
            ("नाम / Name", 0.96),
            ("RAVI KUMAR KONDA", 0.98),
            ("पिता का नाम / Father's Name", 0.95),
            ("SATYANARAYANA KONDA", 0.97),
            ("जन्म की तारीख / Date of Birth", 0.96),
            ("07/05/1987", 0.99),
        )
    )
    assert (d.pan.value, d.pan.check) == ("ABCPK1234F", False)
    assert d.name.value == "RAVI KUMAR KONDA" and d.father_name.value == "SATYANARAYANA KONDA"
    assert d.dob.value == "07-05-1987"
    assert d.holder_type == "Individual" and d.warnings == []


def test_reads_an_old_style_card_and_fixes_ocr_slips():
    d = read_pan(
        lines(
            ("INCOME TAX DEPARTMENT", 0.97),
            ("GOVT. OF INDIA", 0.98),
            ("RAVI KUMAR KONDA", 0.93),
            ("SATYANARAYANA KONDA", 0.80),
            ("O7/O5/1987", 0.91),
            ("Permanent Account Number", 0.97),
            ("ABCPKI234F", 0.96),  # I instead of 1
            ("Signature", 0.9),
        )
    )
    assert d.pan.value == "ABCPK1234F" and d.pan.check and "corrected" in d.pan.note
    assert d.name.value == "RAVI KUMAR KONDA" and not d.name.check
    assert d.father_name.value == "SATYANARAYANA KONDA" and d.father_name.check  # low OCR confidence
    assert d.dob.value == "07-05-1987"


def test_missing_fields_are_flagged_for_the_admin():
    d = read_pan(lines(("blurry", 0.3)))
    assert d.pan.value is None and d.pan.check and d.name.check and d.dob.check


def test_pan_rules():
    assert pan.check_pan("ABCPK1234F", "RAVI KUMAR KONDA") == ("Individual", [])
    assert "surname" in pan.check_pan("ABCPZ1234F", "RAVI KUMAR KONDA")[1][0]
    assert pan.check_pan("AAACK1234F", "KISAN AGRO")[0] == "Company"
    assert "not a valid" in pan.check_pan("ABCXK1234F", None)[1][0]
    assert pan.check_pan("ABC12", None) == (
        None,
        ["The PAN must be 5 letters, 4 digits and 1 letter (e.g. ABCPK1234F)."],
    )


# --- API ----------------------------------------------------------------------------------------------------------


@pytest.fixture
def fake_ocr(client):
    seen = {}

    def _read(img):
        seen["size"] = img.size
        return lines(("Name", 0.96), ("RAVI KUMAR KONDA", 0.98), ("ABCPK1234F", 0.99), ("07/05/1987", 0.99))

    app.dependency_overrides[pan.get_ocr] = lambda: _read
    return seen


def png(size=(400, 250)) -> bytes:
    from PIL import Image

    out = io.BytesIO()
    Image.new("RGB", size, (240, 240, 240)).save(out, "PNG")
    return out.getvalue()


def qr_photo(text: str) -> bytes:
    """A photo-like image with the QR printed on a card, slightly turned."""
    import zxingcpp
    from PIL import Image

    qr = Image.fromarray(
        zxingcpp.create_barcode(text, zxingcpp.BarcodeFormat.QRCode).to_image(scale=3, add_quiet_zones=True)
    )
    card = Image.new("L", (qr.width + 400, qr.height + 300), 235)
    card.paste(qr, (300, 150))
    out = io.BytesIO()
    card.rotate(3, expand=True, fillcolor=235).convert("RGB").save(out, "JPEG", quality=92)
    return out.getvalue()


def audit(db_session, action):
    with db_session() as db:
        return [a.detail for a in db.scalars(select(AuditLog).where(AuditLog.action == action))]


def test_only_super_admins_can_use_it(client, super_admin, invite, register):
    admin = super_admin.login()
    ops = invite(admin, "ops@annadata.test").login()
    _, vendor = register()
    for who in (ops, vendor):
        r = client.post(f"{URL}/aadhaar", headers=headers(who), data={"qr_text": SAMPLE})
        assert r.status_code == 403
    assert client.post(f"{URL}/aadhaar", data={"qr_text": SAMPLE}).status_code == 401
    assert "id.verify" in client.get(f"{API}/me", headers=headers(admin)).json()["permissions"]


def test_aadhaar_from_scanned_text_audits_only_the_last_4_digits(client, super_admin, db_session):
    admin = super_admin.login()
    r = client.post(f"{URL}/aadhaar", headers=headers(admin), data={"qr_text": SAMPLE})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["name"] == "Penumarthi Venkat" and body["signature"] == "not_verified"
    assert body["masked_number"].startswith("XXXX XXXX ")
    [entry] = audit(db_session, "erp.idverify.aadhaar")
    assert set(entry) == {"format", "signature", "last4"}
    assert "Penumarthi" not in str(entry)


def test_aadhaar_from_a_photo(client, super_admin):
    admin = super_admin.login()
    r = client.post(f"{URL}/aadhaar", headers=headers(admin), files={"file": ("card.jpg", qr_photo(SAMPLE))})
    assert r.status_code == 200, r.text
    assert r.json()["name"] == "Penumarthi Venkat"


def test_photo_without_a_qr(client, super_admin):
    admin = super_admin.login()
    r = client.post(f"{URL}/aadhaar", headers=headers(admin), files={"file": ("card.png", png())})
    assert r.status_code == 422 and r.json()["error"]["code"] == "qr_not_found"
    r = client.post(f"{URL}/aadhaar", headers=headers(admin), files={"file": ("x.pdf", b"%PDF-1.7 hello")})
    assert r.status_code == 415
    r = client.post(
        f"{URL}/aadhaar", headers=headers(admin), files={"file": ("upi.jpg", qr_photo("upi://pay?pa=x@ybl"))}
    )
    assert r.status_code == 422 and r.json()["error"]["code"] == "not_aadhaar_qr"


def test_pan_photo_is_read_and_audited_masked(client, super_admin, db_session, fake_ocr):
    admin = super_admin.login()
    r = client.post(f"{URL}/pan", headers=headers(admin), files={"file": ("pan.png", png())})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["pan"]["value"] == "ABCPK1234F" and body["name"]["value"] == "RAVI KUMAR KONDA"
    assert body["dob"]["value"] == "07-05-1987" and body["holder_type"] == "Individual"
    assert fake_ocr["size"] == (400, 250)
    assert audit(db_session, "erp.idverify.pan") == [{"pan": "ABCXXXXX4F"}]


def test_corrected_pan_can_be_rechecked(client, super_admin):
    admin = super_admin.login()
    r = client.post(f"{URL}/pan/check", headers=headers(admin), json={"pan": "abcpk 1234f", "name": "Ravi Kumar Konda"})
    assert r.json() == {"valid_format": True, "holder_type": "Individual", "warnings": []}


@pytest.mark.skipif(not os.environ.get("OCR_TESTS"), reason="runs the real OCR models; set OCR_TESTS=1")
def test_real_ocr_on_a_printed_card():
    from PIL import Image, ImageDraw, ImageFilter, ImageFont

    img = Image.new("RGB", (1100, 700), (230, 236, 245))
    d = ImageDraw.Draw(img)
    f, big = ImageFont.load_default(size=34), ImageFont.load_default(size=44)
    for y, text, font in [
        (40, "INCOME TAX DEPARTMENT", f), (90, "GOVT. OF INDIA", f), (170, "Permanent Account Number Card", f),
        (230, "ABCPK1234F", big), (320, "Name", f), (365, "RAVI KUMAR KONDA", f), (440, "Father's Name", f),
        (485, "SATYANARAYANA KONDA", f), (560, "Date of Birth", f), (605, "07/05/1987", f),
    ]:  # fmt: skip
        d.text((60, y), text, font=font, fill=(20, 20, 30))
    img = img.rotate(2, expand=True, fillcolor=(230, 236, 245)).filter(ImageFilter.GaussianBlur(0.6))
    result = read_pan(pan.rapidocr_read(img))
    assert result.pan.value == "ABCPK1234F" and result.name.value == "RAVI KUMAR KONDA"
    assert result.father_name.value == "SATYANARAYANA KONDA" and result.dob.value == "07-05-1987"


def test_aadhaar_qr_text_as_json(client, super_admin):
    """The phone app reads the QR with its own camera and sends only the text."""
    admin = super_admin.login()
    r = client.post(f"{URL}/aadhaar/qr", headers=headers(admin), json={"qr_text": SAMPLE})
    assert r.status_code == 200, r.text
    assert r.json()["name"] == "Penumarthi Venkat"
    r = client.post(f"{URL}/aadhaar/qr", headers=headers(admin), json={"qr_text": "upi://pay?pa=x@ybl"})
    assert r.status_code == 422 and r.json()["error"]["code"] == "not_aadhaar_qr"


# --- Aadhaar front (full number by OCR) ---------------------------------------------------------------------------


def valid_number(first11: str) -> str:
    """A 12-digit number with a correct Verhoeff check digit (what every real Aadhaar number has)."""
    return next(first11 + d for d in "0123456789" if aadhaar_front.verhoeff_ok(first11 + d))


AADHAAR = valid_number("23456789012")
SPACED = f"{AADHAAR[:4]} {AADHAAR[4:8]} {AADHAAR[8:]}"


def front_lines(number_line: str = SPACED, *extra: tuple[str, float]):
    return lines(
        ("भारत सरकार", 0.9),
        ("Government of India", 0.97),
        ("रवि कुमार कोंडा", 0.9),
        ("Ravi Kumar Konda", 0.96),
        ("जन्म तिथि/DOB: 07/05/1987", 0.95),
        ("पुरुष/ MALE", 0.95),
        (number_line, 0.97),
        *extra,
        ("मेरा आधार, मेरी पहचान", 0.9),
    )


def test_check_digit():
    assert aadhaar_front.verhoeff_ok(AADHAAR)
    wrong = AADHAAR[:-1] + str((int(AADHAAR[-1]) + 1) % 10)
    assert not aadhaar_front.verhoeff_ok(wrong)
    assert aadhaar_front.check_number(SPACED) == (True, [])
    assert aadhaar_front.check_number(SPACED, qr_last4="0000")[0] is False
    assert "starts with 0 or 1" in aadhaar_front.check_number("1" + AADHAAR[1:])[1][0]


def test_reads_the_front_of_a_card():
    d = aadhaar_front.read_front(front_lines(), qr_last4=AADHAAR[-4:])
    assert d.number.value == SPACED and d.number_valid and not d.number.check and not d.masked
    assert (d.name.value, d.dob.value, d.gender.value) == ("Ravi Kumar Konda", "07-05-1987", "Male")
    assert d.last4 == AADHAAR[-4:] and d.warnings == []


def test_the_vid_is_never_taken_for_the_aadhaar_number():
    vid = "9134 5678 9012 3456"
    d = aadhaar_front.read_front(front_lines(SPACED, (vid, 0.99)))
    assert d.number.value == SPACED
    # Even when OCR lost the "VID" label and the 16 digits sit on a line of their own.
    d = aadhaar_front.read_front(front_lines("Ravi", (f"VID : {vid}", 0.99), (vid, 0.99)))
    assert d.number.value is None


def test_ocr_slips_in_the_number_are_fixed_and_flagged():
    slipped = SPACED.replace("0", "O")
    d = aadhaar_front.read_front(front_lines(slipped))
    assert d.number.value == SPACED and d.number_valid and d.number.check


def test_a_misread_digit_fails_the_check():
    wrong = SPACED[:-1] + str((int(SPACED[-1]) + 1) % 10)
    d = aadhaar_front.read_front(front_lines(wrong))
    assert d.number.value == wrong and not d.number_valid and d.number.check
    assert "check digit" in d.warnings[0]


def test_number_must_match_the_qr():
    d = aadhaar_front.read_front(front_lines(), qr_last4="0000")
    assert not d.number_valid and "don't match the QR" in d.warnings[0]


def test_masked_aadhaar_and_year_of_birth():
    d = aadhaar_front.read_front(
        lines(("Government of India", 0.97), ("Ravi Kumar", 0.95), ("Year of Birth : 1987", 0.93), ("MALE", 0.95),
              ("XXXX XXXX 9012", 0.96))
    )  # fmt: skip
    assert d.masked and d.number.value == "XXXX XXXX 9012" and d.last4 == "9012" and not d.number_valid
    assert d.dob.value == "1987" and d.name.value == "Ravi Kumar"


def test_front_photo_api_returns_the_full_number_but_audits_last_4(client, super_admin, db_session):
    app.dependency_overrides[pan.get_ocr] = lambda: lambda img: front_lines()
    admin = super_admin.login()
    r = client.post(
        f"{URL}/aadhaar/front",
        headers=headers(admin),
        files={"file": ("front.png", png())},
        data={"qr_last4": AADHAAR[-4:]},
    )
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["number"]["value"] == SPACED and body["number_valid"] and body["name"]["value"] == "Ravi Kumar Konda"
    [entry] = audit(db_session, "erp.idverify.aadhaar_front")
    assert entry == {"last4": AADHAAR[-4:], "number_valid": True, "qr_signature": None, "qr_mismatch": False}
    assert AADHAAR[:8] not in str(entry)


def test_typed_number_can_be_checked(client, super_admin, db_session):
    admin = super_admin.login()
    r = client.post(f"{URL}/aadhaar/check", headers=headers(admin), json={"number": AADHAAR, "qr_last4": AADHAAR[-4:]})
    assert r.json() == {"valid": True, "formatted": SPACED, "warnings": []}
    r = client.post(f"{URL}/aadhaar/check", headers=headers(admin), json={"number": "1234"})
    assert r.json()["valid"] is False
    assert audit(db_session, "erp.idverify.aadhaar_check") == []  # typing a number is not logged at all


@pytest.mark.skipif(not os.environ.get("OCR_TESTS"), reason="runs the real OCR models; set OCR_TESTS=1")
def test_real_ocr_on_a_printed_aadhaar_front():
    from PIL import Image, ImageDraw, ImageFilter, ImageFont

    img = Image.new("RGB", (1100, 700), (245, 245, 240))
    d = ImageDraw.Draw(img)
    f, big = ImageFont.load_default(size=34), ImageFont.load_default(size=48)
    for y, text, font in [
        (40, "Government of India", f), (200, "Ravi Kumar Konda", f), (260, "DOB: 07/05/1987", f),
        (320, "MALE", f), (520, SPACED, big), (600, "VID : 9134 5678 9012 3456", f),
    ]:  # fmt: skip
        d.text((360, y), text, font=font, fill=(20, 20, 30))
    img = img.rotate(2, expand=True, fillcolor=(245, 245, 240)).filter(ImageFilter.GaussianBlur(0.6))
    result = aadhaar_front.read_front(pan.rapidocr_read(img))
    assert result.number.value == SPACED and result.number_valid
    assert (result.name.value, result.dob.value, result.gender.value) == ("Ravi Kumar Konda", "07-05-1987", "Male")


# --- The big Aadhaar letter: both sides side by side, the number printed several times --------------------------

SAMPLE_LAST4 = read_qr_text(SAMPLE).last4
LETTER_NUMBER = next(
    n for n in (valid_number(f"234567{i:02d}{SAMPLE_LAST4[:3]}") for i in range(100)) if n.endswith(SAMPLE_LAST4)
)
LETTER_SPACED = f"{LETTER_NUMBER[:4]} {LETTER_NUMBER[4:8]} {LETTER_NUMBER[8:]}"


def test_name_comes_from_the_same_column_as_the_date_of_birth():
    # Left: card front. Right: card back, whose lines sit at the same heights.
    rows = [
        ("Government of India", 0, 300, 100), ("Unique Identification Authority of India", 600, 1000, 100),
        ("Ravi Kumar Konda", 0, 300, 160), ("Kakinada Rural", 600, 900, 175),
        ("DOB: 07/05/1987", 0, 300, 220), ("Sri Rama Nagar", 600, 900, 210),
        ("MALE", 0, 300, 280), (SPACED, 0, 300, 400),
    ]  # fmt: skip
    found = aadhaar_front.read_front([OcrLine(t, 0.96, top=y, left=x1, right=x2) for t, x1, x2, y in rows])
    assert found.name.value == "Ravi Kumar Konda"


def test_number_matching_the_qr_wins():
    other = valid_number("98765432109")
    other_spaced = f"{other[:4]} {other[4:8]} {other[8:]}"
    found = aadhaar_front.read_front(front_lines(other_spaced, (SPACED, 0.9)), qr_last4=AADHAAR[-4:])
    assert found.number.value == SPACED and found.number_valid


def letter_photo() -> bytes:
    """A photo-like copy of the Aadhaar letter: address block, number, and the card's two sides with the QR."""
    import zxingcpp
    from PIL import Image, ImageDraw, ImageFont

    page = Image.new("RGB", (1700, 2200), (250, 250, 247))
    d = ImageDraw.Draw(page)
    f, big = ImageFont.load_default(size=34), ImageFont.load_default(size=52)
    for x, y, text, font in [
        (80, 60, "Unique Identification Authority of India", f), (80, 110, "Government of India", f),
        (80, 200, "Enrolment No.: 1234/12345/12345", f), (80, 280, "To", f), (80, 330, "Penumarthi Venkat", f),
        (80, 380, "S/O Pattabhi Rama Rao, 4-12, Main Road,", f), (80, 430, "Kakinada, East Godavari,", f),
        (80, 480, "Andhra Pradesh - 533016", f), (80, 530, "Mobile: 9876543210", f),
        (80, 640, "Aadhaar no. issued: 12/03/2015", f), (500, 760, f"Your Aadhaar No. : {LETTER_SPACED}", big),
        (560, 850, "VID : 9134 5678 9012 3456", f),
        # Card front (left) and back (right), side by side
        (80, 1250, "Government of India", f), (80, 1400, "Penumarthi Venkat", f), (80, 1460, "DOB: 07/05/1987", f),
        (80, 1520, "MALE", f), (120, 1750, LETTER_SPACED, big), (120, 1830, "VID : 9134 5678 9012 3456", f),
        (900, 1250, "Unique Identification Authority of India", f), (900, 1400, "Address:", f),
        (900, 1450, "S/O Pattabhi Rama Rao, 4-12,", f), (900, 1500, "Main Road, Kakinada,", f),
        (900, 1550, "East Godavari, Andhra Pradesh - 533016", f), (960, 1750, LETTER_SPACED, big),
    ]:  # fmt: skip
        d.text((x, y), text, font=font, fill=(25, 25, 30))
    qr = Image.fromarray(zxingcpp.create_barcode(SAMPLE, zxingcpp.BarcodeFormat.QRCode).to_image(scale=3))
    page.paste(qr.convert("RGB").resize((360, 360)), (1300, 1300))
    out = io.BytesIO()
    page.rotate(1.5, expand=True, fillcolor=(250, 250, 247)).save(out, "JPEG", quality=90)
    return out.getvalue()


@pytest.mark.skipif(not os.environ.get("OCR_TESTS"), reason="runs the real OCR models; set OCR_TESTS=1")
def test_real_ocr_on_the_whole_aadhaar_letter(client, super_admin):
    admin = super_admin.login()
    r = client.post(f"{URL}/aadhaar/front", headers=headers(admin), files={"file": ("letter.jpg", letter_photo())})
    assert r.status_code == 200, r.text
    body = r.json()
    print("\n".join(body["lines"]))
    assert body["qr"] and body["qr"]["name"] == "Penumarthi Venkat"  # the QR in the same photo was read too
    assert body["number"]["value"] == LETTER_SPACED and body["number_valid"]
    assert body["name"]["value"] == "Penumarthi Venkat" and body["dob"]["value"] == "07-05-1987"


def test_fathers_name_from_the_front():
    found = aadhaar_front.read_front(
        front_lines(SPACED, ("Father : Vishnu Kumar Jaiswal", 0.99), ("C/O: Aaadhar Card.", 0.98))
    )
    assert found.father_name.value == "Vishnu Kumar Jaiswal"  # an explicit relation beats "C/O" (the address heading)
    assert aadhaar_front.read_front(front_lines()).father_name.value is None


def test_a_real_qr_on_a_made_up_card_is_caught():
    """Print shops paste someone's genuine QR onto a card with invented text: the two must agree."""
    qr = read_qr_text(SAMPLE)  # Penumarthi Venkat, 07-05-1987, Male
    fake = aadhaar_front.read_front(front_lines())  # Ravi Kumar Konda, 07-05-1987, Male
    problems = aadhaar_front.compare_with_qr(fake, qr)
    assert len(problems) == 2 and "Name" in problems[0] and "Number" in problems[1]
    genuine = aadhaar_front.read_front(
        lines(("Penumarthi Venkat", 0.97), ("DOB: 07/05/1987", 0.96), ("MALE", 0.96), (LETTER_SPACED, 0.97))
    )
    assert aadhaar_front.compare_with_qr(genuine, qr) == []


# --- Saving checked details (everything except the full Aadhaar number) -----------------------------------------

RECORDS = f"{URL}/records"


@pytest.fixture
def signed_qr(monkeypatch):
    """A Secure QR signed with our test key, which the server then trusts like UIDAI's."""
    monkeypatch.setattr(aadhaar, "uidai_keys", lambda: TEST_KEYS)
    return secure_qr(FIELDS)


def scan(client, admin, qr_text):
    r = client.post(f"{URL}/aadhaar/qr", headers=headers(admin), json={"qr_text": qr_text})
    assert r.status_code == 200, r.text
    return r.json()


def from_scan(a: dict, **changes) -> dict:
    body = {
        "full_name": a["name"],
        "father_name": "Satyanarayana",
        "dob": a["dob"],
        "gender": a["gender"],
        "address": a["address"],
        "district": a["district"],
        "state": a["state"],
        "pincode": a["pincode"],
        "qr_receipt": a["receipt"],
        "pan": "abcpk1234f",
        "sources": {"pan": "pan"},
        "consent": True,
    }
    return {**body, **changes}


def test_saves_everything_but_the_full_number(client, super_admin, db_session, signed_qr):
    admin = super_admin.login()
    a = scan(client, admin, signed_qr)
    r = client.post(RECORDS, headers=headers(admin), json=from_scan(a))
    assert r.status_code == 201, r.text
    saved = r.json()
    assert saved["aadhaar_check"] == "verified" and saved["aadhaar_last4"] == "1234"
    assert saved["field_sources"]["full_name"] == "aadhaar_qr" and saved["field_sources"]["pan"] == "pan"
    assert saved["field_sources"]["father_name"] == "aadhaar_qr"  # "S/O Satyanarayana" in the QR, shown as the name
    assert saved["pan"] == "ABCPK1234F" and saved["pan_masked"] == "ABCXXXXX4F"
    with db_session() as db:
        row = db.scalar(select(IdRecord))
        assert "ABCPK1234F" not in (row.pan_encrypted or "")  # encrypted at rest
        columns = {c.name for c in IdRecord.__table__.columns}
        assert not any("aadhaar_number" in c or c == "uid" for c in columns)
    listed = client.get(RECORDS, headers=headers(admin)).json()
    assert [x["full_name"] for x in listed] == ["Ravi Kumar Konda"] and "pan" not in listed[0]
    assert client.get(RECORDS, headers=headers(admin), params={"q": "1234"}).json()[0]["id"] == saved["id"]


def test_verified_cannot_be_claimed_without_the_servers_receipt(client, super_admin, signed_qr):
    admin = super_admin.login()
    a = scan(client, admin, signed_qr)
    # Edited after the scan: still saved, but marked as edited.
    r = client.post(RECORDS, headers=headers(admin), json=from_scan(a, full_name="Ravi K Konda"))
    assert r.json()["field_sources"]["full_name"] == "aadhaar_qr_edited"
    # No receipt: nothing is "verified".
    r = client.post(RECORDS, headers=headers(admin), json=from_scan(a, qr_receipt=None))
    assert r.json()["aadhaar_check"] is None and r.json()["field_sources"]["full_name"] == "typed"
    # A forged receipt is refused.
    forged = a["receipt"][:-4] + ("AAAA" if not a["receipt"].endswith("AAAA") else "BBBB")
    r = client.post(RECORDS, headers=headers(admin), json=from_scan(a, qr_receipt=forged))
    assert r.status_code == 422 and r.json()["error"]["code"] == "receipt_invalid"


def test_a_receipt_only_works_for_the_admin_who_scanned(client, super_admin, invite, signed_qr):
    admin = super_admin.login()
    other = invite(admin, "second@annadata.test", role="super_admin").login()
    a = scan(client, admin, signed_qr)
    r = client.post(RECORDS, headers=headers(other), json=from_scan(a))
    assert r.status_code == 422 and r.json()["error"]["code"] == "receipt_invalid"


@pytest.mark.parametrize("field", ["address", "notes", "full_name"])
def test_a_full_aadhaar_number_is_refused_anywhere(client, super_admin, field):
    admin = super_admin.login()
    body = {"full_name": "Ravi Kumar", "consent": True, field: f"Ravi {SPACED}"}
    r = client.post(RECORDS, headers=headers(admin), json=body)
    assert r.status_code == 422
    body[field] = f"Ravi {AADHAAR}"
    assert client.post(RECORDS, headers=headers(admin), json=body).status_code == 422


def test_consent_is_required(client, super_admin):
    admin = super_admin.login()
    assert client.post(RECORDS, headers=headers(admin), json={"full_name": "Ravi Kumar"}).status_code == 422
    r = client.post(RECORDS, headers=headers(admin), json={"full_name": "Ravi Kumar", "consent": False})
    assert r.status_code == 422


def test_only_the_photo_from_the_qr_can_be_saved(client, super_admin, signed_qr):
    admin = super_admin.login()
    a = scan(client, admin, signed_qr)
    other_png = "data:image/png;base64," + __import__("base64").b64encode(png()).decode()
    r = client.post(RECORDS, headers=headers(admin), json=from_scan(a, photo=other_png))
    assert r.status_code == 422 and r.json()["error"]["code"] == "bad_photo"
    r = client.post(
        RECORDS, headers=headers(admin), json={"full_name": "Ravi Kumar", "consent": True, "photo": other_png}
    )
    assert r.status_code == 422


def test_viewing_is_audited_and_deleting_erases(client, super_admin, invite, db_session, signed_qr):
    admin = super_admin.login()
    ops = invite(admin, "ops@annadata.test").login()
    saved = client.post(RECORDS, headers=headers(admin), json=from_scan(scan(client, admin, signed_qr))).json()
    assert client.get(RECORDS, headers=headers(ops)).status_code == 403
    assert client.get(f"{RECORDS}/{saved['id']}", headers=headers(admin)).json()["pan"] == "ABCPK1234F"
    assert len(audit(db_session, "erp.idrecord.view")) == 1
    assert client.delete(f"{RECORDS}/{saved['id']}", headers=headers(admin)).status_code == 204
    assert client.get(f"{RECORDS}/{saved['id']}", headers=headers(admin)).status_code == 404
    with db_session() as db:
        assert db.scalar(select(IdRecord)) is None
    [created] = audit(db_session, "erp.idrecord.create")
    assert created["aadhaar_last4"] == "1234" and "Ravi" not in str(created)


# --- Aadhaar scan (no QR): find the card, flatten it, read it with the layout model ----------------------------

GOOD = aadhaar_capture.Quality(brightness=150, sharpness=300, glare=0.0)


def card(*rows: tuple[str, float, float, float]) -> list[CardLine]:
    """Lines on the flattened card: (text, x0, x1, y) as 0–1 of the card."""
    return [CardLine(t, 0.97, x0, x1, y) for t, x0, x1, y in rows]


FRONT = card(
    ("भारत सरकार", 0.30, 0.55, 0.06), ("GOVERNMENT OF INDIA", 0.30, 0.70, 0.12),
    ("रवि कुमार कोंडा", 0.30, 0.55, 0.30), ("Ravi Kumar Konda", 0.30, 0.62, 0.37),
    ("Father : Satyanarayana Konda", 0.30, 0.75, 0.44), ("जन्म तिथि/DOB: 07/05/1987", 0.30, 0.70, 0.51),
    ("पुरुष/ MALE", 0.30, 0.48, 0.58), ("Aadhaar no. issued: 10/12/2014", 0.01, 0.04, 0.55),
    (SPACED, 0.32, 0.72, 0.80), ("VID : 9134 5678 9012 3456", 0.34, 0.70, 0.87),
    ("मेरा आधार, मेरी पहचान", 0.30, 0.70, 0.94),
)  # fmt: skip
BACK = card(
    ("भारतीय विशिष्ट पहचान प्राधिकरण", 0.25, 0.75, 0.05), ("Unique Identification Authority of India", 0.2, 0.8, 0.11),
    ("Address:", 0.05, 0.2, 0.22), ("S/O:", 0.05, 0.12, 0.28), ("KONDA RAMA RAO, 3-3-4, MARKET", 0.05, 0.5, 0.34),
    ("CENTER, GANDHI CHOWK, Khammam", 0.05, 0.5, 0.40), ("(Rural), PO: Gandhichowk, DIST:", 0.05, 0.5, 0.46),
    ("Khammam, Telangana - 507003", 0.05, 0.5, 0.52), (SPACED, 0.32, 0.72, 0.85),
    ("1947", 0.1, 0.18, 0.95), ("help@uidai.gov.in", 0.3, 0.55, 0.95), ("www.uidai.gov.in", 0.6, 0.85, 0.95),
)  # fmt: skip


def replaced(rows: list[CardLine], old: str, new: str) -> list[CardLine]:
    return [CardLine(ln.text.replace(old, new), ln.score, ln.x0, ln.x1, ln.y) for ln in rows]


def test_layout_model_reads_every_detail_of_the_front():
    f = read_front_card(FRONT)
    assert f.number.value == SPACED and f.number_valid
    assert f.name.value == "Ravi Kumar Konda"  # the English line above "Father", not the header or the Hindi line
    assert f.father_name.value == "Satyanarayana Konda"
    assert (f.dob.value, f.gender.value) == ("07-05-1987", "Male")  # not the issue date at the card's edge


def test_layout_model_on_an_older_card_without_a_father_line():
    older = [ln for ln in FRONT if not ln.text.startswith("Father")]
    f = read_front_card(older)
    assert f.name.value == "Ravi Kumar Konda" and f.father_name.value is None


def test_layout_model_reads_the_back():
    b = read_back_card(BACK)
    assert b.care_of.value == "KONDA RAMA RAO"
    assert b.address.value.startswith("3-3-4, MARKET CENTER") and b.pincode == "507003"
    assert (b.district, b.state) == ("Khammam", "Telangana") and b.warnings == []
    assert b.number.value == SPACED and b.number_valid


@pytest.mark.parametrize("relation", ["S/O:", "S/0:", "SIO:", "S /O", "5/O"])
def test_fathers_name_when_ocr_splits_or_misreads_s_o(relation):
    rows = [CardLine(relation if ln.text == "S/O:" else ln.text, ln.score, ln.x0, ln.x1, ln.y) for ln in BACK]
    assert read_back_card(rows).care_of.value == "KONDA RAMA RAO"


def test_two_readers_compared_field_by_field():
    same = read_front_card(FRONT)
    merged, how = aadhaar_layout.merge_front(same, read_front_card(FRONT))
    assert how["name"] == "both" and not merged.name.check and merged.number_valid
    merged, how = aadhaar_layout.merge_front(same, read_front_card(replaced(FRONT, "Ravi", "Ravl")))
    assert how["name"] == "differ" and merged.name.check and "differ" in merged.name.note
    bad_digit = SPACED[:-1] + str((int(SPACED[-1]) + 1) % 10)
    merged, how = aadhaar_layout.merge_front(read_front_card(replaced(FRONT, SPACED, bad_digit)), same)
    assert merged.number.value == SPACED and merged.number_valid  # the reading that passes the check digit wins


def card_photo(side: str = "front", angle: float = 8, bg=(40, 42, 46)) -> bytes:
    """A printed card lying at an angle on a dark table."""
    from PIL import Image, ImageDraw, ImageFont

    w, h = card_geometry.FLAT_WIDTH, card_geometry.FLAT_HEIGHT
    face = Image.new("RGB", (w, h), (250, 250, 246))
    d = ImageDraw.Draw(face)
    f, big = ImageFont.load_default(size=44), ImageFont.load_default(size=70)
    for ln in FRONT if side == "front" else BACK:
        text = "".join(ch for ch in ln.text if ch.isascii()).strip()  # the English part of bilingual lines
        if ln.x1 < 0.1:  # "Aadhaar no. issued: ..." runs sideways up the left edge of the card
            strip = Image.new("RGB", (int(0.45 * h), 40), (250, 250, 246))
            ImageDraw.Draw(strip).text((0, 4), text, font=ImageFont.load_default(size=26), fill=(25, 25, 30))
            face.paste(strip.rotate(90, expand=True), (int(0.01 * w), int(0.3 * h)))
        elif any(ch.isalnum() for ch in text):
            d.text((ln.x0 * w, ln.y * h - 22), text, font=big if text == SPACED else f, fill=(25, 25, 30))
    if side == "front":
        d.rectangle([0.04 * w, 0.25 * h, 0.24 * w, 0.68 * h], fill=(200, 205, 210))  # the photo
    photo = Image.new("RGB", (2400, 1800), bg)
    photo.paste(face.rotate(angle, expand=True, fillcolor=bg), (300, 250))
    out = io.BytesIO()
    photo.save(out, "JPEG", quality=92)
    return out.getvalue()


def test_finds_the_card_in_a_photo_and_flattens_it():
    from PIL import Image

    img = Image.open(io.BytesIO(card_photo())).convert("RGB")
    found = card_geometry.detect_corners(img)
    assert found.found
    (tlx, tly), (trx, _), (brx, _), (blx, bly) = found.points
    assert tlx < trx and tly < bly and brx > blx  # in order, around the card
    flat = card_geometry.flatten(img, found.points)
    assert flat.size == (card_geometry.FLAT_WIDTH, card_geometry.FLAT_HEIGHT)
    nothing = card_geometry.detect_corners(Image.new("RGB", (800, 600), (40, 42, 46)))
    assert not nothing.found and len(nothing.points) == 4


def flat_ocr(rows: list[CardLine]):
    """Stands in for the server's OCR: the card's lines, in pixels of the flattened card."""
    w, h = card_geometry.FLAT_WIDTH, card_geometry.FLAT_HEIGHT
    return lambda img: [OcrLine(ln.text, ln.score, ln.y * h, ln.x0 * w, ln.x1 * w) for ln in rows]


WHOLE = [(0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)]


def blank(size=(1600, 1009), colour=(250, 250, 246)):
    from PIL import Image

    return Image.new("RGB", size, colour)


def test_scan_side_passes_a_good_front_and_back():
    s = aadhaar_scan.scan_side("front", blank(), WHOLE, flat_ocr(FRONT))
    assert s.ok, s.problems
    assert s.number.value == SPACED and s.name.value == "Ravi Kumar Konda" and s.card_image.startswith("data:image/")
    s = aadhaar_scan.scan_side("back", blank(), WHOLE, flat_ocr(BACK))
    assert s.ok, s.problems
    assert s.pincode == "507003" and s.father_name.value == "KONDA RAMA RAO"


def test_scan_side_asks_for_a_retake_when_anything_is_unclear():
    without_gender = [ln for ln in FRONT if "MALE" not in ln.text]
    s = aadhaar_scan.scan_side("front", blank(), WHOLE, flat_ocr(without_gender))
    assert not s.ok and s.problems == ["Gender isn't readable."] and s.tips
    # Scan only: what was read is kept as read; nothing is verified (check digit, pincode vs state, same card).
    bad_digit = SPACED[:-1] + str((int(SPACED[-1]) + 1) % 10)
    s = aadhaar_scan.scan_side("front", blank(), WHOLE, flat_ocr(replaced(FRONT, SPACED, bad_digit)))
    assert s.ok and s.number.value == bad_digit
    s = aadhaar_scan.scan_side("back", blank(), WHOLE, flat_ocr(replaced(BACK, "507003", "607003")))
    assert s.ok and s.pincode == "607003"


PAN_CARD = card(
    ("आयकर विभाग INCOME TAX DEPARTMENT", 0.05, 0.6, 0.06), ("GOVT. OF INDIA", 0.65, 0.95, 0.06),
    ("Permanent Account Number Card", 0.2, 0.7, 0.2), ("ABCPK1234F", 0.3, 0.6, 0.27), ("Name", 0.05, 0.2, 0.4),
    ("RAVI KUMAR KONDA", 0.05, 0.5, 0.46), ("Date of Birth", 0.05, 0.3, 0.6), ("07/05/1987", 0.05, 0.3, 0.66),
)  # fmt: skip


def test_another_card_is_turned_away_with_nothing_read_from_it():
    for side in ("front", "back"):
        s = aadhaar_scan.scan_side(side, blank(), WHOLE, flat_ocr(PAN_CARD))
        assert not s.ok and s.not_aadhaar and s.looks_like == "PAN card"
        assert s.problems == ["This is a PAN card, not an Aadhaar card."]
        assert s.lines == [] and s.name is None and s.dob is None and s.number.value is None and s.last4 is None
    library = card(*[(t, 0.1, 0.8, 0.1 * i) for i, t in enumerate(["CITY LIBRARY", "MEMBER", "RAVI", "No 42", "2025"])])
    s = aadhaar_scan.scan_side("front", blank(), WHOLE, flat_ocr(library))
    assert s.not_aadhaar and s.looks_like is None and s.problems == ["This isn't an Aadhaar card."]
    # Too little text to judge: just unreadable, not the wrong card.
    s = aadhaar_scan.scan_side("front", blank(), WHOLE, flat_ocr(card(("RAVI", 0.3, 0.5, 0.4))))
    assert not s.not_aadhaar and not s.ok


def test_the_wrong_side_is_asked_for_again():
    s = aadhaar_scan.scan_side("front", blank(), WHOLE, flat_ocr(BACK))
    assert not s.ok and not s.not_aadhaar and s.problems[0].startswith("This is the back of the card")
    s = aadhaar_scan.scan_side("back", blank(), WHOLE, flat_ocr(FRONT))
    assert not s.ok and s.problems[0].startswith("This is the front of the card")


def test_phone_reading_is_moved_onto_the_card_and_compared():
    """ML Kit reads the whole photo on the phone; its lines are mapped onto the flattened card like the photo."""
    quad = [(0.1, 0.1), (0.9, 0.1), (0.9, 0.9), (0.1, 0.9)]
    # The phone read a half-size copy of the 2000 × 1500 photo: the server scales its coordinates up.
    phone = [
        aadhaar_scan.PhoneLine(
            ln.text, top=(0.1 + 0.8 * ln.y) * 750, left=(0.1 + 0.8 * ln.x0) * 1000, right=(0.1 + 0.8 * ln.x1) * 1000
        )
        for ln in FRONT
    ] + [aadhaar_scan.PhoneLine("SOMETHING ON THE TABLE", top=20, left=20, right=300)]
    s = aadhaar_scan.scan_side("front", blank((2000, 1500), (40, 42, 46)), quad, flat_ocr(FRONT), (phone, 1000, 750))
    assert s.ok, s.problems
    assert s.readers["number"] == "both" and s.readers["name"] == "both"
    assert "SOMETHING ON THE TABLE" not in s.lines


def test_tips_explain_the_photo():
    assert any("dark" in t for t in aadhaar_capture.tips(aadhaar_capture.Quality(40, 300, 0.0)))
    assert any("Glare" in t for t in aadhaar_capture.tips(aadhaar_capture.Quality(150, 300, 0.1)))


def test_corners_and_capture_api(client, super_admin, db_session):
    admin = super_admin.login()
    r = client.post(f"{URL}/aadhaar/corners", headers=headers(admin), files={"file": ("c.jpg", card_photo())})
    assert r.status_code == 200 and r.json()["found"] and len(r.json()["corners"]) == 4
    app.dependency_overrides[pan.get_ocr] = lambda: flat_ocr(FRONT)
    r = client.post(
        f"{URL}/aadhaar/capture",
        headers=headers(admin),
        files={"file": ("f.jpg", png((1600, 1009)))},
        data={"side": "front", "corners": json.dumps(WHOLE)},
    )
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["ok"] and body["number"]["value"] == SPACED and body["father_name"]["value"] == "Satyanarayana Konda"
    assert "qr" not in body  # the QR is not used at all
    r = client.post(
        f"{URL}/aadhaar/capture",
        headers=headers(admin),
        files={"file": ("f.jpg", png())},
        data={"side": "front", "corners": "[[0,0]]"},
    )
    assert r.status_code == 422 and r.json()["error"]["code"] == "bad_corners"
    entries = audit(db_session, "erp.idverify.aadhaar_capture")
    assert entries[0]["last4"] == SPACED[-4:] and "name" not in entries[0]


@pytest.mark.skipif(not os.environ.get("OCR_TESTS"), reason="runs the real OCR models; set OCR_TESTS=1")
@pytest.mark.parametrize("side", ["front", "back"])
def test_real_scan_of_a_card_lying_at_an_angle(client, super_admin, side):
    admin = super_admin.login()
    r = client.post(
        f"{URL}/aadhaar/capture",
        headers=headers(admin),
        files={"file": ("c.jpg", card_photo(side))},
        data={"side": side},
    )
    body = r.json()
    print("\n".join(body["lines"]))
    assert body["card_found"] and body["ok"], body["problems"]
    assert body["number"]["value"] == SPACED
    if side == "front":
        assert body["name"]["value"] == "Ravi Kumar Konda" and body["father_name"]["value"] == "Satyanarayana Konda"
        assert body["dob"]["value"] == "07-05-1987" and body["gender"]["value"] == "Male"
    else:
        assert body["pincode"] == "507003" and body["father_name"]["value"] == "KONDA RAMA RAO"


@pytest.mark.parametrize(
    ("printed", "gender"),
    [
        ("/ MAIE", "Male"),
        ("NALE", "Male"),
        ("MAL E", "Male"),
        ("/FEMAIE", "Female"),
        ("पुरुष", "Male"),
        ("महिला", "Female"),
    ],
)
def test_gender_misread_slightly_is_still_found(printed, gender):
    rows = [CardLine(printed if "MALE" in ln.text else ln.text, ln.score, ln.x0, ln.x1, ln.y) for ln in FRONT]
    f = read_front_card(rows)
    assert f.gender.value == gender
    assert f.gender.check == printed.isascii()  # a misread English word is flagged; the Hindi word is exact


def test_gender_words_elsewhere_on_the_card_are_not_taken():
    rows = [ln for ln in FRONT if "MALE" not in ln.text] + [CardLine("SALE", 0.9, 0.3, 0.5, 0.95)]
    assert read_front_card(rows).gender.value is None  # far below the date of birth: not the gender line


def tilted_card_photo():
    """A card with rounded corners, seen at an angle (perspective), on a patterned table. Returns (jpeg, true corners)."""
    import cv2
    import numpy as np
    from PIL import Image, ImageDraw

    w, h = card_geometry.FLAT_WIDTH, card_geometry.FLAT_HEIGHT
    face = Image.new("RGB", (w, h), (0, 0, 0))
    ImageDraw.Draw(face).rounded_rectangle([0, 0, w - 1, h - 1], radius=70, fill=(248, 248, 242))
    d = ImageDraw.Draw(face)
    for i in range(8):
        d.rectangle([300, 150 + i * 90, 1300, 180 + i * 90], fill=(40, 40, 50))  # lines of "text"
    rng = np.random.default_rng(7)
    table = (rng.integers(60, 110, (1800, 2400, 3))).astype(np.uint8)  # wood-ish noise
    table = cv2.GaussianBlur(table, (9, 9), 0)
    truth = np.array([(520, 330), (1930, 420), (1820, 1330), (380, 1180)], dtype=np.float32)
    m = cv2.getPerspectiveTransform(np.array([(0, 0), (w, 0), (w, h), (0, h)], dtype=np.float32), truth)
    warped = cv2.warpPerspective(np.asarray(face), m, (2400, 1800))
    mask = cv2.warpPerspective(np.full((h, w), 255, np.uint8), m, (2400, 1800)) > 0
    inside = warped.sum(axis=2) > 0  # outside the rounded corners stays table
    photo = np.where((mask & inside)[..., None], warped, table)
    out = io.BytesIO()
    Image.fromarray(photo).save(out, "JPEG", quality=90)
    return out.getvalue(), truth / np.array([2400, 1800], dtype=np.float32)


def test_corners_are_exact_on_a_tilted_card_with_rounded_corners():
    import numpy as np
    from PIL import Image

    data, truth = tilted_card_photo()
    found = card_geometry.detect_corners(Image.open(io.BytesIO(data)).convert("RGB"))
    assert found.found
    error = np.abs(np.array(found.points) - truth).max()
    assert error < 0.008, f"corner off by {error:.3%} of the photo"  # under 1% even with rounded corners
