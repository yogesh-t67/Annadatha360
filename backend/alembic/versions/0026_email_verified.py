"""erp_users: when the email was verified; accounts that already exist count as verified

Revision ID: 0026
Revises: 0025
Create Date: 2026-11-04 21:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '0026'
down_revision: Union[str, Sequence[str], None] = '0025'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('erp_users', sa.Column('email_verified_at', sa.DateTime(timezone=True), nullable=True))
    # Everyone active today set their password from an emailed link (or is a Super Admin made on the server).
    op.execute(
        "UPDATE erp_users SET email_verified_at = COALESCE(password_changed_at, created_at) WHERE status = 'active'"
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column('erp_users', 'email_verified_at')
