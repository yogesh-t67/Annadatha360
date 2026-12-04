"""vendor application v2: factory address for manufacturers, 'other' licence with a testing report

Revision ID: 0039
Revises: 0038
Create Date: 2026-12-04 12:00:00

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


# revision identifiers, used by Alembic.
revision: str = '0039'
down_revision: Union[str, Sequence[str], None] = '0038'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('vendors', sa.Column('is_manufacturer', sa.Boolean(), nullable=False, server_default=sa.false()))
    op.add_column('vendors', sa.Column('factory_address_line', sa.String(300), nullable=True))
    op.add_column('vendors', sa.Column('factory_state', sa.String(2), nullable=True))
    op.add_column('vendors', sa.Column('factory_district_code', sa.String(60), nullable=True))
    op.add_column('vendors', sa.Column('factory_pincode', sa.String(6), nullable=True))
    op.add_column('vendor_licences', sa.Column('other_name', sa.String(160), nullable=True))
    op.add_column('vendor_licences', sa.Column('test_report_doc_id', sa.Integer(), nullable=True))
    op.create_foreign_key(
        op.f('fk_vendor_licences_test_report_doc_id_erp_documents'),
        'vendor_licences', 'erp_documents', ['test_report_doc_id'], ['id'], ondelete='SET NULL',
    )


def downgrade() -> None:
    op.drop_constraint(op.f('fk_vendor_licences_test_report_doc_id_erp_documents'), 'vendor_licences', type_='foreignkey')
    op.drop_column('vendor_licences', 'test_report_doc_id')
    op.drop_column('vendor_licences', 'other_name')
    op.drop_column('vendors', 'factory_pincode')
    op.drop_column('vendors', 'factory_district_code')
    op.drop_column('vendors', 'factory_state')
    op.drop_column('vendors', 'factory_address_line')
    op.drop_column('vendors', 'is_manufacturer')
