"""Comprehensive tests for CRBCL position catalog, public signup boundaries, and secure invitation onboarding."""

from __future__ import annotations

import logging
import re
import uuid
from datetime import UTC, datetime, timedelta
from urllib.parse import parse_qs, urlparse

import pytest
from httpx import AsyncClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.security import create_access_token, hash_password
from app.constants.position import (
    CANONICAL_POSITIONS,
    POLICY_ONLY_POSITIONS,
    PUBLIC_SIGNUP_POSITIONS,
)
from app.constants.role import CANONICAL_ROLE_KEYS
from app.core.config import get_settings
from app.core.rate_limiter import public_invitation_rate_limiter
from app.core.seed import PERMISSIONS_DATA, ROLE_PERMISSIONS_MAP
from app.models.audit import AuditEvent
from app.models.role import Permission, Role, RolePermission, UserRole
from app.models.user import EmailVerificationCode, User, UserPreference
from app.models.user_invitation import UserInvitation
from app.permissions.constants import Permissions
from app.services.email_service import EmailService

EXPECTED_WORKBOOK_POSITIONS = frozenset(
    {
        "Accounting & Payroll Administrator",
        "Accounts Payable Coordinator",
        "Administrative Assistant",
        "Associate Executive Officer",
        "Chief Executive Officer",
        "Chief Financial Officer",
        "Communications Specialist",
        "Community Relations Worker",
        "Cultural Support Worker",
        "Data Manager",
        "Director of Cultural Services",
        "Director of Human Resources",
        "Director of Intervention & Healing",
        "Director of Policy",
        "Director of Prevention",
        "Director of Resources",
        "Director of Young Adulthood",
        "Early Years Coordinator (Ohpikawasowin)",
        "Executive Assistant",
        "Executive Director of Human Resources",
        "Finance Coordinator",
        "Finance Manager",
        "Growing Up Well Worker",
        "Household Wellness Coordinator",
        "Human Resources Coordinator",
        "Human Resources Generalist",
        "Kihew Waciston Family Support Worker",
        "Kihew Waciston Supervisor",
        "Kukom",
        "Maintenance Worker",
        "Middle Years Coordinator (Awasisiwiwin)",
        "Miyo Mahcihowin Coordinator",
        "Off Reserve Navigator (Calgary)",
        "Off Reserve Navigator (Edmonton)",
        "Off Reserve Navigator (Regina)",
        "Off Reserve Navigator (Vancouver)",
        "Off Reserve Navigator (Winnipeg)",
        "Off Reserve Navigator Supervisor (Saskatoon)",
        "Office Administrative Assistant",
        "Office Coordinator",
        "Pathways Youth Mentor",
        "Policy Analyst",
        "Prevention Supervisor",
        "Program Administrative Assistant",
        "Service Response Coordinator",
        "Supervisor of Intervention & Healing",
        "Supervisor of Young Adulthood",
        "Wahkohtowin Coordinator",
        "Young Adulthood Case Worker",
        "Youth Coordinator",
    }
)


@pytest.fixture(autouse=True)
def _reset_rate_limiter_and_settings():
    public_invitation_rate_limiter.reset()
    yield
    public_invitation_rate_limiter.reset()


async def _ensure_permission(db_session: AsyncSession, perm_key: str) -> Permission:
    perm_res = await db_session.execute(select(Permission).where(Permission.key == perm_key))
    perm = perm_res.scalars().first()
    if perm:
        return perm
    meta = next((p for p in PERMISSIONS_DATA if str(p["key"]) == perm_key), None)
    perm = Permission(
        key=perm_key,
        name=meta["name"] if meta else perm_key,
        category=meta["category"] if meta else "test",
        is_active=True,
    )
    db_session.add(perm)
    await db_session.flush()
    return perm


