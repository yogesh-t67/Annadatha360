"""AgriMart merchandising: featured products, manual priority and a highlight per product

Revision ID: 0042
Revises: 0041
Create Date: 2026-12-05 14:00:00

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


# revision identifiers, used by Alembic.
revision: str = '0042'
down_revision: Union[str, Sequence[str], None] = '0041'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('catalog_listings', sa.Column('featured', sa.Boolean(), nullable=False, server_default=sa.false()))
    op.add_column('catalog_listings', sa.Column('priority', sa.Integer(), nullable=False, server_default='0'))
    op.add_column('catalog_listings', sa.Column('highlight', sa.String(20), nullable=True))


def downgrade() -> None:
    op.drop_column('catalog_listings', 'highlight')
    op.drop_column('catalog_listings', 'priority')
    op.drop_column('catalog_listings', 'featured')
