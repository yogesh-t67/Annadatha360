"""Consent is optional: the app no longer asks; consent_at is empty when it wasn't asked

Revision ID: 0002
Revises: 0001
"""

import sqlalchemy as sa
from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.alter_column("records", "consent_at", existing_type=sa.DateTime(timezone=True), nullable=True)


def downgrade() -> None:
    op.execute("UPDATE records SET consent_at = created_at WHERE consent_at IS NULL")
    op.alter_column("records", "consent_at", existing_type=sa.DateTime(timezone=True), nullable=False)