async def _create_actor(
    db_session: AsyncSession,
    *,
    email: str,
    role_key: str,
    permission_keys: list[str] | None = None,
) -> dict:
    role_res = await db_session.execute(select(Role).where(Role.key == role_key))
    role = role_res.scalars().first()
    if not role:
        role = Role(key=role_key, name=role_key.replace("_", " ").title(), is_system=True, is_active=True)
        db_session.add(role)
        await db_session.flush()

    keys = permission_keys if permission_keys is not None else [
        p.value if hasattr(p, "value") else str(p) for p in ROLE_PERMISSIONS_MAP.get(role_key, [])
    ]
    for pk in keys:
        perm = await _ensure_permission(db_session, pk)
        rp_res = await db_session.execute(
            select(RolePermission).where(
                RolePermission.role_id == role.id,
                RolePermission.permission_id == perm.id,
            )
        )
        if not rp_res.scalars().first():
            db_session.add(RolePermission(role_id=role.id, permission_id=perm.id))

    user = User(
        email=email,
        email_normalized=email.lower(),
        password_hash=hash_password("TestAdmin!2026"),
        full_name=f"Synthetic {role_key}",
        is_active=True,
        is_verified=True,
    )
    db_session.add(user)
    await db_session.flush()
    db_session.add(UserRole(user_id=user.id, role_id=role.id))
    await db_session.commit()
    token = create_access_token(user.id, extra={"roles": [role_key], "permissions": keys})
    return {"user": user, "headers": {"Authorization": f"Bearer {token}"}}


@pytest.mark.asyncio
async def test_reconciled_position_catalog_and_role_boundaries(client: AsyncClient, db_session: AsyncSession):
    assert len(CANONICAL_POSITIONS) == 50
    assert frozenset(CANONICAL_POSITIONS) == EXPECTED_WORKBOOK_POSITIONS
    assert POLICY_ONLY_POSITIONS == frozenset({"Director of Policy", "Policy Analyst"})
    assert len(PUBLIC_SIGNUP_POSITIONS) == 46
    assert not (POLICY_ONLY_POSITIONS & set(PUBLIC_SIGNUP_POSITIONS))
    assert "Associate Executive Officer" not in PUBLIC_SIGNUP_POSITIONS
    assert "Executive Assistant" not in PUBLIC_SIGNUP_POSITIONS

    # Role catalog stays locked to the exact 26 canonical security roles; no policy permission exists
    assert len(CANONICAL_ROLE_KEYS) == 26
    for forbidden in ("policy_staff", "policy_analyst", "policy_manager", "mentor"):
        assert forbidden not in CANONICAL_ROLE_KEYS
    assert not any("policy" in p.value.lower() for p in Permissions)

    # Public endpoint exposes only the 46 non-policy, non-CEO-only positions
    pub_res = await client.get("/api/v1/auth/positions")
    assert pub_res.status_code == 200
    pub_titles = [item["title"] for item in pub_res.json()]
    assert len(pub_titles) == 46
    assert "Director of Policy" not in pub_titles
    assert "Policy Analyst" not in pub_titles
    assert "Associate Executive Officer" not in pub_titles
    assert "Executive Assistant" not in pub_titles
    assert "Data Manager" in pub_titles

    # Admin endpoint requires admin permissions and exposes 48 non-CEO-only positions
    unauth_res = await client.get("/api/v1/users/positions")
    assert unauth_res.status_code == 401

    worker = await _create_actor(db_session, email="cw.pos@crbcl.ca", role_key="caseworker")
    cw_res = await client.get("/api/v1/users/positions", headers=worker["headers"])
    assert cw_res.status_code == 403

    admin = await _create_actor(db_session, email="admin.pos@crbcl.ca", role_key="it_admin")
    admin_res = await client.get("/api/v1/users/positions", headers=admin["headers"])
    assert admin_res.status_code == 200
    admin_items = admin_res.json()
    assert len(admin_items) == 48
    admin_titles = {item["title"] for item in admin_items}
    assert admin_titles == (EXPECTED_WORKBOOK_POSITIONS - {"Associate Executive Officer", "Executive Assistant"})
    policy_items = {item["title"]: item["is_policy_only"] for item in admin_items}
    assert policy_items["Director of Policy"] is True
    assert policy_items["Policy Analyst"] is True
    assert policy_items["Pathways Youth Mentor"] is False


