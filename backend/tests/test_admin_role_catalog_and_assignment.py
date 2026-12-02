"""Tests for authoritative admin role catalog, assignment, authorization, and public signup boundaries."""

from __future__ import annotations

import uuid

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.security import create_access_token, hash_password
import app.constants.role as role_constants
from app.constants.role import (
    CANONICAL_ROLE_KEYS,
    CANONICAL_ROLES,
    PUBLIC_SIGNUP_ROLE_KEYS,
)
from app.core.seed import PERMISSIONS_DATA, ROLE_PERMISSIONS_MAP
from app.models.role import Permission, Role, RolePermission, UserRole
from app.models.user import User, UserPreference
from app.services.email_service import EmailService

APPROVED_ROLE_KEYS = (
    "ceo",
    "executive_director",
    "director_manager",
    "supervisor",
    "caseworker",
    "case_aide",
    "finance_staff",
    "hr_staff",
    "it_admin",
    "cultural_worker",
    "clinical_staff",
    "external_worker",
    "resource_director",
    "resource_supervisor",
    "resource_worker",
    "front_desk",
    "board_member",
    "navigator",
    "office_coordinator",
    "executive_officer",
    "cfo_executive",
    "hr_executive",
    "program_director",
    "cultural_director",
    "navigator_supervisor",
    "executive_assistant",
)
CEO_ONLY_ROLE_KEYS = ("executive_officer", "executive_assistant")
ADMIN_APPROVED_ROLE_KEYS = tuple(k for k in APPROVED_ROLE_KEYS if k not in CEO_ONLY_ROLE_KEYS)
UNAPPROVED_EXTRA_ROLE_KEYS = (
    "policy_staff",
    "policy_analyst",
    "policy_manager",
    "mentor",
    "coordinator",
    "admin_assistant",
    "communications",
    "operations_staff",
)


async def _create_user_with_optional_role(
    db_session: AsyncSession,
    *,
    role_key: str | None,
    email: str,
    full_name: str,
    department: str | None = None,
    is_active: bool = True,
    is_verified: bool = True,
) -> dict:
    """Create a synthetic test user, ensuring any requested role/permissions exist in the test DB."""
    if role_key is not None:
        role_res = await db_session.execute(select(Role).where(Role.key == role_key))
        role = role_res.scalars().first()
        if not role:
            role = Role(key=role_key, name=role_key.replace("_", " ").title(), is_system=True, is_active=True)
            db_session.add(role)
            await db_session.flush()

        for perm in ROLE_PERMISSIONS_MAP.get(role_key, []):
            perm_key = perm.value if hasattr(perm, "value") else str(perm)
            perm_res = await db_session.execute(select(Permission).where(Permission.key == perm_key))
            perm_obj = perm_res.scalars().first()
            if not perm_obj:
                perm_meta = next((p for p in PERMISSIONS_DATA if p["key"] == perm_key), None)
                perm_obj = Permission(
                    key=perm_key,
                    name=perm_meta["name"] if perm_meta else perm_key,
                    category=perm_meta["category"] if perm_meta else "test",
                )
                db_session.add(perm_obj)
                await db_session.flush()

            rp_res = await db_session.execute(
                select(RolePermission).where(
                    RolePermission.role_id == role.id,
                    RolePermission.permission_id == perm_obj.id,
                )
            )
            if not rp_res.scalars().first():
                db_session.add(RolePermission(role_id=role.id, permission_id=perm_obj.id))
        await db_session.flush()
    else:
        role = None

    user = User(
        email=email,
        email_normalized=email.strip().lower(),
        password_hash=hash_password("FixturePass!123"),
        full_name=full_name,
        department=department,
        is_active=is_active,
        is_verified=is_verified,
    )
    db_session.add(user)
    await db_session.flush()

    user_id = user.id
    if role is not None:
        db_session.add(UserRole(user_id=user_id, role_id=role.id))
    await db_session.commit()

    token = create_access_token(user_id)
    return {"user": user, "user_id": user_id, "token": token, "headers": {"Authorization": f"Bearer {token}"}}


