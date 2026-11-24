from typing import Literal

from pydantic import BaseModel, Field, model_validator

from app.schemas.common import PhoneNumber
from app.schemas.farmer import FarmerOut


class OtpRequest(BaseModel):
    phone: PhoneNumber


class OtpRequestOut(BaseModel):
    phone: str
    expires_in: int
    resend_after: int


class OtpVerify(BaseModel):
    phone: PhoneNumber
    code: str = Field(pattern=r"^\d{6}$")


class PasswordLogin(BaseModel):
    """`login`: a name (accounts made with name + password) or a mobile number. Older apps send `phone`."""

    phone: PhoneNumber | None = None
    login: str | None = Field(default=None, min_length=1, max_length=120)
    password: str = Field(min_length=1, max_length=128)

    @model_validator(mode="after")
    def _one_of(self):
        if not self.phone and not (self.login or "").strip():
            raise ValueError("Give a name or a mobile number")
        return self


class PasswordRegister(BaseModel):
    """With `phone`: a phone account. Without: a name account (testing) - `name` is required and is the login."""

    phone: PhoneNumber | None = None
    password: str = Field(min_length=4, max_length=128)
    name: str | None = Field(default=None, max_length=60)
    preferred_language: Literal["en", "te"] = "te"

    @model_validator(mode="after")
    def _name_without_phone(self):
        if not self.phone and not (self.name or "").strip():
            raise ValueError("Give your name")
        return self


class AuthMethods(BaseModel):
    password: bool  # demo: phone + password
    otp: bool
    name: bool = False  # demo: register and log in with a name + password, no phone number


class GuestLoginIn(BaseModel):
    language: Literal["en", "te"] = "te"


class TokenPair(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    expires_in: int


class LoginOut(TokenPair):
    is_new_user: bool
    farmer: FarmerOut


class RefreshIn(BaseModel):
    refresh_token: str
