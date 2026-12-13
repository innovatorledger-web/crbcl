"""API Router for CRBCL CEO Dashboard, Strategic Initiatives, Board Actions, and Department Updates."""

from __future__ import annotations

import json
import logging
import uuid
from datetime import UTC, date
from decimal import Decimal
from typing import Any

logger = logging.getLogger(__name__)

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.audit.service import AuditService
from app.auth.security import hash_password
from app.core.database import get_db
from app.core.seed import PERMISSIONS_DATA, ROLE_PERMISSIONS_MAP, ROLES_DATA
from app.models.board_action import BoardAction, BoardActionHistory
from app.models.department_update import DepartmentExecutiveUpdate
from app.models.executive_initiative import (
    ExecutiveInitiative,
    ExecutiveInitiativeHistory,
)
from app.models.role import Permission, Role, RolePermission, UserRole
from app.models.user import User, UserPreference
from app.permissions.constants import Permissions
from app.permissions.dependencies import require_permission
from app.permissions.service import PermissionService
from app.repositories.user_repo import UserRepository
from app.schemas.ceo_dashboard import (
    BoardActionCreate,
    BoardActionDecisionRequest,
    BoardActionHistoryResponse,
    BoardActionResponse,
    BoardActionUpdate,
    CeoDashboardAccessConfig,
    CeoDashboardFullResponse,
    ComplianceRiskResponse,
    DepartmentExecutiveUpdateCreate,
    DepartmentExecutiveUpdateResponse,
    ExecutiveInitiativeCreate,
    ExecutiveInitiativeHistoryResponse,
    ExecutiveInitiativeResponse,
    ExecutiveInitiativeUpdate,
    ExecutiveOfficeAccountCreate,
    ExecutiveOfficeAccountResponse,
    ExecutiveOfficeAccountUpdate,
    FinanceFundingResponse,
    MeasurableMetric,
    ServiceDeliveryResponse,
    WorkforceMetricsResponse,
)
from app.services.ceo_dashboard_service import CeoDashboardService


def _history_sort_key(x: Any) -> tuple[float, str]:
    dt = getattr(x, "changed_at", None)
    if dt is None:
        ts = 0.0
    elif dt.tzinfo is not None:
        ts = dt.timestamp()
    else:
        ts = dt.replace(tzinfo=UTC).timestamp()
    return (ts, str(getattr(x, "id", "")))

router = APIRouter(prefix="/ceo-dashboard", tags=["CEO Dashboard"])

CEO_ACCESS_PREF_KEY = "ceo_access"
DELEGATED_EXEC_ROLES = ("executive_officer", "executive_assistant")
ALL_CEO_SECTIONS = (
    "overview",
    "initiatives",
    "board",
    "updates",
    "service",
    "workforce",
    "finance",
    "compliance",
)
ALL_CEO_ACTIONS = (
    "create_initiative",
    "update_initiative",
    "create_board_action",
    "record_board_decision",
    "submit_department_update",
)


def _normalize_ceo_access_payload(
    *,
    full_access: bool,
    sections: list[str] | None,
    actions: list[str] | None,
) -> dict[str, Any]:
    if full_access:
        return {
            "full_access": True,
            "sections": list(ALL_CEO_SECTIONS),
            "actions": list(ALL_CEO_ACTIONS),
        }
    allowed_sections = [s for s in ALL_CEO_SECTIONS if s in set(sections or [])]
    allowed_actions = [a for a in ALL_CEO_ACTIONS if a in set(actions or [])]
    return {
        "full_access": False,
        "sections": allowed_sections,
        "actions": allowed_actions,
    }


def _parse_ceo_access_pref(raw_value: str | None) -> dict[str, Any]:
    if not raw_value:
        return {"full_access": False, "sections": [], "actions": []}
    try:
        parsed = json.loads(raw_value)
    except Exception:
        return {"full_access": False, "sections": [], "actions": []}
    if not isinstance(parsed, dict):
        return {"full_access": False, "sections": [], "actions": []}
    return _normalize_ceo_access_payload(
        full_access=bool(parsed.get("full_access")),
        sections=parsed.get("sections") if isinstance(parsed.get("sections"), list) else [],
        actions=parsed.get("actions") if isinstance(parsed.get("actions"), list) else [],
    )


async def _resolve_user_ceo_access(db: AsyncSession, current_user: User) -> CeoDashboardAccessConfig:
    perm_service = PermissionService(db)
    user_roles = await perm_service.get_user_roles(current_user.id)
    is_active = bool(getattr(current_user, "is_active", True))
    is_verified = bool(getattr(current_user, "is_verified", True))
    is_verified_ceo = "ceo" in user_roles and is_active and is_verified
    is_verified_super_admin = (
        await perm_service.is_super_admin(current_user.id)
        and is_active
        and is_verified
    )
    if is_verified_ceo or is_verified_super_admin:
        return CeoDashboardAccessConfig(
            is_ceo=is_verified_ceo,
            can_manage_executive_office=True,
            full_access=True,
            sections=list(ALL_CEO_SECTIONS),
            actions=list(ALL_CEO_ACTIONS),
        )
    if "executive_director" in user_roles:
        return CeoDashboardAccessConfig(
            is_ceo=False,
            can_manage_executive_office=False,
            full_access=True,
            sections=list(ALL_CEO_SECTIONS),
            actions=list(ALL_CEO_ACTIONS),
        )
    if any(r in user_roles for r in DELEGATED_EXEC_ROLES):
        try:
            async with db.begin_nested():
                pref_res = await db.execute(
                    select(UserPreference).where(
                        UserPreference.user_id == current_user.id,
                        UserPreference.key == CEO_ACCESS_PREF_KEY,
                    )
                )
                pref = pref_res.scalars().first()
        except Exception as exc:
            logger.warning("Failed reading CEO delegation pref for %s: %s", current_user.id, exc)
            pref = None
        cfg = _parse_ceo_access_pref(pref.value if pref else None)
        return CeoDashboardAccessConfig(
            is_ceo=False,
            can_manage_executive_office=False,
            full_access=bool(cfg["full_access"]),
            sections=list(cfg["sections"]),
            actions=list(cfg["actions"]),
        )
    return CeoDashboardAccessConfig(
        is_ceo=False,
        can_manage_executive_office=False,
        full_access=False,
        sections=list(ALL_CEO_SECTIONS),
        actions=list(ALL_CEO_ACTIONS),
    )


