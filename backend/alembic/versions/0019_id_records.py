"""id records (admin ID verification: everything except the full Aadhaar number)

Revision ID: 0019
Revises: 0018
Create Date: 2026-11-02 18:30:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = '0019'
down_revision: Union[str, Sequence[str], None] = '0018'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        'id_records',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('public_id', sa.String(length=36), nullable=False),
        sa.Column('full_name', sa.String(length=120), nullable=False),
        sa.Column('father_name', sa.String(length=120), nullable=True),
        sa.Column('dob', sa.String(length=10), nullable=True),
        sa.Column('gender', sa.String(length=15), nullable=True),
        sa.Column('address', sa.Text(), nullable=True),
        sa.Column('district', sa.String(length=80), nullable=True),
        sa.Column('state', sa.String(length=80), nullable=True),
        sa.Column('pincode', sa.String(length=10), nullable=True),
        sa.Column('aadhaar_last4', sa.String(length=4), nullable=True),
        sa.Column('aadhaar_check', sa.String(length=15), nullable=True),
        sa.Column('aadhaar_signed_by', sa.String(length=120), nullable=True),
        sa.Column('qr_mismatch', sa.Boolean(), nullable=False),
        sa.Column('pan_encrypted', sa.Text(), nullable=True),
        sa.Column('pan_masked', sa.String(length=10), nullable=True),
        sa.Column('photo_encrypted', sa.LargeBinary(), nullable=True),
        sa.Column('field_sources', sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), 'postgresql'), nullable=False),
        sa.Column('notes', sa.Text(), nullable=True),
        sa.Column('consent_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('created_by_id', sa.Integer(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.ForeignKeyConstraint(['created_by_id'], ['erp_users.id'], name=op.f('fk_id_records_created_by_id_erp_users'), ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_id_records')),
        sa.UniqueConstraint('public_id', name=op.f('uq_id_records_public_id')),
    )
    op.create_index(op.f('ix_id_records_full_name'), 'id_records', ['full_name'], unique=False)
    op.create_index(op.f('ix_id_records_aadhaar_last4'), 'id_records', ['aadhaar_last4'], unique=False)
    op.create_index(op.f('ix_id_records_created_by_id'), 'id_records', ['created_by_id'], unique=False)
    op.create_index(op.f('ix_id_records_created_at'), 'id_records', ['created_at'], unique=False)


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index(op.f('ix_id_records_created_at'), table_name='id_records')
    op.drop_index(op.f('ix_id_records_created_by_id'), table_name='id_records')
    op.drop_index(op.f('ix_id_records_aadhaar_last4'), table_name='id_records')
    op.drop_index(op.f('ix_id_records_full_name'), table_name='id_records')
    op.drop_table('id_records')
