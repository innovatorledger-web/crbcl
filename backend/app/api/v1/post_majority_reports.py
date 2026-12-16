"""Young Adulthood / Post-Majority Monthly Statistics Web Form API."""

from __future__ import annotations

import logging
import os
import uuid
from datetime import UTC, datetime
from typing import Any

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, Response, UploadFile, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.audit.service import AuditService
from app.core.database import get_db
from app.models.document import Document
from app.models.reporting_qa import SavedReport
from app.models.role import Role, UserRole
from app.models.team import Team, TeamMembership, UserTeamAccess
from app.models.user import User
from app.permissions.constants import Permissions
from app.permissions.dependencies import require_any_permission
from app.permissions.service import PermissionService
from app.services.file_security import generate_signed_file_url
from app.services.notification_service import NotificationService
from app.services.workflow_notification_service import format_actor_name_and_role
from app.services.post_majority_report_service import (
    MONTH_NAMES,
    POST_MAJORITY_DATASET_KEY,
    PostMajorityCorrectionRequest,
    PostMajorityReportPayload,
    PostMajorityReviewAction,
    build_csv_export,
    compute_consistency_flags,
)
from app.storage.service import StorageService

logger = logging.getLogger("crbcl.post_majority_reports")

router = APIRouter(prefix="/post-majority/monthly-reports", tags=["Post-Majority Monthly Reports"])

_ALLOWED_ATTACHMENT_EXTS = {".pdf", ".docx", ".xlsx", ".csv", ".png", ".jpg", ".jpeg"}
_MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024

SUPERVISOR_OR_HIGHER_ROLES = {
    "supervisor",
    "director_manager",
    "executive_director",
    "ceo",
    "chief_executive_officer",
    "executive_officer",
    "it_admin",
    "admin",
    "system_admin",
    "administrator",
}
GLOBAL_REVIEW_ROLES = {
    "executive_director",
    "ceo",
    "chief_executive_officer",
    "executive_officer",
    "it_admin",
    "admin",
    "system_admin",
    "administrator",
}

EDITABLE_STATUSES = {"DRAFT", "NEEDS_REVISION", "CORRECTION_APPROVED"}


def _raise_lock_conflict(current_status: str) -> None:
    if current_status == "APPROVED":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "error": {
                    "code": "REPORT_APPROVED_LOCKED",
                    "message": "This report is approved and final. Request supervisor correction approval before editing.",
                }
            },
        )
    if current_status == "CORRECTION_REQUESTED":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "error": {
                    "code": "CORRECTION_PENDING_APPROVAL",
                    "message": "Correction request is awaiting supervisor or higher approval before editing.",
                }
            },
        )
    raise HTTPException(
        status_code=status.HTTP_409_CONFLICT,
        detail={
            "error": {
                "code": "REPORT_UNDER_REVIEW",
                "message": "This report is submitted and awaiting supervisor review.",
            }
        },
    )


async def _authorize_post_majority_access(user: User, db: AsyncSession) -> tuple[Team, bool]:
    """
    Strictly enforce Team 22 (post_majority) authorization via PermissionService.
    Returns (post_majority_team, can_review).
    """
    team_res = await db.execute(select(Team).where(Team.code == "post_majority", Team.is_active == True))  # noqa: E712
    team = team_res.scalar_one_or_none()
    if not team:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "TEAM_NOT_FOUND", "message": "Post-Majority team is not configured."}},
        )

    perm_service = PermissionService(db)
    if not await perm_service.user_can_access_team(user.id, team.id):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"error": {"code": "TEAM_ACCESS_DENIED", "message": "Access restricted to Post-Majority (Team 22) staff."}},
        )

    is_admin = await perm_service.is_super_admin(user.id)
    user_roles = await perm_service.get_user_roles(user.id)
    perms = await perm_service.get_user_permissions(user.id)
    can_review = is_admin or bool(user_roles & SUPERVISOR_OR_HIGHER_ROLES) or bool(perms & {Permissions.CASE_APPROVE})
    return team, can_review