async def _require_verified_ceo(db: AsyncSession, current_user: User) -> None:
    perm_service = PermissionService(db)
    user_roles = await perm_service.get_user_roles(current_user.id)
    is_verified_ceo = "ceo" in user_roles and current_user.is_active and current_user.is_verified
    is_verified_super_admin = (
        await perm_service.is_super_admin(current_user.id)
        and current_user.is_active
        and current_user.is_verified
    )
    if not (is_verified_ceo or is_verified_super_admin):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "error": {
                    "code": "CEO_ONLY_REQUIRED",
                    "message": "Only the Chief Executive Officer or System Administrator can create, edit, or delete Executive Office accounts.",
                }
            },
        )


async def _assert_ceo_scope(
    db: AsyncSession,
    current_user: User,
    *,
    section: str | None = None,
    action: str | None = None,
) -> CeoDashboardAccessConfig:
    access = await _resolve_user_ceo_access(db, current_user)
    if section and not access.full_access and section not in access.sections:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "error": {
                    "code": "CEO_ACCESS_SCOPE_DENIED",
                    "message": f"Your CEO Dashboard access does not include the '{section}' section.",
                }
            },
        )
    if action and not access.full_access and action not in access.actions:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "error": {
                    "code": "CEO_ACCESS_SCOPE_DENIED",
                    "message": f"Your CEO Dashboard access does not include the '{action}' control.",
                }
            },
        )
    return access


def _unavailable_metric() -> MeasurableMetric[int]:
    return MeasurableMetric(value=None, is_available=False, reason="Restricted by CEO delegation scope")


def _redact_dashboard_for_scope(
    full_resp: CeoDashboardFullResponse,
    access: CeoDashboardAccessConfig,
) -> CeoDashboardFullResponse:
    if access.full_access:
        return full_resp.model_copy(update={"ceo_access": access})

    allowed = set(access.sections)
    updates: dict[str, Any] = {"ceo_access": access}
    if "overview" not in allowed:
        updates["department_health"] = []
    if "initiatives" not in allowed:
        updates["active_initiatives"] = []
    if "board" not in allowed:
        updates["pending_board_actions"] = []
    if "updates" not in allowed:
        updates["recent_department_updates"] = []
    if "workforce" not in allowed:
        updates["workforce"] = WorkforceMetricsResponse(
            total_active_staff=_unavailable_metric(),
            permanent_staff=_unavailable_metric(),
            term_staff=_unavailable_metric(),
            employees_on_leave=_unavailable_metric(),
            recent_hires=_unavailable_metric(),
            recent_resignations=_unavailable_metric(),
            recent_terminations=_unavailable_metric(),
            total_departures=_unavailable_metric(),
            staff_by_department={},
            certification_warnings=_unavailable_metric(),
            staff_roster=[],
        )
    if "service" not in allowed:
        updates["service_delivery"] = ServiceDeliveryResponse(
            protection_active_cases=_unavailable_metric(),
            children_in_placement=_unavailable_metric(),
            post_majority_clients=_unavailable_metric(),
            prevention_families_supported=_unavailable_metric(),
            active_resource_homes=_unavailable_metric(),
            available_beds=_unavailable_metric(),
            resource_recruitment_pipeline=_unavailable_metric(),
            active_programs=_unavailable_metric(),
            total_program_enrollment=_unavailable_metric(),
        )
    if "finance" not in allowed:
        updates["finance"] = FinanceFundingResponse(
            total_allocated=Decimal("0"),
            total_spent=Decimal("0"),
            total_remaining=Decimal("0"),
            active_grants_count=0,
            pending_financial_approvals_count=0,
            pending_approvals_total_amount=Decimal("0"),
            spending_by_program=[],
        )
    if "compliance" not in allowed:
        updates["compliance_risk"] = ComplianceRiskResponse(
            total_exceptions=0,
            critical_exceptions=0,
            high_exceptions=0,
            items=[],
        )
        updates["critical_dates"] = []
    return full_resp.model_copy(update=updates)


async def _assert_department_scope(
    db: AsyncSession,
    current_user: User,
    claimed_department: str | None,
) -> None:
    """Enforce that write operations are scoped to the user's own department.

    Users holding EXECUTIVE_DASHBOARD_READ (CEO / Executive Director) may act
    on any department.  All other users must match the department they claim in
    the request body to the department recorded on their own User account.  If
    `current_user.department` is None the account is not department-scoped and
    the request is allowed through (e.g. system/admin accounts).

    Raises HTTPException 403 if the scope check fails.
    """
    if claimed_department is None:
        return
    # CEO / ExecDir bypass — they hold the top-level executive read permission
    perm_service = PermissionService(db)
    if await perm_service.user_has_permission(current_user.id, Permissions.EXECUTIVE_DASHBOARD_READ):
        return
    # Non-executive: enforce own-department scope
    if current_user.department is None:
        # No department set on account — allow through (admin/system user)
        return
    if current_user.department != claimed_department:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=(
                f"You may only manage records for your own department "
                f"({current_user.department!r}), not {claimed_department!r}."
            ),
        )


