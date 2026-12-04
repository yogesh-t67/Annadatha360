from datetime import datetime

from pydantic import BaseModel, Field


class NameIn(BaseModel):
    en: str = Field(min_length=2, max_length=120)
    te: str | None = Field(default=None, max_length=120)
    hi: str | None = Field(default=None, max_length=120)


class DescriptionIn(BaseModel):
    en: str | None = Field(default=None, max_length=2000)
    te: str | None = Field(default=None, max_length=2000)
    hi: str | None = Field(default=None, max_length=2000)


class VariantIn(BaseModel):
    id: str | None = Field(default=None, max_length=36)  # keep an existing variant's id when editing
    label: str = Field(min_length=1, max_length=60)  # "45 kg bag", "Per acre"
    unit: str = Field(max_length=12)
    sku: str | None = Field(default=None, max_length=60)
    mrp_paise: int | None = Field(default=None, ge=1, le=10**10)
    price_paise: int = Field(ge=1, le=10**10)
    stock_qty: int | None = Field(default=None, ge=0, le=10**7)
    daily_capacity: int | None = Field(default=None, ge=1, le=10**5)


class StockIn(BaseModel):
    """New stock counts by variant id. Stock alone never sends a listing back for Annadata's approval."""

    stock: dict[str, int] = Field(min_length=1, max_length=10)


class ListingIn(BaseModel):
    category: str = Field(max_length=30)  # one of the vendor's approved offerings
    item_type: str | None = Field(default=None, max_length=30)  # rental / services / labour
    name: NameIn
    description: DescriptionIn = DescriptionIn()
    brand: str | None = Field(default=None, max_length=80)
    attributes: dict[str, str] = Field(default_factory=dict, max_length=20)
    crop_codes: list[str] = Field(default_factory=list, max_length=30)
    district_codes: list[str] | None = Field(default=None, max_length=100)  # None: every district the vendor serves
    label_image_key: str | None = Field(default=None, max_length=80)  # from POST /erp/catalog/label-image
    product_licence_number: str | None = Field(default=None, max_length=60)
    marketing_approval_document_id: str | None = Field(default=None, max_length=36)
    quality_report_document_id: str | None = Field(default=None, max_length=36)
    variants: list[VariantIn] = Field(min_length=1, max_length=10)


class VariantOut(BaseModel):
    id: str
    label: str
    unit: str
    sku: str | None
    mrp_paise: int | None
    price_paise: int
    discount_percent: int | None
    stock_qty: int | None
    daily_capacity: int | None


class ImageOut(BaseModel):
    key: str
    url: str


class DocRefOut(BaseModel):
    id: str
    filename: str


class ListingOut(BaseModel):
    id: str
    kind: str
    category: str
    category_name: str
    item_type: str | None
    item_type_name: str | None
    name: dict[str, str]
    description: dict[str, str]
    brand: str | None
    attributes: dict[str, str]
    crop_codes: list[str]
    district_codes: list[str]
    images: list[ImageOut]
    label_image: ImageOut | None = None
    product_licence_number: str | None = None
    marketing_approval_document: DocRefOut | None = None
    quality_report_document: DocRefOut | None = None
    variants: list[VariantOut]
    enquiry_only: bool
    active: bool
    approval_status: str
    removed: bool
    removed_reason: str | None
    visible_to_farmers: (
        bool  # everything allows it: vendor approved, offering approved, licences valid, on, not removed
    )
    hidden_reason: str | None  # why not, in words for the vendor
    created_at: datetime
    updated_at: datetime


class AdminListingOut(ListingOut):
    vendor_id: str
    vendor_name: str
    vendor_status: str


class AdminVendorProductsOut(BaseModel):
    """One vendor on the admin Products page, with how many of its products are in each state."""

    vendor_id: str
    vendor_name: str
    vendor_status: str
    district_code: str | None
    total: int
    pending: int
    removed: int


class RemoveIn(BaseModel):
    reason: str = Field(min_length=10, max_length=2000)  # emailed to the vendor


class AdOut(BaseModel):
    """A vendor's paid promotion shown as an ad in the farmer app, in the farmer's language."""

    id: str  # the promotion
    listing_id: str
    kind: str  # product | rental | service | labour
    title: str
    brand: str | None
    vendor_name: str
    image_url: str | None  # relative to the API host, e.g. /api/v1/media/catalog/…
    price_paise: int  # the offer price when there is one
    mrp_paise: int | None
    discount_percent: int | None
    unit: str  # the pack or rate: "10 kg bag", "Per acre"
    enquiry_only: bool
    tag: str  # offer | new | none
    headline: str | None  # the vendor's short line, e.g. "Kharif special"
    placements: list[str]  # where to show it: top_banner, home_feed


class AdPackOut(BaseModel):
    label: str  # "25 kg bag", "Per acre"
    price_paise: int
    mrp_paise: int | None
    in_stock: bool
    advertised: bool  # the pack the ad is for


class AdDetailOut(BaseModel):
    label: str  # English, e.g. "Variety"
    value: str


class AdSellerOut(BaseModel):
    name: str
    phone: str | None
    email: str | None
    address: str | None
    district: str | None  # English district name
    state: str | None  # AP | TG
    pincode: str | None


class AdPageOut(AdOut):
    """What the farmer sees after tapping an ad: the product in full and who sells it, with their contact details."""

    images: list[str]  # every photo, relative to the API host
    details: list[AdDetailOut]  # category details (variety, technical name, grade…)
    crop_codes: list[str]  # crops it's meant for; [] = any
    packs: list[AdPackOut]  # every pack or rate on the listing
    seller: AdSellerOut
