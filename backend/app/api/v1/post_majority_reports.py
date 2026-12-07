"""Young Adulthood / Post-Majority Monthly Statistics Web Form API."""

from __future__ import annotations

import os
import uuid
from datetime import UTC, datetime
from typing import Any

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, Response, UploadFile, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.audit.service import AuditService
from app.core.database import get_db
from app.models.document import Document
from app.models.reporting_qa import SavedReport
from app.models.team import Team
from app.models.user import User
from app.permissions.constants import Permissions
from app.permissions.dependencies import require_any_permission
from app.permissions.service import PermissionService
from app.services.file_security import generate_signed_file_url
from app.services.post_majority_report_service import (
    MONTH_NAMES,
    POST_MAJORITY_DATASET_KEY,
    PostMajorityReportPayload,
    PostMajorityReviewAction,
    build_csv_export,
    compute_consistency_flags,
)
from app.storage.service import StorageService

router = APIRouter(prefix="/post-majority/monthly-reports", tags=["Post-Majority Monthly Reports"])

_ALLOWED_ATTACHMENT_EXTS = {".pdf", ".docx", ".xlsx", ".csv", ".png", ".jpg", ".jpeg"}
_MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024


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
    perms = await perm_service.get_user_permissions(user.id)
    can_review = is_admin or bool(perms & {Permissions.CASE_APPROVE, Permissions.REPORT_SAVE})
    return team, can_review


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
    data = cfg.get("data") or {}
    period = data.get("period_and_staff") or {}
    caseload = data.get("caseload") or {}
    files_list = attachments if attachments is not None else []
    files_cnt = attachment_count if attachment_count is not None else len(files_list)

    return {
        "id": str(report.id),
        "name": report.name,
        "status": cfg.get("status", "DRAFT"),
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

    now_iso = datetime.now(UTC).isoformat()
    report_status = "SUBMITTED" if payload.action == "submit" else "DRAFT"
    flags = compute_consistency_flags(payload)
    data_dict = payload.model_dump(mode="json", exclude={"action", "correction_reason"})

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
        name=_build_report_title(
            payload.period_and_staff.reporting_year,
            payload.period_and_staff.reporting_month,
            payload.period_and_staff.staff_name,
        ),
        description="Young Adulthood / Post-Majority monthly statistical service report",
        dataset_key=POST_MAJORITY_DATASET_KEY,
        owner_user_id=user.id,
        team_id=team.id,
        visibility="TEAM",
        configuration={
            "status": report_status,
            "submitted_at": now_iso if report_status == "SUBMITTED" else None,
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
    _, can_review = await _authorize_post_majority_access(user, db)
    report = await _get_report_or_404(report_id, db)
    if not can_review and report.owner_user_id != user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"error": {"code": "FORBIDDEN", "message": "You cannot modify another staff member's report."}},
        )

    cfg = dict(report.configuration or {})
    prev_status = cfg.get("status", "DRAFT")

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

    if payload.action == "correction" or (prev_status == "SUBMITTED" and payload.action != "draft"):
        next_status = "SUBMITTED"
        rev_action = "AUDITED_CORRECTION"
    elif payload.action == "submit":
        next_status = "SUBMITTED"
        rev_action = "SUBMITTED"
    else:
        next_status = "DRAFT" if prev_status in ("DRAFT", "NEEDS_REVISION") else prev_status
        rev_action = "SAVED_DRAFT" if next_status == "DRAFT" else "AUDITED_CORRECTION"

    now_iso = datetime.now(UTC).isoformat()
    next_version = int(report.version or 1) + 1
    flags = compute_consistency_flags(payload)
    data_dict = payload.model_dump(mode="json", exclude={"action", "correction_reason"})
    history = list(cfg.get("revision_history") or [])
    history.append(
        {
            "version": next_version,
            "timestamp": now_iso,
            "actor_id": str(user.id),
            "actor_name": user.full_name or user.email,
            "action": rev_action,
            "status": next_status,
            "reason": (payload.correction_reason or "").strip() or ("Report submitted" if rev_action == "SUBMITTED" else "Updated statistics"),
        }
    )

    report.name = _build_report_title(
        payload.period_and_staff.reporting_year,
        payload.period_and_staff.reporting_month,
        payload.period_and_staff.staff_name,
    )
    report.version = next_version
    report.updated_by = user.id
    report.updated_at = datetime.now(UTC)
    report.configuration = {
        "status": next_status,
        "submitted_at": now_iso if next_status == "SUBMITTED" and not cfg.get("submitted_at") else cfg.get("submitted_at") or (now_iso if next_status == "SUBMITTED" else None),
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
            detail={"error": {"code": "REVIEW_FORBIDDEN", "message": "Reviewer authorization required."}},
        )

    report = await _get_report_or_404(report_id, db)
    cfg = dict(report.configuration or {})
    prev_status = cfg.get("status", "DRAFT")
    now_iso = datetime.now(UTC).isoformat()
    next_version = int(report.version or 1) + 1
    history = list(cfg.get("revision_history") or [])
    history.append(
        {
            "version": next_version,
            "timestamp": now_iso,
            "actor_id": str(user.id),
            "actor_name": user.full_name or user.email,
            "action": f"REVIEW_{payload.status}",
            "status": payload.status,
            "reason": (payload.review_notes or "").strip() or f"Reviewer set status to {payload.status}",
        }
    )

    cfg["status"] = payload.status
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
        after_data={"status": payload.status, "notes": payload.review_notes},
        ip_address=request.client.host if request.client else None,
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
    if rep_status == "SUBMITTED":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"error": {"code": "SUBMITTED_PROTECTED", "message": "Submitted reports are preserved in the audit log and cannot be deleted; record an audited correction instead."}},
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
