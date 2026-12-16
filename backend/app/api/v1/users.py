"""User administration endpoints."""

from __future__ import annotations

import json
import re
import uuid
from datetime import UTC, date, datetime
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.audit.service import AuditService
from app.auth.dependencies import get_current_user
from app.auth.security import hash_password
from app.constants.position import POSITION_CATALOG, is_ceo_only_position
from app.constants.role import CANONICAL_ROLES, CEO_ONLY_ROLE_KEYS, validate_canonical_role_keys
from app.core.database import get_db
from app.models.role import Role, UserRole
from app.models.user import User, UserPreference
from app.models.user_invitation import UserInvitation
from app.permissions.constants import Permissions
from app.permissions.dependencies import require_any_permission, require_permission
from app.permissions.service import PermissionService
from app.repositories.user_repo import UserRepository
from app.schemas.common import PaginatedResponse, PaginationMeta
from app.schemas.user import (
    AppearancePreferences,
    PositionOptionResponse,
    RoleOptionResponse,
    UserCreate,
    UserInvitationCreateRequest,
    UserInvitationResponse,
    UserPreferencesPayload,
    UserPreferencesResponse,
    UserResponse,
    UserUpdate,
)
from app.services.invitation_service import InvitationService
from app.services.notification_service import NotificationService
from app.services.user_export_service import generate_user_excel_export
from app.services.workflow_notification_service import format_actor_name_and_role, notify_decision

router = APIRouter(prefix="/users", tags=["Users"])


def _build_user_response(user: User) -> UserResponse:

    roles = [ur.role.key for ur in user.roles if ur.role and ur.role.is_active]

    # Check preferences for persisted team_access
    team_access = []
    if hasattr(user, "preferences") and user.preferences:
        pref = next((p for p in user.preferences if p.key == "team_access"), None)
        if pref and pref.value:
            try:
                loaded = json.loads(pref.value)
                if isinstance(loaded, list):
                    team_access = [str(x) for x in loaded]
            except Exception:
                team_access = []

    is_verified_system_admin = bool(user.is_verified) and (
        user.email == "admin@crbcl.ca" or getattr(user, "is_system", False)
    )
    is_admin_or_leadership = (
        is_verified_system_admin
        or any(r in roles for r in ["executive_director", "it_admin", "director_manager", "admin", "ceo"])
    )

    if is_verified_system_admin and not any(
        r in roles for r in ["admin", "it_admin"]
    ):
        roles.append("it_admin")

    if is_admin_or_leadership and (not team_access or "all" not in [str(t).lower() for t in team_access]):
        team_access = ["all"]

    requested_role = None
    if hasattr(user, "preferences") and user.preferences:
        req_pref = next((p for p in user.preferences if p.key == "requested_role"), None)
        if req_pref and req_pref.value:
            requested_role = req_pref.value

    return UserResponse(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        display_name=user.display_name,
        phone=user.phone,
        department=getattr(user, "department", None),
        position=getattr(user, "position", None),
        is_active=user.is_active,
        is_verified=user.is_verified,
        roles=roles,
        team_access=team_access,
        requested_role=requested_role,
        invitation_pending=bool(not user.is_active and not user.is_verified),
        created_at=user.created_at,
        updated_at=user.updated_at,
    )


@router.get("", response_model=PaginatedResponse[UserResponse])
async def list_users(
    query: str | None = Query(default=None),
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=200),
    user: User = Depends(require_permission(Permissions.ADMIN_USERS_MANAGE)),
    db: AsyncSession = Depends(get_db),
):
    repo = UserRepository(db)
    users, total = await repo.list_users(query_text=query, offset=offset, limit=limit)

    return PaginatedResponse[UserResponse](
        items=[_build_user_response(u) for u in users],
        pagination=PaginationMeta(
            total=total,
            limit=limit,
            offset=offset,
            has_more=(offset + limit) < total,
        ),
    )


@router.get("/export")
async def export_users_excel(
    request: Request,
    query: str | None = Query(default=None),
    is_active: bool | None = Query(default=None),
    user: User = Depends(require_permission(Permissions.ADMIN_USERS_MANAGE)),
    db: AsyncSession = Depends(get_db),
):
    """Export user directory to an authoritative Excel (.xlsx) spreadsheet.

    Requires ADMIN_USERS_MANAGE permission.
    Columns: Username, First Name, Last Name, Status, Email, Last Login.
    """
    repo = UserRepository(db)
    users = await repo.list_users_for_export(query_text=query, is_active=is_active)

    content = generate_user_excel_export(users)
    today_str = date.today().isoformat()
    filename = f"crbcl-users-export-{today_str}.xlsx"

    audit_service = AuditService(db)
    await audit_service.log_event(
        event_type="USER_DIRECTORY_EXPORTED",
        user_id=user.id,
        entity_type="user",
        entity_id=user.id,
        after_data={"row_count": len(users), "export_format": "xlsx", "filename": filename},
        ip_address=request.client.host if request.client else None,
    )
    await db.commit()

    return Response(
        content=content,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
        },
    )


