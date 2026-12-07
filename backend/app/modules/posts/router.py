"""News and success stories: written and approved in the ERP (Admin, Super Admin), read in the farmer app."""

from typing import Annotated, Literal

from fastapi import APIRouter, Depends, File, Query, Request, UploadFile, status
from sqlalchemy import select

from app.api.deps import AppLanguage, DbSession, OptionalFarmer
from app.core.config import get_settings
from app.core.errors import AppError
from app.models import Crop, Field
from app.modules.audit.service import record
from app.modules.catalog.media import LocalMedia, get_media, media_url
from app.modules.catalog.schemas import ImageOut
from app.modules.iam.deps import Principal, require
from app.modules.iam.permissions import P
from app.modules.posts import service
from app.modules.posts.models import Post
from app.modules.posts.schemas import (
    AdminPostOut,
    PostCardOut,
    PostIn,
    PostOut,
    RejectIn,
    TranslateIn,
    TranslateOut,
)
from app.modules.vendors import rules as vendor_rules

router = APIRouter(tags=["posts"])

Writer = Annotated[Principal, Depends(require(P.POSTS_MANAGE))]
Approver = Annotated[Principal, Depends(require(P.POSTS_APPROVE))]
Media = Annotated[LocalMedia, Depends(get_media)]
ADMIN = "/erp/admin/posts"


# ---------- ERP: Annadata's team writes and approves ----------


@router.get(ADMIN, response_model=list[AdminPostOut], tags=["erp-posts"])
def admin_list(
    _: Writer,
    db: DbSession,
    kind: Literal["news", "story"] | None = None,
    status_: Annotated[str | None, Query(alias="status", max_length=10)] = None,
):
    """Every post, newest change first. `status`: in_review | published | rejected | archived."""
    q = select(Post).order_by(Post.updated_at.desc(), Post.id.desc())
    if kind:
        q = q.where(Post.kind == kind)
    if status_:
        q = q.where(Post.status == status_)
    return [service.admin_out(db, p) for p in db.scalars(q)]


@router.get(f"{ADMIN}/options", tags=["erp-posts"])
def options(_: Writer, db: DbSession):
    """Every district (for "show only in") and every crop (for "about crop"), for the editor."""
    return {
        "districts": [
            {"code": code, "name": name, "state": state}
            for code, (name, state) in sorted(vendor_rules.DISTRICT_CODES.items(), key=lambda kv: kv[1])
        ],
        "crops": [
            {"code": c.code, "name": c.name.get("en", c.code)} for c in db.scalars(select(Crop).order_by(Crop.code))
        ],
    }


@router.post(f"{ADMIN}/image", response_model=ImageOut, status_code=status.HTTP_201_CREATED, tags=["erp-posts"])
def upload_image(
    _: Writer, media: Media, file: Annotated[UploadFile, File(description="JPG, PNG or WebP cover picture")]
):
    """The picture is uploaded first; the editor sends the returned key with the post."""
    key = media.save_image(file.file.read(get_settings().media_max_mb * 1024 * 1024 + 1))
    return ImageOut(key=key, url=media_url(key))


@router.post(f"{ADMIN}/translate", response_model=TranslateOut, tags=["erp-posts"])
def translate(body: TranslateIn, _: Writer, db: DbSession):
    """A Telugu draft of the English, for the admin to check before saving. Nothing is saved."""
    got = service.suggest_telugu(db, body.model_dump())
    db.commit()  # the AI usage row
    if got is None:
        raise AppError(503, "translation_unavailable", "Telugu suggestion isn't available now: type the Telugu")
    return TranslateOut(title=got.get("title"), summary=got.get("summary"), body=got.get("body"))


@router.post(ADMIN, response_model=AdminPostOut, status_code=status.HTTP_201_CREATED, tags=["erp-posts"])
def create(body: PostIn, principal: Writer, db: DbSession, request: Request):
    """Saved as waiting for approval."""
    post = service.create(db, principal, body)
    db.flush()
    record(db, "erp.post.create", "post", post.id, actor_id=principal.user.id, request=request, kind=post.kind)
    db.commit()
    return service.admin_out(db, post)


@router.get(f"{ADMIN}/{{post_id}}", response_model=AdminPostOut, tags=["erp-posts"])
def admin_get(post_id: str, _: Writer, db: DbSession):
    return service.admin_out(db, service.get(db, post_id))


