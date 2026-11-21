"""crop history: fertilisers used and problems faced (crop_records) with photos (farmer_photos)

Revision ID: 0028
Revises: 0026
Create Date: 2026-11-21 12:00:00

Built on a branch without 0027 (admin-run ads, not committed yet). When both are merged, change down_revision
below to '0027' so there is one chain again.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '0028'
down_revision: Union[str, Sequence[str], None] = '0026'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        'crop_records',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('farmer_id', sa.Integer(), nullable=False),
        sa.Column('field_id', sa.Integer(), nullable=True),
        sa.Column('crop_code', sa.String(length=40), nullable=True),
        sa.Column('kind', sa.String(length=12), nullable=False),
        sa.Column('happened_on', sa.Date(), nullable=False),
        sa.Column('name', sa.String(length=120), nullable=False),
        sa.Column('quantity', sa.Numeric(precision=10, scale=2), nullable=True),
        sa.Column('unit', sa.String(length=10), nullable=True),
        sa.Column('treatment', sa.Text(), nullable=True),
        sa.Column('notes', sa.Text(), nullable=True),
        sa.Column('source', sa.String(length=10), nullable=False),
        sa.Column('diagnosis_id', sa.Integer(), nullable=True),
        sa.Column('order_item_id', sa.Integer(), nullable=True),
        sa.Column('client_id', sa.String(length=40), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.ForeignKeyConstraint(['crop_code'], ['crops.code'], name=op.f('fk_crop_records_crop_code_crops')),
        sa.ForeignKeyConstraint(['diagnosis_id'], ['diagnoses.id'], name=op.f('fk_crop_records_diagnosis_id_diagnoses'), ondelete='SET NULL'),
        sa.ForeignKeyConstraint(['farmer_id'], ['farmers.id'], name=op.f('fk_crop_records_farmer_id_farmers'), ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['field_id'], ['fields.id'], name=op.f('fk_crop_records_field_id_fields'), ondelete='SET NULL'),
        sa.ForeignKeyConstraint(['order_item_id'], ['order_items.id'], name=op.f('fk_crop_records_order_item_id_order_items'), ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_crop_records')),
        sa.UniqueConstraint('diagnosis_id', name=op.f('uq_crop_records_diagnosis_id')),
        sa.UniqueConstraint('order_item_id', name=op.f('uq_crop_records_order_item_id')),
        sa.UniqueConstraint('client_id', name=op.f('uq_crop_records_client_id')),
    )
    op.create_index(op.f('ix_crop_records_farmer_id'), 'crop_records', ['farmer_id'], unique=False)
    op.create_index(op.f('ix_crop_records_field_id'), 'crop_records', ['field_id'], unique=False)

    op.create_table(
        'farmer_photos',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('farmer_id', sa.Integer(), nullable=False),
        sa.Column('record_id', sa.Integer(), nullable=True),
        sa.Column('storage_key', sa.String(length=60), nullable=False),
        sa.Column('thumb_key', sa.String(length=60), nullable=False),
        sa.Column('width', sa.Integer(), nullable=False),
        sa.Column('height', sa.Integer(), nullable=False),
        sa.Column('bytes', sa.Integer(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.ForeignKeyConstraint(['farmer_id'], ['farmers.id'], name=op.f('fk_farmer_photos_farmer_id_farmers'), ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['record_id'], ['crop_records.id'], name=op.f('fk_farmer_photos_record_id_crop_records'), ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_farmer_photos')),
    )
    op.create_index(op.f('ix_farmer_photos_farmer_id'), 'farmer_photos', ['farmer_id'], unique=False)
    op.create_index(op.f('ix_farmer_photos_record_id'), 'farmer_photos', ['record_id'], unique=False)


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_table('farmer_photos')
    op.drop_table('crop_records')
