"""User administration endpoints."""

from __future__ import annotations

import json
import uuid
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.audit.service import AuditService
from app.auth.dependencies import get_current_user
from app.auth.security import hash_password
from app.constants.position import POSITION_CATALOG, is_ceo_only_position
from app.constants.role import CANONICAL_ROLES, CEO_ONLY_ROLE_KEYS, validate_canonical_role_keys
from app.core.database import get_db
from app.models.role import Role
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
from app.services.user_export_service import generate_user_excel_export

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

    await db.commit()
    db.expire_all()
    refreshed = await repo.get_with_roles_and_teams(user_id)
    return _build_user_response(refreshed)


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
