"""Tests for CEO-only creation, granular access delegation, editing, and deletion of AEO and Executive Assistant accounts."""

from __future__ import annotations

import uuid

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.security import create_access_token, hash_password
from app.constants.position import ADMIN_ASSIGNABLE_POSITIONS, PUBLIC_SIGNUP_POSITIONS
from app.constants.role import (
    ADMIN_ASSIGNABLE_ROLE_KEYS,
    CANONICAL_ROLE_KEYS,
    CEO_ONLY_ROLE_KEYS,
    PUBLIC_SIGNUP_ROLE_KEYS,
)
from app.models.role import Role, UserRole
from app.models.user import User


async def _create_verified_ceo(db_session: AsyncSession) -> dict:
    role = (await db_session.execute(select(Role).where(Role.key == "ceo"))).scalars().first()
    if not role:
        role = Role(key="ceo", name="Chief Executive Officer", is_system=True, is_active=True)
        db_session.add(role)
        await db_session.flush()
    user = User(
        email=f"ceo.office.{uuid.uuid4().hex[:8]}@crbcl.ca",
        email_normalized="",
        password_hash=hash_password("CeoPassword!123"),
        full_name="Chief Executive Officer",
        department="Executive",
        position="Chief Executive Officer",
        is_active=True,
        is_verified=True,
    )
    user.email_normalized = user.email.lower()
    db_session.add(user)
    await db_session.flush()
    db_session.add(UserRole(user_id=user.id, role_id=role.id))
    await db_session.commit()
    token = create_access_token(user.id)
    return {"user": user, "token": token, "headers": {"Authorization": f"Bearer {token}"}}


@pytest.mark.anyio
async def test_aeo_and_executive_assistant_excluded_from_public_signup_and_admin_endpoints(
    client: AsyncClient,
    it_admin_user: dict,
):
    """AEO and Executive Assistant roles and positions are blocked from public signup and IT Admin provisioning."""
    assert CEO_ONLY_ROLE_KEYS == frozenset({"executive_officer", "executive_assistant"})
    assert len(CANONICAL_ROLE_KEYS) == 26
    assert len(PUBLIC_SIGNUP_ROLE_KEYS) == 24
    assert len(ADMIN_ASSIGNABLE_ROLE_KEYS) == 24
    assert "Associate Executive Officer" not in PUBLIC_SIGNUP_POSITIONS
    assert "Executive Assistant" not in PUBLIC_SIGNUP_POSITIONS
    assert "Associate Executive Officer" not in ADMIN_ASSIGNABLE_POSITIONS
    assert "Executive Assistant" not in ADMIN_ASSIGNABLE_POSITIONS

    pub_pos_res = await client.get("/api/v1/auth/positions")
    assert pub_pos_res.status_code == 200
    pub_titles = {p["title"] for p in pub_pos_res.json()}
    assert "Associate Executive Officer" not in pub_titles
    assert "Executive Assistant" not in pub_titles
    assert len(pub_titles) == 46

    admin_pos_res = await client.get("/api/v1/users/positions", headers=it_admin_user["headers"])
    assert admin_pos_res.status_code == 200
    admin_titles = {p["title"] for p in admin_pos_res.json()}
    assert "Associate Executive Officer" not in admin_titles
    assert "Executive Assistant" not in admin_titles
    assert len(admin_titles) == 48

    admin_roles_res = await client.get("/api/v1/users/roles", headers=it_admin_user["headers"])
    assert admin_roles_res.status_code == 200
    admin_role_keys = {r["key"] for r in admin_roles_res.json()}
    assert "executive_officer" not in admin_role_keys
    assert "executive_assistant" not in admin_role_keys
    assert len(admin_role_keys) == 24

    # Public signup blocks CEO-only roles and positions
    for role_key in ("executive_officer", "executive_assistant"):
        res = await client.post(
            "/api/v1/auth/register",
            json={
                "email": f"pub.{role_key}.{uuid.uuid4().hex[:6]}@crbcl.ca",
                "password": "FixturePassword!123",
                "first_name": "Blocked",
                "last_name": "Signup",
                "department": "Executive",
                "requested_role": role_key,
            },
        )
        assert res.status_code == 400
        assert res.json()["error"]["code"] == "INVALID_ROLE"

    for pos in ("Associate Executive Officer", "Executive Assistant"):
        res = await client.post(
            "/api/v1/auth/register",
            json={
                "email": f"pub.pos.{uuid.uuid4().hex[:6]}@crbcl.ca",
                "password": "FixturePassword!123",
                "first_name": "Blocked",
                "last_name": "Position",
                "department": "Executive",
                "position": pos,
                "requested_role": "caseworker",
            },
        )
        assert res.status_code == 400
        assert res.json()["error"]["code"] == "CEO_ONLY_REGISTRATION_DISALLOWED"

    # IT Admin cannot create or invite AEO / Executive Assistant
    for role_key in ("executive_officer", "executive_assistant"):
        create_res = await client.post(
            "/api/v1/users",
            json={
                "email": f"adm.{role_key}.{uuid.uuid4().hex[:6]}@crbcl.ca",
                "password": "FixturePassword!123",
                "full_name": "Admin Blocked",
                "department": "Executive",
                "role_keys": [role_key],
            },
            headers=it_admin_user["headers"],
        )
        assert create_res.status_code == 403
        assert create_res.json()["error"]["code"] == "CEO_ONLY_ACCOUNT_RESTRICTED"

        invite_res = await client.post(
            "/api/v1/users/invitations",
            json={
                "email": f"inv.{role_key}.{uuid.uuid4().hex[:6]}@crbcl.ca",
                "full_name": "Invite Blocked",
                "department": "Executive",
                "role_keys": [role_key],
            },
            headers=it_admin_user["headers"],
        )
        assert invite_res.status_code == 403
        assert invite_res.json()["error"]["code"] == "CEO_ONLY_ACCOUNT_RESTRICTED"