# ── Full Dashboard ────────────────────────────────────────────────────────────


@router.get(
    "",
    response_model=CeoDashboardFullResponse,
    summary="Get full CEO Organization-Wide Dashboard",
)
async def get_ceo_dashboard(
    reporting_period: str | None = Query(None, description="e.g. 2026-04 or 2026-Q1"),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_permission(Permissions.EXECUTIVE_DASHBOARD_READ)),
) -> CeoDashboardFullResponse:
    """Retrieve live organization-wide executive command centre metrics."""
    access = await _resolve_user_ceo_access(db, current_user)
    full_resp = await CeoDashboardService.get_full_dashboard(db, reporting_period=reporting_period)
    return _redact_dashboard_for_scope(full_resp, access)


# ── Strategic Initiatives ─────────────────────────────────────────────────────


@router.get(
    "/initiatives",
    response_model=list[ExecutiveInitiativeResponse],
    summary="List strategic organizational initiatives",
)
async def list_initiatives(
    department: str | None = Query(None),
    status_filter: str | None = Query(None, alias="status"),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_permission(Permissions.EXECUTIVE_INITIATIVE_READ)),
) -> list[ExecutiveInitiativeResponse]:
    await _assert_ceo_scope(db, current_user, section="initiatives")
    query = (
        select(ExecutiveInitiative)
        .where(ExecutiveInitiative.deleted_at.is_(None))
        .options(
            selectinload(ExecutiveInitiative.responsible_owner),
            selectinload(ExecutiveInitiative.history).selectinload(ExecutiveInitiativeHistory.changed_by),
        )
        .order_by(ExecutiveInitiative.priority.desc(), ExecutiveInitiative.target_date.asc())
    )
    if department:
        query = query.where(ExecutiveInitiative.department == department)
    if status_filter:
        query = query.where(ExecutiveInitiative.status == status_filter)

    res = await db.execute(query)
    initiatives = res.scalars().all()
    today = date.today()

    return [
        ExecutiveInitiativeResponse(
            id=init.id,
            title=init.title,
            description=init.description,
            department=init.department,
            responsible_owner_id=init.responsible_owner_id,
            responsible_owner_name=(
                init.responsible_owner.full_name
                if init.responsible_owner
                else None
            ),
            status=init.status,
            priority=init.priority,
            target_date=init.target_date,
            start_date=init.start_date,
            completion_date=init.completion_date,
            progress_percentage=init.progress_percentage,
            latest_update=init.latest_update,
            reporting_notes=init.reporting_notes,
            is_overdue=bool(
                init.target_date
                and init.target_date < today
                and init.status not in ["COMPLETED", "CANCELLED"]
            ),
            created_at=init.created_at,
            updated_at=init.updated_at,
            history=[
                ExecutiveInitiativeHistoryResponse(
                    id=h.id,
                    initiative_id=h.initiative_id,
                    previous_status=h.previous_status,
                    new_status=h.new_status,
                    progress_percentage=h.progress_percentage,
                    update_note=h.update_note,
                    changed_by_name=(
                        h.changed_by.full_name
                        if h.changed_by
                        else None
                    ),
                    changed_at=h.changed_at,
                )
                for h in sorted(init.history, key=_history_sort_key, reverse=True)
            ],
        )
        for init in initiatives
    ]


@router.post(
    "/initiatives",
    response_model=ExecutiveInitiativeResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new strategic initiative",
)
async def create_initiative(
    data: ExecutiveInitiativeCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_permission(Permissions.EXECUTIVE_INITIATIVE_WRITE)),
) -> ExecutiveInitiativeResponse:
    await _assert_ceo_scope(db, current_user, action="create_initiative")
    await _assert_department_scope(db, current_user, data.department)
    init = await CeoDashboardService.create_initiative(db, data, current_user.id)
    # Reload with relations
    stmt = (
        select(ExecutiveInitiative)
        .where(ExecutiveInitiative.id == init.id)
        .options(
            selectinload(ExecutiveInitiative.responsible_owner),
            selectinload(ExecutiveInitiative.history).selectinload(ExecutiveInitiativeHistory.changed_by),
        )
    )
    res = await db.execute(stmt)
    full_init = res.scalar_one()

    return ExecutiveInitiativeResponse(
        id=full_init.id,
        title=full_init.title,
        description=full_init.description,
        department=full_init.department,
        responsible_owner_id=full_init.responsible_owner_id,
        responsible_owner_name=(
            full_init.responsible_owner.full_name
            if full_init.responsible_owner
            else None
        ),
        status=full_init.status,
        priority=full_init.priority,
        target_date=full_init.target_date,
        start_date=full_init.start_date,
        completion_date=full_init.completion_date,
        progress_percentage=full_init.progress_percentage,
        latest_update=full_init.latest_update,
        reporting_notes=full_init.reporting_notes,
        is_overdue=False,
        created_at=full_init.created_at,
        updated_at=full_init.updated_at,
        history=[
            ExecutiveInitiativeHistoryResponse(
                id=h.id,
                initiative_id=h.initiative_id,
                previous_status=h.previous_status,
                new_status=h.new_status,
                progress_percentage=h.progress_percentage,
                update_note=h.update_note,
                changed_by_name=(
                    h.changed_by.full_name
                    if h.changed_by
                    else None
                ),
                changed_at=h.changed_at,
            )
            for h in sorted(full_init.history, key=_history_sort_key, reverse=True)
        ],
    )


