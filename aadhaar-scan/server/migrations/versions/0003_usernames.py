"""Usernames instead of emails; passwords are set by the admin (no forced change at first login)

Existing accounts keep logging in with what they used before: their email becomes their username.

Revision ID: 0003
Revises: 0002
"""

import sqlalchemy as sa
from alembic import op

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.alter_column("users", "email", new_column_name="username", existing_type=sa.String(254))
    op.execute("UPDATE users SET must_change_password = false")


def downgrade() -> None:
    op.alter_column("users", "username", new_column_name="email", existing_type=sa.String(254))
