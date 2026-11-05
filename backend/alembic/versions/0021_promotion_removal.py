"""promotions: Annadata can take an ad down; kept with who, when and why (history)

Revision ID: 0021
Revises: 0020
Create Date: 2026-11-03 18:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '0021'
down_revision: Union[str, Sequence[str], None] = '0020'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('promotions', sa.Column('removed_at', sa.DateTime(timezone=True), nullable=True))
    op.add_column('promotions', sa.Column('removed_reason', sa.String(length=300), nullable=True))
    op.add_column('promotions', sa.Column('removed_by_id', sa.Integer(), nullable=True))
    op.create_foreign_key(
        op.f('fk_promotions_removed_by_id_erp_users'), 'promotions', 'erp_users', ['removed_by_id'], ['id'], ondelete='SET NULL'
    )
    op.create_index(op.f('ix_promotions_removed_at'), 'promotions', ['removed_at'], unique=False)


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index(op.f('ix_promotions_removed_at'), table_name='promotions')
    op.drop_constraint(op.f('fk_promotions_removed_by_id_erp_users'), 'promotions', type_='foreignkey')
    op.drop_column('promotions', 'removed_by_id')
    op.drop_column('promotions', 'removed_reason')
    op.drop_column('promotions', 'removed_at')
