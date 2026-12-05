"""News and farmers' success stories for the farmer app, written in the ERP

Revision ID: 0044
Revises: 0043
Create Date: 2026-12-05 20:00:00

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = '0044'
down_revision: Union[str, Sequence[str], None] = '0043'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

JSON = sa.JSON().with_variant(postgresql.JSONB(), 'postgresql')


def upgrade() -> None:
    op.create_table(
        'posts',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('public_id', sa.String(length=36), nullable=False),
        sa.Column('kind', sa.String(length=8), nullable=False),
        sa.Column('status', sa.String(length=10), nullable=False),
        sa.Column('title', JSON, nullable=False),
        sa.Column('summary', JSON, nullable=False),
        sa.Column('body', JSON, nullable=False),
        sa.Column('image_key', sa.String(length=64), nullable=True),
        sa.Column('source_name', sa.String(length=120), nullable=True),
        sa.Column('source_url', sa.String(length=300), nullable=True),
        sa.Column('district_codes', JSON, nullable=False),
        sa.Column('crop_code', sa.String(length=40), nullable=True),
        sa.Column('farmer_name', sa.String(length=80), nullable=True),
        sa.Column('farmer_place', sa.String(length=120), nullable=True),
        sa.Column('consent_note', sa.String(length=300), nullable=True),
        sa.Column('sample', sa.Boolean(), server_default=sa.false(), nullable=False),
        sa.Column('expires_on', sa.Date(), nullable=True),
        sa.Column('published_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('created_by_id', sa.Integer(), nullable=True),
        sa.Column('updated_by_id', sa.Integer(), nullable=True),
        sa.Column('reviewed_by_id', sa.Integer(), nullable=True),
        sa.Column('reviewed_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('review_note', sa.String(length=300), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.ForeignKeyConstraint(['crop_code'], ['crops.code'], name=op.f('fk_posts_crop_code_crops'), ondelete='SET NULL'),
        sa.ForeignKeyConstraint(['created_by_id'], ['erp_users.id'], name=op.f('fk_posts_created_by_id_erp_users'), ondelete='SET NULL'),
        sa.ForeignKeyConstraint(['updated_by_id'], ['erp_users.id'], name=op.f('fk_posts_updated_by_id_erp_users'), ondelete='SET NULL'),
        sa.ForeignKeyConstraint(['reviewed_by_id'], ['erp_users.id'], name=op.f('fk_posts_reviewed_by_id_erp_users'), ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_posts')),
        sa.UniqueConstraint('public_id', name=op.f('uq_posts_public_id')),
    )
    op.create_index(op.f('ix_posts_kind'), 'posts', ['kind'], unique=False)
    op.create_index(op.f('ix_posts_status'), 'posts', ['status'], unique=False)
    op.create_index(op.f('ix_posts_published_at'), 'posts', ['published_at'], unique=False)


def downgrade() -> None:
    op.drop_index(op.f('ix_posts_published_at'), table_name='posts')
    op.drop_index(op.f('ix_posts_status'), table_name='posts')
    op.drop_index(op.f('ix_posts_kind'), table_name='posts')
    op.drop_table('posts')
