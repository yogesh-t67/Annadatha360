"""Encryption of personal data at rest, and the searchable fingerprint of the Aadhaar number.

- seal()/open_(): AES-256-GCM. Each value gets its own random nonce. The stored bytes are
  b"v1" + nonce (12 bytes) + ciphertext-with-tag, so a later key can be added as "v2" without re-encrypting.
- fingerprint(): HMAC-SHA256 of the 12 digits with a separate key. The same number always gives the same
  fingerprint, so it can be searched and repeats spotted; the number can't be worked back out of it.
"""

import base64
import hashlib
import hmac
import json
import os
from functools import lru_cache

from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from app.config import get_settings

VERSION = b"v1"
NONCE = 12


class KeyMissing(RuntimeError):
    pass


def _key(value: str, name: str) -> bytes:
    if not value:
        raise KeyMissing(f"{name} is not set")
    raw = base64.b64decode(value)
    if len(raw) != 32:
        raise KeyMissing(f"{name} must be 32 bytes, base64-encoded")
    return raw


@lru_cache
def _aead() -> AESGCM:
    return AESGCM(_key(get_settings().data_key, "DATA_KEY"))


@lru_cache
def _lookup_key() -> bytes:
    return _key(get_settings().lookup_key, "LOOKUP_KEY")


def check_keys() -> None:
    """Fails start-up early when a key is missing, instead of on the first save."""
    _aead()
    _lookup_key()


def seal(data: bytes) -> bytes:
    nonce = os.urandom(NONCE)
    return VERSION + nonce + _aead().encrypt(nonce, data, VERSION)


def open_(blob: bytes) -> bytes:
    if blob[:2] != VERSION:
        raise ValueError("unknown encryption version")
    return _aead().decrypt(blob[2 : 2 + NONCE], blob[2 + NONCE :], VERSION)


def seal_json(obj: dict) -> bytes:
    return seal(json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode())


def open_json(blob: bytes) -> dict:
    return json.loads(open_(blob))


def fingerprint(aadhaar_digits: str) -> str:
    return hmac.new(_lookup_key(), aadhaar_digits.encode(), hashlib.sha256).hexdigest()


def new_key() -> str:
    """For setup: python -c "from app.crypto import new_key; print(new_key())" """
    return base64.b64encode(os.urandom(32)).decode()
