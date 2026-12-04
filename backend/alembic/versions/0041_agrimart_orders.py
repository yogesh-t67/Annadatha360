"""AgriMart: orders for vendors' products (a cart of pack sizes, per-vendor fulfilment, delivery district)

Revision ID: 0041
Revises: 0040
Create Date: 2026-12-05 10:00:00

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


# revision identifiers, used by Alembic.
revision: str = '0041'
down_revision: Union[str, Sequence[str], None] = '0040'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'mart_cart_items',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('farmer_id', sa.Integer(), nullable=False),
        sa.Column('variant_id', sa.Integer(), nullable=False),
        sa.Column('quantity', sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(['farmer_id'], ['farmers.id'], name=op.f('fk_mart_cart_items_farmer_id_farmers'), ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['variant_id'], ['catalog_variants.id'], name=op.f('fk_mart_cart_items_variant_id_catalog_variants'), ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_mart_cart_items')),
        sa.UniqueConstraint('farmer_id', 'variant_id', name=op.f('uq_mart_cart_items_farmer_id')),
    )
    op.create_index(op.f('ix_mart_cart_items_farmer_id'), 'mart_cart_items', ['farmer_id'])

    op.add_column('orders', sa.Column('district_code', sa.String(60), nullable=True))
    op.create_index(op.f('ix_orders_district_code'), 'orders', ['district_code'])

    op.add_column('order_items', sa.Column('variant_id', sa.Integer(), nullable=True))
    op.add_column('order_items', sa.Column('listing_id', sa.Integer(), nullable=True))
    op.add_column('order_items', sa.Column('vendor_id', sa.Integer(), nullable=True))
    op.add_column('order_items', sa.Column('category', sa.String(30), nullable=True))
    op.add_column('order_items', sa.Column('image_key', sa.String(80), nullable=True))
    op.add_column('order_items', sa.Column('fulfilment', sa.String(12), nullable=False, server_default='pending'))
    op.add_column('order_items', sa.Column('shipped_at', sa.DateTime(timezone=True), nullable=True))
    op.add_column('order_items', sa.Column('delivered_at', sa.DateTime(timezone=True), nullable=True))
    op.add_column('order_items', sa.Column('fulfil_note', sa.String(200), nullable=True))
    for col, table in (('variant_id', 'catalog_variants'), ('listing_id', 'catalog_listings'), ('vendor_id', 'vendors')):
        op.create_foreign_key(op.f(f'fk_order_items_{col}_{table}'), 'order_items', table, [col], ['id'], ondelete='SET NULL')
        op.create_index(op.f(f'ix_order_items_{col}'), 'order_items', [col])


def downgrade() -> None:
    for col, table in (('vendor_id', 'vendors'), ('listing_id', 'catalog_listings'), ('variant_id', 'catalog_variants')):
        op.drop_index(op.f(f'ix_order_items_{col}'), table_name='order_items')
        op.drop_constraint(op.f(f'fk_order_items_{col}_{table}'), 'order_items', type_='foreignkey')
    for col in ('fulfil_note', 'delivered_at', 'shipped_at', 'fulfilment', 'image_key', 'category', 'vendor_id', 'listing_id', 'variant_id'):
        op.drop_column('order_items', col)
    op.drop_index(op.f('ix_orders_district_code'), table_name='orders')
    op.drop_column('orders', 'district_code')
    op.drop_index(op.f('ix_mart_cart_items_farmer_id'), table_name='mart_cart_items')
    op.drop_table('mart_cart_items')
