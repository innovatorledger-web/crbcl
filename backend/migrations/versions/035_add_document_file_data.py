"""Add file_data BYTEA fallback column on documents for ephemeral container persistence.

Revision ID: 035_add_document_file_data
Revises: 034_reconcile_documents_columns
Create Date: 2026-12-21 05:25:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "035_add_document_file_data"
down_revision: str | None = "034_reconcile_documents_columns"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "documents" not in inspector.get_table_names():
        return

    cols = {c["name"] for c in inspector.get_columns("documents")}
    if "file_data" not in cols:
        op.add_column("documents", sa.Column("file_data", sa.LargeBinary(), nullable=True))


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "documents" not in inspector.get_table_names():
        return

    cols = {c["name"] for c in inspector.get_columns("documents")}
    if "file_data" in cols:
        op.drop_column("documents", "file_data")
