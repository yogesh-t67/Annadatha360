"""staff roles: Operations and Ads team become Admin (only Super Admin and Admin remain)

Revision ID: 0036
Revises: 0035
Create Date: 2026-11-30 18:00:00

"""
from typing import Sequence, Union

from alembic import op


# revision identifiers, used by Alembic.
revision: str = '0036'
down_revision: Union[str, Sequence[str], None] = '0035'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Someone with both old roles gets one Admin role (user_id + role_code is unique).
    op.execute(
        """
        INSERT INTO erp_user_roles (user_id, role_code, created_at)
        SELECT DISTINCT r.user_id, 'admin', CURRENT_TIMESTAMP FROM erp_user_roles r
        WHERE r.role_code IN ('ops', 'ads')
          AND NOT EXISTS (SELECT 1 FROM erp_user_roles a WHERE a.user_id = r.user_id AND a.role_code = 'admin')
        """
    )
    op.execute("DELETE FROM erp_user_roles WHERE role_code IN ('ops', 'ads')")


def downgrade() -> None:
    # Admin had what Operations and Ads team had together; going back gives both.
    op.execute(
        """
        INSERT INTO erp_user_roles (user_id, role_code, created_at)
        SELECT user_id, code, CURRENT_TIMESTAMP FROM erp_user_roles, (SELECT 'ops' AS code UNION SELECT 'ads') c
        WHERE role_code = 'admin'
        """
    )
    op.execute("DELETE FROM erp_user_roles WHERE role_code = 'admin'")