async def _notify_supervisors_or_higher(
    db: AsyncSession,
    team_id: uuid.UUID,
    exclude_user_id: uuid.UUID | None,
    event_type: str,
    title: str,
    message: str,
    report_id: uuid.UUID,
    priority: str = "HIGH",
) -> None:
    """Notify active Team 22 supervisors and higher executive/admin roles."""
    try:
        role_stmt = (
            select(User.id, func.lower(Role.key))
            .join(UserRole, UserRole.user_id == User.id)
            .join(Role, Role.id == UserRole.role_id)
            .where(
                User.is_active == True,  # noqa: E712
                User.deleted_at.is_(None),
                Role.is_active == True,  # noqa: E712
                func.lower(Role.key).in_(SUPERVISOR_OR_HIGHER_ROLES),
            )
        )
        role_rows = (await db.execute(role_stmt)).all()
        if not role_rows:
            return

        tm_stmt = select(TeamMembership.user_id).where(
            TeamMembership.team_id == team_id,
            TeamMembership.is_active == True,  # noqa: E712
        )
        ta_stmt = select(UserTeamAccess.user_id).where(
            UserTeamAccess.team_id == team_id,
            UserTeamAccess.is_active == True,  # noqa: E712
        )
        team_user_ids = set((await db.execute(tm_stmt)).scalars().all()) | set(
            (await db.execute(ta_stmt)).scalars().all()
        )

        recipients: set[uuid.UUID] = set()
        for uid, role_key in role_rows:
            if exclude_user_id and uid == exclude_user_id:
                continue
            if role_key in GLOBAL_REVIEW_ROLES or uid in team_user_ids:
                recipients.add(uid)

        notif_svc = NotificationService(db)
        for rid in recipients:
            await notif_svc.notify_user(
                recipient_id=rid,
                event_type=event_type,
                title=title,
                message=message,
                related_entity_type="post_majority_report",
                related_entity_id=report_id,
                priority=priority,
            )
    except Exception as exc:
        logger.warning("Failed to dispatch supervisor notification for %s: %s", report_id, exc)


async def _notify_report_owner(
    db: AsyncSession,
    recipient_id: uuid.UUID | None,
    actor_id: uuid.UUID,
    event_type: str,
    title: str,
    message: str,
    report_id: uuid.UUID,
    priority: str = "NORMAL",
) -> None:
    if not recipient_id or recipient_id == actor_id:
        return
    try:
        await NotificationService(db).notify_user(
            recipient_id=recipient_id,
            event_type=event_type,
            title=title,
            message=message,
            related_entity_type="post_majority_report",
            related_entity_id=report_id,
            priority=priority,
        )
    except Exception as exc:
        logger.warning("Failed to dispatch owner notification for %s: %s", report_id, exc)


async def _get_report_or_404(report_id: uuid.UUID, db: AsyncSession) -> SavedReport:
    res = await db.execute(
        select(SavedReport).where(
            SavedReport.id == report_id,
            SavedReport.dataset_key == POST_MAJORITY_DATASET_KEY,
            SavedReport.deleted_at.is_(None),
        )
    )
    report = res.scalar_one_or_none()
    if not report:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "REPORT_NOT_FOUND", "message": "Monthly report not found."}},
        )
    return report


async def _list_report_attachments(report_id: uuid.UUID, db: AsyncSession) -> list[dict[str, Any]]:
    res = await db.execute(
        select(Document)
        .where(
            Document.entity_type == POST_MAJORITY_DATASET_KEY,
            Document.entity_id == report_id,
            Document.deleted_at.is_(None),
        )
        .order_by(Document.created_at.desc())
    )
    return [
        {
            "id": str(doc.id),
            "original_filename": doc.original_filename,
            "content_type": doc.content_type,
            "size_bytes": doc.size_bytes,
            "description": doc.description,
            "created_at": doc.created_at.isoformat() if doc.created_at else None,
            "download_url": generate_signed_file_url(doc.id),
        }
        for doc in res.scalars().all()
    ]