@router.get("/me/preferences", response_model=UserPreferencesResponse)
async def get_my_preferences(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Retrieve appearance and dashboard layout preferences for the authenticated user."""
    stmt = select(UserPreference).where(UserPreference.user_id == current_user.id)
    result = await db.execute(stmt)
    prefs = result.scalars().all()

    appearance = AppearancePreferences()
    dashboard_widgets = []

    for p in prefs:
        if p.key == "appearance" and p.value:
            try:
                parsed = json.loads(p.value)
                appearance = AppearancePreferences(**parsed)
            except Exception:
                pass
        elif p.key == "dashboard_widgets" and p.value:
            try:
                parsed = json.loads(p.value)
                if isinstance(parsed, list):
                    dashboard_widgets = parsed
            except Exception:
                pass

    return UserPreferencesResponse(
        appearance=appearance,
        dashboard_widgets=dashboard_widgets,
    )


@router.put("/me/preferences", response_model=UserPreferencesResponse)
async def update_my_preferences(
    payload: UserPreferencesPayload,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Update appearance and dashboard presentation preferences for the authenticated user.

    Security boundary: Personalization only controls styling and authorized widget positioning.
    It does not grant permissions, alter roles, or bypass RBAC boundaries.
    """
    appearance_json = payload.appearance.model_dump_json()

    # Save appearance preference
    stmt = select(UserPreference).where(
        UserPreference.user_id == current_user.id,
        UserPreference.key == "appearance",
    )
    res = await db.execute(stmt)
    pref = res.scalars().first()
    if pref:
        pref.value = appearance_json
    else:
        pref = UserPreference(
            user_id=current_user.id,
            key="appearance",
            value=appearance_json,
        )
        db.add(pref)

    # If widgets provided, save widgets preference
    widgets_list = []
    if payload.dashboard_widgets is not None:
        widgets_json = json.dumps(payload.dashboard_widgets)
        w_stmt = select(UserPreference).where(
            UserPreference.user_id == current_user.id,
            UserPreference.key == "dashboard_widgets",
        )
        w_res = await db.execute(w_stmt)
        w_pref = w_res.scalars().first()
        if w_pref:
            w_pref.value = widgets_json
        else:
            w_pref = UserPreference(
                user_id=current_user.id,
                key="dashboard_widgets",
                value=widgets_json,
            )
            db.add(w_pref)
        widgets_list = payload.dashboard_widgets

    await db.commit()

    return UserPreferencesResponse(
        appearance=payload.appearance,
        dashboard_widgets=widgets_list,
    )


STAFF_SIGNATURE_PREF_KEY = "staff_signature"
MAX_SIGNATURE_DATA_URL_LEN = 750_000
_SIGNATURE_DATA_URL_RE = re.compile(r"^data:image/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$", re.IGNORECASE)
_SIGNATURE_AUTO_APPROVE_ROLES = {
    "ceo",
    "chief_executive_officer",
    "it_admin",
    "admin",
    "administrator",
    "system_admin",
    "super_admin",
    "system administrator",
}
_SIGNATURE_ADMIN_REVIEW_ROLES = {
    "it_admin",
    "admin",
    "administrator",
    "system_admin",
    "super_admin",
    "system administrator",
}


class UserSignatureSaveRequest(BaseModel):
    data_url: str = Field(..., min_length=20)
    method: Literal["DRAW", "UPLOAD"] = "DRAW"


class UserSignatureDeclineRequest(BaseModel):
    reason: str | None = Field(default=None, max_length=500)


class UserSignatureResponse(BaseModel):
    has_signature: bool = False
    status: str = "NONE"  # NONE | PENDING | APPROVED | DECLINED
    method: str | None = None
    data_url: str | None = None
    approved_data_url: str | None = None
    can_use_saved: bool = False
    decline_reason: str | None = None
    submitted_at: str | None = None
    reviewed_at: str | None = None
    reviewed_by_name: str | None = None
    requires_admin_approval: bool = True


class PendingSignatureItemResponse(BaseModel):
    user_id: uuid.UUID
    full_name: str
    email: str
    department: str | None = None
    position: str | None = None
    roles: list[str] = Field(default_factory=list)
    status: str
    method: str | None = None
    data_url: str
    decline_reason: str | None = None
    submitted_at: str | None = None
    reviewed_at: str | None = None
    reviewed_by_name: str | None = None


def _user_effective_signature_roles(user: User) -> set[str]:
    keys: set[str] = set()
    for ur in getattr(user, "roles", None) or []:
        if ur.role and getattr(ur.role, "is_active", True):
            if getattr(ur.role, "key", None):
                keys.add(str(ur.role.key).lower().strip())
            if getattr(ur.role, "name", None):
                keys.add(str(ur.role.name).lower().strip())
    email_norm = (getattr(user, "email", None) or "").lower().strip()
    if email_norm == "admin@crbcl.ca" or (
        getattr(user, "is_verified", False) and getattr(user, "is_system", False)
    ):
        keys.add("it_admin")
    return keys


def _is_signature_auto_approved(user: User) -> bool:
    return bool(_user_effective_signature_roles(user) & _SIGNATURE_AUTO_APPROVE_ROLES)


def _is_signature_reviewer(user: User) -> bool:
    return bool(_user_effective_signature_roles(user) & _SIGNATURE_ADMIN_REVIEW_ROLES)


def _require_signature_reviewer(user: User) -> None:
    if not _is_signature_reviewer(user):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "error": {
                    "code": "SIGNATURE_REVIEW_ADMIN_ONLY",
                    "message": "Only IT Administrators can review, approve, or decline staff signatures.",
                }
            },
        )


