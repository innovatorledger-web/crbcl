"""Reconcile missing policy/access-control columns on documents table.

Revision ID: 034_reconcile_documents_columns
Revises: 033_reconcile_audit_columns_and_sync_runs
Create Date: 2026-12-19 22:15:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "034_reconcile_documents_columns"
down_revision: str | None = "033_reconcile_audit_columns_and_sync_runs"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "documents" not in inspector.get_table_names():
        return

    cols = {c["name"] for c in inspector.get_columns("documents")}

    if "title" not in cols:
        op.add_column("documents", sa.Column("title", sa.String(length=255), nullable=False, server_default=""))
    if "category" not in cols:
        op.add_column(
            "documents", sa.Column("category", sa.String(length=100), nullable=False, server_default="General")
        )
    if "team_id" not in cols:
        op.add_column("documents", sa.Column("team_id", postgresql.UUID(as_uuid=True), nullable=True))
        op.create_index("ix_documents_team_id", "documents", ["team_id"])
    if "access_mode" not in cols:
        op.add_column(
            "documents", sa.Column("access_mode", sa.String(length=50), nullable=False, server_default="INHERIT")
        )
    if "allowed_roles" not in cols:
        op.add_column("documents", sa.Column("allowed_roles", postgresql.JSONB(), nullable=True))
    if "allowed_user_ids" not in cols:
        op.add_column("documents", sa.Column("allowed_user_ids", postgresql.JSONB(), nullable=True))
    if "restricted_roles" not in cols:
        op.add_column("documents", sa.Column("restricted_roles", postgresql.JSONB(), nullable=True))
    if "restricted_user_ids" not in cols:
        op.add_column("documents", sa.Column("restricted_user_ids", postgresql.JSONB(), nullable=True))
    if "document_content" not in cols:
        op.add_column("documents", sa.Column("document_content", sa.Text(), nullable=True))
    if "is_confidential" not in cols:
        op.add_column(
            "documents",
            sa.Column("is_confidential", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "documents" not in inspector.get_table_names():
        return

    cols = {c["name"] for c in inspector.get_columns("documents")}
    for col in (
        "is_confidential",
        "document_content",
        "restricted_user_ids",
        "restricted_roles",
        "allowed_user_ids",
        "allowed_roles",
        "access_mode",
        "team_id",
        "category",
        "title",
    ):
        if col in cols:
            if col == "team_id":
                op.drop_index("ix_documents_team_id", table_name="documents")
            op.drop_column("documents", col)
