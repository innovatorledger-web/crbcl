"""Tests for the public CRBCL Intake Form submission & Intake/Contact Us update workflow."""

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.security import create_access_token, hash_password
from app.models.notification import Notification
from app.models.role import Permission, Role, RolePermission, UserRole
from app.models.user import User
from app.permissions.constants import Permissions

SAMPLE_SIG = (
    "data:image/png;base64,"
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="
)


@pytest.mark.asyncio
async def test_public_crbcl_intake_submit_and_staff_update(
    client: AsyncClient,
    db_session: AsyncSession,
    seed_roles_and_permissions,
):
    needed_keys = [
        Permissions.PUBLIC_INTAKE_READ.value,
        Permissions.PUBLIC_INTAKE_TRIAGE.value,
        Permissions.PUBLIC_INTAKE_ROUTE.value,
        Permissions.PUBLIC_INTAKE_NOTE.value,
    ]
    perm_rows = (
        await db_session.execute(select(Permission).where(Permission.key.in_(needed_keys)))
    ).scalars().all()
    fd_role = Role(key="front_desk", name="Intake / Contact Us Staff", is_system=True)
    db_session.add(fd_role)
    await db_session.flush()
    for perm in perm_rows:
        db_session.add(RolePermission(role_id=fd_role.id, permission_id=perm.id))

    staff = User(
        email="intake.contactus@crbcl.ca",
        email_normalized="intake.contactus@crbcl.ca",
        password_hash=hash_password("password123"),
        full_name="Front Intake Staff",
        is_active=True,
        is_verified=True,
    )
    db_session.add(staff)
    await db_session.flush()
    db_session.add(UserRole(user_id=staff.id, role_id=fd_role.id))
    await db_session.commit()

    staff_headers = {"Authorization": f"Bearer {create_access_token(staff.id)}"}

    # 1. Public unauthenticated user submits CRBCL Intake Form
    submit_payload = {
        "past_crbcl_supports": "No",
        "is_urgent": "Yes",
        "applicant": {
            "legal_name": "Barbara Nicole (Stonechild) Morin",
            "gender": "Female",
            "date_of_birth": "1992-05-14",
            "band": "Cowessess First Nation",
            "status_number": "1234567890",
            "health_number": "987654321",
            "phone": "(306) 555-1234",
            "email": "barbara@example.com",
            "relationship_to_children": "Mother",
            "address": {
                "street_address": "101 Main St",
                "city": "Regina",
                "province": "Saskatchewan",
                "postal_code": "S4P 1Y2",
            },
        },
        "children_count": 1,
        "children": [
            {
                "legal_name": "Little Morin",
                "date_of_birth": "2019-09-01",
                "band": "Cowessess First Nation",
            }
        ],
        "other_family_members": [],
        "referral_source": "Word of Mouth",
        "family_history": "Seeking cultural and family support.",
        "selected_services": ["Cultural Support", "Home Fire (Household Wellness Program)"],
        "requested_supports": "Cultural guidance and household wellness supports.",
        "professionals_involved": ["Chief Red Bear Children's Lodge"],
        "privacy_consent": True,
        "signature_data_url": SAMPLE_SIG,
    }

    pub_res = await client.post("/api/v1/front-desk/public-intake", json=submit_payload)
    assert pub_res.status_code == 201, pub_res.text
    pub_data = pub_res.json()
    submission_id = pub_data["submission_id"]
    assert pub_data["status"] == "RECEIVED"

    # Staff receives notification
    notif_res = await db_session.execute(
        select(Notification).where(
            Notification.recipient_id == staff.id,
            Notification.type == "PUBLIC_INTAKE_RECEIVED",
        )
    )
    assert notif_res.scalars().first() is not None

    # 2. Submission appears in Intake / Contact Us queue
    list_res = await client.get("/api/v1/front-desk/submissions", headers=staff_headers)
    assert list_res.status_code == 200
    items = list_res.json()["items"]
    assert len(items) == 1
    assert items[0]["id"] == submission_id
    assert items[0]["urgency"] == "High"
    assert items[0]["payload_raw"]["form_version"] == "crbcl_intake_v1"

    # 3. Intake / Contact Us staff updates the submitted form
    updated_raw = {
        **items[0]["payload_raw"],
        "is_urgent": "No",
        "applicant": {
            **items[0]["payload_raw"]["applicant"],
            "phone": "(306) 555-9999",
        },
        "requested_supports": "Updated support details confirmed by phone.",
    }
    patch_res = await client.patch(
        f"/api/v1/front-desk/submissions/{submission_id}",
        json={"payload_raw": updated_raw, "front_desk_notes": "Called family and updated phone."},
        headers=staff_headers,
    )
    assert patch_res.status_code == 200, patch_res.text
    updated = patch_res.json()
    assert updated["status"] == "FRONT_DESK_REVIEW"
    assert updated["submitter_phone"] == "(306) 555-9999"
    assert updated["urgency"] == "Medium"
    assert "Updated support details confirmed by phone." in updated["details"]
    assert updated["front_desk_notes"] == "Called family and updated phone."
    assert any("updated by Intake / Contact Us staff" in (h.get("reason_note") or "") for h in updated["routing_history"])
