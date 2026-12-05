"""Crop guide: more crop-stage steps (watering, weeding, gap filling, harvest) so the guide runs from sowing to harvest

Revision ID: 0045
Revises: 0044
Create Date: 2026-12-05 22:00:00

"""
from typing import Sequence, Union

from alembic import op
from sqlalchemy.orm import Session


# revision identifiers, used by Alembic.
revision: str = '0045'
down_revision: Union[str, Sequence[str], None] = '0044'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    from app.modules.croprules.guide_tips import add_guide_tips

    session = Session(bind=op.get_bind())
    add_guide_tips(session)
    session.flush()


def downgrade() -> None:
    from app.modules.croprules.guide_tips import remove_guide_tips

    session = Session(bind=op.get_bind())
    remove_guide_tips(session)
    session.flush()
