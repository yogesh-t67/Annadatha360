"""farmers: Annadata admins can block a farmer and sign them out of every phone

Revision ID: 0029
Revises: 0028
Create Date: 2026-11-21 16:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '0029'
down_revision: Union[str, Sequence[str], None] = '0028'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('farmers', sa.Column('blocked_at', sa.DateTime(timezone=True), nullable=True))
    op.add_column('farmers', sa.Column('blocked_reason', sa.String(length=300), nullable=True))
    op.add_column('farmers', sa.Column('sessions_revoked_at', sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column('farmers', 'sessions_revoked_at')
    op.drop_column('farmers', 'blocked_reason')
    op.drop_column('farmers', 'blocked_at')