async def _get_db_role_keys(db_session: AsyncSession, user_id: uuid.UUID) -> list[str]:
    res = await db_session.execute(
        select(Role.key)
        .join(UserRole, UserRole.role_id == Role.id)
        .where(UserRole.user_id == user_id)
    )
    return sorted(res.scalars().all())


async def _get_requested_role(db_session: AsyncSession, user_id: uuid.UUID) -> str | None:
    res = await db_session.execute(
        select(UserPreference.value).where(
            UserPreference.user_id == user_id,
            UserPreference.key == "requested_role",
        )
    )
    return res.scalar_one_or_none()


@pytest.mark.anyio
async def test_admin_role_catalog_matches_canonical_roles_for_authorized_admins(
    client: AsyncClient,
    db_session: AsyncSession,
    seed_roles_and_permissions,
    it_admin_user: dict,
    executive_director_user: dict,
):
    """Authorized admins (IT Admin, Executive Director, CEO) receive the full canonical role catalog."""
    ceo_user = await _create_user_with_optional_role(
        db_session,
        role_key="ceo",
        email=f"fixture.ceo.{uuid.uuid4().hex[:8]}@crbcl.ca",
        full_name="Fixture CEO",
    )

    expected_keys = [str(r["key"]) for r in CANONICAL_ROLES if str(r["key"]) not in CEO_ONLY_ROLE_KEYS]
    expected_labels = [str(r["label"]) for r in CANONICAL_ROLES if str(r["key"]) not in CEO_ONLY_ROLE_KEYS]
    assert len(CANONICAL_ROLES) == 26
    assert len(expected_keys) == 24
    assert tuple(expected_keys) == ADMIN_APPROVED_ROLE_KEYS
    assert PUBLIC_SIGNUP_ROLE_KEYS == frozenset(ADMIN_APPROVED_ROLE_KEYS)
    assert not hasattr(role_constants, "ADMIN_ONLY_ROLE_KEYS")
    assert not hasattr(role_constants, "POLICY_ROLE_KEYS")

    seeded_keys = set((await db_session.execute(select(Role.key))).scalars().all())
    for extra_key in UNAPPROVED_EXTRA_ROLE_KEYS:
        assert extra_key not in CANONICAL_ROLE_KEYS
        assert extra_key not in PUBLIC_SIGNUP_ROLE_KEYS
        assert extra_key not in ROLE_PERMISSIONS_MAP
        assert extra_key not in seeded_keys

    for actor in (it_admin_user, executive_director_user, ceo_user):
        res = await client.get("/api/v1/users/roles", headers=actor["headers"])
        assert res.status_code == 200
        items = res.json()
        assert [item["key"] for item in items] == expected_keys
        assert [item["label"] for item in items] == expected_labels
        assert all(not item.get("department_restrictions") for item in items)

    # Deactivating a DB role excludes it from the catalog and blocks new assignment
    ext_res = await db_session.execute(select(Role).where(Role.key == "external_worker"))
    ext_role = ext_res.scalars().first()
    if not ext_role:
        ext_role = Role(key="external_worker", name="External Worker", is_system=True, is_active=True)
        db_session.add(ext_role)
        await db_session.flush()
    ext_role.is_active = False
    await db_session.commit()

    after_res = await client.get("/api/v1/users/roles", headers=it_admin_user["headers"])
    assert after_res.status_code == 200
    after_keys = [item["key"] for item in after_res.json()]
    assert "external_worker" not in after_keys
    assert len(after_keys) == len(expected_keys) - 1

    inactive_create = await client.post(
        "/api/v1/users",
        json={
            "email": f"inactive.role.{uuid.uuid4().hex[:8]}@crbcl.ca",
            "password": "FixturePassword!123",
            "full_name": "Inactive Role Target",
            "department": "Policy & Data",
            "role_keys": ["external_worker"],
        },
        headers=it_admin_user["headers"],
    )
    assert inactive_create.status_code == 400
    assert inactive_create.json()["error"]["code"] == "INVALID_ROLE"