@router.patch(
    "/initiatives/{initiative_id}",
    response_model=ExecutiveInitiativeResponse,
    summary="Update a strategic initiative and preserve history",
)
async def update_initiative(
    initiative_id: uuid.UUID,
    data: ExecutiveInitiativeUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_permission(Permissions.EXECUTIVE_INITIATIVE_WRITE)),
) -> ExecutiveInitiativeResponse:
    await _assert_ceo_scope(db, current_user, action="update_initiative")
    await _assert_department_scope(db, current_user, data.department)
    try:
        init = await CeoDashboardService.update_initiative(db, initiative_id, data, current_user.id)
    except ValueError as err:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(err)) from err

    stmt = (
        select(ExecutiveInitiative)
        .where(ExecutiveInitiative.id == init.id)
        .options(
            selectinload(ExecutiveInitiative.responsible_owner),
            selectinload(ExecutiveInitiative.history).selectinload(ExecutiveInitiativeHistory.changed_by),
        )
    )
    res = await db.execute(stmt)
    full_init = res.scalar_one()

    today = date.today()
    return ExecutiveInitiativeResponse(
        id=full_init.id,
        title=full_init.title,
        description=full_init.description,
        department=full_init.department,
        responsible_owner_id=full_init.responsible_owner_id,
        responsible_owner_name=(
            full_init.responsible_owner.full_name
            if full_init.responsible_owner
            else None
        ),
        status=full_init.status,
        priority=full_init.priority,
        target_date=full_init.target_date,
        start_date=full_init.start_date,
        completion_date=full_init.completion_date,
        progress_percentage=full_init.progress_percentage,
        latest_update=full_init.latest_update,
        reporting_notes=full_init.reporting_notes,
        is_overdue=bool(
            full_init.target_date
            and full_init.target_date < today
            and full_init.status not in ["COMPLETED", "CANCELLED"]
        ),
        created_at=full_init.created_at,
        updated_at=full_init.updated_at,
        history=[
            ExecutiveInitiativeHistoryResponse(
                id=h.id,
                initiative_id=h.initiative_id,
                previous_status=h.previous_status,
                new_status=h.new_status,
                progress_percentage=h.progress_percentage,
                update_note=h.update_note,
                changed_by_name=(
                    h.changed_by.full_name
                    if h.changed_by
                    else None
                ),
                changed_at=h.changed_at,
            )
            for h in sorted(full_init.history, key=_history_sort_key, reverse=True)
        ],
    )


# ── Board Actions ─────────────────────────────────────────────────────────────


@router.get(
    "/board-actions",
    response_model=list[BoardActionResponse],
    summary="List Board actions and governance requests",
)
async def list_board_actions(
    department: str | None = Query(None),
    status_filter: str | None = Query(None, alias="status"),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_permission(Permissions.BOARD_ACTION_READ)),
) -> list[BoardActionResponse]:
    await _assert_ceo_scope(db, current_user, section="board")
    query = (
        select(BoardAction)
        .where(BoardAction.deleted_at.is_(None))
        .options(
            selectinload(BoardAction.submitted_by),
            selectinload(BoardAction.decided_by),
            selectinload(BoardAction.linked_initiative),
            selectinload(BoardAction.history).selectinload(BoardActionHistory.changed_by),
        )
        .order_by(BoardAction.required_by_date.asc().nullslast(), BoardAction.created_at.desc())
    )
    if department:
        query = query.where(BoardAction.originating_department == department)
    if status_filter:
        query = query.where(BoardAction.status == status_filter)

    res = await db.execute(query)
    actions = res.scalars().all()

    return [
        BoardActionResponse(
            id=ba.id,
            reference_number=ba.reference_number,
            originating_department=ba.originating_department,
            linked_initiative_id=ba.linked_initiative_id,
            linked_initiative_title=(
                ba.linked_initiative.title if ba.linked_initiative else None
            ),
            title=ba.title,
            background_summary=ba.background_summary,
            requested_action=ba.requested_action,
            priority=ba.priority,
            required_by_date=ba.required_by_date,
            status=ba.status,
            submitted_by_id=ba.submitted_by_id,
            submitted_by_name=(
                ba.submitted_by.full_name
                if ba.submitted_by
                else None
            ),
            submitted_date=ba.submitted_date,
            decision=ba.decision,
            decision_date=ba.decision_date,
            decided_by_name=(
                ba.decided_by.full_name
                if ba.decided_by
                else None
            ),
            is_governance_ready=ba.is_governance_ready,
            created_at=ba.created_at,
            updated_at=ba.updated_at,
            history=[
                BoardActionHistoryResponse(
                    id=h.id,
                    board_action_id=h.board_action_id,
                    previous_status=h.previous_status,
                    new_status=h.new_status,
                    decision_notes=h.decision_notes,
                    action_notes=h.action_notes,
                    changed_by_name=(
                        h.changed_by.full_name
                        if h.changed_by
                        else None
                    ),
                    changed_at=h.changed_at,
                )
                for h in sorted(ba.history, key=_history_sort_key, reverse=True)
            ],
        )
        for ba in actions
    ]