def _serialize_report(
    report: SavedReport,
    attachments: list[dict[str, Any]] | None = None,
    attachment_count: int | None = None,
) -> dict[str, Any]:
    cfg = dict(report.configuration or {})
    rep_status = cfg.get("status", "DRAFT")
    data = cfg.get("data") or {}
    period = data.get("period_and_staff") or {}
    caseload = data.get("caseload") or {}
    files_list = attachments if attachments is not None else []
    files_cnt = attachment_count if attachment_count is not None else len(files_list)

    return {
        "id": str(report.id),
        "name": report.name,
        "status": rep_status,
        "version": report.version,
        "owner_user_id": str(report.owner_user_id),
        "team_id": str(report.team_id) if report.team_id else None,
        "reporting_year": period.get("reporting_year"),
        "reporting_month": period.get("reporting_month"),
        "staff_name": period.get("staff_name") or "",
        "total_caseload_metric": caseload.get("total_caseload_count"),
        "active_cases_metric": caseload.get("active_cases_count"),
        "consistency_flags": cfg.get("consistency_flags") or [],
        "revision_history": cfg.get("revision_history") or [],
        "submitted_at": cfg.get("submitted_at"),
        "approved_at": cfg.get("approved_at"),
        "approved_by_name": cfg.get("approved_by_name"),
        "correction_request": cfg.get("correction_request"),
        "is_locked": rep_status in ("SUBMITTED", "APPROVED", "CORRECTION_REQUESTED"),
        "can_edit": rep_status in EDITABLE_STATUSES,
        "created_at": report.created_at.isoformat() if report.created_at else None,
        "updated_at": report.updated_at.isoformat() if report.updated_at else None,
        "attachment_count": files_cnt,
        "attachments": files_list,
        "data": data,
    }


def _build_report_title(year: int, month: int, staff_name: str) -> str:
    m_name = MONTH_NAMES[month] if 1 <= month <= 12 else f"Month {month}"
    suffix = f" — {staff_name.strip()}" if staff_name and staff_name.strip() else ""
    return f"Young Adulthood Monthly Statistics ({m_name} {year}){suffix}"


@router.get("")
async def list_post_majority_reports(
    year: int | None = Query(default=None, ge=2020, le=2100),
    month: int | None = Query(default=None, ge=1, le=12),
    status_filter: str | None = Query(default=None, alias="status"),
    user: User = Depends(
        require_any_permission(
            Permissions.CASE_READ,
            Permissions.CLIENT_READ,
            Permissions.REPORT_READ,
            Permissions.REPORT_SAVE,
        )
    ),
    db: AsyncSession = Depends(get_db),
):
    team, can_review = await _authorize_post_majority_access(user, db)

    stmt = (
        select(SavedReport)
        .where(
            SavedReport.dataset_key == POST_MAJORITY_DATASET_KEY,
            SavedReport.deleted_at.is_(None),
            (SavedReport.team_id == team.id) | (SavedReport.team_id.is_(None)),
        )
        .order_by(SavedReport.updated_at.desc())
    )
    if not can_review:
        stmt = stmt.where(SavedReport.owner_user_id == user.id)

    res = await db.execute(stmt)
    reports = list(res.scalars().all())

    report_ids = [r.id for r in reports]
    att_counts: dict[uuid.UUID, int] = {}
    if report_ids:
        att_res = await db.execute(
            select(Document.entity_id).where(
                Document.entity_type == POST_MAJORITY_DATASET_KEY,
                Document.entity_id.in_(report_ids),
                Document.deleted_at.is_(None),
            )
        )
        for eid in att_res.scalars().all():
            if eid:
                att_counts[eid] = att_counts.get(eid, 0) + 1

    items = []
    for rep in reports:
        serialized = _serialize_report(rep, attachment_count=att_counts.get(rep.id, 0))
        if year is not None and serialized.get("reporting_year") != year:
            continue
        if month is not None and serialized.get("reporting_month") != month:
            continue
        if status_filter and serialized.get("status") != status_filter:
            continue
        items.append(serialized)

    return {"items": items, "can_review": can_review, "team_id": str(team.id)}


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_post_majority_report(
    payload: PostMajorityReportPayload,
    request: Request,
    user: User = Depends(
        require_any_permission(
            Permissions.CASE_READ,
            Permissions.CLIENT_READ,
            Permissions.REPORT_READ,
            Permissions.REPORT_SAVE,
        )
    ),
    db: AsyncSession = Depends(get_db),
):
    team, _ = await _authorize_post_majority_access(user, db)

    if payload.action == "submit":
        if not payload.declaration.attested:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail={"error": {"code": "ATTESTATION_REQUIRED", "message": "Staff attestation checkbox must be confirmed before submitting."}},
            )
        if not (payload.period_and_staff.staff_name or "").strip():
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail={"error": {"code": "STAFF_NAME_REQUIRED", "message": "Staff name is required before submitting."}},
            )
        if not payload.declaration.signature_data_url:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail={"error": {"code": "SIGNATURE_REQUIRED", "message": "Staff drawn signature is required before submitting."}},
            )

    now_iso = datetime.now(UTC).isoformat()
    report_status = "SUBMITTED" if payload.action == "submit" else "DRAFT"
    flags = compute_consistency_flags(payload)
    data_dict = payload.model_dump(mode="json", exclude={"action", "correction_reason"})
    title = _build_report_title(
        payload.period_and_staff.reporting_year,
        payload.period_and_staff.reporting_month,
        payload.period_and_staff.staff_name,
    )

    revision_entry = {
        "version": 1,
        "timestamp": now_iso,
        "actor_id": str(user.id),
        "actor_name": user.full_name or user.email,
        "action": "SUBMITTED" if report_status == "SUBMITTED" else "CREATED_DRAFT",
        "status": report_status,
        "reason": payload.correction_reason or "Initial entry",
    }

    report = SavedReport(
        name=title,
        description="Young Adulthood / Post-Majority monthly statistical service report",
        dataset_key=POST_MAJORITY_DATASET_KEY,
        owner_user_id=user.id,
        team_id=team.id,
        visibility="TEAM",
        configuration={
            "status": report_status,
            "submitted_at": now_iso if report_status == "SUBMITTED" else None,
            "approved_at": None,
            "approved_by_id": None,
            "approved_by_name": None,
            "correction_request": None,
            "data": data_dict,
            "consistency_flags": flags,
            "revision_history": [revision_entry],
        },
        created_by=user.id,
        updated_by=user.id,
        version=1,
    )
    db.add(report)
    await db.flush()

    await AuditService(db).log_event(
        event_type="POST_MAJORITY_REPORT_CREATED",
        user_id=user.id,
        entity_type="saved_report",
        entity_id=report.id,
        after_data={"status": report_status, "version": 1, "year": payload.period_and_staff.reporting_year, "month": payload.period_and_staff.reporting_month},
        ip_address=request.client.host if request.client else None,
    )

    if report_status == "SUBMITTED":
        _, _, actor_label = await format_actor_name_and_role(db, user.id)
        await _notify_supervisors_or_higher(
            db,
            team_id=team.id,
            exclude_user_id=user.id,
            event_type="POST_MAJORITY_REPORT_SUBMITTED",
            title="Monthly Statistics Report Awaiting Approval",
            message=f"{actor_label} submitted '{title}' for supervisor or higher approval.",
            report_id=report.id,
            priority="HIGH",
        )
        await NotificationService(db).notify_user(
            recipient_id=user.id,
            event_type="POST_MAJORITY_REPORT_SUBMITTED_PENDING",
            title=f"Sent & Pending Approval: {title}",
            message=f"Your monthly report '{title}' has been submitted and is pending approval.",
            related_entity_type="post_majority_report",
            related_entity_id=report.id,
            priority="NORMAL",
        )

    await db.commit()
    await db.refresh(report)
    return _serialize_report(report, attachments=[])