@pytest.mark.anyio
async def test_unauthorized_users_cannot_retrieve_or_assign_admin_roles(
    client: AsyncClient,
    db_session: AsyncSession,
    seed_roles_and_permissions,
    caseworker_user: dict,
    supervisor_user: dict,
    hr_user: dict,
    board_member_user: dict,
):
    """Unauthenticated callers, staff roles, board members, and HR without ADMIN_ROLES_MANAGE cannot list or assign roles."""
    unauth = await client.get("/api/v1/users/roles")
    assert unauth.status_code == 401

    pending = await _create_user_with_optional_role(
        db_session,
        role_key=None,
        email=f"pending.unauth.{uuid.uuid4().hex[:8]}@crbcl.ca",
        full_name="Pending Staff Fixture",
        department="Policy & Data",
        is_active=False,
        is_verified=False,
    )

    for caller in (caseworker_user, supervisor_user, board_member_user, hr_user):
        list_res = await client.get("/api/v1/users/roles", headers=caller["headers"])
        assert list_res.status_code == 403
        assert list_res.json()["error"]["code"] == "PERMISSION_DENIED"

        create_res = await client.post(
            "/api/v1/users",
            json={
                "email": f"blocked.create.{uuid.uuid4().hex[:8]}@crbcl.ca",
                "password": "FixturePassword!123",
                "full_name": "Blocked Create",
                "department": "Policy & Data",
                "role_keys": ["caseworker"],
            },
            headers=caller["headers"],
        )
        assert create_res.status_code == 403
        assert create_res.json()["error"]["code"] == "PERMISSION_DENIED"

        patch_res = await client.patch(
            f"/api/v1/users/{caseworker_user['user'].id}",
            json={"role_keys": ["supervisor"]},
            headers=caller["headers"],
        )
        assert patch_res.status_code == 403
        assert patch_res.json()["error"]["code"] == "PERMISSION_DENIED"

        approve_res = await client.patch(
            f"/api/v1/users/{pending['user_id']}/approve?role_key=caseworker",
            headers=caller["headers"],
        )
        assert approve_res.status_code == 403
        assert approve_res.json()["error"]["code"] == "PERMISSION_DENIED"

    # HR retains non-role user management (ADMIN_USERS_MANAGE without ADMIN_ROLES_MANAGE)
    hr_profile_patch = await client.patch(
        f"/api/v1/users/{caseworker_user['user'].id}",
        json={"full_name": "HR Updated Non-Role Name"},
        headers=hr_user["headers"],
    )
    assert hr_profile_patch.status_code == 200
    assert hr_profile_patch.json()["full_name"] == "HR Updated Non-Role Name"
    assert await _get_db_role_keys(db_session, caseworker_user["user"].id) == ["caseworker"]