@router.post(
    "/board-actions",
    response_model=BoardActionResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Submit a new governance action or decision request for Board attention",
)
async def create_board_action(
    data: BoardActionCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_permission(Permissions.BOARD_ACTION_WRITE)),
) -> BoardActionResponse:
    await _assert_ceo_scope(db, current_user, action="create_board_action")
    await _assert_department_scope(db, current_user, data.originating_department)
    perm_service = PermissionService(db)
    can_publish = await perm_service.user_has_permission(
        current_user.id, Permissions.BOARD_PUBLICATION_MANAGE
    )
    if not can_publish and data.is_governance_ready:
        data.is_governance_ready = False
    ba = await CeoDashboardService.create_board_action(db, data, current_user.id)
    stmt = (
        select(BoardAction)
        .where(BoardAction.id == ba.id)
        .options(
            selectinload(BoardAction.submitted_by),
            selectinload(BoardAction.decided_by),
            selectinload(BoardAction.linked_initiative),
            selectinload(BoardAction.history).selectinload(BoardActionHistory.changed_by),
        )
    )
    res = await db.execute(stmt)
    full_ba = res.scalar_one()

    return BoardActionResponse(
        id=full_ba.id,
        reference_number=full_ba.reference_number,
        originating_department=full_ba.originating_department,
        linked_initiative_id=full_ba.linked_initiative_id,
        linked_initiative_title=(
            full_ba.linked_initiative.title if full_ba.linked_initiative else None
        ),
        title=full_ba.title,
        background_summary=full_ba.background_summary,
        requested_action=full_ba.requested_action,
        priority=full_ba.priority,
        required_by_date=full_ba.required_by_date,
        status=full_ba.status,
        submitted_by_id=full_ba.submitted_by_id,
        submitted_by_name=(
            full_ba.submitted_by.full_name
            if full_ba.submitted_by
            else None
        ),
        submitted_date=full_ba.submitted_date,
        decision=full_ba.decision,
        decision_date=full_ba.decision_date,
        decided_by_name=None,
        is_governance_ready=full_ba.is_governance_ready,
        created_at=full_ba.created_at,
        updated_at=full_ba.updated_at,
        history=[
            BoardActionHistoryResponse(
                id=h.id,
                board_action_id=h.board_action_id,
                previous_status=h.previous_status,
                new_status=h.new_status,
                decision_notes=h.decision_notes,
                action_notes=h.action_notes,
                changed_by_name=(
                    h.changed_by.full_name
                    if h.changed_by
                    else None
                ),
                changed_at=h.changed_at,
            )
            for h in sorted(full_ba.history, key=_history_sort_key, reverse=True)
        ],
    )


@router.patch(
    "/board-actions/{action_id}",
    response_model=BoardActionResponse,
    summary="Update a Board action request",
)
async def update_board_action(
    action_id: uuid.UUID,
    data: BoardActionUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_permission(Permissions.BOARD_ACTION_WRITE)),
) -> BoardActionResponse:
    await _assert_ceo_scope(db, current_user, action="create_board_action")
    if data.is_governance_ready is not None:
        perm_service = PermissionService(db)
        can_publish = await perm_service.user_has_permission(
            current_user.id, Permissions.BOARD_PUBLICATION_MANAGE
        )
        if not can_publish:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only authorized executive leadership with board_publication.manage can modify governance readiness (is_governance_ready).",
            )

    try:
        ba = await CeoDashboardService.update_board_action(db, action_id, data, current_user.id)
    except ValueError as err:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(err)) from err

    stmt = (
        select(BoardAction)
        .where(BoardAction.id == ba.id)
        .options(
            selectinload(BoardAction.submitted_by),
            selectinload(BoardAction.decided_by),
            selectinload(BoardAction.linked_initiative),
            selectinload(BoardAction.history).selectinload(BoardActionHistory.changed_by),
        )
    )
    res = await db.execute(stmt)
    full_ba = res.scalar_one()

    return BoardActionResponse(
        id=full_ba.id,
        reference_number=full_ba.reference_number,
        originating_department=full_ba.originating_department,
        linked_initiative_id=full_ba.linked_initiative_id,
        linked_initiative_title=(
            full_ba.linked_initiative.title if full_ba.linked_initiative else None
        ),
        title=full_ba.title,
        background_summary=full_ba.background_summary,
        requested_action=full_ba.requested_action,
        priority=full_ba.priority,
        required_by_date=full_ba.required_by_date,
        status=full_ba.status,
        submitted_by_id=full_ba.submitted_by_id,
        submitted_by_name=(
            full_ba.submitted_by.full_name
            if full_ba.submitted_by
            else None
        ),
        submitted_date=full_ba.submitted_date,
        decision=full_ba.decision,
        decision_date=full_ba.decision_date,
        decided_by_name=(
            full_ba.decided_by.full_name
            if full_ba.decided_by
            else None
        ),
        is_governance_ready=full_ba.is_governance_ready,
        created_at=full_ba.created_at,
        updated_at=full_ba.updated_at,
        history=[
            BoardActionHistoryResponse(
                id=h.id,
                board_action_id=h.board_action_id,
                previous_status=h.previous_status,
                new_status=h.new_status,
                decision_notes=h.decision_notes,
                action_notes=h.action_notes,
                changed_by_name=(
                    h.changed_by.full_name
                    if h.changed_by
                    else None
                ),
                changed_at=h.changed_at,
            )
            for h in sorted(full_ba.history, key=_history_sort_key, reverse=True)
        ],
    )