def _parse_signature_pref(pref: UserPreference | None) -> dict:
    if not pref or not pref.value:
        return {}
    try:
        parsed = json.loads(pref.value)
        return parsed if isinstance(parsed, dict) else {}
    except Exception:
        return {}


def _build_signature_response(data: dict, user: User) -> UserSignatureResponse:
    status_val = str(data.get("status") or "NONE").upper()
    data_url = data.get("data_url")
    approved_url = data.get("approved_data_url")
    auto_approved = _is_signature_auto_approved(user)
    if auto_approved and data_url and status_val != "DECLINED":
        status_val = "APPROVED"
        approved_url = approved_url or data_url
    elif status_val == "APPROVED" and not approved_url and data_url:
        approved_url = data_url
    can_use_saved = bool(status_val == "APPROVED" and approved_url)
    return UserSignatureResponse(
        has_signature=bool(data_url),
        status=status_val if data_url else "NONE",
        method=data.get("method"),
        data_url=data_url,
        approved_data_url=approved_url if status_val == "APPROVED" else None,
        can_use_saved=can_use_saved,
        decline_reason=data.get("decline_reason"),
        submitted_at=data.get("submitted_at"),
        reviewed_at=data.get("reviewed_at"),
        reviewed_by_name=data.get("reviewed_by_name"),
        requires_admin_approval=not auto_approved,
    )


async def _get_signature_pref_row(db: AsyncSession, user_id: uuid.UUID) -> UserPreference | None:
    res = await db.execute(
        select(UserPreference).where(
            UserPreference.user_id == user_id,
            UserPreference.key == STAFF_SIGNATURE_PREF_KEY,
        )
    )
    return res.scalars().first()


async def _find_signature_reviewers(db: AsyncSession, exclude_user_id: uuid.UUID | None = None) -> list[User]:
    res = await db.execute(
        select(User)
        .options(selectinload(User.roles).selectinload(UserRole.role))
        .where(User.is_active.is_(True), User.deleted_at.is_(None))
    )
    users = res.scalars().all()
    return [u for u in users if _is_signature_reviewer(u) and u.id != exclude_user_id]


