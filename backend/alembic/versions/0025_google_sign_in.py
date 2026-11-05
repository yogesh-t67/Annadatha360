"""erp_users: Google's id for vendors who sign in with Google

Revision ID: 0025
Revises: 0024
Create Date: 2026-11-04 19:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '0025'
down_revision: Union[str, Sequence[str], None] = '0024'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('erp_users', sa.Column('google_sub', sa.String(length=255), nullable=True))
    op.create_unique_constraint(op.f('uq_erp_users_google_sub'), 'erp_users', ['google_sub'])


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_constraint(op.f('uq_erp_users_google_sub'), 'erp_users', type_='unique')
    op.drop_column('erp_users', 'google_sub')
