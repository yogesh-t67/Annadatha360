"""Test data in one command: approved vendors with products, a second admin, and a farmer, ready to try ads.

    python -m app.jobs.seed_test_data            # vendors, products, admins, farmer
    python -m app.jobs.seed_test_data --with-ad  # also one ad made by the Admin, waiting for approval

Everything is made-up (example.com style addresses, fake GSTIN/PAN/bank numbers, drawn product pictures) and goes
through the same API steps a person would take (sign-up, application, approval, listings), so the data is exactly
what the ERP itself would produce. No email or SMS is sent and the IFSC/pincode lookups are not called.
Safe to run again: accounts that already exist are reused and nothing is created twice.
Refuses to run when APP_ENV=production.
"""

import argparse
import random
import struct
import sys
import zlib
from datetime import date, timedelta
from pathlib import Path

import pyotp
from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.db.session import SessionLocal
from app.jobs.create_erp_admin import create as create_super_admin
from app.main import app
from app.modules.catalog.rules import COMPLIANCE_CATEGORIES
from app.modules.vendors import rules
from app.modules.vendors.verification import IfscInfo, PincodeInfo, get_lookups
from app.services.captcha import get_captcha
from app.services.email import get_email_sender

API = "/api/v1/erp"
FARMER_API = "/api/v1"

SUPER_ADMIN = ("admin@annadata.test", "Test Super Admin", "Farm@1234")
ADS_ADMIN = ("ads@annadata.test", "Test Admin", "Team@1234")  # an Admin (day-to-day work)
VENDOR_PASSWORD = "Shop@1234"
FARMER = ("9876509999", "kisan123", "Test Farmer")

NEXT_YEAR = (date.today() + timedelta(days=365)).isoformat()
PDF = b"%PDF-1.7\n%%EOF\n"  # stands in for every KYC document


def gstin(state_code: str, pan: str) -> str:
    body = f"{state_code}{pan}1Z"
    return body + rules.gstin_checksum(body)


SEED_IMAGES = Path(__file__).parent / "seed_images"


def photo(item: dict) -> bytes:
    """The product's studio picture (design/agrimart/products.mjs); a plain coloured one if it is missing."""
    image = SEED_IMAGES / f"{item.get('_image', '')}.png"
    return image.read_bytes() if item.get("_image") and image.is_file() else png(item["_colour"])


