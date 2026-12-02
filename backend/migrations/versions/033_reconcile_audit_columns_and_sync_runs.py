"""Reconcile missing AuditMixin/version columns and integration_sync_runs table.

Revision ID: 033_reconcile_audit_columns_and_sync_runs
Revises: 032_user_position_and_invitations
Create Date: 2026-12-02 11:35:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "033_reconcile_audit_columns_and_sync_runs"
down_revision: str | None = "032_user_position_and_invitations"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

AUDIT_AND_VERSION_TABLES: tuple[str, ...] = (
    "asset_assignments",
    "donations",
    "donors",
    "employee_certifications",
    "employees",
    "facilities",
    "facility_inspections",
    "facility_work_orders",
    "fundraising_campaigns",
    "housing_occupancies",
    "housing_units",
    "it_assets",
    "volunteer_applications",
    "volunteer_assignments",
    "volunteer_hours",
    "volunteers",
)

VERSION_ONLY_TABLES: tuple[str, ...] = (
    "caregiver_supports",
    "caregiver_trainings",
    "resource_complaints",
    "resource_home_monitorings",
    "resource_recruitment_applicants",
    "resource_recruitment_history",
    "resource_recruitments",
)


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = set(inspector.get_table_names())

    if "integration_sync_runs" not in existing_tables:
        op.create_table(
            "integration_sync_runs",
            sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
            sa.Column("provider_key", sa.String(length=50), nullable=False),
            sa.Column("sync_type", sa.String(length=50), nullable=False),
            sa.Column("status", sa.String(length=30), nullable=False, server_default="SUCCESS"),
            sa.Column("items_processed", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("items_failed", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("error_summary", sa.Text(), nullable=True),
            sa.Column("started_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
            sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        )
        op.create_index("ix_integration_sync_runs_provider_key", "integration_sync_runs", ["provider_key"])

    for table_name in AUDIT_AND_VERSION_TABLES:
        if table_name not in existing_tables:
            continue
        cols = {c["name"] for c in inspector.get_columns(table_name)}
        if "created_by" not in cols:
            op.add_column(table_name, sa.Column("created_by", postgresql.UUID(as_uuid=True), nullable=True))
        if "updated_by" not in cols:
            op.add_column(table_name, sa.Column("updated_by", postgresql.UUID(as_uuid=True), nullable=True))
        if "version" not in cols:
            op.add_column(
                table_name,
                sa.Column("version", sa.Integer(), nullable=False, server_default="1"),
            )

    for table_name in VERSION_ONLY_TABLES:
        if table_name not in existing_tables:
            continue
        cols = {c["name"] for c in inspector.get_columns(table_name)}
        if "version" not in cols:
            op.add_column(
                table_name,
                sa.Column("version", sa.Integer(), nullable=False, server_default="1"),
            )


def downgrade() -> None:
    pass