@pytest.mark.asyncio
async def test_public_signup_rejects_policy_positions_and_grants_zero_access_from_position(
    client: AsyncClient, db_session: AsyncSession
):
    await _ensure_permission(db_session, Permissions.CLIENT_READ.value)
    await _ensure_permission(db_session, Permissions.CASE_READ.value)
    await _ensure_permission(db_session, Permissions.FINANCE_BUDGET_READ.value)
    await _ensure_permission(db_session, Permissions.HR_DASHBOARD_READ.value)
    await _ensure_permission(db_session, Permissions.EXECUTIVE_DASHBOARD_READ.value)
    cw_role_res = await db_session.execute(select(Role).where(Role.key == "caseworker"))
    if not cw_role_res.scalars().first():
        db_session.add(Role(key="caseworker", name="Caseworker", is_system=True, is_active=True))
    await db_session.commit()

    # Reject Policy-only positions on public /register
    for policy_pos in ("Director of Policy", "Policy Analyst"):
        res = await client.post(
            "/api/v1/auth/register",
            json={
                "email": f"pub.{policy_pos.lower().replace(' ', '_')}@crbcl.ca",
                "password": "ValidPassword123!",
                "first_name": "Public",
                "last_name": "Requester",
                "department": "Operations & Facilities",
                "position": policy_pos,
                "requested_role": "caseworker",
            },
        )
        assert res.status_code == 400
        assert res.json()["error"]["code"] == "POLICY_SELF_REGISTRATION_DISALLOWED"

    # Reject Policy & Data public department
    dept_res = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "pub.policydept@crbcl.ca",
            "password": "ValidPassword123!",
            "first_name": "Public",
            "last_name": "PolicyDept",
            "department": "Policy & Data",
            "position": "Data Manager",
            "requested_role": "caseworker",
        },
    )
    assert dept_res.status_code == 400
    assert dept_res.json()["error"]["code"] == "POLICY_SELF_REGISTRATION_DISALLOWED"

    # Reject forged privilege fields on public /register
    forged_res = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "forged.signup@crbcl.ca",
            "password": "ValidPassword123!",
            "first_name": "Forged",
            "last_name": "Fields",
            "department": "Post-Majority (Young Adults)",
            "position": "Director of Young Adulthood",
            "requested_role": "director_manager",
            "is_verified": True,
        },
    )
    assert forged_res.status_code == 422

    # Valid non-policy position signup stores position only — ZERO roles, permissions, or team access
    ok_res = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "senior.title.signup@crbcl.ca",
            "password": "ValidPassword123!",
            "first_name": "Senior",
            "last_name": "Applicant",
            "department": "Post-Majority (Young Adults)",
            "position": "Director of Young Adulthood",
            "requested_role": "director_manager",
        },
    )
    assert ok_res.status_code == 200

    login_res = await client.post(
        "/api/v1/auth/login",
        json={"email": "senior.title.signup@crbcl.ca", "password": "ValidPassword123!"},
    )
    assert login_res.status_code == 200
    login_data = login_res.json()
    assert login_data["user"]["position"] == "Director of Young Adulthood"
    assert login_data["user"]["roles"] == []
    assert login_data["user"]["permissions"] == []
    assert login_data["user"]["team_access"] == []
    assert login_data["user"]["is_verified"] is False

    token = login_data["access_token"]
    assert (await client.get("/api/v1/clients", headers={"Authorization": f"Bearer {token}"})).status_code == 403
    assert (await client.get("/api/v1/users/positions", headers={"Authorization": f"Bearer {token}"})).status_code == 403


@pytest.mark.asyncio
async def test_unconfigured_mail_provider_fails_closed_without_console_or_token_leak(
    client: AsyncClient, db_session: AsyncSession, monkeypatch, caplog
):
    admin = await _create_actor(db_session, email="admin.nomail@crbcl.ca", role_key="it_admin")
    settings = get_settings()
    monkeypatch.setattr(settings, "resend_api_key", "")
    monkeypatch.setattr(settings, "smtp_host", "")
    monkeypatch.setattr(settings, "smtp_user", "")
    monkeypatch.setattr(settings, "email_provider", "console")

    with caplog.at_level(logging.INFO):
        res = await client.post(
            "/api/v1/users/invitations",
            headers=admin["headers"],
            json={
                "email": "invite.nomail@crbcl.ca",
                "full_name": "Synthetic Staff Nomail",
                "position": "Data Manager",
                "department": "Policy & Data",
                "role_keys": [],
            },
        )

    assert res.status_code == 503
    assert res.json()["error"]["code"] == "EMAIL_PROVIDER_UNCONFIGURED"
    assert "/accept-invite" not in caplog.text
    assert "token=" not in caplog.text.lower()

    # Transaction rolled back: no pending user or invitation row persisted
    user_count = (
        await db_session.execute(
            select(func.count()).select_from(User).where(User.email_normalized == "invite.nomail@crbcl.ca")
        )
    ).scalar_one()
    inv_count = (await db_session.execute(select(func.count()).select_from(UserInvitation))).scalar_one()
    assert user_count == 0
    assert inv_count == 0


