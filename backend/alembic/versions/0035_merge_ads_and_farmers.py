"""merge: admin-run ads (0027) and the crop history / farmers / crop passport line (0028-0034)

Both lines started from 0026 on separate branches and touch different tables, so nothing is changed here; this
only joins them so `alembic upgrade head` has a single head again. A database at 0027 (ads line) or at 0033/0034
(farmers line) upgrades by applying the other line first.

Revision ID: 0035
Revises: 0027, 0034
Create Date: 2026-11-30 12:00:00

"""
from typing import Sequence, Union


# revision identifiers, used by Alembic.
revision: str = '0035'
down_revision: Union[str, Sequence[str], None] = ('0027', '0034')
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Nothing to change: this revision only merges the two lines."""


def downgrade() -> None:
    """Nothing to change: this revision only merges the two lines."""