@pytest.mark.anyio
async def test_admin_assigns_caseworker_and_supervisor_for_policy_and_data_independently(
    client: AsyncClient,
    db_session: AsyncSession,
    seed_roles_and_permissions,
    it_admin_user: dict,
):
    """Caseworker, supervisor, and other canonical roles can be assigned for Policy & Data and remain separate from department."""
    cw_email = f"policy.cw.{uuid.uuid4().hex[:8]}@crbcl.ca"
    cw_res = await client.post(
        "/api/v1/users",
        json={
            "email": cw_email,
            "password": "FixturePassword!123",
            "full_name": "Policy Caseworker Fixture",
            "department": "Policy & Data",
            "role_keys": ["caseworker"],
            "team_access": [],
        },
        headers=it_admin_user["headers"],
    )
    assert cw_res.status_code == 201
    cw_data = cw_res.json()
    assert cw_data["department"] == "Policy & Data"
    assert cw_data["roles"] == ["caseworker"]

    sup_email = f"policy.sup.{uuid.uuid4().hex[:8]}@crbcl.ca"
    sup_res = await client.post(
        "/api/v1/users",
        json={
            "email": sup_email,
            "password": "FixturePassword!123",
            "full_name": "Policy Supervisor Fixture",
            "department": "Policy & Data",
            "role_keys": ["supervisor"],
            "team_access": [],
        },
        headers=it_admin_user["headers"],
    )
    assert sup_res.status_code == 201
    sup_data = sup_res.json()
    assert sup_data["department"] == "Policy & Data"
    assert sup_data["roles"] == ["supervisor"]

    # Department optional / null remains independent
    no_dept_res = await client.post(
        "/api/v1/users",
        json={
            "email": f"nodept.cw.{uuid.uuid4().hex[:8]}@crbcl.ca",
            "password": "FixturePassword!123",
            "full_name": "No Dept Caseworker Fixture",
            "department": None,
            "role_keys": ["caseworker"],
        },
        headers=it_admin_user["headers"],
    )
    assert no_dept_res.status_code == 201
    assert no_dept_res.json()["department"] is None
    assert no_dept_res.json()["roles"] == ["caseworker"]

    # Changing role preserves department; changing department preserves role
    role_patch = await client.patch(
        f"/api/v1/users/{cw_data['id']}",
        json={"role_keys": ["supervisor"]},
        headers=it_admin_user["headers"],
    )
    assert role_patch.status_code == 200
    assert role_patch.json()["roles"] == ["supervisor"]
    assert role_patch.json()["department"] == "Policy & Data"

    dept_patch = await client.patch(
        f"/api/v1/users/{cw_data['id']}",
        json={"department": "Human Resources"},
        headers=it_admin_user["headers"],
    )
    assert dept_patch.status_code == 200
    assert dept_patch.json()["department"] == "Human Resources"
    assert dept_patch.json()["roles"] == ["supervisor"]

    # Pending user approval assigns exact canonical role key
    pending = await _create_user_with_optional_role(
        db_session,
        role_key=None,
        email=f"pending.approve.{uuid.uuid4().hex[:8]}@crbcl.ca",
        full_name="Pending Approval Fixture",
        department="Policy & Data",
        is_active=False,
        is_verified=False,
    )
    approve_res = await client.patch(
        f"/api/v1/users/{pending['user_id']}/approve?role_key=caseworker",
        headers=it_admin_user["headers"],
    )
    assert approve_res.status_code == 200
    approved = approve_res.json()
    assert approved["is_active"] is True
    assert approved["is_verified"] is True
    assert approved["roles"] == ["caseworker"]