@router.put(f"{ADMIN}/{{post_id}}", response_model=AdminPostOut, tags=["erp-posts"])
def edit(post_id: str, body: PostIn, principal: Writer, db: DbSession, request: Request):
    post = service.get(db, post_id)
    service.edit(db, principal, post, body)
    record(db, "erp.post.edit", "post", post.id, actor_id=principal.user.id, request=request)
    db.commit()
    return service.admin_out(db, post)


@router.post(f"{ADMIN}/{{post_id}}/approve", response_model=AdminPostOut, tags=["erp-posts"])
def approve(post_id: str, principal: Approver, db: DbSession, request: Request):
    """Puts the post in the app."""
    post = service.get(db, post_id)
    service.approve(principal, post)
    record(db, "erp.post.approve", "post", post.id, actor_id=principal.user.id, request=request)
    db.commit()
    return service.admin_out(db, post)


@router.post(f"{ADMIN}/{{post_id}}/reject", response_model=AdminPostOut, tags=["erp-posts"])
def reject(post_id: str, body: RejectIn, principal: Approver, db: DbSession, request: Request):
    post = service.get(db, post_id)
    service.reject(principal, post, body.reason)
    record(db, "erp.post.reject", "post", post.id, actor_id=principal.user.id, request=request)
    db.commit()
    return service.admin_out(db, post)


@router.post(f"{ADMIN}/{{post_id}}/archive", response_model=AdminPostOut, tags=["erp-posts"])
def archive(post_id: str, principal: Writer, db: DbSession, request: Request):
    """Takes the post out of the app at once (kept; edit it to send it for approval again)."""
    post = service.get(db, post_id)
    service.archive(post)
    record(db, "erp.post.archive", "post", post.id, actor_id=principal.user.id, request=request)
    db.commit()
    return service.admin_out(db, post)


@router.delete(f"{ADMIN}/{{post_id}}", status_code=status.HTTP_204_NO_CONTENT, tags=["erp-posts"])
def delete(post_id: str, principal: Writer, db: DbSession, request: Request):
    """Deletes a post that isn't in the app (take it down first)."""
    post = service.get(db, post_id)
    if service.is_live(post):
        raise AppError(409, "is_live", "Take the post out of the app before deleting it")
    record(db, "erp.post.delete", "post", post.id, actor_id=principal.user.id, request=request, kind=post.kind)
    db.delete(post)
    db.commit()


# ---------- Farmer app (no login needed) ----------


def _district(farmer, state: str | None, district: str | None) -> str | None:
    if not (state and district) and farmer is not None:
        state, district = farmer.state, farmer.district
    code = vendor_rules.district_code(district, state) if state and district else None
    return code if code in vendor_rules.DISTRICT_CODES else None


@router.get("/posts", response_model=list[PostCardOut], tags=["farmer-posts"])
def farmer_posts(
    farmer: OptionalFarmer,
    lang: AppLanguage,
    db: DbSession,
    kind: Literal["news", "story"] | None = None,
    state: Annotated[str | None, Query(max_length=2, description="AP | TG")] = None,
    district: Annotated[str | None, Query(max_length=80, description="English district name")] = None,
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
):
    """News and success stories in the app now, newest first: those for the farmer's district and those for every
    district. The app sends the district on screen; without it, a signed-in farmer's profile district; with
    neither, only posts for every district."""
    code = _district(farmer, state, district)
    return [service.card_out(db, p, lang) for p in service.live_posts(db, kind, code, limit, _crops(db, farmer))]


def _crops(db, farmer) -> dict[str, set[str | None]] | None:
    """A signed-in farmer's crops and the stage each farm is at; None when not signed in or no farm has a crop."""
    if farmer is None:
        return None
    crops: dict[str, set[str | None]] = {}
    for crop, stage in db.execute(select(Field.crop_code, Field.growth_stage).where(Field.farmer_id == farmer.id)):
        if crop:
            crops.setdefault(crop, set()).add(stage)
    return crops or None


@router.get("/posts/{post_id}", response_model=PostOut, tags=["farmer-posts"])
def farmer_post(post_id: str, lang: AppLanguage, db: DbSession):
    """One post, while it's in the app; afterwards 404."""
    post = service.get(db, post_id)
    if not service.is_live(post):
        raise AppError(404, "post_not_found", "Post not found")
    return service.page_out(db, post, lang)
