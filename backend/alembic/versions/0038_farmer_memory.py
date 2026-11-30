"""farmer memory: running summary + one summary per day of conversations; every Crop Diagnosis photo kept

Revision ID: 0038
Revises: 0037
Create Date: 2026-12-01 10:00:00

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


# revision identifiers, used by Alembic.
revision: str = '0038'
down_revision: Union[str, Sequence[str], None] = '0037'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'farmer_memory',
        sa.Column('farmer_id', sa.Integer(), nullable=False),
        sa.Column('summary', sa.Text(), nullable=False, server_default=''),
        sa.Column('summarized_upto_id', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.ForeignKeyConstraint(['farmer_id'], ['farmers.id'], name=op.f('fk_farmer_memory_farmer_id_farmers'), ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('farmer_id', name=op.f('pk_farmer_memory')),
    )
    op.create_table(
        'conversation_days',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('farmer_id', sa.Integer(), nullable=False),
        sa.Column('day', sa.Date(), nullable=False),
        sa.Column('summary', sa.Text(), nullable=False),
        sa.Column('questions', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.ForeignKeyConstraint(['farmer_id'], ['farmers.id'], name=op.f('fk_conversation_days_farmer_id_farmers'), ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_conversation_days')),
        sa.UniqueConstraint('farmer_id', 'day', name=op.f('uq_conversation_days_farmer_id')),
    )
    op.create_index(op.f('ix_conversation_days_farmer_id'), 'conversation_days', ['farmer_id'])
    op.add_column('farmer_photos', sa.Column('diagnosis_id', sa.Integer(), nullable=True))
    op.create_foreign_key(
        op.f('fk_farmer_photos_diagnosis_id_diagnoses'), 'farmer_photos', 'diagnoses', ['diagnosis_id'], ['id'], ondelete='SET NULL'
    )
    op.create_index(op.f('ix_farmer_photos_diagnosis_id'), 'farmer_photos', ['diagnosis_id'])


def downgrade() -> None:
    op.drop_index(op.f('ix_farmer_photos_diagnosis_id'), table_name='farmer_photos')
    op.drop_constraint(op.f('fk_farmer_photos_diagnosis_id_diagnoses'), 'farmer_photos', type_='foreignkey')
    op.drop_column('farmer_photos', 'diagnosis_id')
    op.drop_index(op.f('ix_conversation_days_farmer_id'), table_name='conversation_days')
    op.drop_table('conversation_days')
    op.drop_table('farmer_memory')