@router.post(
    "/board-actions/{action_id}/decision",
    response_model=BoardActionResponse,
    summary="Record Board decision and resolution notes",
)
async def record_board_decision(
    action_id: uuid.UUID,
    data: BoardActionDecisionRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_permission(Permissions.BOARD_ACTION_WRITE)),
) -> BoardActionResponse:
    await _assert_ceo_scope(db, current_user, action="record_board_decision")
    try:
        ba = await CeoDashboardService.record_board_decision(db, action_id, data, current_user.id)
    except ValueError as err:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(err)) from err

    stmt = (
        select(BoardAction)
        .where(BoardAction.id == ba.id)
        .options(
            selectinload(BoardAction.submitted_by),
            selectinload(BoardAction.decided_by),
            selectinload(BoardAction.linked_initiative),
            selectinload(BoardAction.history).selectinload(BoardActionHistory.changed_by),
        )
    )
    res = await db.execute(stmt)
    full_ba = res.scalar_one()

    return BoardActionResponse(
        id=full_ba.id,
        reference_number=full_ba.reference_number,
        originating_department=full_ba.originating_department,
        linked_initiative_id=full_ba.linked_initiative_id,
        linked_initiative_title=(
            full_ba.linked_initiative.title if full_ba.linked_initiative else None
        ),
        title=full_ba.title,
        background_summary=full_ba.background_summary,
        requested_action=full_ba.requested_action,
        priority=full_ba.priority,
        required_by_date=full_ba.required_by_date,
        status=full_ba.status,
        submitted_by_id=full_ba.submitted_by_id,
        submitted_by_name=(
            full_ba.submitted_by.full_name
            if full_ba.submitted_by
            else None
        ),
        submitted_date=full_ba.submitted_date,
        decision=full_ba.decision,
        decision_date=full_ba.decision_date,
        decided_by_name=(
            full_ba.decided_by.full_name
            if full_ba.decided_by
            else None
        ),
        is_governance_ready=full_ba.is_governance_ready,
        created_at=full_ba.created_at,
        updated_at=full_ba.updated_at,
        history=[
            BoardActionHistoryResponse(
                id=h.id,
                board_action_id=h.board_action_id,
                previous_status=h.previous_status,
                new_status=h.new_status,
                decision_notes=h.decision_notes,
                action_notes=h.action_notes,
                changed_by_name=(
                    h.changed_by.full_name
                    if h.changed_by
                    else None
                ),
                changed_at=h.changed_at,
            )
            for h in sorted(full_ba.history, key=_history_sort_key, reverse=True)
        ],
    )


# ── Department Executive Updates ──────────────────────────────────────────────


@router.get(
    "/department-updates",
    response_model=list[DepartmentExecutiveUpdateResponse],
    summary="List periodic department executive updates",
)
async def list_department_updates(
    reporting_period: str | None = Query(None),
    department: str | None = Query(None),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_permission(Permissions.DEPARTMENT_UPDATE_READ)),
) -> list[DepartmentExecutiveUpdateResponse]:
    await _assert_ceo_scope(db, current_user, section="updates")
    query = (
        select(DepartmentExecutiveUpdate)
        .where(DepartmentExecutiveUpdate.deleted_at.is_(None))
        .options(
            selectinload(DepartmentExecutiveUpdate.submitted_by),
            selectinload(DepartmentExecutiveUpdate.linked_initiative),
            selectinload(DepartmentExecutiveUpdate.linked_board_action),
        )
        .order_by(
            DepartmentExecutiveUpdate.reporting_period.desc(),
            DepartmentExecutiveUpdate.created_at.desc(),
        )
    )
    if reporting_period:
        query = query.where(DepartmentExecutiveUpdate.reporting_period == reporting_period)
    if department:
        query = query.where(DepartmentExecutiveUpdate.department == department)

    res = await db.execute(query)
    updates = res.scalars().all()

    return [
        DepartmentExecutiveUpdateResponse(
            id=u.id,
            reporting_period=u.reporting_period,
            department=u.department,
            submitted_by_id=u.submitted_by_id,
            submitted_by_name=(
                u.submitted_by.full_name
                if u.submitted_by
                else None
            ),
            submitted_date=u.submitted_date,
            headline_summary=u.headline_summary,
            accomplishments_narrative=u.accomplishments_narrative,
            risks_issues=u.risks_issues,
            support_decision_requested=u.support_decision_requested,
            status=u.status,
            linked_initiative_id=u.linked_initiative_id,
            linked_initiative_title=(
                u.linked_initiative.title if u.linked_initiative else None
            ),
            linked_board_action_id=u.linked_board_action_id,
            linked_board_action_title=(
                u.linked_board_action.title if u.linked_board_action else None
            ),
            created_at=u.created_at,
            updated_at=u.updated_at,
        )
        for u in updates
    ]


@router.post(
    "/department-updates",
    response_model=DepartmentExecutiveUpdateResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Submit or update a periodic department executive update for a reporting period",
)
async def submit_department_update(
    data: DepartmentExecutiveUpdateCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_permission(Permissions.DEPARTMENT_UPDATE_WRITE)),
) -> DepartmentExecutiveUpdateResponse:
    await _assert_ceo_scope(db, current_user, action="submit_department_update")
    await _assert_department_scope(db, current_user, data.department)
    u = await CeoDashboardService.submit_department_update(db, data, current_user.id)
    stmt = (
        select(DepartmentExecutiveUpdate)
        .where(DepartmentExecutiveUpdate.id == u.id)
        .options(
            selectinload(DepartmentExecutiveUpdate.submitted_by),
            selectinload(DepartmentExecutiveUpdate.linked_initiative),
            selectinload(DepartmentExecutiveUpdate.linked_board_action),
        )
    )
    res = await db.execute(stmt)
    full_u = res.scalar_one()

    return DepartmentExecutiveUpdateResponse(
        id=full_u.id,
        reporting_period=full_u.reporting_period,
        department=full_u.department,
        submitted_by_id=full_u.submitted_by_id,
        submitted_by_name=(
            full_u.submitted_by.full_name
            if full_u.submitted_by
            else None
        ),
        submitted_date=full_u.submitted_date,
        headline_summary=full_u.headline_summary,
        accomplishments_narrative=full_u.accomplishments_narrative,
        risks_issues=full_u.risks_issues,
        support_decision_requested=full_u.support_decision_requested,
        status=full_u.status,
        linked_initiative_id=full_u.linked_initiative_id,
        linked_initiative_title=(
            full_u.linked_initiative.title if full_u.linked_initiative else None
        ),
        linked_board_action_id=full_u.linked_board_action_id,
        linked_board_action_title=(
            full_u.linked_board_action.title if full_u.linked_board_action else None
        ),
        created_at=full_u.created_at,
        updated_at=full_u.updated_at,
    )