@router.get("/{report_id}")
async def get_post_majority_report(
    report_id: uuid.UUID,
    user: User = Depends(
        require_any_permission(
            Permissions.CASE_READ,
            Permissions.CLIENT_READ,
            Permissions.REPORT_READ,
            Permissions.REPORT_SAVE,
        )
    ),
    db: AsyncSession = Depends(get_db),
):
    _, can_review = await _authorize_post_majority_access(user, db)
    report = await _get_report_or_404(report_id, db)
    if not can_review and report.owner_user_id != user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"error": {"code": "FORBIDDEN", "message": "You do not have permission to view another staff member's report."}},
        )
    attachments = await _list_report_attachments(report.id, db)
    return _serialize_report(report, attachments=attachments)


@router.patch("/{report_id}")
async def update_post_majority_report(
    report_id: uuid.UUID,
    payload: PostMajorityReportPayload,
    request: Request,
    user: User = Depends(
        require_any_permission(
            Permissions.CASE_READ,
            Permissions.CLIENT_READ,
            Permissions.REPORT_READ,
            Permissions.REPORT_SAVE,
        )
    ),
    db: AsyncSession = Depends(get_db),
):
    team, can_review = await _authorize_post_majority_access(user, db)
    report = await _get_report_or_404(report_id, db)
    if not can_review and report.owner_user_id != user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"error": {"code": "FORBIDDEN", "message": "You cannot modify another staff member's report."}},
        )

    cfg = dict(report.configuration or {})
    prev_status = cfg.get("status", "DRAFT")
    if prev_status not in EDITABLE_STATUSES:
        _raise_lock_conflict(prev_status)

    if payload.action == "submit":
        if not payload.declaration.attested:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail={"error": {"code": "ATTESTATION_REQUIRED", "message": "Staff attestation checkbox must be confirmed before submitting."}},
            )
        if not (payload.period_and_staff.staff_name or "").strip():
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail={"error": {"code": "STAFF_NAME_REQUIRED", "message": "Staff name is required before submitting."}},
            )
        if not payload.declaration.signature_data_url:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail={"error": {"code": "SIGNATURE_REQUIRED", "message": "Staff drawn signature is required before submitting."}},
            )

    if payload.action == "submit":
        next_status = "SUBMITTED"
        rev_action = "RESUBMITTED_AFTER_CORRECTION" if prev_status == "CORRECTION_APPROVED" else "SUBMITTED"
        correction_request_obj = None
    else:
        next_status = "CORRECTION_APPROVED" if prev_status == "CORRECTION_APPROVED" else "DRAFT"
        rev_action = "SAVED_CORRECTION_DRAFT" if prev_status == "CORRECTION_APPROVED" else "SAVED_DRAFT"
        correction_request_obj = cfg.get("correction_request")

    now_iso = datetime.now(UTC).isoformat()
    next_version = int(report.version or 1) + 1
    flags = compute_consistency_flags(payload)
    data_dict = payload.model_dump(mode="json", exclude={"action", "correction_reason"})
    title = _build_report_title(
        payload.period_and_staff.reporting_year,
        payload.period_and_staff.reporting_month,
        payload.period_and_staff.staff_name,
    )

    history = list(cfg.get("revision_history") or [])
    history.append(
        {
            "version": next_version,
            "timestamp": now_iso,
            "actor_id": str(user.id),
            "actor_name": user.full_name or user.email,
            "action": rev_action,
            "status": next_status,
            "reason": (payload.correction_reason or "").strip()
            or ("Resubmitted for approval" if rev_action == "RESUBMITTED_AFTER_CORRECTION" else "Submitted for approval" if rev_action == "SUBMITTED" else "Updated draft"),
        }
    )

    report.name = title
    report.version = next_version
    report.updated_by = user.id
    report.updated_at = datetime.now(UTC)
    report.configuration = {
        "status": next_status,
        "submitted_at": now_iso if next_status == "SUBMITTED" else cfg.get("submitted_at"),
        "approved_at": cfg.get("approved_at") if next_status != "SUBMITTED" else None,
        "approved_by_id": cfg.get("approved_by_id") if next_status != "SUBMITTED" else None,
        "approved_by_name": cfg.get("approved_by_name") if next_status != "SUBMITTED" else None,
        "correction_request": correction_request_obj,
        "data": data_dict,
        "consistency_flags": flags,
        "revision_history": history,
    }

    await AuditService(db).log_event(
        event_type="POST_MAJORITY_REPORT_UPDATED",
        user_id=user.id,
        entity_type="saved_report",
        entity_id=report.id,
        before_data={"status": prev_status, "version": next_version - 1},
        after_data={"status": next_status, "version": next_version, "reason": payload.correction_reason},
        ip_address=request.client.host if request.client else None,
    )

    if next_status == "SUBMITTED":
        _, _, actor_label = await format_actor_name_and_role(db, user.id)
        await _notify_supervisors_or_higher(
            db,
            team_id=team.id,
            exclude_user_id=user.id,
            event_type="POST_MAJORITY_REPORT_SUBMITTED",
            title="Monthly Statistics Report Awaiting Approval",
            message=f"{actor_label} submitted '{title}' for supervisor or higher approval.",
            report_id=report.id,
            priority="HIGH",
        )
        await NotificationService(db).notify_user(
            recipient_id=user.id,
            event_type="POST_MAJORITY_REPORT_SUBMITTED_PENDING",
            title=f"Sent & Pending Approval: {title}",
            message=f"Your monthly report '{title}' has been submitted and is pending approval.",
            related_entity_type="post_majority_report",
            related_entity_id=report.id,
            priority="NORMAL",
        )

    await db.commit()
    await db.refresh(report)
    attachments = await _list_report_attachments(report.id, db)
    return _serialize_report(report, attachments=attachments)


