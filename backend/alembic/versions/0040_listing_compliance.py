"""product compliance: label image, product licence number, state marketing approval, quality report

Revision ID: 0040
Revises: 0039
Create Date: 2026-12-04 15:00:00

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


# revision identifiers, used by Alembic.
revision: str = '0040'
down_revision: Union[str, Sequence[str], None] = '0039'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('catalog_listings', sa.Column('label_image_key', sa.String(80), nullable=True))
    op.add_column('catalog_listings', sa.Column('product_licence_number', sa.String(60), nullable=True))
    op.add_column('catalog_listings', sa.Column('marketing_approval_doc_id', sa.Integer(), nullable=True))
    op.add_column('catalog_listings', sa.Column('quality_report_doc_id', sa.Integer(), nullable=True))
    for col in ('marketing_approval_doc_id', 'quality_report_doc_id'):
        op.create_foreign_key(
            op.f(f'fk_catalog_listings_{col}_erp_documents'), 'catalog_listings', 'erp_documents', [col], ['id'],
            ondelete='SET NULL',
        )


def downgrade() -> None:
    for col in ('quality_report_doc_id', 'marketing_approval_doc_id'):
        op.drop_constraint(op.f(f'fk_catalog_listings_{col}_erp_documents'), 'catalog_listings', type_='foreignkey')
        op.drop_column('catalog_listings', col)
    op.drop_column('catalog_listings', 'product_licence_number')
    op.drop_column('catalog_listings', 'label_image_key')