@router.get("/me/signature", response_model=UserSignatureResponse)
async def get_my_signature(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Get the authenticated user's saved profile signature and its approval status."""
    pref = await _get_signature_pref_row(db, current_user.id)
    data = _parse_signature_pref(pref)
    return _build_signature_response(data, current_user)


@router.put("/me/signature", response_model=UserSignatureResponse)
async def save_my_signature(
    payload: UserSignatureSaveRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Create or update the authenticated user's saved signature.

    CEO and IT Admin signatures are approved immediately; all other staff signatures
    enter PENDING status until reviewed and approved by an IT Administrator.
    """
    cleaned_data_url = payload.data_url.strip()
    if len(cleaned_data_url) > MAX_SIGNATURE_DATA_URL_LEN:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "error": {
                    "code": "SIGNATURE_TOO_LARGE",
                    "message": "Signature image is too large. Please upload a smaller PNG or JPG image.",
                }
            },
        )
    if not _SIGNATURE_DATA_URL_RE.match(cleaned_data_url):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "error": {
                    "code": "INVALID_SIGNATURE_IMAGE",
                    "message": "Signature must be a valid base64 PNG, JPEG, or WebP image.",
                }
            },
        )

    now_iso = datetime.now(UTC).isoformat()
    actor_name = current_user.full_name or current_user.display_name or current_user.email
    auto_approved = _is_signature_auto_approved(current_user)

    if auto_approved:
        sig_payload = {
            "status": "APPROVED",
            "method": payload.method,
            "data_url": cleaned_data_url,
            "approved_data_url": cleaned_data_url,
            "decline_reason": None,
            "submitted_at": now_iso,
            "reviewed_at": now_iso,
            "reviewed_by_id": str(current_user.id),
            "reviewed_by_name": actor_name,
        }
    else:
        sig_payload = {
            "status": "PENDING",
            "method": payload.method,
            "data_url": cleaned_data_url,
            "approved_data_url": None,
            "decline_reason": None,
            "submitted_at": now_iso,
            "reviewed_at": None,
            "reviewed_by_id": None,
            "reviewed_by_name": None,
        }

    pref = await _get_signature_pref_row(db, current_user.id)
    serialized = json.dumps(sig_payload)
    if pref:
        pref.value = serialized
    else:
        pref = UserPreference(
            user_id=current_user.id,
            key=STAFF_SIGNATURE_PREF_KEY,
            value=serialized,
        )
        db.add(pref)

    if not auto_approved:
        _, _, actor_label = await format_actor_name_and_role(db, current_user.id)
        reviewers = await _find_signature_reviewers(db, exclude_user_id=current_user.id)
        notif_service = NotificationService(db)
        method_label = "uploaded" if payload.method == "UPLOAD" else "drawn"
        await notif_service.notify_user(
            recipient_id=current_user.id,
            event_type="SIGNATURE_APPROVAL_PENDING",
            title="Signature Sent — Pending Approval",
            message=f"Your {method_label} profile signature has been sent and is pending administrator approval.",
            related_entity_type="user_signature",
            related_entity_id=current_user.id,
            priority="NORMAL",
        )
        for admin_user in reviewers:
            await notif_service.notify_user(
                recipient_id=admin_user.id,
                event_type="SIGNATURE_APPROVAL_REQUEST",
                title=f"Signature Approval Required: {actor_name}",
                message=f"{actor_label} submitted a {method_label} profile signature awaiting your preview and approval.",
                related_entity_type="user_signature",
                related_entity_id=current_user.id,
                priority="HIGH",
            )

    audit_service = AuditService(db)
    await audit_service.log_event(
        event_type="USER_SIGNATURE_APPROVED" if auto_approved else "USER_SIGNATURE_SUBMITTED",
        user_id=current_user.id,
        entity_type="user_signature",
        entity_id=current_user.id,
        after_data={"status": sig_payload["status"], "method": payload.method, "auto_approved": auto_approved},
        ip_address=request.client.host if request.client else None,
    )

    await db.commit()
    return _build_signature_response(sig_payload, current_user)


@router.delete("/me/signature", status_code=status.HTTP_200_OK)
async def delete_my_signature(
    request: Request,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Remove the authenticated user's saved profile signature."""
    pref = await _get_signature_pref_row(db, current_user.id)
    if pref:
        await db.delete(pref)
        audit_service = AuditService(db)
        await audit_service.log_event(
            event_type="USER_SIGNATURE_DELETED",
            user_id=current_user.id,
            entity_type="user_signature",
            entity_id=current_user.id,
            ip_address=request.client.host if request.client else None,
        )
        await db.commit()
    return {"deleted": True}


@router.get("/signatures/pending", response_model=list[PendingSignatureItemResponse])
async def list_pending_signatures(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """List all staff signatures awaiting IT Administrator approval."""
    _require_signature_reviewer(current_user)
    res = await db.execute(
        select(UserPreference, User)
        .join(User, User.id == UserPreference.user_id)
        .options(selectinload(User.roles).selectinload(UserRole.role))
        .where(
            UserPreference.key == STAFF_SIGNATURE_PREF_KEY,
            User.deleted_at.is_(None),
        )
    )
    rows = res.all()
    items: list[PendingSignatureItemResponse] = []
    for pref, target_user in rows:
        data = _parse_signature_pref(pref)
        if str(data.get("status") or "").upper() != "PENDING" or not data.get("data_url"):
            continue
        role_keys = [ur.role.key for ur in (target_user.roles or []) if ur.role and ur.role.is_active]
        items.append(
            PendingSignatureItemResponse(
                user_id=target_user.id,
                full_name=target_user.full_name or target_user.display_name or target_user.email,
                email=target_user.email,
                department=getattr(target_user, "department", None),
                position=getattr(target_user, "position", None),
                roles=role_keys,
                status="PENDING",
                method=data.get("method"),
                data_url=data["data_url"],
                decline_reason=data.get("decline_reason"),
                submitted_at=data.get("submitted_at"),
                reviewed_at=data.get("reviewed_at"),
                reviewed_by_name=data.get("reviewed_by_name"),
            )
        )
    items.sort(key=lambda x: x.submitted_at or "", reverse=True)
    return items


def _reject_ceo_only_assignment(*, role_keys: list[str] | None = None, position: str | None = None) -> None:
    """Prevent non-CEO admin endpoints from provisioning or modifying CEO-only Executive Office roles/positions."""
    if role_keys and any(rk in CEO_ONLY_ROLE_KEYS for rk in role_keys):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "error": {
                    "code": "CEO_ONLY_ACCOUNT_RESTRICTED",
                    "message": "Associate Executive Officer and Executive Assistant roles can only be created or managed by the CEO.",
                }
            },
        )
    if position and is_ceo_only_position(position):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "error": {
                    "code": "CEO_ONLY_ACCOUNT_RESTRICTED",
                    "message": "Associate Executive Officer and Executive Assistant positions can only be created or managed by the CEO.",
                }
            },
        )


