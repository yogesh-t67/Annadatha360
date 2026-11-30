"""passwords: temporary password set by the Super Admin (must change), and the development-only readable copy

Revision ID: 0037
Revises: 0036
Create Date: 2026-11-30 19:00:00

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


# revision identifiers, used by Alembic.
revision: str = '0037'
down_revision: Union[str, Sequence[str], None] = '0036'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        'erp_users', sa.Column('password_must_change', sa.Boolean(), nullable=False, server_default=sa.false())
    )
    op.add_column('erp_users', sa.Column('password_view_enc', sa.Text(), nullable=True))
    op.add_column('farmers', sa.Column('password_view_enc', sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column('farmers', 'password_view_enc')
    op.drop_column('erp_users', 'password_view_enc')
    op.drop_column('erp_users', 'password_must_change')
