"""crop passport: rule book, seasons for crop history entries, crops for sale and buyers' offers

Revision ID: 0030
Revises: 0029
Create Date: 2026-11-23 12:00:00

"""
from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.orm import Session

from alembic import op

revision: str = '0030'
down_revision: str | Sequence[str] | None = '0029'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def ts():
    return [
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    ]


def upgrade() -> None:
    op.create_table(
        'agro_products',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('name', sa.String(120), nullable=False, unique=True),
        sa.Column('kind', sa.String(12), nullable=False),
        sa.Column('active_ingredient', sa.String(160)),
        sa.Column('brands', sa.Text()),
        sa.Column('status', sa.String(10), nullable=False),
        sa.Column('status_note', sa.Text()),
        sa.Column('source', sa.String(300)),
        sa.Column('reviewed_at', sa.DateTime(timezone=True)),
        sa.Column('reviewed_by_id', sa.Integer(), sa.ForeignKey('erp_users.id', ondelete='SET NULL')),
        *ts(),
    )
    op.create_table(
        'product_crop_uses',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('product_id', sa.Integer(), sa.ForeignKey('agro_products.id', ondelete='CASCADE'), nullable=False,
                  index=True),
        sa.Column('crop_code', sa.String(), sa.ForeignKey('crops.code'), nullable=False, index=True),
        sa.Column('target', sa.String(160), nullable=False),
        sa.Column('dose', sa.String(160)),
        sa.Column('waiting_days', sa.Integer()),
        sa.UniqueConstraint('product_id', 'crop_code', 'target'),
    )
    op.create_table(
        'crop_tips',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('crop_code', sa.String(), sa.ForeignKey('crops.code'), nullable=False, index=True),
        sa.Column('from_day', sa.Integer(), nullable=False),
        sa.Column('to_day', sa.Integer(), nullable=False),
        sa.Column('topic', sa.String(12), nullable=False),
        sa.Column('title_en', sa.String(160), nullable=False),
        sa.Column('title_te', sa.String(300), nullable=False),
        sa.Column('body_en', sa.Text(), nullable=False),
        sa.Column('body_te', sa.Text(), nullable=False),
        sa.Column('source', sa.String(300)),
        sa.Column('reviewed_at', sa.DateTime(timezone=True)),
        sa.Column('reviewed_by_id', sa.Integer(), sa.ForeignKey('erp_users.id', ondelete='SET NULL')),
        *ts(),
    )
    op.add_column('crop_plans', sa.Column('share_token', sa.String(32), nullable=True))
    op.create_unique_constraint('uq_crop_plans_share_token', 'crop_plans', ['share_token'])
    op.add_column('crop_records', sa.Column('plan_id', sa.Integer(), nullable=True))
    op.create_foreign_key('fk_crop_records_plan', 'crop_records', 'crop_plans', ['plan_id'], ['id'],
                          ondelete='SET NULL')
    op.create_index('ix_crop_records_plan_id', 'crop_records', ['plan_id'])
    op.add_column('crop_records', sa.Column('product_id', sa.Integer(), nullable=True))
    op.create_foreign_key('fk_crop_records_product', 'crop_records', 'agro_products', ['product_id'], ['id'],
                          ondelete='SET NULL')
    op.create_table(
        'produce_listings',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('public_id', sa.String(36), nullable=False, unique=True),
        sa.Column('farmer_id', sa.Integer(), sa.ForeignKey('farmers.id', ondelete='CASCADE'), nullable=False,
                  index=True),
        sa.Column('plan_id', sa.Integer(), sa.ForeignKey('crop_plans.id', ondelete='SET NULL'), index=True),
        sa.Column('crop_code', sa.String(), sa.ForeignKey('crops.code'), nullable=False, index=True),
        sa.Column('quantity', sa.Numeric(10, 2), nullable=False),
        sa.Column('unit', sa.String(10), nullable=False),
        sa.Column('ready_on', sa.Date(), nullable=False),
        sa.Column('asking_price_paise', sa.Integer()),
        sa.Column('state', sa.String(40)),
        sa.Column('district', sa.String(80), index=True),
        sa.Column('mandal', sa.String(80)),
        sa.Column('village', sa.String(120)),
        sa.Column('notes', sa.Text()),
        sa.Column('status', sa.String(8), nullable=False, index=True),
        sa.Column('closed_at', sa.DateTime(timezone=True)),
        *ts(),
    )
    op.create_table(
        'produce_offers',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('public_id', sa.String(36), nullable=False, unique=True),
        sa.Column('listing_id', sa.Integer(), sa.ForeignKey('produce_listings.id', ondelete='CASCADE'),
                  nullable=False, index=True),
        sa.Column('vendor_id', sa.Integer(), sa.ForeignKey('vendors.id', ondelete='CASCADE'), nullable=False,
                  index=True),
        sa.Column('user_id', sa.Integer(), sa.ForeignKey('erp_users.id', ondelete='SET NULL')),
        sa.Column('price_per_unit_paise', sa.Integer(), nullable=False),
        sa.Column('quantity', sa.Numeric(10, 2), nullable=False),
        sa.Column('pickup_on', sa.Date()),
        sa.Column('message', sa.Text()),
        sa.Column('status', sa.String(10), nullable=False),
        sa.Column('responded_at', sa.DateTime(timezone=True)),
        *ts(),
    )

    # Existing entries on a farm go into a season of that farm and crop (one per farm, crop and season).
    bind = op.get_bind()
    rows = bind.execute(sa.text(
        "SELECT id, farmer_id, field_id, crop_code, happened_on FROM crop_records "
        "WHERE field_id IS NOT NULL AND crop_code IS NOT NULL ORDER BY happened_on"
    )).fetchall()
    plans: dict[tuple, int] = {}
    for rid, farmer_id, field_id, crop, happened in rows:
        m, y = happened.month, happened.year
        if 6 <= m <= 10:
            season, year = 'kharif', y
        elif m >= 11:
            season, year = 'rabi', y
        elif m <= 2:
            season, year = 'rabi', y - 1
        else:
            season, year = 'summer', y
        key = (field_id, crop, season, year)
        if key not in plans:
            plans[key] = bind.execute(sa.text(
                "INSERT INTO crop_plans (farmer_id, field_id, crop_code, season, year, status, created_at, updated_at) "
                "VALUES (:f, :fi, :c, :s, :y, 'active', now(), now()) RETURNING id"
            ), {"f": farmer_id, "fi": field_id, "c": crop, "s": season, "y": year}).scalar()
        bind.execute(sa.text("UPDATE crop_records SET plan_id = :p WHERE id = :r"), {"p": plans[key], "r": rid})

    # The starting rule book (everything marked "not reviewed").
    from app.modules.croprules.seed import seed

    session = Session(bind=bind)
    seed(session)
    session.flush()


def downgrade() -> None:
    op.drop_table('produce_offers')
    op.drop_table('produce_listings')
    op.drop_constraint('fk_crop_records_product', 'crop_records', type_='foreignkey')
    op.drop_column('crop_records', 'product_id')
    op.drop_index('ix_crop_records_plan_id', 'crop_records')
    op.drop_constraint('fk_crop_records_plan', 'crop_records', type_='foreignkey')
    op.drop_column('crop_records', 'plan_id')
    op.drop_constraint('uq_crop_plans_share_token', 'crop_plans', type_='unique')
    op.drop_column('crop_plans', 'share_token')
    op.drop_table('crop_tips')
    op.drop_table('product_crop_uses')
    op.drop_table('agro_products')
