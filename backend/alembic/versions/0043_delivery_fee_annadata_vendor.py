"""AgriMart: a delivery fee on orders, and a flag for Annadata's own vendor account (ranked higher)

Revision ID: 0043
Revises: 0042
Create Date: 2026-12-05 18:00:00

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


# revision identifiers, used by Alembic.
revision: str = '0043'
down_revision: Union[str, Sequence[str], None] = '0042'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('orders', sa.Column('delivery_fee_paise', sa.Integer(), nullable=False, server_default='0'))
    op.add_column('vendors', sa.Column('is_annadata', sa.Boolean(), nullable=False, server_default=sa.false()))


def downgrade() -> None:
    op.drop_column('vendors', 'is_annadata')
    op.drop_column('orders', 'delivery_fee_paise')