@router.get("/roles", response_model=list[RoleOptionResponse])
async def list_assignable_roles(
    user: User = Depends(require_permission(Permissions.ADMIN_ROLES_MANAGE)),
    db: AsyncSession = Depends(get_db),
):
    """Return authoritative canonical CRBCL role options for administrators (excluding CEO-only roles)."""
    res = await db.execute(select(Role))
    inactive_keys = {r.key for r in res.scalars().all() if not r.is_active}
    return [
        RoleOptionResponse(
            key=str(r["key"]),
            name=str(r["name"]),
            label=str(r["label"]),
            description=str(r["description"]),
            department_restrictions=None,
        )
        for r in CANONICAL_ROLES
        if str(r["key"]) not in inactive_keys and str(r["key"]) not in CEO_ONLY_ROLE_KEYS
    ]


@router.get("/positions", response_model=list[PositionOptionResponse])
async def list_staff_positions(
    user: User = Depends(require_any_permission(Permissions.ADMIN_USERS_MANAGE, Permissions.ADMIN_ROLES_MANAGE)),
):
    """Return canonical CRBCL HR staff position titles for administrators (excluding CEO-only positions)."""
    return [
        PositionOptionResponse(
            title=str(item["title"]),
            divisions=[str(d) for d in item.get("divisions", ())],
            workbook_departments=[str(d) for d in item.get("workbook_departments", ())],
            is_policy_only=bool(item.get("is_policy_only")),
        )
        for item in POSITION_CATALOG
        if not bool(item.get("is_ceo_only"))
    ]


@router.post("/invitations", response_model=UserInvitationResponse, status_code=status.HTTP_201_CREATED)
async def create_staff_invitation(
    payload: UserInvitationCreateRequest,
    request: Request,
    user: User = Depends(require_permission(Permissions.ADMIN_USERS_MANAGE)),
    db: AsyncSession = Depends(get_db),
):
    """Create or re-issue a secure single-use staff onboarding invitation without temporary passwords."""
    service = InvitationService(db)
    invitation_id, invitation_expires_at, fresh_user, is_reinvite = await service.create_and_send_invitation(
        actor=user,
        email=str(payload.email),
        full_name=payload.full_name,
        position=payload.position,
        department=payload.department,
        role_keys=payload.role_keys,
        team_access=payload.team_access,
        team_ids=payload.team_ids,
        expires_in_hours=payload.expires_in_hours,
        resend=payload.resend,
        ip_address=request.client.host if request.client else None,
    )
    user_resp = _build_user_response(fresh_user)
    role_pending = len(user_resp.roles) == 0
    action_word = "re-issued" if is_reinvite else "sent"
    return UserInvitationResponse(
        invitation_id=invitation_id,
        user=user_resp,
        expires_at=invitation_expires_at,
        email_sent=True,
        role_pending=role_pending,
        message=f"Single-use onboarding invitation {action_word}. Staff member must self-set password and 6-digit PIN.",
    )


@router.get("/{user_id}", response_model=UserResponse)
async def get_user(
    user_id: uuid.UUID,
    user: User = Depends(require_permission(Permissions.ADMIN_USERS_MANAGE)),
    db: AsyncSession = Depends(get_db),
):
    repo = UserRepository(db)
    target_user = await repo.get_with_roles_and_teams(user_id)
    if not target_user or target_user.is_deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "USER_NOT_FOUND", "message": "User not found"}},
        )
    return _build_user_response(target_user)


