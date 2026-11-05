"""promotions: the ad's own words (shop name, brand, pack, headline) in Telugu

Revision ID: 0022
Revises: 0021
Create Date: 2026-11-03 20:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = '0022'
down_revision: Union[str, Sequence[str], None] = '0021'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column(
        'promotions', sa.Column('text_te', sa.JSON().with_variant(postgresql.JSONB(), 'postgresql'), nullable=True)
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column('promotions', 'text_te')
