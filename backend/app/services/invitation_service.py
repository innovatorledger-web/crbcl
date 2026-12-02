"""Secure single-use invitation service for CRBCL staff onboarding."""

from __future__ import annotations

import hashlib
import json
import re
import secrets
import uuid
from datetime import UTC, datetime, timedelta

from fastapi import HTTPException, status
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.audit.service import AuditService
from app.auth.security import hash_password
from app.auth.service import AuthService
from app.constants.department import DEPARTMENTS
from app.constants.position import is_ceo_only_position, normalize_position
from app.constants.role import CEO_ONLY_ROLE_KEYS, validate_canonical_role_keys
from app.core.config import get_settings
from app.models.role import Role
from app.models.user import User, UserPreference
from app.models.user_invitation import UserInvitation
from app.permissions.constants import Permissions
from app.permissions.service import PermissionService
from app.repositories.user_repo import UserRepository
from app.services.email_service import (
    EmailService,
    MailDeliveryError,
    MailProviderUnconfiguredError,
)


def hash_invitation_token(raw_token: str) -> str:
    """Compute deterministic SHA-256 hex digest of an invitation token."""
    return hashlib.sha256(raw_token.strip().encode("utf-8")).hexdigest()


def generate_invitation_token() -> tuple[str, str]:
    """Generate a high-entropy URL-safe invitation token and its SHA-256 hash."""
    raw_token = secrets.token_urlsafe(32)
    return raw_token, hash_invitation_token(raw_token)


def as_utc(dt: datetime | None) -> datetime | None:
    """Normalize SQLite/Postgres datetimes to timezone-aware UTC for safe comparison."""
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


def mask_email(email: str) -> str:
    """Mask local/domain portions of an email for non-sensitive confirmation display."""
    raw = (email or "").strip()
    if "@" not in raw:
        return "***"
    local, domain = raw.split("@", 1)
    masked_local = f"{local[0]}***" if len(local) > 1 else "*"
    return f"{masked_local}@{domain}"


def validate_onboarding_password(password: str) -> str:
    """Enforce password complexity requirements when staff self-activate an account."""
    if len(password) < 8 or len(password) > 128:
        raise ValueError("Password must be between 8 and 128 characters long.")
    if not re.search(r"[A-Z]", password):
        raise ValueError("Password must contain at least one uppercase letter.")
    if not re.search(r"[a-z]", password):
        raise ValueError("Password must contain at least one lowercase letter.")
    if not re.search(r"\d", password):
        raise ValueError("Password must contain at least one number.")
    return password