@router.patch("/{user_id}/approve", response_model=UserResponse)
async def approve_user(
    user_id: uuid.UUID,
    request: Request,
    role_key: str = Query(..., min_length=1),
    user: User = Depends(require_permission(Permissions.ADMIN_ROLES_MANAGE)),
    db: AsyncSession = Depends(get_db),
):
    repo = UserRepository(db)
    target_user = await repo.get_with_roles_and_teams(user_id)
    if not target_user or target_user.is_deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "USER_NOT_FOUND", "message": "User not found"}},
        )
    try:
        validated_keys = validate_canonical_role_keys([role_key], allow_empty=False)
        canonical_role_key = validated_keys[0]
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"error": {"code": "INVALID_ROLE", "message": str(exc)}},
        )
    _reject_ceo_only_assignment(role_keys=[canonical_role_key])
    role_res = await db.execute(select(Role).where(Role.key == canonical_role_key))
    role_obj = role_res.scalars().first()
    if not role_obj or not role_obj.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"error": {"code": "INVALID_ROLE", "message": f"Role '{canonical_role_key}' is inactive or not found"}},
        )
    if not target_user.is_active and not target_user.is_verified:
        pending_inv_res = await db.execute(
            select(UserInvitation.id).where(
                UserInvitation.user_id == target_user.id,
                UserInvitation.used_at.is_(None),
                UserInvitation.revoked_at.is_(None),
            )
        )
        if pending_inv_res.scalars().first() is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={
                    "error": {
                        "code": "INVITATION_PENDING_SETUP",
                        "message": "Staff member must complete their single-use invitation setup (password & PIN) before account approval.",
                    }
                },
            )
    target_user.is_active = True
    target_user.is_verified = True
    await repo.assign_roles(target_user.id, [canonical_role_key], assigned_by=user.id)

    requested_role = None
    if hasattr(target_user, "preferences") and target_user.preferences:
        req_pref = next((p for p in target_user.preferences if p.key == "requested_role"), None)
        if req_pref and req_pref.value:
            requested_role = req_pref.value

    audit_service = AuditService(db)
    await audit_service.log_event(
        event_type="USER_APPROVED",
        user_id=user.id,
        entity_type="user",
        entity_id=target_user.id,
        after_data={
            "email": target_user.email,
            "assigned_role": canonical_role_key,
            "requested_role": requested_role,
        },
        ip_address=request.client.host if request.client else None,
    )

    await notify_decision(
        db,
        actor_id=user.id,
        recipient_ids=[target_user.id],
        item_label=f"Account Role Assignment ({role_obj.name})",
        decision_verb="approved",
        entity_type="user",
        entity_id=target_user.id,
        notif_type="USER_APPROVED",
        priority="NORMAL",
    )

    await db.commit()
    db.expire_all()
    refreshed = await repo.get_with_roles_and_teams(user_id)
    return _build_user_response(refreshed)


@router.post("/{user_id}/signature/approve", response_model=PendingSignatureItemResponse)
async def approve_user_signature(
    user_id: uuid.UUID,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Approve a staff member's pending saved signature so they can reuse it across the platform."""
    _require_signature_reviewer(current_user)
    repo = UserRepository(db)
    target_user = await repo.get_with_roles_and_teams(user_id)
    if not target_user or target_user.is_deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "USER_NOT_FOUND", "message": "User not found"}},
        )
    pref = await _get_signature_pref_row(db, user_id)
    data = _parse_signature_pref(pref)
    if not pref or not data.get("data_url"):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "SIGNATURE_NOT_FOUND", "message": "No saved signature found for this staff member."}},
        )

    now_iso = datetime.now(UTC).isoformat()
    reviewer_name, _, reviewer_label = await format_actor_name_and_role(db, current_user.id)
    updated = {
        **data,
        "status": "APPROVED",
        "approved_data_url": data["data_url"],
        "decline_reason": None,
        "reviewed_at": now_iso,
        "reviewed_by_id": str(current_user.id),
        "reviewed_by_name": reviewer_label,
    }
    pref.value = json.dumps(updated)

    notif_service = NotificationService(db)
    await notif_service.notify_user(
        recipient_id=target_user.id,
        event_type="SIGNATURE_APPROVED",
        title="Your Saved Signature Was Approved",
        message=f"Your profile signature was approved by {reviewer_label}. You can now click 'Use My Saved Signature' wherever your signature is required.",
        related_entity_type="user_signature",
        related_entity_id=target_user.id,
        priority="NORMAL",
    )

    audit_service = AuditService(db)
    await audit_service.log_event(
        event_type="USER_SIGNATURE_APPROVED",
        user_id=current_user.id,
        entity_type="user_signature",
        entity_id=target_user.id,
        after_data={"target_email": target_user.email, "reviewed_by": reviewer_name},
        ip_address=request.client.host if request.client else None,
    )

    await db.commit()
    role_keys = [ur.role.key for ur in (target_user.roles or []) if ur.role and ur.role.is_active]
    return PendingSignatureItemResponse(
        user_id=target_user.id,
        full_name=target_user.full_name or target_user.display_name or target_user.email,
        email=target_user.email,
        department=getattr(target_user, "department", None),
        position=getattr(target_user, "position", None),
        roles=role_keys,
        status="APPROVED",
        method=updated.get("method"),
        data_url=updated["data_url"],
        decline_reason=None,
        submitted_at=updated.get("submitted_at"),
        reviewed_at=now_iso,
        reviewed_by_name=reviewer_name,
    )


