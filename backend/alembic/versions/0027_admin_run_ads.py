"""promotions: ads made by Annadata's team (approval by a second admin, free ads, pause)

Revision ID: 0027
Revises: 0026
Create Date: 2026-11-09 12:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '0027'
down_revision: Union[str, Sequence[str], None] = '0026'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('promotions', sa.Column('complimentary_reason', sa.String(length=300), nullable=True))
    op.add_column('promotions', sa.Column('reviewed_at', sa.DateTime(timezone=True), nullable=True))
    op.add_column('promotions', sa.Column('reviewed_by_id', sa.Integer(), nullable=True))
    op.add_column('promotions', sa.Column('review_note', sa.String(length=300), nullable=True))
    op.add_column('promotions', sa.Column('paused_at', sa.DateTime(timezone=True), nullable=True))
    op.create_foreign_key(
        op.f('fk_promotions_reviewed_by_id_erp_users'), 'promotions', 'erp_users', ['reviewed_by_id'], ['id'], ondelete='SET NULL'
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_constraint(op.f('fk_promotions_reviewed_by_id_erp_users'), 'promotions', type_='foreignkey')
    op.drop_column('promotions', 'paused_at')
    op.drop_column('promotions', 'review_note')
    op.drop_column('promotions', 'reviewed_by_id')
    op.drop_column('promotions', 'reviewed_at')
    op.drop_column('promotions', 'complimentary_reason')