# ── CEO-Only Executive Office Account & Access Management ─────────────────────


async def _ensure_exec_office_role_ready(db: AsyncSession, role_key: str) -> Role:
    """Ensure the delegated Executive Office Role and its RolePermissions exist in DB."""
    role_res = await db.execute(select(Role).where(Role.key == role_key))
    role_obj = role_res.scalars().first()
    if not role_obj:
        meta = next((r for r in ROLES_DATA if r["key"] == role_key), None)
        role_obj = Role(
            key=role_key,
            name=meta["name"] if meta else role_key.replace("_", " ").title(),
            description=meta["description"] if meta else "",
            is_system=True,
            is_active=True,
        )
        db.add(role_obj)
        await db.flush()

    existing_rp_res = await db.execute(
        select(RolePermission.permission_id).where(RolePermission.role_id == role_obj.id)
    )
    existing_perm_ids = set(existing_rp_res.scalars().all())

    for perm in ROLE_PERMISSIONS_MAP.get(role_key, []):
        perm_key = perm.value if hasattr(perm, "value") else str(perm)
        perm_res = await db.execute(select(Permission).where(Permission.key == perm_key))
        perm_obj = perm_res.scalars().first()
        if not perm_obj:
            perm_meta = next((p for p in PERMISSIONS_DATA if p["key"] == perm), None)
            perm_obj = Permission(
                key=perm_key,
                name=perm_meta["name"] if perm_meta else perm_key,
                category=perm_meta.get("category", "general") if perm_meta else "general",
                is_active=True,
            )
            db.add(perm_obj)
            await db.flush()
        if perm_obj.id not in existing_perm_ids:
            db.add(RolePermission(role_id=role_obj.id, permission_id=perm_obj.id))
            existing_perm_ids.add(perm_obj.id)

    await db.flush()
    return role_obj


def _build_exec_office_response(user_obj: User) -> ExecutiveOfficeAccountResponse:
    role_keys = [
        ur.role.key
        for ur in (user_obj.roles or [])
        if ur.role and ur.role.is_active and ur.role.key in DELEGATED_EXEC_ROLES
    ]
    role_key = role_keys[0] if role_keys else DELEGATED_EXEC_ROLES[0]
    pref = next((p for p in (user_obj.preferences or []) if p.key == CEO_ACCESS_PREF_KEY), None)
    cfg = _parse_ceo_access_pref(pref.value if pref else None)
    return ExecutiveOfficeAccountResponse(
        id=user_obj.id,
        email=user_obj.email,
        full_name=user_obj.full_name,
        role_key=role_key,
        position=user_obj.position,
        department=user_obj.department,
        is_active=bool(user_obj.is_active),
        full_access=bool(cfg["full_access"]),
        sections=list(cfg["sections"]),
        actions=list(cfg["actions"]),
        created_at=user_obj.created_at,
    )


@router.get(
    "/executive-office/accounts",
    response_model=list[ExecutiveOfficeAccountResponse],
    summary="List CEO-delegated Associate Executive Officer and Executive Assistant accounts",
)
async def list_executive_office_accounts(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_permission(Permissions.EXECUTIVE_DASHBOARD_READ)),
) -> list[ExecutiveOfficeAccountResponse]:
    await _require_verified_ceo(db, current_user)
    stmt = (
        select(User)
        .join(UserRole, UserRole.user_id == User.id)
        .join(Role, Role.id == UserRole.role_id)
        .where(
            User.deleted_at.is_(None),
            Role.key.in_(DELEGATED_EXEC_ROLES),
        )
        .options(
            selectinload(User.roles).selectinload(UserRole.role),
            selectinload(User.preferences),
        )
        .order_by(User.created_at.desc())
        .distinct()
    )
    res = await db.execute(stmt)
    users = res.scalars().all()
    return [_build_exec_office_response(u) for u in users]


@router.post(
    "/executive-office/accounts",
    response_model=ExecutiveOfficeAccountResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create an Associate Executive Officer or Executive Assistant account (CEO only)",
)
async def create_executive_office_account(
    payload: ExecutiveOfficeAccountCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_permission(Permissions.EXECUTIVE_DASHBOARD_READ)),
) -> ExecutiveOfficeAccountResponse:
    await _require_verified_ceo(db, current_user)
    repo = UserRepository(db)
    normalized = payload.email.strip().lower()
    existing = await repo.list(filters={"email_normalized": normalized})
    if existing[0]:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"error": {"code": "EMAIL_EXISTS", "message": "User with this email already exists"}},
        )

    await _ensure_exec_office_role_ready(db, payload.role_key)
    position_title = (
        "Associate Executive Officer"
        if payload.role_key == "executive_officer"
        else "Executive Assistant"
    )
    dept_name = "Executive" if payload.role_key == "executive_officer" else "Executive Administration"

    new_user = await repo.create(
        email=payload.email.strip(),
        email_normalized=normalized,
        password_hash=hash_password(payload.password),
        full_name=payload.full_name.strip(),
        department=dept_name,
        position=position_title,
        is_active=True,
        is_verified=True,
        created_by=current_user.id,
        updated_by=current_user.id,
    )
    await repo.assign_roles(new_user.id, [payload.role_key], assigned_by=current_user.id)

    cfg = _normalize_ceo_access_payload(
        full_access=payload.full_access,
        sections=payload.sections,
        actions=payload.actions,
    )
    db.add(UserPreference(user_id=new_user.id, key=CEO_ACCESS_PREF_KEY, value=json.dumps(cfg)))

    audit = AuditService(db)
    await audit.log_event(
        event_type="EXECUTIVE_OFFICE_ACCOUNT_CREATED",
        user_id=current_user.id,
        entity_type="user",
        entity_id=new_user.id,
        after_data={"role_key": payload.role_key, "position": position_title, "ceo_access": cfg},
    )
    created_id = new_user.id
    await db.commit()
    db.expire_all()
    fresh = await repo.get_with_roles_and_teams(created_id)
    return _build_exec_office_response(fresh)