@pytest.mark.asyncio
async def test_secure_invitation_lifecycle_with_mail_sink_and_pending_role_hold(
    client: AsyncClient, db_session: AsyncSession, monkeypatch, caplog
):
    admin = await _create_actor(db_session, email="admin.invite@crbcl.ca", role_key="it_admin")
    hr_only = await _create_actor(
        db_session,
        email="users.only@crbcl.ca",
        role_key="user_manager_only",
        permission_keys=[Permissions.ADMIN_USERS_MANAGE.value],
    )
    await _ensure_permission(db_session, Permissions.CLIENT_READ.value)
    await _ensure_permission(db_session, Permissions.CASE_READ.value)
    await _ensure_permission(db_session, Permissions.FINANCE_BUDGET_READ.value)
    await _ensure_permission(db_session, Permissions.HR_DASHBOARD_READ.value)
    await _ensure_permission(db_session, Permissions.EXECUTIVE_DASHBOARD_READ.value)
    cw_role_res = await db_session.execute(select(Role).where(Role.key == "caseworker"))
    if not cw_role_res.scalars().first():
        db_session.add(Role(key="caseworker", name="Caseworker", is_system=True, is_active=True))
    await db_session.commit()

    settings = get_settings()
    monkeypatch.setattr(settings, "frontend_url", "https://onboarding.example.crbcl.ca/")
    monkeypatch.setattr(settings, "resend_api_key", "re_test_mail_sink")
    monkeypatch.setattr(settings, "email_provider", "resend")

    sent_emails: list[dict] = []

    async def fake_resend(self, to_email: str, subject: str, html: str, text: str) -> bool:
        sent_emails.append({"to_email": to_email, "subject": subject, "html": html, "text": text})
        return True

    monkeypatch.setattr(EmailService, "_send_via_resend", fake_resend)

    # User manager without admin.roles.manage CANNOT attach role_keys on invite
    forged_role_inv = await client.post(
        "/api/v1/users/invitations",
        headers=hr_only["headers"],
        json={
            "email": "elevate.attempt@crbcl.ca",
            "full_name": "Role Escalation Attempt",
            "position": "Policy Analyst",
            "department": "Policy & Data",
            "role_keys": ["it_admin"],
        },
    )
    assert forged_role_inv.status_code == 403

    # Authorized admin invites synthetic staff with position="Director of Policy" and effective role PENDING ([])
    target_email = "invite.policy.test@crbcl.ca"
    with caplog.at_level(logging.INFO):
        inv_res = await client.post(
            "/api/v1/users/invitations",
            headers=admin["headers"],
            json={
                "email": target_email,
                "full_name": "Synthetic Policy Director",
                "position": "Director of Policy",
                "department": "Policy & Data",
                "role_keys": [],
            },
        )
    assert inv_res.status_code == 201
    inv_data = inv_res.json()
    assert inv_data["email_sent"] is True
    assert inv_data["role_pending"] is True
    assert inv_data["user"]["position"] == "Director of Policy"
    assert inv_data["user"]["department"] == "Policy & Data"
    assert inv_data["user"]["is_active"] is False
    assert inv_data["user"]["is_verified"] is False
    assert inv_data["user"]["invitation_pending"] is True
    assert inv_data["user"]["roles"] == []
    assert "token" not in str(inv_data).lower().replace("invitation_id", "")

    assert len(sent_emails) == 1
    mail1 = sent_emails[0]
    assert mail1["to_email"] == target_email
    assert "password" in mail1["text"].lower()
    assert "crb#" not in mail1["text"].lower()
    assert "temppass" not in mail1["text"].lower()
    match1 = re.search(r"https://onboarding\.example\.crbcl\.ca/accept-invite\?token=([A-Za-z0-9_\-]+)", mail1["text"])
    assert match1 is not None
    raw_token1 = match1.group(1)
    assert len(raw_token1) >= 32
    assert raw_token1 not in caplog.text

    # DB holds ONLY SHA-256 hash, never plaintext token
    inv_row1 = (await db_session.execute(select(UserInvitation).where(UserInvitation.email_normalized == target_email))).scalars().one()
    assert inv_row1.token_hash != raw_token1
    assert len(inv_row1.token_hash) == 64

    # Audit log must never expose plaintext token
    audit_invited = (
        await db_session.execute(select(AuditEvent).where(AuditEvent.event_type == "USER_INVITED"))
    ).scalars().first()
    assert audit_invited is not None
    assert raw_token1 not in str(audit_invited.after_data)

    # Before acceptance: user cannot resend OTP or login via password or PIN, and admin cannot bypass setup via /approve
    assert (await client.post("/api/v1/auth/resend-otp", json={"email": target_email})).status_code == 200
    otp_count = (
        await db_session.execute(
            select(func.count()).select_from(EmailVerificationCode).where(EmailVerificationCode.email == target_email)
        )
    ).scalar_one()
    assert otp_count == 0
    assert (
        await client.post("/api/v1/auth/login", json={"email": target_email, "password": "AnyPassword123!"})
    ).status_code == 401
    premature_approve = await client.patch(
        f"/api/v1/users/{inv_data['user']['id']}/approve?role_key=caseworker",
        headers=admin["headers"],
    )
    assert premature_approve.status_code == 409
    assert premature_approve.json()["error"]["code"] == "INVITATION_PENDING_SETUP"

    # Duplicate invite without resend=True fails 409 without duplicating user row
    dup_res = await client.post(
        "/api/v1/users/invitations",
        headers=admin["headers"],
        json={
            "email": target_email,
            "full_name": "Synthetic Policy Director",
            "position": "Director of Policy",
            "department": "Policy & Data",
            "role_keys": [],
        },
    )
    assert dup_res.status_code == 409
    assert dup_res.json()["error"]["code"] == "INVITATION_ALREADY_EXISTS"

    # Re-invite with resend=True revokes old token1 and issues fresh token2
    reinv_res = await client.post(
        "/api/v1/users/invitations",
        headers=admin["headers"],
        json={
            "email": target_email,
            "full_name": "Synthetic Policy Director",
            "position": "Director of Policy",
            "department": "Policy & Data",
            "role_keys": [],
            "resend": True,
        },
    )
    assert reinv_res.status_code == 201
    assert len(sent_emails) == 2
    query2 = parse_qs(urlparse(re.search(r"https://\S+", sent_emails[1]["text"]).group(0)).query)
    raw_token2 = query2["token"][0]
    assert raw_token2 != raw_token1

    # Old token1 is revoked and rejected on both validate and accept
    assert (await client.get(f"/api/v1/auth/invitations/validate?token={raw_token1}")).status_code == 400
    assert (
        await client.post(
            "/api/v1/auth/invitations/accept",
            json={"token": raw_token1, "password": "StrongStaff!2026", "pin": "482913"},
        )
    ).status_code == 400

    # Valid token2 inspection succeeds without revealing secrets
    val_res = await client.get(f"/api/v1/auth/invitations/validate?token={raw_token2}")
    assert val_res.status_code == 200
    val_data = val_res.json()
    assert val_data["valid"] is True
    assert val_data["position"] == "Director of Policy"
    assert val_data["department"] == "Policy & Data"
    assert val_data["requires_role_approval"] is True
    assert val_data["masked_email"].endswith("@crbcl.ca")

    # Reject weak password or malformed PIN on accept
    bad_pin_res = await client.post(
        "/api/v1/auth/invitations/accept",
        json={"token": raw_token2, "password": "StrongStaff!2026", "pin": "12ab"},
    )
    assert bad_pin_res.status_code == 422

    bad_pw_res = await client.post(
        "/api/v1/auth/invitations/accept",
        json={"token": raw_token2, "password": "weak", "pin": "482913"},
    )
    assert bad_pw_res.status_code == 422

    # Accept with strong password + 6-digit PIN
    acc_res = await client.post(
        "/api/v1/auth/invitations/accept",
        json={"token": raw_token2, "password": "StrongStaff!2026", "pin": "482913"},
    )
    assert acc_res.status_code == 200
    acc_data = acc_res.json()
    assert acc_data["success"] is True
    assert acc_data["has_pin"] is True
    assert acc_data["requires_role_approval"] is True
    assert acc_data["roles"] == []

    # Single-use token2 replay MUST fail cleanly
    replay_res = await client.post(
        "/api/v1/auth/invitations/accept",
        json={"token": raw_token2, "password": "AnotherPass!2026", "pin": "654321"},
    )
    assert replay_res.status_code == 400
    assert replay_res.json()["error"]["code"] == "INVITATION_INVALID_OR_EXPIRED"

    # Inviting already-active user MUST fail 409 even with resend=True
    dup_active_res = await client.post(
        "/api/v1/users/invitations",
        headers=admin["headers"],
        json={
            "email": target_email,
            "full_name": "Overwrite Attempt",
            "position": "Chief Executive Officer",
            "resend": True,
        },
    )
    assert dup_active_res.status_code == 409
    assert dup_active_res.json()["error"]["code"] == "EMAIL_EXISTS"

    # PIN stored hashed (not plaintext) and AuditEvent contains no password/PIN/token
    db_session.expire_all()
    user_row = (await db_session.execute(select(User).where(User.email_normalized == target_email))).scalars().one()
    pin_pref = (
        await db_session.execute(
            select(UserPreference).where(UserPreference.user_id == user_row.id, UserPreference.key == "quick_pin_hash")
        )
    ).scalars().one()
    assert pin_pref.value != "482913"
    assert pin_pref.value.startswith("$")
    audit_accepted = (
        await db_session.execute(select(AuditEvent).where(AuditEvent.event_type == "INVITATION_ACCEPTED"))
    ).scalars().first()
    assert audit_accepted is not None
    assert "482913" not in str(audit_accepted.after_data)
    assert "StrongStaff!2026" not in str(audit_accepted.after_data)
    assert raw_token2 not in str(audit_accepted.after_data)

    # User can verify credentials with BOTH self-set password AND self-set PIN, yet remains blocked from protected routes while role pending
    pw_login = await client.post("/api/v1/auth/login", json={"email": target_email, "password": "StrongStaff!2026"})
    assert pw_login.status_code == 200
    assert pw_login.json()["user"]["roles"] == []
    assert pw_login.json()["user"]["permissions"] == []
    access_tok = pw_login.json()["access_token"]
    for protected_path in ("/api/v1/clients", "/api/v1/cases", "/api/v1/users", "/api/v1/finance/budget-lines", "/api/v1/org-ops/hr-dashboard", "/api/v1/ceo-dashboard"):
        assert (
            await client.get(protected_path, headers={"Authorization": f"Bearer {access_tok}"})
        ).status_code == 403

    pin_login = await client.post("/api/v1/auth/pin/verify", json={"email": target_email, "pin": "482913"})
    assert pin_login.status_code == 200
    assert pin_login.json()["user"]["roles"] == []

    # After acceptance, explicit admin approval can assign an approved canonical role cleanly
    post_accept_approve = await client.patch(
        f"/api/v1/users/{inv_data['user']['id']}/approve?role_key=caseworker",
        headers=admin["headers"],
    )
    assert post_accept_approve.status_code == 200
    assert post_accept_approve.json()["roles"] == ["caseworker"]


