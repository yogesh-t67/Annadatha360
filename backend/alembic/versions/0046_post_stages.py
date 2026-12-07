"""News: the crop stages a post is for ("protect harvested cotton" only reaches farmers whose cotton is ready)

Revision ID: 0046
Revises: 0045
Create Date: 2026-12-07 12:00:00

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = '0046'
down_revision: Union[str, Sequence[str], None] = '0045'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

JSON = sa.JSON().with_variant(postgresql.JSONB(), 'postgresql')

# The sample news (seed_sample_posts) that is about the end of the season.
SAMPLE_LATE_SEASON = ("Heavy rain expected: protect harvested cotton", "Kharif paddy procurement centres open next week")


def upgrade() -> None:
    op.add_column("posts", sa.Column("stages", JSON, nullable=False, server_default="[]"))
    posts = sa.table("posts", sa.column("id"), sa.column("title", JSON), sa.column("sample"), sa.column("stages", JSON))
    bind = op.get_bind()
    for pid, title in bind.execute(sa.select(posts.c.id, posts.c.title).where(posts.c.sample.is_(True))):
        if (title or {}).get("en") in SAMPLE_LATE_SEASON:
            bind.execute(posts.update().where(posts.c.id == pid).values(stages=["harvested", "maturity"]))


def downgrade() -> None:
    op.drop_column("posts", "stages")
