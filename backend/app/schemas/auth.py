from typing import Literal

from pydantic import BaseModel, Field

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
    phone: PhoneNumber
    password: str = Field(min_length=1, max_length=128)


class PasswordRegister(BaseModel):
    phone: PhoneNumber
    password: str = Field(min_length=4, max_length=128)
    name: str | None = Field(default=None, max_length=120)
    preferred_language: Literal["en", "te"] = "te"


class AuthMethods(BaseModel):
    password: bool  # demo: phone + password
    otp: bool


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
