"""promotions (vendors pay to show listings in the farmer app), their payments, and the rate card

Revision ID: 0020
Revises: 0019
Create Date: 2026-11-03 12:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = '0020'
down_revision: Union[str, Sequence[str], None] = '0019'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

JSON = sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), 'postgresql')


def upgrade() -> None:
    """Upgrade schema."""
    rates = op.create_table(
        'promotion_rates',
        sa.Column('placement', sa.String(length=12), nullable=False),
        sa.Column('daily_paise', sa.Integer(), nullable=False),
        sa.Column('weekly_paise', sa.Integer(), nullable=False),
        sa.Column('monthly_paise', sa.Integer(), nullable=False),
        sa.Column('updated_by_id', sa.Integer(), nullable=True),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.ForeignKeyConstraint(['updated_by_id'], ['erp_users.id'], name=op.f('fk_promotion_rates_updated_by_id_erp_users'), ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('placement', name=op.f('pk_promotion_rates')),
    )
    op.bulk_insert(rates, [
        {'placement': 'top_banner', 'daily_paise': 9900, 'weekly_paise': 59900, 'monthly_paise': 199900},
        {'placement': 'home_feed', 'daily_paise': 4900, 'weekly_paise': 29900, 'monthly_paise': 99900},
    ])

    op.create_table(
        'promotions',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('public_id', sa.String(length=36), nullable=False),
        sa.Column('vendor_id', sa.Integer(), nullable=False),
        sa.Column('listing_id', sa.Integer(), nullable=False),
        sa.Column('variant_id', sa.Integer(), nullable=True),
        sa.Column('tag', sa.String(length=8), nullable=False),
        sa.Column('headline', sa.String(length=60), nullable=True),
        sa.Column('pack_label', sa.String(length=60), nullable=False),
        sa.Column('mrp_paise', sa.Integer(), nullable=True),
        sa.Column('price_paise', sa.Integer(), nullable=False),
        sa.Column('offer_price_paise', sa.Integer(), nullable=True),
        sa.Column('placement', sa.String(length=12), nullable=False),
        sa.Column('plan', sa.String(length=8), nullable=False),
        sa.Column('quantity', sa.Integer(), nullable=False),
        sa.Column('days', sa.Integer(), nullable=False),
        sa.Column('district_codes', JSON, nullable=False),
        sa.Column('start_date', sa.Date(), nullable=False),
        sa.Column('rate_paise', sa.Integer(), nullable=False),
        sa.Column('subtotal_paise', sa.Integer(), nullable=False),
        sa.Column('discount_paise', sa.Integer(), nullable=False),
        sa.Column('gst_paise', sa.Integer(), nullable=False),
        sa.Column('total_paise', sa.Integer(), nullable=False),
        sa.Column('status', sa.String(length=16), nullable=False),
        sa.Column('starts_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('ends_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('paid_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('created_by_id', sa.Integer(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.ForeignKeyConstraint(['vendor_id'], ['vendors.id'], name=op.f('fk_promotions_vendor_id_vendors'), ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['listing_id'], ['catalog_listings.id'], name=op.f('fk_promotions_listing_id_catalog_listings'), ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['variant_id'], ['catalog_variants.id'], name=op.f('fk_promotions_variant_id_catalog_variants'), ondelete='SET NULL'),
        sa.ForeignKeyConstraint(['created_by_id'], ['erp_users.id'], name=op.f('fk_promotions_created_by_id_erp_users'), ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_promotions')),
        sa.UniqueConstraint('public_id', name=op.f('uq_promotions_public_id')),
    )
    op.create_index(op.f('ix_promotions_vendor_id'), 'promotions', ['vendor_id'], unique=False)
    op.create_index(op.f('ix_promotions_listing_id'), 'promotions', ['listing_id'], unique=False)
    op.create_index(op.f('ix_promotions_status'), 'promotions', ['status'], unique=False)
    op.create_index(op.f('ix_promotions_starts_at'), 'promotions', ['starts_at'], unique=False)
    op.create_index(op.f('ix_promotions_ends_at'), 'promotions', ['ends_at'], unique=False)

    op.create_table(
        'promotion_payments',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('public_id', sa.String(length=36), nullable=False),
        sa.Column('promotion_id', sa.Integer(), nullable=False),
        sa.Column('vendor_id', sa.Integer(), nullable=False),
        sa.Column('amount_paise', sa.Integer(), nullable=False),
        sa.Column('method', sa.String(length=12), nullable=False),
        sa.Column('method_detail', sa.String(length=80), nullable=False),
        sa.Column('gateway', sa.String(length=12), nullable=False),
        sa.Column('gateway_order_id', sa.String(length=40), nullable=False),
        sa.Column('gateway_payment_id', sa.String(length=40), nullable=False),
        sa.Column('status', sa.String(length=10), nullable=False),
        sa.Column('paid_by_id', sa.Integer(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.ForeignKeyConstraint(['promotion_id'], ['promotions.id'], name=op.f('fk_promotion_payments_promotion_id_promotions'), ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['vendor_id'], ['vendors.id'], name=op.f('fk_promotion_payments_vendor_id_vendors'), ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['paid_by_id'], ['erp_users.id'], name=op.f('fk_promotion_payments_paid_by_id_erp_users'), ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_promotion_payments')),
        sa.UniqueConstraint('public_id', name=op.f('uq_promotion_payments_public_id')),
        sa.UniqueConstraint('promotion_id', name=op.f('uq_promotion_payments_promotion_id')),
        sa.UniqueConstraint('gateway_payment_id', name=op.f('uq_promotion_payments_gateway_payment_id')),
    )
    op.create_index(op.f('ix_promotion_payments_vendor_id'), 'promotion_payments', ['vendor_id'], unique=False)


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index(op.f('ix_promotion_payments_vendor_id'), table_name='promotion_payments')
    op.drop_table('promotion_payments')
    for col in ('ends_at', 'starts_at', 'status', 'listing_id', 'vendor_id'):
        op.drop_index(op.f(f'ix_promotions_{col}'), table_name='promotions')
    op.drop_table('promotions')
    op.drop_table('promotion_rates')