@pytest.mark.anyio
async def test_backend_rejects_invalid_unsupported_and_empty_role_keys(
    client: AsyncClient,
    db_session: AsyncSession,
    seed_roles_and_permissions,
    it_admin_user: dict,
):
    """Backend rejects invalid, custom/invented policy, legacy 'admin', and empty role keys across all mutation endpoints."""
    target = await _create_user_with_optional_role(
        db_session,
        role_key="caseworker",
        email=f"target.valid.{uuid.uuid4().hex[:8]}@crbcl.ca",
        full_name="Target Valid Caseworker",
        department="Policy & Data",
    )
    target_user_id = target["user"].id

    pending = await _create_user_with_optional_role(
        db_session,
        role_key=None,
        email=f"pending.reject.{uuid.uuid4().hex[:8]}@crbcl.ca",
        full_name="Pending Reject Fixture",
        department="Policy & Data",
        is_active=False,
        is_verified=False,
    )
    pending_user_id = pending["user"].id

    # Omitting role_key on /approve must be rejected (no silent default)
    missing_role_approve = await client.patch(
        f"/api/v1/users/{pending_user_id}/approve",
        headers=it_admin_user["headers"],
    )
    assert missing_role_approve.status_code == 422
    refreshed_unapproved = await db_session.get(User, pending_user_id)
    assert refreshed_unapproved is not None and refreshed_unapproved.is_verified is False
    assert await _get_db_role_keys(db_session, pending_user_id) == []

    for bad_role in ("bogus_role", "custom_role", "unknown_role", "admin", "policy_staff", "policy_analyst", "policy_manager", "mentor", ""):
        bad_email = f"invalid.{uuid.uuid4().hex[:8]}@crbcl.ca"
        create_res = await client.post(
            "/api/v1/users",
            json={
                "email": bad_email,
                "password": "FixturePassword!123",
                "full_name": "Invalid Role Attempt",
                "department": "Policy & Data",
                "role_keys": [bad_role],
            },
            headers=it_admin_user["headers"],
        )
        assert create_res.status_code in (400, 422)

        user_check = await db_session.execute(select(User).where(User.email_normalized == bad_email))
        assert user_check.scalars().first() is None

        patch_keys_res = await client.patch(
            f"/api/v1/users/{target_user_id}",
            json={"role_keys": [bad_role]},
            headers=it_admin_user["headers"],
        )
        assert patch_keys_res.status_code in (400, 422)
        assert await _get_db_role_keys(db_session, target_user_id) == ["caseworker"]

        patch_single_res = await client.patch(
            f"/api/v1/users/{target_user_id}",
            json={"role": bad_role},
            headers=it_admin_user["headers"],
        )
        assert patch_single_res.status_code in (400, 422)
        assert await _get_db_role_keys(db_session, target_user_id) == ["caseworker"]

        approve_res = await client.patch(
            f"/api/v1/users/{pending_user_id}/approve",
            params={"role_key": bad_role},
            headers=it_admin_user["headers"],
        )
        assert approve_res.status_code in (400, 422)
        refreshed_pending = await db_session.get(User, pending_user_id)
        assert refreshed_pending is not None and refreshed_pending.is_active is False
        assert await _get_db_role_keys(db_session, pending_user_id) == []

    empty_create = await client.post(
        "/api/v1/users",
        json={
            "email": f"empty.role.{uuid.uuid4().hex[:8]}@crbcl.ca",
            "password": "FixturePassword!123",
            "full_name": "Empty Role Attempt",
            "department": "Policy & Data",
            "role_keys": [],
        },
        headers=it_admin_user["headers"],
    )
    assert empty_create.status_code in (400, 422)

    empty_patch = await client.patch(
        f"/api/v1/users/{target_user_id}",
        json={"role_keys": []},
        headers=it_admin_user["headers"],
    )
    assert empty_patch.status_code in (400, 422)
    assert await _get_db_role_keys(db_session, target_user_id) == ["caseworker"]

    # Dashboard Control workspace role updates also reject unsupported/empty role keys
    dash_list = await client.get("/api/v1/admin/dashboards", headers=it_admin_user["headers"])
    assert dash_list.status_code == 200
    workspaces = dash_list.json()
    assert len(workspaces) > 0
    workspace_key = workspaces[0]["key"]

    for bad_payload in ({"role_keys": ["invalid_custom_role"]}, {"role_keys": ["bogus_role"]}, {"role_keys": []}):
        bad_dash = await client.patch(
            f"/api/v1/admin/dashboards/{workspace_key}/roles",
            json=bad_payload,
            headers=it_admin_user["headers"],
        )
        assert bad_dash.status_code == 400
        assert bad_dash.json()["error"]["code"] == "INVALID_ROLE_UPDATE"