@pytest.mark.anyio
async def test_ceo_creates_scopes_edits_and_deletes_aeo_and_executive_assistant(
    client: AsyncClient,
    db_session: AsyncSession,
    it_admin_user: dict,
):
    """Only the CEO can create, grant/increase/limit CEO Dashboard access for, and delete AEO/EA accounts."""
    ceo = await _create_verified_ceo(db_session)

    # Non-CEO (IT Admin) cannot access Executive Office management
    denied_list = await client.get("/api/v1/ceo-dashboard/executive-office/accounts", headers=it_admin_user["headers"])
    assert denied_list.status_code == 403

    # 1. CEO creates AEO with limited scope (initiatives read + create_initiative only)
    aeo_email = f"aeo.{uuid.uuid4().hex[:8]}@crbcl.ca"
    create_aeo = await client.post(
        "/api/v1/ceo-dashboard/executive-office/accounts",
        json={
            "email": aeo_email,
            "full_name": "Associate Exec Officer",
            "password": "StrongPassword!123",
            "role_key": "executive_officer",
            "full_access": False,
            "sections": ["overview", "initiatives"],
            "actions": ["create_initiative"],
        },
        headers=ceo["headers"],
    )
    assert create_aeo.status_code == 201
    aeo_data = create_aeo.json()
    aeo_id = aeo_data["id"]
    assert aeo_data["role_key"] == "executive_officer"
    assert aeo_data["position"] == "Associate Executive Officer"
    assert aeo_data["full_access"] is False
    assert aeo_data["sections"] == ["overview", "initiatives"]
    assert aeo_data["actions"] == ["create_initiative"]

    aeo_headers = {"Authorization": f"Bearer {create_access_token(uuid.UUID(aeo_id))}"}

    # AEO cannot manage Executive Office accounts
    aeo_manage_denied = await client.get("/api/v1/ceo-dashboard/executive-office/accounts", headers=aeo_headers)
    assert aeo_manage_denied.status_code == 403

    # AEO dashboard response redacts unpermitted sections (finance, compliance, etc.) and shows ceo_access
    aeo_dash = await client.get("/api/v1/ceo-dashboard", headers=aeo_headers)
    assert aeo_dash.status_code == 200
    dash_body = aeo_dash.json()
    assert dash_body["ceo_access"]["can_manage_executive_office"] is False
    assert dash_body["ceo_access"]["full_access"] is False
    assert dash_body["workforce"]["total_active_staff"]["is_available"] is False

    # AEO CAN create an initiative (even across departments if full or own), CANNOT create board action
    init_ok = await client.post(
        "/api/v1/ceo-dashboard/initiatives",
        json={"title": "AEO Initiative", "department": "Executive", "priority": "HIGH"},
        headers=aeo_headers,
    )
    assert init_ok.status_code == 201

    ba_denied = await client.post(
        "/api/v1/ceo-dashboard/board-actions",
        json={
            "originating_department": "Executive",
            "title": "Blocked Board Action",
            "background_summary": "Summary",
            "requested_action": "Approve",
        },
        headers=aeo_headers,
    )
    assert ba_denied.status_code == 403
    assert ba_denied.json()["error"]["code"] == "CEO_ACCESS_SCOPE_DENIED"

    # 2. CEO edits AEO to grant FULL CEO Dashboard access
    upgrade_aeo = await client.patch(
        f"/api/v1/ceo-dashboard/executive-office/accounts/{aeo_id}",
        json={"full_access": True},
        headers=ceo["headers"],
    )
    assert upgrade_aeo.status_code == 200
    assert upgrade_aeo.json()["full_access"] is True

    ba_ok = await client.post(
        "/api/v1/ceo-dashboard/board-actions",
        json={
            "originating_department": "Finance",
            "title": "Full Access Board Action",
            "background_summary": "Summary",
            "requested_action": "Approve",
        },
        headers=aeo_headers,
    )
    assert ba_ok.status_code == 201

    # 3. CEO limits AEO back down to read-only updates
    limit_aeo = await client.patch(
        f"/api/v1/ceo-dashboard/executive-office/accounts/{aeo_id}",
        json={"full_access": False, "sections": ["updates"], "actions": []},
        headers=ceo["headers"],
    )
    assert limit_aeo.status_code == 200
    assert limit_aeo.json()["actions"] == []

    init_now_denied = await client.post(
        "/api/v1/ceo-dashboard/initiatives",
        json={"title": "Now Denied", "department": "Executive"},
        headers=aeo_headers,
    )
    assert init_now_denied.status_code == 403

    # 4. CEO creates Executive Assistant and then deletes it
    ea_res = await client.post(
        "/api/v1/ceo-dashboard/executive-office/accounts",
        json={
            "email": f"ea.{uuid.uuid4().hex[:8]}@crbcl.ca",
            "full_name": "Executive Assistant User",
            "password": "StrongPassword!123",
            "role_key": "executive_assistant",
            "full_access": True,
        },
        headers=ceo["headers"],
    )
    assert ea_res.status_code == 201
    ea_id = ea_res.json()["id"]
    assert ea_res.json()["position"] == "Executive Assistant"

    # IT Admin cannot delete CEO-created EA account via /api/v1/users/{id}
    admin_del_denied = await client.delete(f"/api/v1/users/{ea_id}", headers=it_admin_user["headers"])
    assert admin_del_denied.status_code == 403

    # CEO deletes EA account
    ceo_del = await client.delete(
        f"/api/v1/ceo-dashboard/executive-office/accounts/{ea_id}",
        headers=ceo["headers"],
    )
    assert ceo_del.status_code == 204
    listed_ids = {item["id"] for item in (await client.get("/api/v1/ceo-dashboard/executive-office/accounts", headers=ceo["headers"])).json()}
    assert ea_id not in listed_ids
    assert aeo_id in listed_ids
