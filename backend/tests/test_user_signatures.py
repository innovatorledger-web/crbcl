"""Tests for staff saved signatures and IT Admin approval workflow."""

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.security import create_access_token, hash_password
from app.models.notification import Notification
from app.models.role import Role, UserRole
from app.models.team import TeamMembership
from app.models.user import User

SAMPLE_PNG_DATA_URL = (
    "data:image/png;base64,"
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="
)


async def _create_user_with_role(
    db_session: AsyncSession,
    role_obj: Role,
    email: str,
    full_name: str,
    team_id=None,
):
    user = User(
        email=email,
        email_normalized=email.lower(),
        password_hash=hash_password("password123"),
        full_name=full_name,
        is_active=True,
        is_verified=True,
    )
    db_session.add(user)
    await db_session.flush()

    db_session.add(UserRole(user_id=user.id, role_id=role_obj.id))
    if team_id is not None:
        db_session.add(TeamMembership(user_id=user.id, team_id=team_id, is_primary=True))
    await db_session.commit()

    token = create_access_token(user.id)
    return {"user": user, "headers": {"Authorization": f"Bearer {token}"}}


@pytest.mark.asyncio
async def test_staff_signature_requires_admin_approval_and_notifies(
    client: AsyncClient,
    db_session: AsyncSession,
    seed_roles_and_permissions,
):
    roles = seed_roles_and_permissions["roles"]
    team = seed_roles_and_permissions["team"]

    staff = await _create_user_with_role(
        db_session, roles["caseworker"], "caseworker.sig@crbcl.ca", "Casey Worker", team.id
    )
    it_admin = await _create_user_with_role(
        db_session, roles["it_admin"], "itadmin.sig@crbcl.ca", "Ian ITAdmin", team.id
    )

    # 1. Staff saves drawn signature -> PENDING & non-reusable until approved
    save_res = await client.put(
        "/api/v1/users/me/signature",
        json={"data_url": SAMPLE_PNG_DATA_URL, "method": "DRAW"},
        headers=staff["headers"],
    )
    assert save_res.status_code == 200, save_res.text
    saved = save_res.json()
    assert saved["has_signature"] is True
    assert saved["status"] == "PENDING"
    assert saved["can_use_saved"] is False
    assert saved["approved_data_url"] is None
    assert saved["requires_admin_approval"] is True

    # 2. IT Admin receives SIGNATURE_APPROVAL_REQUEST notification
    notif_res = await db_session.execute(
        select(Notification).where(
            Notification.recipient_id == it_admin["user"].id,
            Notification.type == "SIGNATURE_APPROVAL_REQUEST",
        )
    )
    admin_notifs = notif_res.scalars().all()
    assert len(admin_notifs) == 1
    assert admin_notifs[0].related_entity_type == "user_signature"
    assert str(admin_notifs[0].related_entity_id) == str(staff["user"].id)

    # 3. Non-admin cannot view pending signatures or approve
    forbidden_list = await client.get("/api/v1/users/signatures/pending", headers=staff["headers"])
    assert forbidden_list.status_code == 403
    forbidden_approve = await client.post(
        f"/api/v1/users/{staff['user'].id}/signature/approve",
        headers=staff["headers"],
    )
    assert forbidden_approve.status_code == 403

    # 4. IT Admin previews pending signatures and approves
    pending_res = await client.get("/api/v1/users/signatures/pending", headers=it_admin["headers"])
    assert pending_res.status_code == 200
    pending_items = pending_res.json()
    assert len(pending_items) == 1
    assert pending_items[0]["user_id"] == str(staff["user"].id)
    assert pending_items[0]["data_url"] == SAMPLE_PNG_DATA_URL

    approve_res = await client.post(
        f"/api/v1/users/{staff['user'].id}/signature/approve",
        headers=it_admin["headers"],
    )
    assert approve_res.status_code == 200
    assert approve_res.json()["status"] == "APPROVED"

    # 5. Staff sees approved signature ready for one-click reuse & receives notification
    me_res = await client.get("/api/v1/users/me/signature", headers=staff["headers"])
    assert me_res.status_code == 200
    me_data = me_res.json()
    assert me_data["status"] == "APPROVED"
    assert me_data["can_use_saved"] is True
    assert me_data["approved_data_url"] == SAMPLE_PNG_DATA_URL

    staff_notif_res = await db_session.execute(
        select(Notification).where(
            Notification.recipient_id == staff["user"].id,
            Notification.type == "SIGNATURE_APPROVED",
        )
    )
    assert staff_notif_res.scalars().first() is not None


