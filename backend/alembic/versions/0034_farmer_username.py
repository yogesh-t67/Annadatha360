"""farmers: login name for the demo (name + password accounts while testing, no phone number)

Revision ID: 0034
Revises: 0033
Create Date: 2026-11-24 18:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = '0034'
down_revision: Union[str, Sequence[str], None] = '0033'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('farmers', sa.Column('username', sa.String(60), nullable=True))
    op.create_index('ix_farmers_username', 'farmers', ['username'], unique=True)


def downgrade() -> None:
    op.drop_index('ix_farmers_username', table_name='farmers')
    op.drop_column('farmers', 'username')
