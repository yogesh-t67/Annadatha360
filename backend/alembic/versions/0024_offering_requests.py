"""vendor_capabilities: approved vendors can ask to sell more; kept with when, who decided and why

Revision ID: 0024
Revises: 0023
Create Date: 2026-11-04 16:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '0024'
down_revision: Union[str, Sequence[str], None] = '0023'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('vendor_capabilities', sa.Column('requested_at', sa.DateTime(timezone=True), nullable=True))
    op.add_column('vendor_capabilities', sa.Column('reviewed_at', sa.DateTime(timezone=True), nullable=True))
    op.add_column('vendor_capabilities', sa.Column('reviewed_by_id', sa.Integer(), nullable=True))
    op.add_column('vendor_capabilities', sa.Column('review_reason', sa.Text(), nullable=True))
    op.create_foreign_key(
        op.f('fk_vendor_capabilities_reviewed_by_id_erp_users'),
        'vendor_capabilities',
        'erp_users',
        ['reviewed_by_id'],
        ['id'],
        ondelete='SET NULL',
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_constraint(op.f('fk_vendor_capabilities_reviewed_by_id_erp_users'), 'vendor_capabilities', type_='foreignkey')
    op.drop_column('vendor_capabilities', 'review_reason')
    op.drop_column('vendor_capabilities', 'reviewed_by_id')
    op.drop_column('vendor_capabilities', 'reviewed_at')
    op.drop_column('vendor_capabilities', 'requested_at')