@router.post("/{user_id}/signature/decline", response_model=PendingSignatureItemResponse)
async def decline_user_signature(
    user_id: uuid.UUID,
    request: Request,
    payload: UserSignatureDeclineRequest | None = None,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Decline a staff member's pending saved signature and notify them."""
    _require_signature_reviewer(current_user)
    repo = UserRepository(db)
    target_user = await repo.get_with_roles_and_teams(user_id)
    if not target_user or target_user.is_deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "USER_NOT_FOUND", "message": "User not found"}},
        )
    pref = await _get_signature_pref_row(db, user_id)
    data = _parse_signature_pref(pref)
    if not pref or not data.get("data_url"):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "SIGNATURE_NOT_FOUND", "message": "No saved signature found for this staff member."}},
        )

    now_iso = datetime.now(UTC).isoformat()
    reviewer_name, _, reviewer_label = await format_actor_name_and_role(db, current_user.id)
    clean_reason = payload.reason.strip() if payload and payload.reason else None
    updated = {
        **data,
        "status": "DECLINED",
        "approved_data_url": None,
        "decline_reason": clean_reason,
        "reviewed_at": now_iso,
        "reviewed_by_id": str(current_user.id),
        "reviewed_by_name": reviewer_label,
    }
    pref.value = json.dumps(updated)

    reason_suffix = f" Reason: {clean_reason}" if clean_reason else " Please upload or draw a clearer signature in your Profile."
    notif_service = NotificationService(db)
    await notif_service.notify_user(
        recipient_id=target_user.id,
        event_type="SIGNATURE_DECLINED",
        title="Your Saved Signature Was Declined",
        message=f"Your profile signature was declined by {reviewer_label}.{reason_suffix}",
        related_entity_type="user_signature",
        related_entity_id=target_user.id,
        priority="HIGH",
    )

    audit_service = AuditService(db)
    await audit_service.log_event(
        event_type="USER_SIGNATURE_DECLINED",
        user_id=current_user.id,
        entity_type="user_signature",
        entity_id=target_user.id,
        after_data={"target_email": target_user.email, "reviewed_by": reviewer_name, "reason": clean_reason},
        ip_address=request.client.host if request.client else None,
    )

    await db.commit()
    role_keys = [ur.role.key for ur in (target_user.roles or []) if ur.role and ur.role.is_active]
    return PendingSignatureItemResponse(
        user_id=target_user.id,
        full_name=target_user.full_name or target_user.display_name or target_user.email,
        email=target_user.email,
        department=getattr(target_user, "department", None),
        position=getattr(target_user, "position", None),
        roles=role_keys,
        status="DECLINED",
        method=updated.get("method"),
        data_url=updated["data_url"],
        decline_reason=clean_reason,
        submitted_at=updated.get("submitted_at"),
        reviewed_at=now_iso,
        reviewed_by_name=reviewer_name,
    )


@router.post("", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
async def create_user(
    payload: UserCreate,
    request: Request,
    user: User = Depends(require_permission(Permissions.ADMIN_USERS_MANAGE)),
    db: AsyncSession = Depends(get_db),
):
    _reject_ceo_only_assignment(role_keys=payload.role_keys, position=payload.position)
    repo = UserRepository(db)
    normalized = payload.email.strip().lower()

    # Check existence
    existing = await repo.list(filters={"email_normalized": normalized})
    if existing[0]:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"error": {"code": "EMAIL_EXISTS", "message": "User with this email already exists"}},
        )

    new_user = await repo.create(
        email=payload.email.strip(),
        email_normalized=normalized,
        password_hash=hash_password(payload.password),
        full_name=payload.full_name,
        department=payload.department,
        position=payload.position,
        is_active=True,
        is_verified=True,
        created_by=user.id,
        updated_by=user.id,
    )

    if payload.role_keys:
        perm_service = PermissionService(db)
        if not await perm_service.user_has_permission(user.id, Permissions.ADMIN_ROLES_MANAGE):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={"error": {"code": "PERMISSION_DENIED", "message": "Permission denied: admin.roles.manage is required to assign roles"}},
            )
        roles_res = await db.execute(select(Role).where(Role.key.in_(payload.role_keys)))
        found_roles = {r.key: r for r in roles_res.scalars().all()}
        for rk in payload.role_keys:
            if rk not in found_roles or not found_roles[rk].is_active:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail={"error": {"code": "INVALID_ROLE", "message": f"Role '{rk}' is inactive or not found"}},
                )
        await repo.assign_roles(new_user.id, payload.role_keys, assigned_by=user.id)

    if payload.team_ids:
        await repo.assign_teams(new_user.id, payload.team_ids, assigned_by=user.id)

    audit_service = AuditService(db)
    await audit_service.log_event(
        event_type="USER_CREATED",
        user_id=user.id,
        entity_type="user",
        entity_id=new_user.id,
        after_data={"email": new_user.email, "roles": payload.role_keys},
        ip_address=request.client.host if request.client else None,
    )

    try:
        from app.services.notification_service import NotificationService

        await NotificationService(db).notify_user(
            recipient_id=new_user.id,
            event_type="WELCOME",
            title="Welcome to CRBCL Family Wellness Platform",
            message=f"Welcome {new_user.full_name or new_user.email}! Your staff account has been activated and is ready to use.",
            priority="NORMAL",
            recipient_email=new_user.email,
        )
    except Exception:
        pass

    created_user_id = new_user.id
    await db.commit()
    db.expire_all()
    fresh = await repo.get_with_roles_and_teams(created_user_id)
    return _build_user_response(fresh)