@router.post("/{report_id}/request-correction")
async def request_post_majority_correction(
    report_id: uuid.UUID,
    payload: PostMajorityCorrectionRequest,
    request: Request,
    user: User = Depends(
        require_any_permission(
            Permissions.CASE_READ,
            Permissions.CLIENT_READ,
            Permissions.REPORT_READ,
            Permissions.REPORT_SAVE,
        )
    ),
    db: AsyncSession = Depends(get_db),
):
    """Request supervisor or higher approval to unlock a final APPROVED report for correction."""
    team, can_review = await _authorize_post_majority_access(user, db)
    report = await _get_report_or_404(report_id, db)
    if not can_review and report.owner_user_id != user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"error": {"code": "FORBIDDEN", "message": "You cannot request correction for this report."}},
        )

    cfg = dict(report.configuration or {})
    prev_status = cfg.get("status", "DRAFT")
    if prev_status != "APPROVED":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "error": {
                    "code": "NOT_APPROVED",
                    "message": "Correction approval requests apply only to final APPROVED reports.",
                }
            },
        )

    now_iso = datetime.now(UTC).isoformat()
    next_version = int(report.version or 1) + 1
    clean_reason = payload.reason.strip()
    correction_request = {
        "requested_by_id": str(user.id),
        "requested_by_name": user.full_name or user.email,
        "requested_at": now_iso,
        "reason": clean_reason,
    }
    history = list(cfg.get("revision_history") or [])
    history.append(
        {
            "version": next_version,
            "timestamp": now_iso,
            "actor_id": str(user.id),
            "actor_name": user.full_name or user.email,
            "action": "CORRECTION_REQUESTED",
            "status": "CORRECTION_REQUESTED",
            "reason": clean_reason,
        }
    )

    cfg["status"] = "CORRECTION_REQUESTED"
    cfg["correction_request"] = correction_request
    cfg["revision_history"] = history
    report.configuration = cfg
    report.version = next_version
    report.updated_by = user.id
    report.updated_at = datetime.now(UTC)

    await AuditService(db).log_event(
        event_type="POST_MAJORITY_CORRECTION_REQUESTED",
        user_id=user.id,
        entity_type="saved_report",
        entity_id=report.id,
        before_data={"status": prev_status},
        after_data={"status": "CORRECTION_REQUESTED", "reason": clean_reason},
        ip_address=request.client.host if request.client else None,
    )

    _, _, actor_label = await format_actor_name_and_role(db, user.id)
    await _notify_supervisors_or_higher(
        db,
        team_id=team.id,
        exclude_user_id=user.id,
        event_type="POST_MAJORITY_CORRECTION_REQUESTED",
        title="Correction Approval Requested: Monthly Report",
        message=(
            f"{actor_label} requested permission to edit final report '{report.name}'. "
            f"Reason: {clean_reason}"
        ),
        report_id=report.id,
        priority="HIGH",
    )
    await NotificationService(db).notify_user(
        recipient_id=user.id,
        event_type="POST_MAJORITY_CORRECTION_PENDING",
        title=f"Sent & Pending Approval: {report.name}",
        message=f"Your correction request for '{report.name}' has been sent and is pending approval.",
        related_entity_type="post_majority_report",
        related_entity_id=report.id,
        priority="NORMAL",
    )

    await db.commit()
    await db.refresh(report)
    attachments = await _list_report_attachments(report.id, db)
    return _serialize_report(report, attachments=attachments)