@pytest.mark.asyncio
async def test_expired_invitation_and_rate_limiting(
    client: AsyncClient, db_session: AsyncSession, monkeypatch
):
    admin = await _create_actor(db_session, email="admin.expiry@crbcl.ca", role_key="it_admin")
    settings = get_settings()
    monkeypatch.setattr(settings, "resend_api_key", "re_test_mail_sink")
    monkeypatch.setattr(settings, "email_provider", "resend")

    captured: list[str] = []

    async def fake_resend(self, to_email: str, subject: str, html: str, text: str) -> bool:
        captured.append(text)
        return True

    monkeypatch.setattr(EmailService, "_send_via_resend", fake_resend)

    res = await client.post(
        "/api/v1/users/invitations",
        headers=admin["headers"],
        json={
            "email": "expiring.staff@crbcl.ca",
            "full_name": "Expiring Staff",
            "position": "Pathways Youth Mentor",
            "department": "Post-Majority (Young Adults)",
            "role_keys": [],
        },
    )
    assert res.status_code == 201
    token = parse_qs(urlparse(re.search(r"https://\S+", captured[0]).group(0)).query)["token"][0]

    inv_row = (
        await db_session.execute(select(UserInvitation).where(UserInvitation.email_normalized == "expiring.staff@crbcl.ca"))
    ).scalars().one()
    inv_row.expires_at = datetime.now(UTC) - timedelta(minutes=5)
    await db_session.commit()

    exp_val = await client.get(f"/api/v1/auth/invitations/validate?token={token}")
    assert exp_val.status_code == 400
    assert exp_val.json()["error"]["code"] == "INVITATION_INVALID_OR_EXPIRED"

    exp_acc = await client.post(
        "/api/v1/auth/invitations/accept",
        json={"token": token, "password": "ValidPassword123!", "pin": "112233"},
    )
    assert exp_acc.status_code == 400
    assert exp_acc.json()["error"]["code"] == "INVITATION_INVALID_OR_EXPIRED"

    # Verify sliding-window rate limit triggers 429 after 15 requests from same IP
    public_invitation_rate_limiter.reset()
    statuses = []
    for _ in range(16):
        r = await client.get(f"/api/v1/auth/invitations/validate?token={token}")
        statuses.append(r.status_code)
    assert all(code == 400 for code in statuses[:15])
    assert statuses[15] == 429
