"""Tests verifying the 6 promoted leadership roles, team-scope safety, and exclusion of unapproved Policy/Data/Mentor roles."""

from __future__ import annotations

import pathlib
import uuid

import pytest
from httpx import AsyncClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.security import hash_password
from app.constants.department import DEPARTMENTS
from app.constants.role import CANONICAL_ROLE_KEYS, CEO_ONLY_ROLE_KEYS, PUBLIC_SIGNUP_ROLE_KEYS
from app.constants.role_proposals import (
    EXCLUDED_UNAPPROVED_ROLE_KEYS,
    PROMOTED_APPROVED_ROLE_KEYS,
    PROPOSAL_STATUS,
    PROPOSED_ROLE_KEYS,
    PROPOSED_ROLE_PROPOSALS,
    UNRESOLVED_COHORT_POSITIONS,
)
from app.core.seed import PERMISSIONS_DATA, ROLE_PERMISSIONS_MAP, ROLES_DATA
from app.models.role import Role, UserRole
from app.models.user import User
from app.models.user_invitation import UserInvitation
from app.permissions.constants import Permissions
from app.permissions.service import PermissionService


def test_promoted_roles_active_and_excluded_roles_isolated():
    """The 6 user-approved leadership roles are active in canonical catalogs/seeds while Policy/Data/Mentor remain excluded."""
    assert PROMOTED_APPROVED_ROLE_KEYS == (
        "executive_officer",
        "cfo_executive",
        "hr_executive",
        "program_director",
        "cultural_director",
        "navigator_supervisor",
    )
    assert PROPOSED_ROLE_KEYS == ()
    assert sum(int(item["count"]) for item in UNRESOLVED_COHORT_POSITIONS) == 3

    seed_perm_values = {
        p["key"].value if hasattr(p["key"], "value") else str(p["key"])
        for p in PERMISSIONS_DATA
    }
    assert Permissions.GRANT_MANAGE.value in seed_perm_values
    assert Permissions.PROGRAM_MANAGE.value in seed_perm_values

    valid_perm_values = {p.value for p in Permissions}
    seed_role_keys = {r["key"] for r in ROLES_DATA}
    for approved_key in PROMOTED_APPROVED_ROLE_KEYS:
        assert approved_key in CANONICAL_ROLE_KEYS
        if approved_key in CEO_ONLY_ROLE_KEYS:
            assert approved_key not in PUBLIC_SIGNUP_ROLE_KEYS
        else:
            assert approved_key in PUBLIC_SIGNUP_ROLE_KEYS
        assert approved_key in seed_role_keys
        assert approved_key in ROLE_PERMISSIONS_MAP
        for perm in ROLE_PERMISSIONS_MAP[approved_key]:
            val = perm.value if hasattr(perm, "value") else str(perm)
            assert val in valid_perm_values
            assert val in seed_perm_values

    # Ensure hr_executive never bundles admin.users.manage / admin.teams.manage
    hr_exec_perms = {
        p.value if hasattr(p, "value") else str(p)
        for p in ROLE_PERMISSIONS_MAP["hr_executive"]
    }
    assert "admin.users.manage" not in hr_exec_perms
    assert "admin.teams.manage" not in hr_exec_perms

    # Ensure program_director does not bundle client.delete, hr.*, admin.*, or board_action.write
    prog_dir_perms = {
        p.value if hasattr(p, "value") else str(p)
        for p in ROLE_PERMISSIONS_MAP["program_director"]
    }
    assert "client.delete" not in prog_dir_perms
    assert "board_action.write" not in prog_dir_perms
    assert "admin.teams.manage" not in prog_dir_perms
    assert "ph.record.read" in prog_dir_perms

    for blocked_key in EXCLUDED_UNAPPROVED_ROLE_KEYS:
        assert blocked_key not in CANONICAL_ROLE_KEYS
        assert blocked_key not in PUBLIC_SIGNUP_ROLE_KEYS
        assert blocked_key not in seed_role_keys
        assert blocked_key not in ROLE_PERMISSIONS_MAP

    for expected_dept in (
        "Executive",
        "Executive Administration",
        "Finance",
        "Operations",
        "Policy",
        "Data",
        "Resources",
        "Growing Up Well - Intervention & Healing",
        "Growing Up Well - Young Adulthood",
        "Prevention",
        "Prevention - Eagle's Nest",
        "Prevention - Youth, Middle Years & Early Years Coordinators",
        "Prevention - Miyo Mahcihowin",
        "Prevention - Household Wellness",
        "Prevention - Off-Reserve Navigators",
        "Culture & Wellness",
        "Culture & Wellness - Kukom/Mushoms",
    ):
        assert expected_dept in DEPARTMENTS

    # Non-authorizing module must still never be imported by runtime auth/RBAC code
    app_dir = pathlib.Path(__file__).resolve().parents[1] / "app"
    for rel in (
        "constants/role.py",
        "core/seed.py",
        "core/permission_sync.py",
        "permissions/service.py",
        "auth/router.py",
        "auth/service.py",
        "api/v1/users.py",
    ):
        source = (app_dir / rel).read_text(encoding="utf-8")
        assert "role_proposals" not in source, f"{rel} must never import role_proposals"
    assert PROPOSAL_STATUS == "PENDING_APPROVAL"
    assert len(PROPOSED_ROLE_PROPOSALS) == 6