@router.post("/{report_id}/review")
async def review_post_majority_report(
    report_id: uuid.UUID,
    payload: PostMajorityReviewAction,
    request: Request,
    user: User = Depends(
        require_any_permission(
            Permissions.CASE_READ,
            Permissions.CLIENT_READ,
            Permissions.REPORT_READ,
            Permissions.REPORT_SAVE,
        )
    ),
    db: AsyncSession = Depends(get_db),
):
    _, can_review = await _authorize_post_majority_access(user, db)
    if not can_review:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"error": {"code": "REVIEW_FORBIDDEN", "message": "Supervisor or higher authorization required."}},
        )

    report = await _get_report_or_404(report_id, db)
    cfg = dict(report.configuration or {})
    prev_status = cfg.get("status", "DRAFT")
    now_iso = datetime.now(UTC).isoformat()
    actor_name, _, actor_label = await format_actor_name_and_role(db, user.id)
    notes = (payload.review_notes or "").strip()

    if payload.decision == "APPROVE":
        if prev_status != "SUBMITTED":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={"error": {"code": "INVALID_TRANSITION", "message": "Only SUBMITTED reports can be finally approved."}},
            )
        next_status = "APPROVED"
        rev_action = "APPROVED_FINAL"
        cfg["approved_at"] = now_iso
        cfg["approved_by_id"] = str(user.id)
        cfg["approved_by_name"] = actor_label
        cfg["correction_request"] = None
        notif_event = ("POST_MAJORITY_REPORT_APPROVED", "Monthly Report Approved (Final)", f"'{report.name}' was approved as final by {actor_label}.", "NORMAL")
    elif payload.decision == "RETURN_FOR_REVISION":
        if prev_status != "SUBMITTED":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={"error": {"code": "INVALID_TRANSITION", "message": "Only SUBMITTED reports can be returned for revision."}},
            )
        next_status = "NEEDS_REVISION"
        rev_action = "RETURNED_FOR_REVISION"
        notif_event = (
            "POST_MAJORITY_REPORT_REVISION_REQUESTED",
            "Monthly Report Returned for Revision",
            f"'{report.name}' was returned for revision by {actor_label}.{f' Notes: {notes}' if notes else ''}",
            "HIGH",
        )
    elif payload.decision == "APPROVE_CORRECTION":
        if prev_status != "CORRECTION_REQUESTED":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={"error": {"code": "INVALID_TRANSITION", "message": "Report does not have a pending correction request."}},
            )
        next_status = "CORRECTION_APPROVED"
        rev_action = "CORRECTION_APPROVED"
        notif_event = (
            "POST_MAJORITY_CORRECTION_APPROVED",
            "Correction Approved: Report Unlocked for Editing",
            f"Your correction request on '{report.name}' was approved by {actor_label}. You may now edit and resubmit for final approval.",
            "HIGH",
        )
    else:  # DECLINE_CORRECTION
        if prev_status != "CORRECTION_REQUESTED":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={"error": {"code": "INVALID_TRANSITION", "message": "Report does not have a pending correction request."}},
            )
        next_status = "APPROVED"
        rev_action = "CORRECTION_DECLINED"
        cfg["correction_request"] = None
        notif_event = (
            "POST_MAJORITY_CORRECTION_DECLINED",
            "Correction Request Declined",
            f"Correction request on '{report.name}' was declined by {actor_label}; the approved report remains final.{f' Reason: {notes}' if notes else ''}",
            "NORMAL",
        )

    next_version = int(report.version or 1) + 1
    history = list(cfg.get("revision_history") or [])
    history.append(
        {
            "version": next_version,
            "timestamp": now_iso,
            "actor_id": str(user.id),
            "actor_name": actor_name,
            "action": rev_action,
            "status": next_status,
            "reason": notes or f"Supervisor decision: {payload.decision}",
        }
    )

    cfg["status"] = next_status
    cfg["revision_history"] = history
    report.configuration = cfg
    report.version = next_version
    report.updated_by = user.id
    report.updated_at = datetime.now(UTC)

    await AuditService(db).log_event(
        event_type="POST_MAJORITY_REPORT_REVIEWED",
        user_id=user.id,
        entity_type="saved_report",
        entity_id=report.id,
        before_data={"status": prev_status},
        after_data={"status": next_status, "decision": payload.decision, "notes": notes},
        ip_address=request.client.host if request.client else None,
    )

    await _notify_report_owner(
        db,
        recipient_id=report.owner_user_id,
        actor_id=user.id,
        event_type=notif_event[0],
        title=notif_event[1],
        message=notif_event[2],
        report_id=report.id,
        priority=notif_event[3],
    )

    await db.commit()
    await db.refresh(report)
    attachments = await _list_report_attachments(report.id, db)
    return _serialize_report(report, attachments=attachments)


