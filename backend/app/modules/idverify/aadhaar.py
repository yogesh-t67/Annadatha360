"""Reads the QR code on an Aadhaar card / e-Aadhaar and checks UIDAI's digital signature on it.

No AI and no internet: the QR itself carries the holder's details, signed by UIDAI. We check that signature
against UIDAI's published offline-verification certificates (kept in uidai_certs/, downloaded from
https://uidai.gov.in/en/data-and-download). Format: UIDAI "Secure QR Code Specification" (March 2019).

Nothing here keeps the full Aadhaar number: the Secure QR only carries its last 4 digits, and the full number in
old (unsigned XML) QRs is masked as soon as it is read.
"""

import base64
import io
import re
import zlib
from dataclasses import dataclass, field
from datetime import datetime
from functools import cache
from pathlib import Path
from xml.etree import ElementTree

from cryptography import x509
from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import padding, rsa

from app.core.errors import AppError

CERT_DIR = Path(__file__).parent / "uidai_certs"
SIGNATURE_BYTES = 256
HASH_BYTES = 32
MAX_QR_DIGITS = 12_000  # a real Secure QR is ~2,500–3,500 digits
MAX_DECOMPRESSED = 64 * 1024

# Text fields in the order they appear. Newer cards start with a version ("V2", "V3", …) and add one more field.
FIELDS = [
    "email_mobile_indicator",
    "reference_id",
    "name",
    "dob",
    "gender",
    "care_of",
    "district",
    "landmark",
    "house",
    "location",
    "pincode",
    "post_office",
    "state",
    "street",
    "sub_district",
    "vtc",
]
GENDERS = {"M": "Male", "F": "Female", "T": "Transgender"}


@dataclass(frozen=True)
class UidaiKey:
    label: str  # e.g. "UIDAI offline key, valid 2026-02-03 to 2029-02-03"
    key: rsa.RSAPublicKey


@dataclass
class AadhaarDetails:
    format: str  # "secure_qr" | "old_xml"
    signature: str  # "verified" | "not_verified" | "unsigned"
    signed_by: str | None
    name: str
    dob: str | None
    gender: str | None
    care_of: str | None
    address: str | None
    district: str | None
    state: str | None
    pincode: str | None
    last4: str | None
    generated_at: datetime | None  # when UIDAI generated this QR (Secure QR only)
    photo_png: bytes | None = field(default=None, repr=False)

    @property
    def masked_number(self) -> str | None:
        return f"XXXX XXXX {self.last4}" if self.last4 else None

    @property
    def photo_data_url(self) -> str | None:
        if not self.photo_png:
            return None
        return "data:image/png;base64," + base64.b64encode(self.photo_png).decode()


@cache
def uidai_keys() -> tuple[UidaiKey, ...]:
    keys = []
    for path in sorted(CERT_DIR.glob("*.cer")):
        blob = path.read_bytes()
        cert = x509.load_pem_x509_certificate(blob) if b"BEGIN" in blob else x509.load_der_x509_certificate(blob)
        label = f"UIDAI offline key, valid {cert.not_valid_before_utc:%Y-%m-%d} to {cert.not_valid_after_utc:%Y-%m-%d}"
        keys.append(UidaiKey(label, cert.public_key()))
    # Newest first: real cards printed now are most likely signed with the current key.
    return tuple(sorted(keys, key=lambda k: k.label[-10:], reverse=True))


def read_qr_text(text: str, keys: tuple[UidaiKey, ...] | None = None) -> AadhaarDetails:
    text = text.strip()
    if text.startswith("<"):
        return _old_xml(text)
    if not text.isdigit():
        raise AppError(422, "not_aadhaar_qr", "This QR code is not an Aadhaar QR code.")
    if len(text) > MAX_QR_DIGITS:
        raise AppError(422, "not_aadhaar_qr", "This QR code is too large to be an Aadhaar QR code.")
    return _secure_qr(text, uidai_keys() if keys is None else keys)


def _decompress(raw: bytes) -> bytes:
    # Bounded, so a crafted QR can't expand into gigabytes.
    d = zlib.decompressobj(16 + zlib.MAX_WBITS)
    out = d.decompress(raw, MAX_DECOMPRESSED)
    if d.unconsumed_tail:
        raise ValueError("too large")
    return out