@router.patch(
    "/executive-office/accounts/{user_id}",
    response_model=ExecutiveOfficeAccountResponse,
    summary="Edit Executive Office account visibility and controls (CEO only)",
)
async def update_executive_office_account(
    user_id: uuid.UUID,
    payload: ExecutiveOfficeAccountUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_permission(Permissions.EXECUTIVE_DASHBOARD_READ)),
) -> ExecutiveOfficeAccountResponse:
    await _require_verified_ceo(db, current_user)
    repo = UserRepository(db)
    target = await repo.get_with_roles_and_teams(user_id)
    if not target or target.deleted_at is not None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "USER_NOT_FOUND", "message": "Executive Office account not found"}},
        )
    target_roles = {ur.role.key for ur in (target.roles or []) if ur.role and ur.role.is_active}
    if "ceo" in target_roles or not (target_roles & set(DELEGATED_EXEC_ROLES)):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"error": {"code": "NOT_EXECUTIVE_OFFICE_ACCOUNT", "message": "Target account is not a delegated AEO or Executive Assistant account"}},
        )

    update_fields: dict[str, Any] = {"updated_by": current_user.id}
    if payload.full_name is not None:
        update_fields["full_name"] = payload.full_name.strip()
    if payload.is_active is not None:
        update_fields["is_active"] = payload.is_active
    if payload.role_key is not None and payload.role_key in DELEGATED_EXEC_ROLES:
        await _ensure_exec_office_role_ready(db, payload.role_key)
        await repo.assign_roles(target.id, [payload.role_key], assigned_by=current_user.id)
        update_fields["position"] = (
            "Associate Executive Officer"
            if payload.role_key == "executive_officer"
            else "Executive Assistant"
        )
        update_fields["department"] = (
            "Executive"
            if payload.role_key == "executive_officer"
            else "Executive Administration"
        )
    await repo.update(target, **update_fields)

    if payload.full_access is not None or payload.sections is not None or payload.actions is not None:
        pref_res = await db.execute(
            select(UserPreference).where(
                UserPreference.user_id == target.id,
                UserPreference.key == CEO_ACCESS_PREF_KEY,
            )
        )
        pref = pref_res.scalars().first()
        current_cfg = _parse_ceo_access_pref(pref.value if pref else None)
        next_cfg = _normalize_ceo_access_payload(
            full_access=payload.full_access if payload.full_access is not None else bool(current_cfg["full_access"]),
            sections=payload.sections if payload.sections is not None else list(current_cfg["sections"]),
            actions=payload.actions if payload.actions is not None else list(current_cfg["actions"]),
        )
        raw_val = json.dumps(next_cfg)
        if pref:
            pref.value = raw_val
        else:
            db.add(UserPreference(user_id=target.id, key=CEO_ACCESS_PREF_KEY, value=raw_val))

    audit = AuditService(db)
    await audit.log_event(
        event_type="EXECUTIVE_OFFICE_ACCESS_UPDATED",
        user_id=current_user.id,
        entity_type="user",
        entity_id=target.id,
        after_data=payload.model_dump(exclude_unset=True),
    )
    await db.commit()
    db.expire_all()
    fresh = await repo.get_with_roles_and_teams(user_id)
    return _build_exec_office_response(fresh)


@router.delete(
    "/executive-office/accounts/{user_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    summary="Delete an Associate Executive Officer or Executive Assistant account (CEO only)",
)
async def delete_executive_office_account(
    user_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_permission(Permissions.EXECUTIVE_DASHBOARD_READ)),
) -> Response:
    await _require_verified_ceo(db, current_user)
    if user_id == current_user.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"error": {"code": "CANNOT_DELETE_SELF", "message": "Cannot delete your own CEO account"}},
        )
    repo = UserRepository(db)
    target = await repo.get_with_roles_and_teams(user_id)
    if not target or target.deleted_at is not None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "USER_NOT_FOUND", "message": "Executive Office account not found"}},
        )
    target_roles = {ur.role.key for ur in (target.roles or []) if ur.role and ur.role.is_active}
    if "ceo" in target_roles or not (target_roles & set(DELEGATED_EXEC_ROLES)):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"error": {"code": "NOT_EXECUTIVE_OFFICE_ACCOUNT", "message": "Target account is not a delegated AEO or Executive Assistant account"}},
        )
    await repo.hard_delete_user(target)
    audit = AuditService(db)
    await audit.log_event(
        event_type="EXECUTIVE_OFFICE_ACCOUNT_DELETED",
        user_id=current_user.id,
        entity_type="user",
        entity_id=target.id,
        after_data={"deleted_user_email": target.email},
    )
    await db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