class InvitationService:
    """Coordinates hash-only single-use invitation tokens without password/PIN transmission."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.repo = UserRepository(db)
        self.settings = get_settings()

    async def create_and_send_invitation(
        self,
        *,
        actor: User,
        email: str,
        full_name: str,
        position: str | None = None,
        department: str | None = None,
        role_keys: list[str] | None = None,
        team_access: list[str] | None = None,
        team_ids: list[uuid.UUID] | None = None,
        expires_in_hours: int = 48,
        resend: bool = False,
        ip_address: str | None = None,
    ) -> tuple[uuid.UUID, datetime, User, bool]:
        normalized_email = email.strip().lower()
        canonical_position = normalize_position(position)
        if department is not None and department not in DEPARTMENTS:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={"error": {"code": "INVALID_DEPARTMENT", "message": "Invalid department"}},
            )

        normalized_roles = validate_canonical_role_keys(role_keys or [], allow_empty=True)
        if any(rk in CEO_ONLY_ROLE_KEYS for rk in normalized_roles) or is_ceo_only_position(canonical_position):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={
                    "error": {
                        "code": "CEO_ONLY_ACCOUNT_RESTRICTED",
                        "message": "Associate Executive Officer and Executive Assistant accounts can only be provisioned by the CEO.",
                    }
                },
            )
        requested_teams = list(team_access or [])
        requested_team_ids = list(team_ids or [])

        if normalized_roles or requested_teams or requested_team_ids:
            perm_service = PermissionService(self.db)
            if not await perm_service.user_has_permission(actor.id, Permissions.ADMIN_ROLES_MANAGE):
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail={
                        "error": {
                            "code": "PERMISSION_DENIED",
                            "message": "Permission denied: admin.roles.manage is required to assign roles or teams",
                        }
                    },
                )

        if normalized_roles:
            roles_res = await self.db.execute(select(Role).where(Role.key.in_(normalized_roles)))
            found_roles = {r.key: r for r in roles_res.scalars().all()}
            for rk in normalized_roles:
                if rk not in found_roles or not found_roles[rk].is_active:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail={"error": {"code": "INVALID_ROLE", "message": f"Role '{rk}' is inactive or not found"}},
                    )

        existing_res = await self.db.execute(
            select(User).where(User.email_normalized == normalized_email, User.deleted_at.is_(None))
        )
        existing_user = existing_res.scalars().first()

        now = datetime.now(UTC)
        is_reinvite = False

        if existing_user:
            if existing_user.is_active or existing_user.is_verified:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail={
                        "error": {
                            "code": "EMAIL_EXISTS",
                            "message": "An active or verified user with this email already exists.",
                        }
                    },
                )
            if not resend:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail={
                        "error": {
                            "code": "INVITATION_ALREADY_EXISTS",
                            "message": "A pending invitation already exists for this email. Resend to issue a fresh single-use link.",
                        }
                    },
                )
            is_reinvite = True
            target_user = existing_user
            target_user.full_name = full_name.strip()
            if canonical_position is not None:
                target_user.position = canonical_position
            if department is not None:
                target_user.department = department
            target_user.updated_by = actor.id

            # Invalidate all previous unused/unrevoked invitations for this pending user
            await self.db.execute(
                update(UserInvitation)
                .where(
                    UserInvitation.user_id == target_user.id,
                    UserInvitation.used_at.is_(None),
                    UserInvitation.revoked_at.is_(None),
                )
                .values(revoked_at=now)
                .execution_options(synchronize_session=False)
            )
        else:
            # Unusable random password hash until the staff member completes /accept-invite
            unusable_secret = secrets.token_urlsafe(48)
            target_user = await self.repo.create(
                email=email.strip(),
                email_normalized=normalized_email,
                password_hash=hash_password(unusable_secret),
                full_name=full_name.strip(),
                department=department,
                position=canonical_position,
                is_active=False,
                is_verified=False,
                created_by=actor.id,
                updated_by=actor.id,
            )

        if normalized_roles:
            await self.repo.assign_roles(target_user.id, normalized_roles, assigned_by=actor.id)

        if requested_teams:
            pref_res = await self.db.execute(
                select(UserPreference).where(
                    UserPreference.user_id == target_user.id,
                    UserPreference.key == "team_access",
                )
            )
            pref = pref_res.scalars().first()
            raw_teams = json.dumps(requested_teams)
            if pref:
                pref.value = raw_teams
            else:
                self.db.add(UserPreference(user_id=target_user.id, key="team_access", value=raw_teams))

        if requested_team_ids:
            await self.repo.assign_teams(target_user.id, requested_team_ids, assigned_by=actor.id)

        raw_token, token_hash = generate_invitation_token()
        expires_at = now + timedelta(hours=expires_in_hours)
        invitation = UserInvitation(
            user_id=target_user.id,
            email_normalized=normalized_email,
            token_hash=token_hash,
            expires_at=expires_at,
            created_by=actor.id,
        )
        self.db.add(invitation)
        await self.db.flush()

        audit_service = AuditService(self.db)
        await audit_service.log_event(
            event_type="USER_REINVITED" if is_reinvite else "USER_INVITED",
            user_id=actor.id,
            entity_type="user",
            entity_id=target_user.id,
            after_data={
                "invitation_id": str(invitation.id),
                "position": target_user.position,
                "department": target_user.department,
                "roles": normalized_roles,
                "role_pending": len(normalized_roles) == 0,
                "expires_at": expires_at.isoformat(),
                "resend": is_reinvite,
            },
            ip_address=ip_address,
        )
        await self.db.flush()

        frontend_url = (self.settings.frontend_url or "https://genserver.online").rstrip("/")
        invite_url = f"{frontend_url}/accept-invite?token={raw_token}"

        email_service = EmailService(self.db)
        try:
            await email_service.send_invitation_email(
                to_email=target_user.email,
                full_name=target_user.full_name,
                invite_url=invite_url,
                position=target_user.position,
                expires_hours=expires_in_hours,
            )
        except MailProviderUnconfiguredError as exc:
            await self.db.rollback()
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail={"error": {"code": "EMAIL_PROVIDER_UNCONFIGURED", "message": str(exc)}},
            ) from exc
        except MailDeliveryError as exc:
            await self.db.rollback()
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail={"error": {"code": "EMAIL_DELIVERY_FAILED", "message": str(exc)}},
            ) from exc

        target_user_id = target_user.id
        invitation_id = invitation.id
        invitation_expires_at = invitation.expires_at
        await self.db.commit()
        self.db.expire_all()
        fresh_user = await self.repo.get_with_roles_and_teams(target_user_id)
        return invitation_id, invitation_expires_at, fresh_user, is_reinvite

    async def validate_token(self, raw_token: str) -> tuple[UserInvitation, User]:
        """Validate a plaintext invitation token by its SHA-256 digest."""
        if not raw_token or len(raw_token.strip()) < 16:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={"error": {"code": "INVITATION_INVALID_OR_EXPIRED", "message": "This invitation link is invalid or has expired."}},
            )

        token_hash = hash_invitation_token(raw_token)
        inv_res = await self.db.execute(select(UserInvitation).where(UserInvitation.token_hash == token_hash))
        invitation = inv_res.scalars().first()
        now = datetime.now(UTC)

        if (
            not invitation
            or invitation.used_at is not None
            or invitation.revoked_at is not None
            or (as_utc(invitation.expires_at) is not None and as_utc(invitation.expires_at) <= now)
        ):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={"error": {"code": "INVITATION_INVALID_OR_EXPIRED", "message": "This invitation link is invalid, already used, or expired."}},
            )

        user = await self.repo.get_with_roles_and_teams(invitation.user_id)
        if not user or user.is_deleted:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={"error": {"code": "INVITATION_INVALID_OR_EXPIRED", "message": "This invitation link is no longer valid."}},
            )
        return invitation, user

    async def accept_invitation(
        self,
        *,
        raw_token: str,
        password: str,
        pin: str,
        ip_address: str | None = None,
    ) -> tuple[dict[str, object], list[str]]:
        """Verify and consume single-use invitation token; user self-sets password & 6-digit PIN."""
        validate_onboarding_password(password)
        if not re.fullmatch(r"\d{6}", pin):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail={"error": {"code": "INVALID_PIN_FORMAT", "message": "Quick-access PIN must be exactly 6 digits."}},
            )

        invitation, user = await self.validate_token(raw_token)
        invitation_id = invitation.id
        now = datetime.now(UTC)

        # Atomic single-use guard to defeat concurrent replay races
        consume_res = await self.db.execute(
            update(UserInvitation)
            .where(
                UserInvitation.id == invitation_id,
                UserInvitation.used_at.is_(None),
                UserInvitation.revoked_at.is_(None),
                UserInvitation.expires_at > now,
            )
            .values(used_at=now)
            .execution_options(synchronize_session=False)
        )
        if getattr(consume_res, "rowcount", 0) != 1:
            await self.db.rollback()
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={"error": {"code": "INVITATION_INVALID_OR_EXPIRED", "message": "This invitation link has already been used or expired."}},
            )

        # Revoke any other outstanding invitations for this user as hygiene
        await self.db.execute(
            update(UserInvitation)
            .where(
                UserInvitation.user_id == user.id,
                UserInvitation.id != invitation_id,
                UserInvitation.used_at.is_(None),
                UserInvitation.revoked_at.is_(None),
            )
            .values(revoked_at=now)
            .execution_options(synchronize_session=False)
        )

        user.password_hash = hash_password(password)
        user.is_active = True
        user.is_verified = True
        user.failed_login_count = 0
        user.locked_until = None
        user.updated_by = user.id

        pin_hash = hash_password(pin)
        pref_res = await self.db.execute(
            select(UserPreference).where(
                UserPreference.user_id == user.id,
                UserPreference.key == "quick_pin_hash",
            )
        )
        pin_pref = pref_res.scalars().first()
        if pin_pref:
            pin_pref.value = pin_hash
        else:
            self.db.add(UserPreference(user_id=user.id, key="quick_pin_hash", value=pin_hash))

        auth_service = AuthService(self.db)
        await auth_service.revoke_all_user_sessions(user.id)

        active_roles = [ur.role.key for ur in user.roles if ur.role and ur.role.is_active]

        audit_service = AuditService(self.db)
        await audit_service.log_event(
            event_type="INVITATION_ACCEPTED",
            user_id=user.id,
            entity_type="user",
            entity_id=user.id,
            after_data={
                "invitation_id": str(invitation_id),
                "position": user.position,
                "department": user.department,
                "has_pin": True,
                "roles": active_roles,
                "requires_role_approval": len(active_roles) == 0,
            },
            ip_address=ip_address,
        )

        accepted_info = {
            "email": user.email,
            "position": getattr(user, "position", None),
            "department": getattr(user, "department", None),
        }
        await self.db.commit()
        return accepted_info, active_roles
