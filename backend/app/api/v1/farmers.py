from fastapi import APIRouter
from sqlalchemy import update

from app.api.deps import CurrentFarmer, DbSession, ensure_crop_exists
from app.core.errors import AppError
from app.core.security import utcnow
from app.models import Farmer, RefreshToken
from app.schemas.auth import LoginOut
from app.schemas.farmer import FarmerOut, FarmerUpdate
from app.services.auth import issue_tokens
from app.services.serializers import farmer_out

router = APIRouter(prefix="/farmers", tags=["farmers"])


@router.get("/me", response_model=FarmerOut)
def get_me(farmer: CurrentFarmer, db: DbSession):
    return farmer_out(db, farmer)


@router.patch("/me", response_model=FarmerOut)
def update_me(body: FarmerUpdate, farmer: CurrentFarmer, db: DbSession):
    changes = body.model_dump(exclude_unset=True)
    location = changes.pop("location", None)
    if "primary_crop_code" in changes:
        ensure_crop_exists(db, changes["primary_crop_code"])
    for key, value in changes.items():
        if key in ("name", "preferred_language") and value is None:
            continue  # not nullable once set
        setattr(farmer, key, value)
    if location:
        old_place = (farmer.district, farmer.mandal, farmer.village)
        for key, value in location.items():
            setattr(farmer, key, value)
        if (farmer.district, farmer.mandal, farmer.village) != old_place:
            farmer.village_code = None  # the government-list code was for the old village
    db.commit()
    db.refresh(farmer)
    return farmer_out(db, farmer)


# ---------- farmers Annadata imported from a farmer list ----------


@router.post("/me/confirm", response_model=FarmerOut)
def confirm_me(farmer: CurrentFarmer, db: DbSession):
    """'Yes, this is me': the farmer takes over the profile Annadata imported for this phone number."""
    if farmer.confirmed_at is None:
        farmer.confirmed_at = utcnow()
        db.commit()
    return farmer_out(db, farmer)


@router.post("/me/not-me", response_model=LoginOut)
def not_me(farmer: CurrentFarmer, db: DbSession):
    """'This isn't me': the imported profile had a wrong number. It is set aside (kept for the admins, without a
    login) and the person holding this phone continues with a new, empty profile of their own."""
    if farmer.source != "import" or farmer.confirmed_at is not None:
        raise AppError(409, "not_an_imported_profile", "Only a profile imported by Annadata can be set aside")
    from app.modules.farmers_admin.importer import NO_LOGIN_PREFIX

    phone, now = farmer.phone, utcnow()
    farmer.phone = f"{NO_LOGIN_PREFIX}x{farmer.id}"
    farmer.phone_note = f"The owner of {phone} said this isn't them ({now:%d-%m-%Y})"
    farmer.sessions_revoked_at = now
    db.execute(
        update(RefreshToken)
        .where(RefreshToken.farmer_id == farmer.id, RefreshToken.revoked_at.is_(None))
        .values(revoked_at=now)
    )
    db.flush()
    fresh = Farmer(phone=phone, preferred_language=farmer.preferred_language)
    db.add(fresh)
    db.commit()
    db.refresh(fresh)
    return LoginOut(**issue_tokens(db, fresh.id), is_new_user=True, farmer=farmer_out(db, fresh))
