"""News and success stories: the rules for making, approving and showing them."""

import json
import logging

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import AppError, not_found
from app.core.i18n import resolve
from app.core.security import utcnow
from app.models import AiUsage, Crop
from app.modules.catalog.media import _NAME as MEDIA_NAME
from app.modules.catalog.media import media_url
from app.modules.iam.deps import Principal
from app.modules.iam.models import ErpUser
from app.modules.posts.models import Post
from app.modules.posts.schemas import AdminPostOut, DistrictOut, PostCardOut, PostIn, PostOut, Text
from app.modules.promotions.service import today_ist
from app.modules.vendors import rules as vendor_rules
from app.services.serializers import crop_ref

log = logging.getLogger("annadata.posts")


# ---------- Making and approving (ERP) ----------


def _check(db: Session, body: PostIn) -> None:
    bad = [c for c in body.district_codes if c not in vendor_rules.DISTRICT_CODES]
    if bad:
        raise AppError(422, "unknown_district", f"Unknown district: {', '.join(bad)}")
    if body.crop_code is not None and db.get(Crop, body.crop_code) is None:
        raise AppError(422, "unknown_crop", f"Unknown crop: {body.crop_code}")
    if body.image_key is not None and not MEDIA_NAME.match(body.image_key):
        raise AppError(422, "bad_image", "Upload the picture again")
    if body.kind == "news" and not body.source_name:
        raise AppError(422, "source_needed", "Say where the news comes from (for example: Dept. of Agriculture, AP)")
    if body.kind == "story":
        if not (body.farmer_name and body.farmer_place):
            raise AppError(422, "farmer_needed", "A story needs the farmer's name and village or district")
        if not body.consent_note:
            raise AppError(
                422, "consent_needed", "Record the farmer's consent: who agreed, when and how (signed form, call…)"
            )
    if body.expires_on is not None and body.expires_on < today_ist():
        raise AppError(422, "expires_in_past", "The last day can't be in the past")


def _apply(post: Post, body: PostIn) -> None:
    def text(en: str, te: str | None) -> dict[str, str]:
        return {"en": en, "te": te} if te else {"en": en}

    post.kind = body.kind
    post.title = text(body.title_en, body.title_te)
    post.summary = text(body.summary_en, body.summary_te)
    post.body = text(body.body_en, body.body_te)
    post.image_key = body.image_key
    post.source_name, post.source_url = body.source_name, body.source_url
    post.district_codes = sorted(set(body.district_codes))
    post.crop_code = body.crop_code
    post.stages = sorted(set(body.stages)) if body.crop_code else []
    story = body.kind == "story"
    post.farmer_name = body.farmer_name if story else None
    post.farmer_place = body.farmer_place if story else None
    post.consent_note = body.consent_note if story else None
    post.expires_on = body.expires_on


def create(db: Session, principal: Principal, body: PostIn) -> Post:
    """New posts wait for approval."""
    _check(db, body)
    post = Post(status="in_review", created_by_id=principal.user.id, updated_by_id=principal.user.id)
    _apply(post, body)
    db.add(post)
    return post


def edit(db: Session, principal: Principal, post: Post, body: PostIn) -> None:
    """A rejected or taken-down post goes back for approval. A live post stays live, unless a second admin has to
    approve every change (posts_two_person_approval)."""
    _check(db, body)
    _apply(post, body)
    post.updated_by_id = principal.user.id
    post.sample = False  # edited by the team: it's theirs now
    if post.status in ("rejected", "archived") or (
        post.status == "published" and get_settings().posts_two_person_approval
    ):
        post.status = "in_review"
        post.review_note = None


def approve(principal: Principal, post: Post) -> None:
    if post.status != "in_review":
        raise AppError(409, "not_in_review", "This post isn't waiting for approval")
    if get_settings().posts_two_person_approval and principal.user.id == post.updated_by_id:
        raise AppError(403, "own_post", "Another admin has to approve a post you wrote or last changed")
    if post.expires_on is not None and post.expires_on < today_ist():
        raise AppError(409, "expired", "Its last day has passed: change the last day first")
    post.status = "published"
    post.reviewed_at, post.reviewed_by_id, post.review_note = utcnow(), principal.user.id, None
    post.published_at = post.published_at or utcnow()


def reject(principal: Principal, post: Post, reason: str) -> None:
    if post.status != "in_review":
        raise AppError(409, "not_in_review", "This post isn't waiting for approval")
    post.status = "rejected"
    post.reviewed_at, post.reviewed_by_id, post.review_note = utcnow(), principal.user.id, reason.strip()


def archive(post: Post) -> None:
    """Takes a post out of the app. Kept, so it can be edited and approved again."""
    if post.status != "published":
        raise AppError(409, "not_published", "Only a post in the app can be taken down")
    post.status = "archived"


def get(db: Session, post_id: str) -> Post:
    post = db.scalar(select(Post).where(Post.public_id == post_id))
    if post is None:
        raise not_found("post")
    return post


def is_live(post: Post) -> bool:
    return post.status == "published" and (post.expires_on is None or post.expires_on >= today_ist())


