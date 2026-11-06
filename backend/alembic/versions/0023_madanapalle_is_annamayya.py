"""districts: Madanapalle is Annamayya's headquarters, not a district; move anything saved under it to Annamayya

Andhra Pradesh's December 2025 reorganisation added Polavaram and Markapuram (28 districts) and moved Annamayya's
headquarters to Madanapalle. The app had listed Madanapalle as a district of its own.

Revision ID: 0023
Revises: 0022
Create Date: 2026-11-04 10:00:00

"""
from typing import Sequence, Union

from alembic import op


# revision identifiers, used by Alembic.
revision: str = '0023'
down_revision: Union[str, Sequence[str], None] = '0022'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

OLD, NEW = 'ap-madanapalle', 'ap-annamayya'


def upgrade() -> None:
    """Upgrade schema."""
    for table, owner in (('vendor_service_areas', 'vendor_id'), ('catalog_listing_areas', 'listing_id')):
        # Already serving Annamayya too: the Madanapalle row is a duplicate.
        op.execute(
            f"DELETE FROM {table} t WHERE district_code = '{OLD}' AND EXISTS "
            f"(SELECT 1 FROM {table} o WHERE o.{owner} = t.{owner} AND o.district_code = '{NEW}')"
        )
        op.execute(f"UPDATE {table} SET district_code = '{NEW}' WHERE district_code = '{OLD}'")
    op.execute(f"UPDATE vendors SET district_code = '{NEW}' WHERE district_code = '{OLD}'")
    # Market prices and scanned ID cards keep the name as their source printed it.
    for table in ('farmers', 'service_providers', 'labour_requirements'):
        op.execute(f"UPDATE {table} SET district = 'Annamayya' WHERE district = 'Madanapalle'")
    op.execute(
        f"""UPDATE promotions SET district_codes = (
              SELECT jsonb_agg(DISTINCT CASE WHEN c = '{OLD}' THEN '{NEW}' ELSE c END)
              FROM jsonb_array_elements_text(district_codes) AS c)
            WHERE district_codes ? '{OLD}'"""
    )


def downgrade() -> None:
    """Downgrade schema."""
    # Nothing to undo: Madanapalle isn't a district.