@router.delete("/{report_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_post_majority_draft(
    report_id: uuid.UUID,
    user: User = Depends(
        require_any_permission(
            Permissions.CASE_READ,
            Permissions.CLIENT_READ,
            Permissions.REPORT_READ,
            Permissions.REPORT_SAVE,
        )
    ),
    db: AsyncSession = Depends(get_db),
):
    _, can_review = await _authorize_post_majority_access(user, db)
    report = await _get_report_or_404(report_id, db)
    if not can_review and report.owner_user_id != user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"error": {"code": "FORBIDDEN", "message": "Cannot delete another user's draft."}},
        )

    rep_status = (report.configuration or {}).get("status", "DRAFT")
    if rep_status != "DRAFT":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "error": {
                    "code": "NON_DRAFT_PROTECTED",
                    "message": "Submitted, approved, or correction-tracked reports are preserved in the audit log and cannot be deleted.",
                }
            },
        )

    report.is_deleted = True
    report.deleted_at = datetime.now(UTC)
    report.deleted_by = user.id
    await db.commit()


@router.get("/{report_id}/export.csv")
async def export_post_majority_report_csv(
    report_id: uuid.UUID,
    user: User = Depends(
        require_any_permission(
            Permissions.CASE_READ,
            Permissions.CLIENT_READ,
            Permissions.REPORT_READ,
            Permissions.REPORT_SAVE,
        )
    ),
    db: AsyncSession = Depends(get_db),
):
    _, can_review = await _authorize_post_majority_access(user, db)
    report = await _get_report_or_404(report_id, db)
    if not can_review and report.owner_user_id != user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"error": {"code": "FORBIDDEN", "message": "Not authorized to export this report."}},
        )

    serialized = _serialize_report(report)
    csv_bytes = build_csv_export(serialized)
    y = serialized.get("reporting_year") or "report"
    m = serialized.get("reporting_month") or ""
    filename = f"crbcl-post-majority-monthly-{y}-{m}.csv"
    return Response(
        content=csv_bytes,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.post("/{report_id}/attachments", status_code=status.HTTP_201_CREATED)
async def upload_post_majority_attachment(
    report_id: uuid.UUID,
    file: UploadFile = File(...),
    description: str = Form(""),
    user: User = Depends(
        require_any_permission(
            Permissions.CASE_READ,
            Permissions.CLIENT_READ,
            Permissions.REPORT_READ,
            Permissions.REPORT_SAVE,
        )
    ),
    db: AsyncSession = Depends(get_db),
):
    """Store supporting document strictly as an unparsed attachment."""
    _, can_review = await _authorize_post_majority_access(user, db)
    report = await _get_report_or_404(report_id, db)
    if not can_review and report.owner_user_id != user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"error": {"code": "FORBIDDEN", "message": "Not authorized to attach files to this report."}},
        )

    rep_status = (report.configuration or {}).get("status", "DRAFT")
    if rep_status not in EDITABLE_STATUSES:
        _raise_lock_conflict(rep_status)

    filename = os.path.basename(file.filename or "attachment.pdf")
    _, ext = os.path.splitext(filename.lower())
    if ext not in _ALLOWED_ATTACHMENT_EXTS:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={"error": {"code": "INVALID_FILE_TYPE", "message": f"Unsupported file type '{ext}'."}},
        )

    content = await file.read()
    if len(content) > _MAX_ATTACHMENT_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail={"error": {"code": "FILE_TOO_LARGE", "message": "Attachment exceeds 25MB limit."}},
        )

    doc = await StorageService(db).store_document(
        filename=filename,
        content=content,
        content_type=file.content_type or "application/octet-stream",
        uploaded_by=user.id,
        entity_type=POST_MAJORITY_DATASET_KEY,
        entity_id=report.id,
        description=description,
    )
    await db.commit()
    return {
        "id": str(doc.id),
        "original_filename": doc.original_filename,
        "content_type": doc.content_type,
        "size_bytes": doc.size_bytes,
        "description": doc.description,
        "created_at": doc.created_at.isoformat() if doc.created_at else None,
        "download_url": generate_signed_file_url(doc.id),
    }


