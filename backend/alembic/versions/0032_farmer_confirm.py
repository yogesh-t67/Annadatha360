"""farmers: imported without a usable phone (phone_note), and "Yes, this is me" in the app (confirmed_at)

Revision ID: 0032
Revises: 0031
Create Date: 2026-11-24 13:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = '0032'
down_revision: Union[str, Sequence[str], None] = '0031'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('farmers', sa.Column('phone_note', sa.String(200), nullable=True))
    op.add_column('farmers', sa.Column('confirmed_at', sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    op.drop_column('farmers', 'confirmed_at')
    op.drop_column('farmers', 'phone_note')
