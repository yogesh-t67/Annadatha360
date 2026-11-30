"""DEVELOPMENT ONLY (DEV_SHOW_PASSWORDS): a readable copy of passwords for the Super Admin.

Passwords themselves are stored one-way (argon2) and can never be read back. While DEV_SHOW_PASSWORDS is on, each
password set is also kept encrypted (the field encryption key) so the Super Admin can look it up; every look is in
the audit log. With the setting off nothing is kept, a password set then clears any old copy, and nothing can be
read. Production refuses to start with it on.
"""

from app.core.config import get_settings
from app.core.crypto import decrypt, encrypt


def remember(account, password: str) -> None:
    """Call wherever a password is set (ERP account or farmer)."""
    account.password_view_enc = encrypt(password) if get_settings().dev_show_passwords else None


def reveal(account) -> str | None:
    """The password, or None: the setting is off, or it was set before the setting was on."""
    if not get_settings().dev_show_passwords or not account.password_view_enc:
        return None
    try:
        return decrypt(account.password_view_enc)
    except Exception:  # a key change makes old copies unreadable
        return None
