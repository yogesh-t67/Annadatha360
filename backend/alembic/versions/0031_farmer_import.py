"""farmer lists imported from Excel: card number, family, problems, pesticide company, Aadhaar (encrypted),
village coordinators, and the crops those lists name

Revision ID: 0031
Revises: 0030
Create Date: 2026-11-24 10:00:00

"""
from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = '0031'
down_revision: str | Sequence[str] | None = '0030'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

NEW_CROPS = [
    ("lemon", "fruit", "Lemon", "నిమ్మ"),
    ("vegetables", "vegetable", "Vegetables", "కూరగాయలు"),
    ("flowers", "commercial", "Flowers", "పూల పంటలు"),
    ("papaya", "fruit", "Papaya", "బొప్పాయి"),
    ("guava", "fruit", "Guava", "జామ"),
    ("cashew", "commercial", "Cashew", "జీడిమామిడి"),
    ("cocoa", "commercial", "Cocoa", "కోకో"),
    ("arecanut", "commercial", "Arecanut", "వక్క"),
    ("sweet_lime", "fruit", "Sweet Lime (Batavia)", "బత్తాయి"),
    ("black_pepper", "spice", "Black Pepper", "మిరియాలు"),
    ("dragon_fruit", "fruit", "Dragon Fruit", "డ్రాగన్ ఫ్రూట్"),
    ("ber", "fruit", "Ber (Jujube)", "రేగు"),
    ("green_manure", "other", "Green Manure Crops", "పచ్చిరొట్ట పంటలు"),
    ("sesame", "oilseed", "Sesame", "నువ్వులు"),
    ("foxtail_millet", "cereal", "Foxtail Millet", "కొర్రలు"),
    ("coconut", "commercial", "Coconut", "కొబ్బరి"),
]


def upgrade() -> None:
    op.create_table(
        'farmer_imports',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('filename', sa.String(200), nullable=False),
        sa.Column('district_code', sa.String(60), nullable=False),
        sa.Column('uploaded_by_id', sa.Integer(), sa.ForeignKey('erp_users.id', ondelete='SET NULL')),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.Column('rows', sa.Integer(), nullable=False),
        sa.Column('created', sa.Integer(), nullable=False),
        sa.Column('updated', sa.Integer(), nullable=False),
        sa.Column('skipped', sa.Integer(), nullable=False),
        sa.Column('errors', sa.JSON(), nullable=False),
    )
    op.create_table(
        'village_contacts',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('district', sa.String(80), nullable=False),
        sa.Column('mandal', sa.String(80), nullable=False),
        sa.Column('village', sa.String(120), nullable=False),
        sa.Column('name', sa.String(120)),
        sa.Column('phone', sa.String(16)),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.UniqueConstraint('district', 'mandal', 'village'),
    )
    op.add_column('farmers', sa.Column('village_code', sa.Integer(), nullable=True))
    op.create_index('ix_farmers_village_code', 'farmers', ['village_code'])
    op.add_column('farmers', sa.Column('card_number', sa.String(40), nullable=True))
    op.create_unique_constraint('uq_farmers_card_number', 'farmers', ['card_number'])
    op.add_column('farmers', sa.Column('family_members', sa.Integer(), nullable=True))
    op.add_column('farmers', sa.Column('problems', sa.Text(), nullable=True))
    op.add_column('farmers', sa.Column('pesticide_company', sa.String(160), nullable=True))
    op.add_column('farmers', sa.Column('aadhaar_enc', sa.Text(), nullable=True))
    op.add_column('farmers', sa.Column('aadhaar_hash', sa.String(64), nullable=True))
    op.create_index('ix_farmers_aadhaar_hash', 'farmers', ['aadhaar_hash'])
    op.add_column('farmers', sa.Column('aadhaar_valid', sa.Boolean(), nullable=True))
    op.add_column('farmers', sa.Column('source', sa.String(10), nullable=False, server_default='app'))
    op.add_column('farmers', sa.Column('import_id', sa.Integer(), nullable=True))
    op.create_foreign_key('fk_farmers_import', 'farmers', 'farmer_imports', ['import_id'], ['id'], ondelete='SET NULL')
    op.create_index('ix_farmers_district_mandal_village', 'farmers', ['district', 'mandal', 'village'])

    bind = op.get_bind()
    have = {r[0] for r in bind.execute(sa.text("SELECT code FROM crops"))}
    crops = sa.table('crops', sa.column('code', sa.String), sa.column('category', sa.String),
                     sa.column('name', sa.JSON))
    rows = [{"code": c, "category": cat, "name": {"en": en, "te": te}} for c, cat, en, te in NEW_CROPS if c not in have]
    if rows:
        op.bulk_insert(crops, rows)


def downgrade() -> None:
    op.drop_index('ix_farmers_district_mandal_village', 'farmers')
    op.drop_constraint('fk_farmers_import', 'farmers', type_='foreignkey')
    for col in ('import_id', 'source', 'aadhaar_valid'):
        op.drop_column('farmers', col)
    op.drop_index('ix_farmers_aadhaar_hash', 'farmers')
    for col in ('aadhaar_hash', 'aadhaar_enc', 'pesticide_company', 'problems', 'family_members'):
        op.drop_column('farmers', col)
    op.drop_constraint('uq_farmers_card_number', 'farmers', type_='unique')
    op.drop_column('farmers', 'card_number')
    op.drop_index('ix_farmers_village_code', 'farmers')
    op.drop_column('farmers', 'village_code')
    op.drop_table('village_contacts')
    op.drop_table('farmer_imports')
    # The added crops stay (farms may use them).