@pytest.mark.anyio
async def test_promoted_roles_are_assignable_team_scoped_and_excluded_roles_stay_blocked(
    client: AsyncClient,
    db_session: AsyncSession,
    seed_roles_and_permissions,
    it_admin_user: dict,
):
    """Approved leadership roles appear in /users/roles, do not bypass team isolation, and excluded roles stay rejected."""
    catalog_res = await client.get("/api/v1/users/roles", headers=it_admin_user["headers"])
    assert catalog_res.status_code == 200
    returned_keys = {item["key"] for item in catalog_res.json()}

    for approved_key in PROMOTED_APPROVED_ROLE_KEYS:
        if approved_key in CEO_ONLY_ROLE_KEYS:
            assert approved_key not in returned_keys
        else:
            assert approved_key in returned_keys
        existing_role = (await db_session.execute(select(Role).where(Role.key == approved_key))).scalars().first()
        if not existing_role:
            db_session.add(
                Role(
                    key=approved_key,
                    name=approved_key.replace("_", " ").title(),
                    is_system=True,
                    is_active=True,
                )
            )
    await db_session.commit()
    for blocked_key in EXCLUDED_UNAPPROVED_ROLE_KEYS:
        assert blocked_key not in returned_keys

    # Create a user with program_director and verify it does NOT trigger None all-team bypass
    pd_email = f"pd.scoped.{uuid.uuid4().hex[:8]}@crbcl.ca"
    pd_res = await client.post(
        "/api/v1/users",
        json={
            "email": pd_email,
            "password": "FixturePassword!123",
            "full_name": "Scoped Program Director",
            "department": "Prevention",
            "position": "Director of Prevention",
            "role_keys": ["program_director"],
        },
        headers=it_admin_user["headers"],
    )
    assert pd_res.status_code == 201
    pd_body = pd_res.json()
    assert pd_body["roles"] == ["program_director"]
    assert pd_body["team_access"] == []

    perm_service = PermissionService(db_session)
    accessible_teams = await perm_service.get_user_accessible_team_ids(uuid.UUID(pd_body["id"]))
    assert accessible_teams == set()

    cw_role = (await db_session.execute(select(Role).where(Role.key == "caseworker"))).scalars().first()
    assert cw_role is not None

    existing_user = User(
        email=f"proposal.target.{uuid.uuid4().hex[:8]}@crbcl.ca",
        email_normalized="",
        password_hash=hash_password("FixturePassword!123"),
        full_name="Existing Target User",
        department="Operations",
        is_active=True,
        is_verified=True,
    )
    existing_user.email_normalized = existing_user.email.lower()
    db_session.add(existing_user)
    await db_session.flush()
    db_session.add(UserRole(user_id=existing_user.id, role_id=cw_role.id))

    pending_user = User(
        email=f"proposal.pending.{uuid.uuid4().hex[:8]}@crbcl.ca",
        email_normalized="",
        password_hash=hash_password("FixturePassword!123"),
        full_name="Pending Target User",
        department="Operations",
        is_active=False,
        is_verified=False,
    )
    pending_user.email_normalized = pending_user.email.lower()
    db_session.add(pending_user)
    await db_session.commit()

    for blocked_key in EXCLUDED_UNAPPROVED_ROLE_KEYS:
        signup_email = f"signup.{blocked_key}.{uuid.uuid4().hex[:8]}@crbcl.ca"
        signup_res = await client.post(
            "/api/v1/auth/register",
            json={
                "email": signup_email,
                "password": "FixturePassword!123",
                "first_name": "Draft",
                "last_name": "Attempt",
                "department": "Resource Team",
                "requested_role": blocked_key,
            },
        )
        assert signup_res.status_code == 400
        assert signup_res.json()["error"]["code"] == "INVALID_ROLE"
        assert (
            await db_session.execute(select(User).where(User.email_normalized == signup_email))
        ).scalars().first() is None

        create_email = f"create.{blocked_key}.{uuid.uuid4().hex[:8]}@crbcl.ca"
        create_res = await client.post(
            "/api/v1/users",
            json={
                "email": create_email,
                "password": "FixturePassword!123",
                "full_name": "Draft Create Attempt",
                "department": "Operations",
                "role_keys": [blocked_key],
            },
            headers=it_admin_user["headers"],
        )
        assert create_res.status_code in (400, 422)
        assert (
            await db_session.execute(select(User).where(User.email_normalized == create_email))
        ).scalars().first() is None

        patch_keys_res = await client.patch(
            f"/api/v1/users/{existing_user.id}",
            json={"role_keys": [blocked_key]},
            headers=it_admin_user["headers"],
        )
        assert patch_keys_res.status_code in (400, 422)

        patch_single_res = await client.patch(
            f"/api/v1/users/{existing_user.id}",
            json={"role": blocked_key},
            headers=it_admin_user["headers"],
        )
        assert patch_single_res.status_code in (400, 422)

        approve_res = await client.patch(
            f"/api/v1/users/{pending_user.id}/approve",
            params={"role_key": blocked_key},
            headers=it_admin_user["headers"],
        )
        assert approve_res.status_code == 400
        assert approve_res.json()["error"]["code"] == "INVALID_ROLE"

        invite_count_before = int(
            (await db_session.execute(select(func.count(UserInvitation.id)))).scalar() or 0
        )
        invite_email = f"invite.{blocked_key}.{uuid.uuid4().hex[:8]}@crbcl.ca"
        invite_res = await client.post(
            "/api/v1/users/invitations",
            json={
                "email": invite_email,
                "full_name": "Draft Invite Attempt",
                "department": "Operations",
                "position": "Chief Financial Officer",
                "role_keys": [blocked_key],
            },
            headers=it_admin_user["headers"],
        )
        assert invite_res.status_code in (400, 422)
        assert (
            await db_session.execute(select(User).where(User.email_normalized == invite_email))
        ).scalars().first() is None
        invite_count_after = int(
            (await db_session.execute(select(func.count(UserInvitation.id)))).scalar() or 0
        )
        assert invite_count_after == invite_count_before