def admin_out(db: Session, post: Post) -> AdminPostOut:
    def name(user_id: int | None) -> str | None:
        user = db.get(ErpUser, user_id) if user_id else None
        return user.full_name if user else None

    return AdminPostOut(
        id=post.public_id,
        kind=post.kind,
        status=post.status,
        live=is_live(post),
        title=Text(**post.title),
        summary=Text(**post.summary),
        body=Text(**post.body),
        image_key=post.image_key,
        image_url=media_url(post.image_key) if post.image_key else None,
        source_name=post.source_name,
        source_url=post.source_url,
        districts=[
            DistrictOut(code=c, name=vendor_rules.DISTRICT_CODES[c][0], state=vendor_rules.DISTRICT_CODES[c][1])
            for c in post.district_codes or []
            if c in vendor_rules.DISTRICT_CODES
        ],
        crop_code=post.crop_code,
        stages=post.stages or [],
        farmer_name=post.farmer_name,
        farmer_place=post.farmer_place,
        consent_note=post.consent_note,
        sample=post.sample,
        expires_on=post.expires_on,
        published_at=post.published_at,
        created_at=post.created_at,
        updated_at=post.updated_at,
        created_by=name(post.created_by_id),
        reviewed_by=name(post.reviewed_by_id),
        reviewed_at=post.reviewed_at,
        review_note=post.review_note,
    )


# ---------- In the farmer app ----------


def suits_crops(post: Post, crops: dict[str, set[str | None]] | None) -> bool:
    """A post about a crop is for farmers who grow it, and, when it names stages, whose crop is at one of them.
    `crops`: the farmer's crops and each one's stages (None: a farm without a stage); None = unknown farmer,
    who sees everything."""
    if crops is None or not post.crop_code:
        return True
    if post.crop_code not in crops:
        return False
    stages = crops[post.crop_code]
    # A farm whose stage isn't known may be at any stage: show it rather than hide useful news.
    return not post.stages or None in stages or bool(stages & set(post.stages))


def live_posts(
    db: Session,
    kind: str | None,
    district_code: str | None,
    limit: int,
    crops: dict[str, set[str | None]] | None = None,
) -> list[Post]:
    """Newest first. A post for some districts shows only there; one for no district shows everywhere. With the
    farmer's crops, a post about a crop shows only to farmers growing it at a stage it is for (suits_crops)."""
    today = today_ist()
    q = (
        select(Post)
        .where(Post.status == "published", or_(Post.expires_on.is_(None), Post.expires_on >= today))
        .order_by(Post.published_at.desc(), Post.id.desc())
    )
    if kind:
        q = q.where(Post.kind == kind)
    # district_codes is JSON; the lists are short and posts few, so the district match is done here.
    out = []
    for post in db.scalars(q):
        here = not post.district_codes or (district_code is not None and district_code in post.district_codes)
        if here and suits_crops(post, crops):
            out.append(post)
            if len(out) == limit:
                break
    return out


def card_out(db: Session, post: Post, lang: str) -> PostCardOut:
    return PostCardOut(
        id=post.public_id,
        kind=post.kind,
        title=resolve(post.title, lang) or "",
        summary=resolve(post.summary, lang) or "",
        image_url=media_url(post.image_key) if post.image_key else None,
        source_name=post.source_name,
        crop=crop_ref(db, post.crop_code, lang),
        farmer_name=post.farmer_name,
        farmer_place=post.farmer_place,
        sample=post.sample,
        published_at=post.published_at or post.created_at,
    )


def page_out(db: Session, post: Post, lang: str) -> PostOut:
    return PostOut(
        **card_out(db, post, lang).model_dump(), body=resolve(post.body, lang) or "", source_url=post.source_url
    )


# ---------- Telugu suggestion ----------

SYSTEM = """You translate a short farm news item or a farmer's success story for a farm app used in Andhra Pradesh
and Telangana. You get a JSON object with English "title", "summary" and "body"; return the same keys in Telugu
script, in the simple, everyday Telugu a farmer speaks. Keep numbers, dates, money (₹) and units as they are; write
names of people, places, schemes and brands in Telugu letters. Keep the paragraph breaks of the body. Empty in,
empty out. Nothing added, nothing left out."""


def suggest_telugu(db: Session, texts: dict[str, str]) -> dict[str, str] | None:
    """A Telugu draft for the admin to check and correct; None when AI isn't set up or fails."""
    from app.services.ai.claude import active_model, cost_usd, get_ai_client

    texts = {k: v.strip() for k, v in texts.items() if v.strip()}
    if not texts:
        return {}
    settings = get_settings()
    model = "claude-haiku-5-5" if settings.ai_provider == "anthropic" else active_model()
    schema = {
        "type": "object",
        "properties": {k: {"type": "string"} for k in texts},
        "required": list(texts),
        "additionalProperties": False,
    }
    try:
        client = get_ai_client()
        response = client.beta.messages.create(
            model=model,
            max_tokens=4000,
            system=[{"type": "text", "text": SYSTEM}],
            messages=[{"role": "user", "content": json.dumps(texts, ensure_ascii=False)}],
            output_config={"format": {"type": "json_schema", "schema": schema}},
        )
        usage = response.usage
        db.add(
            AiUsage(
                farmer_id=None,
                feature="post_translate",
                model=getattr(response, "model", None) or model,
                input_tokens=usage.input_tokens or 0,
                output_tokens=usage.output_tokens or 0,
                cache_creation_input_tokens=getattr(usage, "cache_creation_input_tokens", 0) or 0,
                cache_read_input_tokens=getattr(usage, "cache_read_input_tokens", 0) or 0,
                cost_usd=cost_usd([model, getattr(response, "model", None) or model], usage),
                request_id=getattr(response, "_request_id", None),
                created_at=utcnow(),
            )
        )
        got = json.loads("".join(b.text for b in response.content if getattr(b, "type", None) == "text").strip())
    except Exception as exc:  # the admin can still type the Telugu
        log.warning("Post translation failed: %s", exc)
        return None
    if not isinstance(got, dict):
        return None
    return {k: v.strip() for k, v in got.items() if k in texts and isinstance(v, str) and v.strip()}