@router.delete("/{report_id}/attachments/{document_id}")
async def delete_post_majority_attachment(
    report_id: uuid.UUID,
    document_id: uuid.UUID,
    user: User = Depends(
        require_any_permission(
            Permissions.CASE_READ,
            Permissions.CLIENT_READ,
            Permissions.REPORT_READ,
            Permissions.REPORT_SAVE,
        )
    ),
    db: AsyncSession = Depends(get_db),
):
    _, can_review = await _authorize_post_majority_access(user, db)
    report = await _get_report_or_404(report_id, db)
    if not can_review and report.owner_user_id != user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"error": {"code": "FORBIDDEN", "message": "Not authorized to remove attachments from this report."}},
        )

    rep_status = (report.configuration or {}).get("status", "DRAFT")
    if rep_status not in EDITABLE_STATUSES:
        _raise_lock_conflict(rep_status)

    res = await db.execute(
        select(Document).where(
            Document.id == document_id,
            Document.entity_type == POST_MAJORITY_DATASET_KEY,
            Document.entity_id == report.id,
            Document.deleted_at.is_(None),
        )
    )
    doc = res.scalar_one_or_none()
    if not doc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "DOCUMENT_NOT_FOUND", "message": "Attachment not found."}},
        )
    doc.deleted_at = datetime.now(UTC)
    doc.updated_by = user.id
    await db.commit()
    return {"deleted": True}
