from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator

from app.schemas.farmer import CropRef
from app.schemas.field import GrowthStage

Kind = Literal["news", "story"]


class Text(BaseModel):
    """English, and the Telugu the admin typed or accepted from the suggestion (None: the app shows English)."""

    en: str
    te: str | None = None


class PostIn(BaseModel):
    """Everything the ERP's editor sends; an edit sends the whole post again."""

    kind: Kind
    title_en: str = Field(min_length=3, max_length=120)
    title_te: str | None = Field(None, max_length=160)
    summary_en: str = Field(min_length=3, max_length=240)
    summary_te: str | None = Field(None, max_length=320)
    body_en: str = Field(min_length=3, max_length=6000)
    body_te: str | None = Field(None, max_length=8000)
    image_key: str | None = Field(None, max_length=64)
    source_name: str | None = Field(None, max_length=120)
    source_url: str | None = Field(None, max_length=300)
    district_codes: list[str] = Field(default_factory=list, max_length=80)  # [] = every district
    crop_code: str | None = Field(None, max_length=40)
    stages: list[GrowthStage] = Field(default_factory=list, max_length=8)  # with a crop; [] = any stage
    farmer_name: str | None = Field(None, max_length=80)
    farmer_place: str | None = Field(None, max_length=120)
    consent_note: str | None = Field(None, max_length=300)
    expires_on: date | None = None

    @field_validator(
        "title_te", "summary_te", "body_te", "image_key", "source_name", "source_url", "crop_code",
        "farmer_name", "farmer_place", "consent_note",
    )  # fmt: skip
    @classmethod
    def _blank_is_none(cls, v: str | None) -> str | None:
        return v.strip() or None if isinstance(v, str) else v

    @field_validator("title_en", "summary_en", "body_en")
    @classmethod
    def _strip(cls, v: str) -> str:
        return v.strip()

    @field_validator("source_url")
    @classmethod
    def _web_link(cls, v: str | None) -> str | None:
        if v is not None and not v.startswith(("https://", "http://")):
            raise ValueError("must be a web link starting with https://")
        return v


class TranslateIn(BaseModel):
    title: str = Field("", max_length=120)
    summary: str = Field("", max_length=240)
    body: str = Field("", max_length=6000)


class TranslateOut(BaseModel):
    title: str | None
    summary: str | None
    body: str | None


class RejectIn(BaseModel):
    reason: str = Field(min_length=3, max_length=300)


class DistrictOut(BaseModel):
    code: str
    name: str
    state: str


class AdminPostOut(BaseModel):
    id: str
    kind: Kind
    status: str
    live: bool  # published and not past its last day: farmers see it now
    title: Text
    summary: Text
    body: Text
    image_key: str | None
    image_url: str | None
    source_name: str | None
    source_url: str | None
    districts: list[DistrictOut]  # [] = every district
    crop_code: str | None
    stages: list[str]  # [] = any stage
    farmer_name: str | None
    farmer_place: str | None
    consent_note: str | None
    sample: bool
    expires_on: date | None
    published_at: datetime | None
    created_at: datetime
    updated_at: datetime
    created_by: str | None
    reviewed_by: str | None
    reviewed_at: datetime | None
    review_note: str | None


class PostCardOut(BaseModel):
    """A post on the app's Home and list screens, in the app's language."""

    id: str
    kind: Kind
    title: str
    summary: str
    image_url: str | None  # relative to the API host
    source_name: str | None
    crop: CropRef | None
    farmer_name: str | None
    farmer_place: str | None
    sample: bool  # made-up demo content: the app labels it "Sample"
    published_at: datetime


class PostOut(PostCardOut):
    body: str
    source_url: str | None