@router.patch("/{user_id}", response_model=UserResponse)
async def update_user(
    user_id: uuid.UUID,
    payload: UserUpdate,
    request: Request,
    user: User = Depends(require_permission(Permissions.ADMIN_USERS_MANAGE)),
    db: AsyncSession = Depends(get_db),
):
    repo = UserRepository(db)
    target = await repo.get_with_roles_and_teams(user_id)
    if not target or target.is_deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "USER_NOT_FOUND", "message": "User not found"}},
        )
    target_role_keys = [ur.role.key for ur in (target.roles or []) if ur.role and ur.role.is_active]
    _reject_ceo_only_assignment(role_keys=target_role_keys, position=target.position)

    update_fields = payload.model_dump(exclude_unset=True, exclude={"role", "role_keys", "team_access", "team_ids"})
    update_fields["updated_by"] = user.id

    # Determine role keys from role_keys or role
    role_keys = payload.role_keys
    if role_keys is None and payload.role:
        role_keys = ["executive_director", "it_admin"] if payload.role == "admin" else [payload.role]
    _reject_ceo_only_assignment(role_keys=role_keys, position=update_fields.get("position"))

    if update_fields:
        await repo.update(target, **update_fields)

    if role_keys is not None:
        perm_service = PermissionService(db)
        if not await perm_service.user_has_permission(user.id, Permissions.ADMIN_ROLES_MANAGE):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={"error": {"code": "PERMISSION_DENIED", "message": "Permission denied: admin.roles.manage is required to assign roles"}},
            )
        roles_res = await db.execute(select(Role).where(Role.key.in_(role_keys)))
        found_roles = {r.key: r for r in roles_res.scalars().all()}
        for rk in role_keys:
            if rk not in found_roles or not found_roles[rk].is_active:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail={"error": {"code": "INVALID_ROLE", "message": f"Role '{rk}' is inactive or not found"}},
                )
        await repo.assign_roles(user_id, role_keys, assigned_by=user.id)

    if payload.team_access is not None:
        pref_res = await db.execute(
            select(UserPreference).where(
                UserPreference.user_id == user_id,
                UserPreference.key == "team_access",
            )
        )
        pref = pref_res.scalars().first()
        raw_val = json.dumps(payload.team_access)
        if pref:
            pref.value = raw_val
        else:
            pref = UserPreference(user_id=user_id, key="team_access", value=raw_val)
            db.add(pref)

    if payload.team_ids is not None:
        await repo.assign_teams(user_id, payload.team_ids, assigned_by=user.id)

    try:
        from app.services.notification_service import NotificationService

        notif_svc = NotificationService(db)
        if role_keys is not None:
            role_labels = ", ".join(rk.replace("_", " ").title() for rk in role_keys) or "Updated"
            await notif_svc.notify_user(
                recipient_id=target.id,
                event_type="ROLE_UPDATED",
                title="Your Platform Role Was Updated",
                message=f"An administrator updated your assigned role(s) to: {role_labels}.",
                priority="NORMAL",
                recipient_email=target.email,
            )
        if update_fields.get("is_active") is False:
            await notif_svc.notify_user(
                recipient_id=target.id,
                event_type="ACCOUNT_RESTRICTED",
                title="Account Access Restricted",
                message="Your account access has been restricted or deactivated by an administrator.",
                priority="HIGH",
                recipient_email=target.email,
            )
    except Exception:
        pass

    target_user_id = target.id
    await db.commit()
    db.expire_all()
    fresh = await repo.get_with_roles_and_teams(target_user_id)
    return _build_user_response(fresh)


@router.delete("/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_user(
    user_id: uuid.UUID,
    request: Request,
    user: User = Depends(require_permission(Permissions.ADMIN_USERS_MANAGE)),
    db: AsyncSession = Depends(get_db),
):
    if user.id == user_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"error": {"code": "CANNOT_DELETE_SELF", "message": "You cannot delete your own administrator account"}},
        )
    repo = UserRepository(db)
    target = await repo.get_with_roles_and_teams(user_id)
    if not target or target.deleted_at is not None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "USER_NOT_FOUND", "message": "User not found"}},
        )
    target_role_keys = [ur.role.key for ur in (target.roles or []) if ur.role and ur.role.is_active]
    _reject_ceo_only_assignment(role_keys=target_role_keys, position=target.position)
    await repo.hard_delete_user(target)

    audit_service = AuditService(db)
    await audit_service.log_event(
        event_type="USER_DELETED",
        user_id=user.id,
        entity_type="user",
        entity_id=user_id,
        after_data={"deleted_user_email": target.email},
        ip_address=request.client.host if request.client else None,
    )
    await db.commit()
    return None