@pytest.mark.asyncio
async def test_staff_signature_decline_and_edit_resets_to_pending(
    client: AsyncClient,
    db_session: AsyncSession,
    seed_roles_and_permissions,
):
    roles = seed_roles_and_permissions["roles"]
    team = seed_roles_and_permissions["team"]

    staff = await _create_user_with_role(
        db_session, roles["supervisor"], "sup.sig@crbcl.ca", "Sam Supervisor", team.id
    )
    it_admin = await _create_user_with_role(
        db_session, roles["it_admin"], "admin.decline@crbcl.ca", "Ada Admin", team.id
    )

    await client.put(
        "/api/v1/users/me/signature",
        json={"data_url": SAMPLE_PNG_DATA_URL, "method": "UPLOAD"},
        headers=staff["headers"],
    )

    decline_res = await client.post(
        f"/api/v1/users/{staff['user'].id}/signature/decline",
        json={"reason": "Image too blurry"},
        headers=it_admin["headers"],
    )
    assert decline_res.status_code == 200
    assert decline_res.json()["status"] == "DECLINED"
    assert decline_res.json()["decline_reason"] == "Image too blurry"

    me_res = await client.get("/api/v1/users/me/signature", headers=staff["headers"])
    me_data = me_res.json()
    assert me_data["status"] == "DECLINED"
    assert me_data["can_use_saved"] is False
    assert me_data["decline_reason"] == "Image too blurry"

    declined_notif_res = await db_session.execute(
        select(Notification).where(
            Notification.recipient_id == staff["user"].id,
            Notification.type == "SIGNATURE_DECLINED",
        )
    )
    declined_notif = declined_notif_res.scalars().first()
    assert declined_notif is not None
    assert "Image too blurry" in declined_notif.message

    # Re-submitting moves back to PENDING
    resubmit = await client.put(
        "/api/v1/users/me/signature",
        json={"data_url": SAMPLE_PNG_DATA_URL, "method": "DRAW"},
        headers=staff["headers"],
    )
    assert resubmit.status_code == 200
    assert resubmit.json()["status"] == "PENDING"
    assert resubmit.json()["can_use_saved"] is False

    # Deleting resets to NONE
    del_res = await client.delete("/api/v1/users/me/signature", headers=staff["headers"])
    assert del_res.status_code == 200
    assert del_res.json()["deleted"] is True

    after_del = await client.get("/api/v1/users/me/signature", headers=staff["headers"])
    assert after_del.json()["has_signature"] is False
    assert after_del.json()["status"] == "NONE"


@pytest.mark.asyncio
async def test_ceo_and_admin_signatures_auto_approved(
    client: AsyncClient,
    db_session: AsyncSession,
    seed_roles_and_permissions,
):
    roles = seed_roles_and_permissions["roles"]
    team = seed_roles_and_permissions["team"]

    ceo_role = Role(key="ceo", name="Chief Executive Officer", is_system=True)
    db_session.add(ceo_role)
    await db_session.flush()

    ceo = await _create_user_with_role(
        db_session, ceo_role, "ceo.sig@crbcl.ca", "Chief Executive", team.id
    )
    it_admin = await _create_user_with_role(
        db_session, roles["it_admin"], "itadmin.auto@crbcl.ca", "IT Admin Auto", team.id
    )

    ceo_res = await client.put(
        "/api/v1/users/me/signature",
        json={"data_url": SAMPLE_PNG_DATA_URL, "method": "UPLOAD"},
        headers=ceo["headers"],
    )
    assert ceo_res.status_code == 200
    ceo_data = ceo_res.json()
    assert ceo_data["status"] == "APPROVED"
    assert ceo_data["can_use_saved"] is True
    assert ceo_data["requires_admin_approval"] is False
    assert ceo_data["approved_data_url"] == SAMPLE_PNG_DATA_URL

    admin_res = await client.put(
        "/api/v1/users/me/signature",
        json={"data_url": SAMPLE_PNG_DATA_URL, "method": "DRAW"},
        headers=it_admin["headers"],
    )
    assert admin_res.status_code == 200
    admin_data = admin_res.json()
    assert admin_data["status"] == "APPROVED"
    assert admin_data["can_use_saved"] is True
    assert admin_data["requires_admin_approval"] is False

    # Confirm no pending signature approvals queued for CEO/Admin saves
    pending_res = await client.get("/api/v1/users/signatures/pending", headers=it_admin["headers"])
    assert pending_res.status_code == 200
    assert pending_res.json() == []
