"""News and farmers' success stories in the farmer app, written by Annadata's team in the ERP.

A post is made by an Admin or Super Admin, approved (by a second admin when posts_two_person_approval is on), and then
shown in the app in the districts it is for. News carries the source it was written from and usually an expiry date;
a story is about a named farmer and needs their recorded consent. `sample` posts are made-up demo content, loaded only
by `python -m app.jobs.seed_sample_posts` and labelled "Sample" wherever they are shown.
"""

from datetime import date, datetime

from sqlalchemy import Boolean, Date, DateTime, ForeignKey, String, false
from sqlalchemy.orm import Mapped, mapped_column

from app.core.i18n import LocalizedText
from app.db.base import Base, JSONType, TimestampMixin
from app.modules.iam.models import new_public_id

KINDS = ("news", "story")
STATUSES = ("in_review", "published", "rejected", "archived")  # archived: taken out of the app, kept for the record


class Post(TimestampMixin, Base):
    __tablename__ = "posts"

    id: Mapped[int] = mapped_column(primary_key=True)
    public_id: Mapped[str] = mapped_column(String(36), unique=True, default=new_public_id)
    kind: Mapped[str] = mapped_column(String(8), index=True)  # KINDS
    status: Mapped[str] = mapped_column(String(10), default="in_review", index=True)  # STATUSES
    title: Mapped[LocalizedText] = mapped_column(JSONType)
    summary: Mapped[LocalizedText] = mapped_column(JSONType)  # one or two lines, shown on the card
    body: Mapped[LocalizedText] = mapped_column(JSONType)  # plain text; paragraphs separated by blank lines
    image_key: Mapped[str | None] = mapped_column(String(64))  # public media (catalog.media)
    source_name: Mapped[str | None] = mapped_column(String(120))  # news: who said it ("Dept. of Agriculture, AP")
    source_url: Mapped[str | None] = mapped_column(String(300))
    district_codes: Mapped[list[str]] = mapped_column(JSONType, default=list)  # vendors.rules codes; [] = everywhere
    crop_code: Mapped[str | None] = mapped_column(ForeignKey("crops.code", ondelete="SET NULL"))
    # Crop stages it is for (field growth_stage codes); [] = any stage. Only used with a crop: "protect harvested
    # cotton" is for farmers whose cotton is at maturity or harvested, not for one who is just sowing.
    stages: Mapped[list[str]] = mapped_column(JSONType, default=list, server_default="[]")
    # Story only: the farmer, as the app shows them (first name, village / district; never a phone number).
    farmer_name: Mapped[str | None] = mapped_column(String(80))
    farmer_place: Mapped[str | None] = mapped_column(String(120))
    consent_note: Mapped[str | None] = mapped_column(String(300))  # who agreed, when, how (signed form, call…)
    sample: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())
    expires_on: Mapped[date | None] = mapped_column(Date)  # last day in the app; None = until taken down
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), index=True)
    created_by_id: Mapped[int | None] = mapped_column(ForeignKey("erp_users.id", ondelete="SET NULL"))
    updated_by_id: Mapped[int | None] = mapped_column(ForeignKey("erp_users.id", ondelete="SET NULL"))
    reviewed_by_id: Mapped[int | None] = mapped_column(ForeignKey("erp_users.id", ondelete="SET NULL"))
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    review_note: Mapped[str | None] = mapped_column(String(300))