def png(rgb: tuple[int, int, int], w: int = 480, h: int = 360) -> bytes:
    """A plain picture with a lighter band, so each product has its own colour in the app (no image library)."""
    light = tuple(min(255, c + 60) for c in rgb)
    rows = b"".join(b"\x00" + bytes((light if h // 3 < y < h // 2 else rgb) * w) for y in range(h))

    def chunk(kind: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)

    header = struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) + chunk(b"IDAT", zlib.compress(rows, 9)) + chunk(b"IEND", b"")


def variant(label, mrp, price, stock, unit="pack"):
    return {"label": label, "unit": unit, "mrp_paise": mrp * 100, "price_paise": price * 100, "stock_qty": stock}


VENDORS = [
    {
        "email": "vendor@annadata.test",
        "full_name": "Ramesh Naidu",
        "phone": "9876501234",
        "trade_name": "Sri Lakshmi Seeds & Fertilisers",
        "legal_name": "Sri Lakshmi Agro Traders Pvt Ltd",
        "pan": "AAACS1234F",
        "district": "ap-guntur",
        "pincode": "522001",
        "areas": ["ap-guntur", "ap-krishna", "ap-palnadu"],
        "capabilities": ["seeds", "fertilizers"],
        "listings": [
            {
                "category": "seeds",
                "name": {"en": "BPT 5204 Paddy Seed", "te": "బీపీటీ 5204 వరి విత్తనం"},
                "brand": "Sri Lakshmi",
                "attributes": {"variety": "BPT 5204 (Samba Mahsuri)", "crop": "Paddy", "germination_percent": "85"},
                "crop_codes": ["paddy"],
                "variants": [variant("10 kg bag", 1200, 990, 40), variant("25 kg bag", 2800, 2400, 15)],
                "_colour": (46, 125, 50),
                "_image": "paddy-seed",
            },
            {
                "category": "seeds",
                "name": {"en": "Bt Cotton Hybrid Seed", "te": "బీటీ పత్తి హైబ్రిడ్ విత్తనం"},
                "brand": "Sri Lakshmi",
                "attributes": {"variety": "RCH 659 BG II", "crop": "Cotton"},
                "crop_codes": ["cotton"],
                "variants": [variant("450 g packet", 864, 820, 120)],
                "_colour": (230, 230, 220),
                "_image": "cotton-seed",
            },
            {
                "category": "fertilizers",
                "name": {"en": "DAP Fertiliser 18:46:0", "te": "డీఏపీ ఎరువు 18:46:0"},
                "brand": "Coromandel",
                "attributes": {"grade": "18:46:0", "fertilizer_type": "complex"},
                "variants": [variant("50 kg bag", 1350, 1350, 200)],
                "_colour": (93, 64, 55),
                "_image": "dap-fertilizer",
            },
            {
                "category": "fertilizers",
                "name": {"en": "Neem Coated Urea", "te": "వేప పూత యూరియా"},
                "brand": "IFFCO",
                "attributes": {"grade": "46% N", "fertilizer_type": "straight"},
                "variants": [variant("45 kg bag", 267, 266, 300)],
                "_colour": (240, 240, 245),
                "_image": "urea",
            },
        ],
    },
    {
        "email": "drone@annadata.test",
        "full_name": "Sravani Reddy",
        "phone": "9876502345",
        "trade_name": "Kisan Drone Services",
        "legal_name": "Kisan Drone Services LLP",
        "pan": "AAFFK2345G",
        "district": "ap-krishna",
        "pincode": "521001",
        "areas": ["ap-krishna", "ap-guntur"],
        "capabilities": ["drone_spraying"],
        "listings": [
            {
                "category": "drone_spraying",
                "item_type": "drone_spraying",
                "name": {"en": "Drone spraying for paddy and cotton", "te": "వరి, పత్తికి డ్రోన్ పిచికారీ"},
                "variants": [{"label": "Per acre", "unit": "acre", "price_paise": 50000, "daily_capacity": 30}],
                "_colour": (21, 101, 192),
                "_image": "drone-spraying",
            },
        ],
    },
    {
        "email": "tools@annadata.test",
        "full_name": "Venkatesh Goud",
        "phone": "9876503456",
        "trade_name": "Raithu Tools & Irrigation",
        "legal_name": "Raithu Tools and Irrigation",
        "pan": "AAAPR3456H",
        "district": "ap-guntur",
        "pincode": "522002",
        "areas": ["ap-guntur", "ap-palnadu", "ap-bapatla"],
        "capabilities": ["tools", "irrigation"],
        "listings": [
            {
                "category": "tools",
                "name": {"en": "16 L Battery Sprayer", "te": "16 లీటర్ల బ్యాటరీ స్ప్రేయర్"},
                "brand": "Neptune",
                "variants": [variant("1 sprayer", 3499, 2899, 25)],
                "_colour": (239, 108, 0),
                "_image": "battery-sprayer",
            },
            {
                "category": "irrigation",
                "name": {"en": "Drip Irrigation Kit (1 acre)", "te": "డ్రిప్ ఇరిగేషన్ కిట్ (1 ఎకరం)"},
                "brand": "Jain",
                "variants": [variant("1 acre kit", 32000, 28500, 8)],
                "_colour": (0, 131, 143),
                "_image": "drip-pipe",
            },
        ],
    },
]


# ---------- Offline stand-ins (no email, no robot check, no IFSC/pincode calls) ----------


class Outbox:
    def __init__(self):
        self.sent: list[tuple[str, str, str]] = []

    def send(self, to: str, subject: str, body: str) -> None:
        self.sent.append((to, subject, body))

    def token_for(self, to: str) -> str | None:
        for t, _, body in reversed(self.sent):
            if t == to and "token=" in body:
                return body.split("token=", 1)[1].split()[0]
        return None


class NoCaptcha:
    def verify(self, token, ip) -> None:
        return None


class OfflineLookups:
    def ifsc(self, code):
        return IfscInfo(bank="State Bank of India", branch="Guntur Main")

    def pincode(self, code):
        district = {"521": "Krishna"}.get(code[:3], "Guntur")
        return PincodeInfo(state="AP", state_name="Andhra Pradesh", districts=(district,))


# ---------- Steps ----------


class Seeder:
    def __init__(self, client: TestClient, outbox: Outbox):
        self.c, self.outbox = client, outbox
        self.notes: list[str] = []
        self.totp: dict[str, str] = {}

    def call(self, method, path, session=None, ok=(200, 201, 204), **kw):
        headers = kw.pop("headers", {})
        if session:
            headers["Authorization"] = f"Bearer {session['access_token']}"
        res = self.c.request(method, path, headers=headers, **kw)
        if res.status_code not in ok:
            raise RuntimeError(f"{method} {path} -> {res.status_code}: {res.text[:300]}")
        return res.json() if res.content else None

    def login(self, email: str, password: str) -> dict | None:
        res = self.c.post(f"{API}/auth/login", json={"email": email, "password": password})
        if res.status_code == 429:
            raise SystemExit("The ERP's login limit was reached (too many logins in 15 minutes). Wait and run again.")
        if res.status_code != 200:
            return None
        out = res.json()
        if out["stage"] == "done":
            return out["session"]
        token = out["mfa_token"]
        if out["stage"] == "mfa_setup":  # ERP_MFA_REQUIRED=true: set up the authenticator now and print the key
            secret = self.call("POST", f"{API}/auth/mfa/setup", json={"mfa_token": token})["secret"]
            self.totp[email] = secret
            return self.call(
                "POST", f"{API}/auth/mfa/activate", json={"mfa_token": token, "code": pyotp.TOTP(secret).now()}
            )
        if email in self.totp:
            code = pyotp.TOTP(self.totp[email]).now()
            return self.call("POST", f"{API}/auth/mfa/verify", json={"mfa_token": token, "code": code})
        self.notes.append(f"{email}: has an authenticator app already; skipped (log in to it yourself)")
        return None

    def accept_invite(self, email: str, password: str) -> None:
        token = self.outbox.token_for(email)
        if token:
            self.call("POST", f"{API}/auth/invite/accept", json={"token": token, "password": password})

    # Admins

    def super_admin(self) -> dict:
        email, name, password = SUPER_ADMIN
        session = self.login(email, password)
        if session:
            return session
        with SessionLocal() as db:
            try:
                link = create_super_admin(db, email, name)
            except ValueError:
                raise SystemExit(
                    f"{email} exists with another password. Log in as it, or use another database."
                ) from None
        token = link.split("token=", 1)[1]
        self.call("POST", f"{API}/auth/invite/accept", json={"token": token, "password": password})
        session = self.login(email, password)
        if not session:
            raise SystemExit(f"Could not log in as {email}")
        return session

    def ads_admin(self, admin: dict) -> dict | None:
        email, name, password = ADS_ADMIN
        session = self.login(email, password)
        if session:
            return session
        res = self.c.post(
            f"{API}/users",
            headers={"Authorization": f"Bearer {admin['access_token']}"},
            json={"email": email, "full_name": name, "role": "admin"},
        )
        if res.status_code not in (200, 201):
            self.notes.append(f"{email}: not created ({res.status_code}: {res.text[:120]})")
            return None
        self.accept_invite(email, password)
        return self.login(email, password)

    # Vendors

    def vendor(self, spec: dict, admin: dict) -> dict | None:
        email = spec["email"]
        session = self.login(email, VENDOR_PASSWORD)
        if session is None:
            body = {
                "email": email,
                "full_name": spec["full_name"],
                "phone": spec["phone"],
                "kind": "business",
                "trade_name": spec["trade_name"],
                "captcha_token": "",
                "password": VENDOR_PASSWORD,
            }
            res = self.c.post(f"{API}/vendors/register", json=body)
            if res.status_code == 202:  # the email already has an account with a different password
                self.notes.append(f"{email}: exists with another password; skipped")
                return None
            if res.status_code != 201:
                raise RuntimeError(f"sign-up {email} -> {res.status_code}: {res.text[:200]}")
            out = res.json()
            session = out.get("session") or self.login(email, VENDOR_PASSWORD)
            if out.get("stage") == "verify_email" or session is None:
                self.accept_invite(email, VENDOR_PASSWORD)
                session = self.login(email, VENDOR_PASSWORD)
            if session is None:
                raise RuntimeError(f"could not log in as {email} after sign-up")

        vendor = self.call("GET", f"{API}/vendor", session)
        if vendor["status"] in ("draft", "changes_requested") and vendor.get("editable", True):
            self.verify_email(email, session)
            self.application(spec, session)
            vendor = self.call("POST", f"{API}/vendor/submit", session)
        if vendor["status"] != "approved":
            self.call(
                "POST",
                f"{API}/admin/vendors/{vendor['id']}/approve",
                admin,
                json={"gstin_checked": True, "documents_checked": True},
            )
            session = self.login(email, VENDOR_PASSWORD)  # fresh permissions after approval
        self.listings(spec, session)
        return self.call("GET", f"{API}/vendor", session) | {"_session": session, "_email": email}

    def verify_email(self, email: str, session: dict) -> None:
        """Submitting needs a verified email: ask for the link (it lands in the outbox) and open it."""
        res = self.c.post(
            f"{API}/auth/verify-email/resend", headers={"Authorization": f"Bearer {session['access_token']}"}
        )
        if res.status_code == 409:  # already verified
            return
        token = self.outbox.token_for(email)
        if token:
            self.call("POST", f"{API}/auth/verify-email", json={"token": token})

    def upload(self, session, kind: str) -> str:
        files = {"file": (f"{kind}.pdf", PDF, "application/pdf")}
        return self.call("POST", f"{API}/documents", session, data={"kind": kind}, files=files)["id"]

    def application(self, spec: dict, s: dict) -> None:
        state = rules.DISTRICT_CODES[spec["district"]][1] if spec["district"] in rules.DISTRICT_CODES else "AP"
        self.call(
            "PUT",
            f"{API}/vendor/profile",
            s,
            json={
                "kind": "business",
                "trade_name": spec["trade_name"],
                "legal_name": spec["legal_name"],
                "business_type": "private_limited",
                "gstin": gstin("36" if state == "TG" else "37", spec["pan"]),
                "pan": spec["pan"],
                "address_line": "12-3, Main Road (test address)",
                "district_code": spec["district"],
                "pincode": spec["pincode"],
                "contact_phone": spec["phone"],
                "gst_certificate_document_id": self.upload(s, "gst_certificate"),
                "pan_card_document_id": self.upload(s, "pan_card"),
            },
        )
        self.call("PUT", f"{API}/vendor/capabilities", s, json={"codes": spec["capabilities"]})
        self.call("PUT", f"{API}/vendor/service-areas", s, json={"district_codes": spec["areas"]})
        self.call(
            "PUT",
            f"{API}/vendor/bank-account",
            s,
            json={
                "holder_name": spec["legal_name"],
                "ifsc": "SBIN0001234",
                "account_number": "1234567890" + spec["phone"][-2:],
                "cheque_document_id": self.upload(s, "cancelled_cheque"),
            },
        )
        have = {lic["licence_type"] for lic in self.call("GET", f"{API}/vendor", s).get("licences", [])}
        for code in spec["capabilities"]:
            for licence in rules.CAPABILITIES[code].licences:
                if licence in have:
                    continue
                body = {
                    "licence_type": licence,
                    "number": f"TEST-{licence[:4].upper()}-001",
                    "valid_until": NEXT_YEAR,
                    "document_id": self.upload(s, licence),
                }
                self.call("POST", f"{API}/vendor/licences", s, json=body)
                have.add(licence)

    def listings(self, spec: dict, s: dict) -> None:
        mine = {x["name"]["en"] for x in self.call("GET", f"{API}/catalog/listings", s)}
        for item in spec["listings"]:
            if item["name"]["en"] in mine:
                continue
            body = {k: v for k, v in item.items() if not k.startswith("_")}
            if "brand" in body:  # products need a label photo (services don't)
                label = {"file": ("label.png", photo(item), "image/png")}
                body["label_image_key"] = self.call("POST", f"{API}/catalog/label-image", s, files=label)["key"]
            if body["category"] in COMPLIANCE_CATEGORIES:  # seeds, fertilisers, pesticides
                body["product_licence_number"] = f"TEST-LIC-{abs(hash(item['name']['en'])) % 1000:03d}"
                body["marketing_approval_document_id"] = self.upload(s, "marketing_approval")
                body["quality_report_document_id"] = self.upload(s, "quality_report")
            listing = self.call("POST", f"{API}/catalog/listings", s, json=body)
            files = {"file": ("photo.png", photo(item), "image/png")}
            self.call("POST", f"{API}/catalog/listings/{listing['id']}/images", s, files=files)

    # Farmer

    def farmer(self) -> str:
        phone, password, name = FARMER
        if not get_settings().demo_password_login:
            return "skipped (DEMO_PASSWORD_LOGIN is off: log in to the app with an SMS code instead)"
        res = self.c.post(
            f"{FARMER_API}/auth/password/register",
            json={"phone": phone, "password": password, "name": name, "preferred_language": "te"},
        )
        if res.status_code == 409:
            res = self.c.post(f"{FARMER_API}/auth/password/login", json={"phone": phone, "password": password})
        if res.status_code not in (200, 201):
            return f"skipped ({res.status_code}: {res.text[:100]})"
        token = res.json()["access_token"]
        self.c.patch(
            f"{FARMER_API}/farmers/me",
            headers={"Authorization": f"Bearer {token}"},
            json={"location": {"state": "AP", "district": "Guntur"}, "primary_crop_code": "paddy"},
        )
        return f"phone {phone} / {password} (Guntur, paddy)"

    # Optional ad

    def ad(self, ads: dict, vendor: dict) -> str:
        session = vendor["_session"]
        listing = self.call("GET", f"{API}/catalog/listings", session)[0]
        existing = self.call("GET", f"{API}/admin/promotions", ads)
        if any(p.get("listing_id") == listing["id"] for p in existing):
            return "already there"
        self.call(
            "POST",
            f"{API}/admin/promotions",
            ads,
            json={
                "vendor_id": vendor["id"],
                "listing_id": listing["id"],
                "variant_id": listing["variants"][0]["id"],
                "tag": "offer",
                "offer_price_paise": listing["variants"][0]["price_paise"] - 5000,
                "headline": "Kharif special",
                "placement": "both",
                "plan": "weekly",
                "quantity": 1,
                "district_codes": ["ap-guntur"],
            },
        )
        return f"'{listing['name']['en']}' in Guntur, waiting for approval (Admins and the Super Admin can approve it)"


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--with-ad", action="store_true", help="also make one ad waiting for approval")
    args = parser.parse_args()

    settings = get_settings()
    if settings.is_production:
        print("Refusing: APP_ENV=production. Test data is only for local and test servers.")
        return 2

    outbox = Outbox()
    app.dependency_overrides[get_email_sender] = lambda: outbox
    app.dependency_overrides[get_captcha] = lambda: NoCaptcha()
    app.dependency_overrides[get_lookups] = lambda: OfflineLookups()
    try:
        # A private address of its own for each run, so the ERP's per-address login limit isn't used up by re-runs.
        address = f"10.{random.randint(0, 255)}.{random.randint(0, 255)}.{random.randint(1, 254)}"
        with TestClient(app, base_url="http://seed.local", client=(address, 50000)) as client:
            seed = Seeder(client, outbox)
            admin = seed.super_admin()
            ads = seed.ads_admin(admin)
            vendors = [v for v in (seed.vendor(spec, admin) for spec in VENDORS) if v]
            farmer = seed.farmer()
            ad = seed.ad(ads, vendors[0]) if args.with_ad and ads and vendors else None
    finally:
        app.dependency_overrides.clear()

    print("\nTest data ready (all made-up):\n")
    print(f"  Super Admin   {SUPER_ADMIN[0]:28} {SUPER_ADMIN[2]}")
    print(f"  Admin         {ADS_ADMIN[0]:28} {ADS_ADMIN[2]}  (day-to-day work: vendors, products, ads, farmers)")
    for v in vendors:
        print(f"  Vendor        {v['_email']:28} {VENDOR_PASSWORD}  {v['trade_name']} ({v['status']})")
    print(f"  Farmer app    {farmer}")
    if ad:
        print(f"\n  Ad: {ad}")
    for email, secret in seed.totp.items():
        print(f"\n  {email}: authenticator key {secret} (add it to an authenticator app to log in)")
    for note in seed.notes:
        print(f"  Note: {note}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