def _secure_qr(digits: str, keys: tuple[UidaiKey, ...]) -> AadhaarDetails:
    number = int(digits)
    raw = number.to_bytes((number.bit_length() + 7) // 8, "big")
    try:
        data = _decompress(raw)
    except (zlib.error, ValueError):
        raise AppError(422, "not_aadhaar_qr", "This QR code is not an Aadhaar QR code.") from None
    if len(data) <= SIGNATURE_BYTES:
        raise AppError(422, "not_aadhaar_qr", "This QR code is not an Aadhaar QR code.")

    versioned = data[:1] == b"V"
    names = ["version", *FIELDS, "mobile_last4"] if versioned else FIELDS
    # The photo after the text can contain byte 255 too, so split only as many times as there are text fields.
    parts = data.split(b"\xff", len(names))
    if len(parts) <= len(names):
        raise AppError(422, "not_aadhaar_qr", "This Aadhaar QR code could not be read completely.")
    values = {n: p.decode("iso-8859-1").strip() for n, p in zip(names, parts, strict=False)}
    tail = parts[len(names)]

    signed, sig = data[:-SIGNATURE_BYTES], data[-SIGNATURE_BYTES:]
    signed_by = _verify(signed, sig, keys)

    # The photo runs up to the e-mail/mobile hashes (old format only), which sit just before the signature.
    hashes_len = 0
    if not versioned:
        hashes_len = {"0": 0, "1": 1, "2": 1, "3": 2}.get(values["email_mobile_indicator"], 0) * HASH_BYTES
    photo = tail[: len(tail) - SIGNATURE_BYTES - hashes_len] if len(tail) > SIGNATURE_BYTES + hashes_len else b""

    ref = values["reference_id"]
    last4 = ref[:4] if re.fullmatch(r"\d{4}", ref[:4]) else None
    try:
        generated_at = datetime.strptime(ref[4:18], "%d%m%Y%H%M%S")
    except ValueError:
        generated_at = None

    return AadhaarDetails(
        format="secure_qr",
        signature="verified" if signed_by else "not_verified",
        signed_by=signed_by,
        name=values["name"],
        dob=values["dob"] or None,
        gender=GENDERS.get(values["gender"], values["gender"] or None),
        care_of=values["care_of"] or None,
        address=_join(values, "house", "street", "landmark", "location", "vtc", "post_office", "sub_district"),
        district=values["district"] or None,
        state=values["state"] or None,
        pincode=values["pincode"] or None,
        last4=last4,
        generated_at=generated_at,
        photo_png=_to_png(photo),
    )


def _verify(signed: bytes, sig: bytes, keys: tuple[UidaiKey, ...]) -> str | None:
    for k in keys:
        try:
            k.key.verify(sig, signed, padding.PKCS1v15(), hashes.SHA256())
            return k.label
        except InvalidSignature:
            continue
    return None


def _to_png(jp2: bytes) -> bytes | None:
    if not jp2:
        return None
    try:
        from PIL import Image

        with Image.open(io.BytesIO(jp2)) as img:
            out = io.BytesIO()
            img.convert("RGB").save(out, "PNG")
            return out.getvalue()
    except Exception:  # an unreadable photo shouldn't stop the rest of the card being shown
        return None


def _join(values: dict, *keys: str) -> str | None:
    parts = []
    for k in keys:
        v = values.get(k, "").strip()
        if v and v not in parts:
            parts.append(v)
    return ", ".join(parts) or None


def _old_xml(text: str) -> AadhaarDetails:
    """Cards printed before 2019 carry plain, unsigned XML — anyone can make one, so it is never "verified"."""
    if "<!DOCTYPE" in text or "<!ENTITY" in text or len(text) > 4000:
        raise AppError(422, "not_aadhaar_qr", "This QR code is not an Aadhaar QR code.")
    try:
        root = ElementTree.fromstring(text)
    except ElementTree.ParseError:
        raise AppError(422, "not_aadhaar_qr", "This QR code is not an Aadhaar QR code.") from None
    if root.tag != "PrintLetterBarcodeData":
        raise AppError(422, "not_aadhaar_qr", "This QR code is not an Aadhaar QR code.")
    a = {k: v.strip() for k, v in root.attrib.items()}
    uid = re.sub(r"\D", "", a.get("uid", ""))
    dob = a.get("dob") or a.get("yob")  # some cards only have the year of birth
    if dob and re.fullmatch(r"\d{4}-\d{2}-\d{2}", dob):
        dob = f"{dob[8:10]}-{dob[5:7]}-{dob[0:4]}"
    return AadhaarDetails(
        format="old_xml",
        signature="unsigned",
        signed_by=None,
        name=a.get("name", ""),
        dob=dob.replace("/", "-") if dob else None,
        gender=GENDERS.get(a.get("gender", ""), a.get("gender") or None),
        care_of=a.get("co") or None,
        address=_join(a, "house", "street", "lm", "loc", "vtc", "po", "subdist"),
        district=a.get("dist") or None,
        state=a.get("state") or None,
        pincode=a.get("pc") or None,
        last4=uid[-4:] if len(uid) == 12 else None,
        generated_at=None,
    )
