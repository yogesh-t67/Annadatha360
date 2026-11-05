"""Checks a "Sign in with Google" ID token (free: Google's public keys, no API key, no per-login cost).

The browser gets the token from Google Identity Services and the ERP sends it here. We check Google's signature,
that it was issued for our client ID, and that Google has verified the email.
"""

from dataclasses import dataclass
from functools import lru_cache
from typing import Protocol

import jwt

from app.core.config import get_settings
from app.core.errors import AppError

GOOGLE_CERTS = "https://www.googleapis.com/oauth2/v3/certs"
ISSUERS = ("accounts.google.com", "https://accounts.google.com")


@dataclass(frozen=True)
class GoogleUser:
    sub: str  # Google's id for the person; never changes, unlike the email
    email: str
    name: str


class GoogleVerifier(Protocol):
    def verify(self, credential: str) -> GoogleUser: ...


class NotConfigured:
    def verify(self, credential: str) -> GoogleUser:
        raise AppError(404, "google_not_enabled", "Google sign-in isn't switched on here")


class GoogleIdTokens:
    def __init__(self, client_id: str):
        self.client_id = client_id
        self.keys = jwt.PyJWKClient(GOOGLE_CERTS, cache_keys=True, lifespan=6 * 60 * 60)

    def verify(self, credential: str) -> GoogleUser:
        try:
            key = self.keys.get_signing_key_from_jwt(credential)
            claims = jwt.decode(credential, key.key, algorithms=["RS256"], audience=self.client_id, issuer=ISSUERS)
        except jwt.PyJWKClientConnectionError:
            raise AppError(503, "google_unreachable", "Couldn't reach Google. Try again in a minute.") from None
        except jwt.PyJWTError:
            raise AppError(401, "google_invalid", "Google sign-in didn't work. Please try again.") from None
        if not claims.get("email_verified") or not claims.get("email"):
            raise AppError(401, "google_unverified", "Your Google account's email isn't verified")
        email = str(claims["email"]).strip().lower()
        return GoogleUser(sub=str(claims["sub"]), email=email, name=str(claims.get("name") or email.split("@")[0]))


@lru_cache
def get_google() -> GoogleVerifier:
    client_id = get_settings().google_client_id
    return GoogleIdTokens(client_id) if client_id else NotConfigured()