@pytest.mark.anyio
async def test_public_signup_validates_requested_role_and_rejects_policy_or_custom_roles(
    client: AsyncClient,
    db_session: AsyncSession,
    seed_roles_and_permissions,
    it_admin_user: dict,
):
    """Public self-registration records requested_role as pending for all 24 non-CEO-only roles, grants zero access, and rejects forged fields or Policy & Data."""
    assert PUBLIC_SIGNUP_ROLE_KEYS == frozenset(ADMIN_APPROVED_ROLE_KEYS)
    for blocked_key in (*UNAPPROVED_EXTRA_ROLE_KEYS, *CEO_ONLY_ROLE_KEYS):
        assert blocked_key not in PUBLIC_SIGNUP_ROLE_KEYS

    # 1. All 24 non-CEO-only canonical roles can be publicly requested (request-only, zero roles/access granted)
    for role_key in ADMIN_APPROVED_ROLE_KEYS:
        req_email = f"signup.{role_key}.{uuid.uuid4().hex[:8]}@crbcl.ca"
        reg_res = await client.post(
            "/api/v1/auth/register",
            json={
                "email": req_email,
                "password": "FixturePassword!123",
                "first_name": "Pending",
                "last_name": "Requester",
                "department": "Resource Team",
                "requested_role": role_key,
            },
        )
        assert reg_res.status_code == 200, f"Public signup failed for approved role '{role_key}': {reg_res.text}"
        reg_payload = reg_res.json()
        assert reg_payload["success"] is True
        assert reg_payload["email"] == req_email
        assert "user" not in reg_payload
        assert "access_token" not in reg_payload

        created_user = (
            await db_session.execute(select(User).where(User.email_normalized == req_email))
        ).scalars().one()
        assert created_user.is_verified is False
        assert await _get_requested_role(db_session, created_user.id) == role_key
        assert await _get_db_role_keys(db_session, created_user.id) == []
        extra_prefs = (
            await db_session.execute(
                select(UserPreference).where(
                    UserPreference.user_id == created_user.id,
                    UserPreference.key.in_(["role", "team_access"]),
                )
            )
        ).scalars().all()
        assert extra_prefs == []

    # 2. Public registration with Nursing or Therapy department choices succeeds as pending request
    nursing_email = f"signup.nurse.{uuid.uuid4().hex[:8]}@crbcl.ca"
    nursing_res = await client.post(
        "/api/v1/auth/register",
        json={
            "email": nursing_email,
            "password": "FixturePassword!123",
            "first_name": "Nurse",
            "last_name": "Staff",
            "department": "Nursing",
            "requested_role": "clinical_staff",
        },
    )
    assert nursing_res.status_code == 200
    nursing_user = (
        await db_session.execute(select(User).where(User.email_normalized == nursing_email))
    ).scalars().one()
    assert nursing_user.department == "Nursing"
    assert await _get_requested_role(db_session, nursing_user.id) == "clinical_staff"
    assert await _get_db_role_keys(db_session, nursing_user.id) == []

    # 3. Requesting elevated role (even with 'admin' in email) + OTP verification still grants zero roles/team_access/endpoints
    admin_req_email = f"signup.reqadmin.{uuid.uuid4().hex[:8]}@crbcl.ca"
    admin_req_res = await client.post(
        "/api/v1/auth/register",
        json={
            "email": admin_req_email,
            "password": "FixturePassword!123",
            "first_name": "Board",
            "last_name": "Requester",
            "department": "Resource Team",
            "requested_role": "it_admin",
        },
    )
    assert admin_req_res.status_code == 200
    admin_req_user = (
        await db_session.execute(select(User).where(User.email_normalized == admin_req_email))
    ).scalars().one()
    assert await _get_requested_role(db_session, admin_req_user.id) == "it_admin"
    assert admin_req_user.is_verified is False
    assert await _get_db_role_keys(db_session, admin_req_user.id) == []

    # Before OTP verification, login / me keeps is_verified=False and grants zero roles/permissions/team_access
    pre_otp_login = await client.post(
        "/api/v1/auth/login",
        json={"email": admin_req_email, "password": "FixturePassword!123"},
    )
    assert pre_otp_login.status_code == 200
    pre_otp_body = pre_otp_login.json()
    assert pre_otp_body["user"]["is_verified"] is False
    assert pre_otp_body["user"]["roles"] == []
    assert pre_otp_body["user"]["permissions"] == []
    assert pre_otp_body["user"]["team_access"] == []
    assert pre_otp_body["user"]["requested_role"] == "it_admin"

    # Even after email OTP verification marks email verified (is_verified=True), zero roles/permissions/team_access are granted before admin approval
    email_svc = EmailService(db_session)
    valid_code = await email_svc.create_and_send_verification_code(admin_req_email)
    await db_session.commit()

    verify_res = await client.post(
        "/api/v1/auth/verify-otp",
        json={"email": admin_req_email, "otp_code": valid_code},
    )
    assert verify_res.status_code == 200
    verify_body = verify_res.json()
    assert verify_body["user"]["is_verified"] is True
    assert verify_body["user"]["roles"] == []
    assert verify_body["user"]["permissions"] == []
    assert verify_body["user"]["team_access"] == []
    assert verify_body["user"]["requested_role"] == "it_admin"

    pending_headers = {"Authorization": f"Bearer {verify_body['access_token']}"}
    me_res = await client.get("/api/v1/auth/me", headers=pending_headers)
    assert me_res.status_code == 200
    me_body = me_res.json()
    assert me_body["roles"] == []
    assert me_body["permissions"] == []
    assert me_body["team_access"] == []
    assert me_body["requested_role"] == "it_admin"

    for protected_url in ("/api/v1/users/roles", "/api/v1/users", "/api/v1/admin/dashboards"):
        blocked_res = await client.get(protected_url, headers=pending_headers)
        assert blocked_res.status_code == 403, f"Pending user must be blocked from {protected_url}"

    # Admin explicitly approves with a different chosen canonical role (supervisor, not silently requested it_admin)
    approve_res = await client.patch(
        f"/api/v1/users/{admin_req_user.id}/approve",
        params={"role_key": "supervisor"},
        headers=it_admin_user["headers"],
    )
    assert approve_res.status_code == 200
    approved_body = approve_res.json()
    assert approved_body["is_verified"] is True
    assert approved_body["roles"] == ["supervisor"]
    assert approved_body["requested_role"] == "it_admin"

    # 4. Reject forged privileged/assignment fields in public registration payloads
    for forged_field in (
        {"roles": ["it_admin"]},
        {"role": "ceo"},
        {"role_keys": ["executive_director"]},
        {"permissions": ["admin.users.manage"]},
        {"is_admin": True},
        {"is_system": True},
        {"is_verified": True},
        {"is_active": True},
        {"team_access": ["all"]},
        {"team_ids": ["00000000-0000-4000-8000-000000000001"]},
    ):
        forged_email = f"signup.forged.{uuid.uuid4().hex[:8]}@crbcl.ca"
        forged_res = await client.post(
            "/api/v1/auth/register",
            json={
                "email": forged_email,
                "password": "FixturePassword!123",
                "first_name": "Forged",
                "last_name": "Attempt",
                "department": "Resource Team",
                "requested_role": "caseworker",
                **forged_field,
            },
        )
        assert forged_res.status_code == 422, f"Expected 422 for forged field {forged_field}, got {forged_res.status_code}"
        forged_missing = (
            await db_session.execute(select(User).where(User.email_normalized == forged_email))
        ).scalars().first()
        assert forged_missing is None

    # 5. Reject public self-registration with Policy & Data department (including variants)
    for bad_dept in ("Policy & Data", " policy & data ", "Policy and Data", "Policy"):
        policy_dept_email = f"signup.policy.{uuid.uuid4().hex[:8]}@crbcl.ca"
        policy_dept_res = await client.post(
            "/api/v1/auth/register",
            json={
                "email": policy_dept_email,
                "password": "FixturePassword!123",
                "first_name": "Policy",
                "last_name": "SelfRegister",
                "department": bad_dept,
                "requested_role": "caseworker",
            },
        )
        assert policy_dept_res.status_code == 400
        assert policy_dept_res.json()["error"]["code"] == "POLICY_SELF_REGISTRATION_DISALLOWED"
        policy_missing = (
            await db_session.execute(select(User).where(User.email_normalized == policy_dept_email))
        ).scalars().first()
        assert policy_missing is None

    # 6. Reject public self-registration with unapproved / title-derived / policy / legacy roles
    for custom_role in (*UNAPPROVED_EXTRA_ROLE_KEYS, "admin", "super_admin", "root"):
        bad_custom_email = f"signup.{custom_role}.{uuid.uuid4().hex[:8]}@crbcl.ca"
        bad_custom_res = await client.post(
            "/api/v1/auth/register",
            json={
                "email": bad_custom_email,
                "password": "FixturePassword!123",
                "first_name": "Custom",
                "last_name": "Attempt",
                "department": "Resource Team",
                "requested_role": custom_role,
            },
        )
        assert bad_custom_res.status_code == 400
        assert bad_custom_res.json()["error"]["code"] == "INVALID_ROLE"
        custom_missing = (
            await db_session.execute(select(User).where(User.email_normalized == bad_custom_email))
        ).scalars().first()
        assert custom_missing is None
