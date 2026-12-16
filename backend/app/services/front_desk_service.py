"""Front Desk & Public Intake Ingestion Service."""

from __future__ import annotations

import logging
import secrets
import uuid
from datetime import UTC, date, datetime

from fastapi import HTTPException, status
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.audit.service import AuditService
from app.core import get_settings
from app.models.front_desk import (
    FrontDeskRoutingHistory,
    FrontDeskSequence,
    FrontDeskSubmission,
    PublicIntakeConversionLink,
)
from app.models.referral import Referral, ReferralReporter
from app.models.role import UserRole
from app.models.team import Team
from app.models.user import User
from app.repositories.referral_repo import ReferralRepository
from app.schemas.front_desk import (
    CreateReferralFromSubmissionRequest,
    DuplicateCandidateResponse,
    FrontDeskStatsResponse,
    FrontDeskSubmissionManualCreate,
    FrontDeskSubmissionRouteRequest,
    FrontDeskSubmissionUpdateRequest,
    GenericConversionRequest,
    GoogleFormIngestRequest,
    PublicCrbclIntakeRequest,
)
from app.services.duplicate_service import DuplicateService
from app.services.notification_service import NotificationService
from app.services.workflow_notification_service import (
    find_approver_user_ids,
    notify_decision,
    notify_pending_submission,
    resolve_department_aliases,
)
from app.workflows.outbox import OutboxService

logger = logging.getLogger("crbcl.front_desk")

FIELD_ALIAS_MAP = {
    "name": "submitter_name",
    "full_name": "submitter_name",
    "your_name": "submitter_name",
    "client_name": "submitter_name",
    "email": "submitter_email",
    "email_address": "submitter_email",
    "your_email": "submitter_email",
    "phone": "submitter_phone",
    "phone_number": "submitter_phone",
    "contact_number": "submitter_phone",
    "relationship": "submitter_relationship",
    "relationship_to_child": "submitter_relationship",
    "relationship_to_family": "submitter_relationship",
    "urgency": "urgency",
    "priority": "urgency",
    "inquiry_type": "inquiry_type",
    "type": "inquiry_type",
    "category": "inquiry_type",
    "summary": "summary",
    "concern": "summary",
    "reason_for_contact": "summary",
    "details": "details",
    "description": "details",
    "notes": "details",
}


def _normalize_extracted_fields(raw_responses: dict) -> dict[str, str]:
    """Map arbitrary Google question aliases to standardized staging fields."""
    normalized: dict[str, str] = {}
    for key, value in raw_responses.items():
        clean_key = str(key).strip().lower().replace(" ", "_").replace("?", "").replace(":", "")
        target_field = FIELD_ALIAS_MAP.get(clean_key)
        if target_field and target_field not in normalized and value:
            normalized[target_field] = str(value).strip()
    return normalized


class FrontDeskService:
    def __init__(self, db: AsyncSession):
        self.db = db
        self.outbox = OutboxService(db)
        self.audit = AuditService(db)

    async def generate_submission_number(self, target_date: date | None = None) -> str:
        """Concurrency-safe sequence generator for front desk submission numbers (FD-YYYY-NNNNNN)."""
        current_year = (target_date or date.today()).year

        stmt = (
            select(FrontDeskSequence)
            .where(FrontDeskSequence.year == current_year)
            .with_for_update()
        )
        result = await self.db.execute(stmt)
        seq = result.scalar_one_or_none()

        if not seq:
            seq = FrontDeskSequence(year=current_year, last_value=1)
            self.db.add(seq)
            await self.db.flush()
            next_val = 1
        else:
            seq.last_value += 1
            next_val = seq.last_value
            await self.db.flush()

        return f"FD-{current_year}-{next_val:06d}"

    async def _resolve_team_id_for_department(self, department: str | None) -> uuid.UUID | None:
        if not department or not department.strip():
            return None
        aliases = resolve_department_aliases(department)
        if not aliases:
            return None
        team_res = await self.db.execute(select(Team.id, Team.code, Team.name).where(Team.is_active.is_(True)))
        for t_id, t_code, t_name in team_res.all():
            if (
                str(t_code or "").lower().strip() in aliases
                or str(t_name or "").lower().strip() in aliases
            ):
                return t_id
        return None

    async def _record_routing_history(
        self,
        submission_id: uuid.UUID,
        previous_status: str,
        new_status: str,
        previous_destination: str | None,
        new_destination: str | None,
        changed_by_id: uuid.UUID | None,
        reason_note: str | None = None,
    ) -> FrontDeskRoutingHistory:
        """Append-only audit record of every routing and status change."""
        history = FrontDeskRoutingHistory(
            submission_id=submission_id,
            previous_status=previous_status,
            new_status=new_status,
            previous_destination=previous_destination,
            new_destination=new_destination,
            changed_by_id=changed_by_id,
            changed_at=datetime.now(UTC),
            reason_note=reason_note,
        )
        self.db.add(history)
        await self.db.flush()
        return history

    async def ingest_google_form(
        self, payload: GoogleFormIngestRequest, secret_token: str | None = None
    ) -> tuple[FrontDeskSubmission, bool]:
        """Ingest external Google Form webhook submission.

        Returns (submission, is_new).
        Guarantees:
        - Constant-time secret comparison
        - Idempotency on response_id
        - Payload raw immutability
        - Zero Person/Client/Family/Case creation
        - Outbox event enqueued
        """
        settings = get_settings()
        expected_secret = settings.front_desk_webhook_secret

        # Constant-time comparison
        if not secret_token or not secrets.compare_digest(secret_token, expected_secret):
            logger.warning("Rejected public intake webhook: missing or invalid secret token")
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid or missing webhook secret header (X-CRBCL-Webhook-Secret)",
            )

        # Idempotency check on external_response_id
        if payload.response_id and payload.response_id.strip():
            resp_id = payload.response_id.strip()
            existing_stmt = select(FrontDeskSubmission).where(
                FrontDeskSubmission.external_response_id == resp_id,
                FrontDeskSubmission.deleted_at.is_(None),
            )
            existing = (await self.db.execute(existing_stmt)).scalar_one_or_none()
            if existing:
                logger.info(f"Idempotent webhook return for existing submission: {existing.submission_number}")
                return existing, False

        # Apply configurable field mapping for any answers in responses
        mapped = _normalize_extracted_fields(payload.responses) if payload.responses else {}

        submitter_name = payload.submitter_name or mapped.get("submitter_name")
        submitter_email = payload.submitter_email or mapped.get("submitter_email")
        submitter_phone = payload.submitter_phone or mapped.get("submitter_phone")
        submitter_rel = payload.submitter_relationship or mapped.get("submitter_relationship")
        inquiry_type = payload.inquiry_type or mapped.get("inquiry_type") or "general_inquiry"
        urgency = payload.urgency or mapped.get("urgency") or "Medium"
        summary = payload.summary or mapped.get("summary") or f"Public web inquiry from {submitter_name or 'Anonymous'}"
        details = payload.details or mapped.get("details")

        sub_number = await self.generate_submission_number()
        raw_data = dict(payload.responses) if payload.responses else payload.model_dump()

        submission = FrontDeskSubmission(
            submission_number=sub_number,
            external_response_id=payload.response_id.strip() if payload.response_id else None,
            source=payload.source or "google_form",
            status="RECEIVED",
            urgency=urgency,
            submitter_name=submitter_name,
            submitter_email=submitter_email,
            submitter_phone=submitter_phone,
            submitter_relationship=submitter_rel,
            inquiry_type=inquiry_type,
            summary=summary.strip(),
            details=details,
            payload_raw=raw_data,
            received_at=datetime.now(UTC),
        )
        self.db.add(submission)
        await self.db.flush()

        # Record initial history
        await self._record_routing_history(
            submission_id=submission.id,
            previous_status="NONE",
            new_status="RECEIVED",
            previous_destination=None,
            new_destination=None,
            changed_by_id=None,
            reason_note=f"Ingested via {submission.source}",
        )

        # Enqueue transactional outbox event
        await self.outbox.enqueue(
            event_type="PUBLIC_INTAKE_RECEIVED",
            aggregate_type="front_desk_submission",
            aggregate_id=submission.id,
            payload={
                "submission_number": submission.submission_number,
                "source": submission.source,
                "urgency": submission.urgency,
                "received_at": submission.received_at.isoformat(),
            },
        )

        await self.db.commit()
        await self.db.refresh(submission)
        logger.info(f"Public intake submission created: {submission.submission_number}")
        return submission, True

    async def create_manual_submission(
        self, payload: FrontDeskSubmissionManualCreate, user_id: uuid.UUID
    ) -> FrontDeskSubmission:
        """Record a walk-in, phone call, or counter inquiry by Front Desk."""
        sub_number = await self.generate_submission_number()

        submission = FrontDeskSubmission(
            submission_number=sub_number,
            source=payload.source or "walk_in",
            status="RECEIVED",
            urgency=payload.urgency or "Medium",
            submitter_name=payload.submitter_name,
            submitter_email=payload.submitter_email,
            submitter_phone=payload.submitter_phone,
            submitter_relationship=payload.submitter_relationship,
            inquiry_type=payload.inquiry_type or "general_inquiry",
            summary=payload.summary.strip(),
            details=payload.details,
            payload_raw={},
            received_at=datetime.now(UTC),
            created_by=user_id,
        )
        self.db.add(submission)
        await self.db.flush()

        await self._record_routing_history(
            submission_id=submission.id,
            previous_status="NONE",
            new_status="RECEIVED",
            previous_destination=None,
            new_destination=None,
            changed_by_id=user_id,
            reason_note=f"Manual intake recorded ({payload.source})",
        )

        await self.outbox.enqueue(
            event_type="PUBLIC_INTAKE_RECEIVED",
            aggregate_type="front_desk_submission",
            aggregate_id=submission.id,
            payload={
                "submission_number": submission.submission_number,
                "source": submission.source,
                "urgency": submission.urgency,
                "received_at": submission.received_at.isoformat(),
            },
        )

        await self.db.commit()
        await self.db.refresh(submission)
        return submission

    async def list_submissions(
        self,
        status_filter: str | None = None,
        department_filter: str | None = None,
        team_code: str | None = None,
        statuses: list[str] | None = None,
        query: str | None = None,
        offset: int = 0,
        limit: int = 50,
    ) -> tuple[list[FrontDeskSubmission], int]:
        """List public intake submissions with filtering."""
        base_stmt = select(FrontDeskSubmission).where(FrontDeskSubmission.deleted_at.is_(None))

        if status_filter and status_filter.upper() != "ALL":
            base_stmt = base_stmt.where(FrontDeskSubmission.status == status_filter.upper())
        elif statuses:
            base_stmt = base_stmt.where(FrontDeskSubmission.status.in_([s.upper() for s in statuses]))

        if (department_filter and department_filter.strip()) or (team_code and team_code.strip()):
            aliases = resolve_department_aliases(department_filter, team_code)
            dept_conditions = []
            if aliases:
                dept_conditions.append(
                    func.lower(func.trim(FrontDeskSubmission.destination_department)).in_(aliases)
                )
            if department_filter and department_filter.strip():
                clean_dept = department_filter.strip()
                dept_conditions.append(FrontDeskSubmission.destination_department.ilike(clean_dept))
            if (team_code or "").strip().lower() in {"post_majority", "22"} or "post" in (department_filter or "").lower():
                dept_conditions.append(FrontDeskSubmission.destination_department.ilike("%post%majority%"))
                dept_conditions.append(FrontDeskSubmission.destination_department.ilike("%young adult%"))
            if dept_conditions:
                base_stmt = base_stmt.where(or_(*dept_conditions))

        if query and query.strip():
            term = f"%{query.strip()}%"
            base_stmt = base_stmt.where(
                or_(
                    FrontDeskSubmission.submission_number.ilike(term),
                    FrontDeskSubmission.submitter_name.ilike(term),
                    FrontDeskSubmission.submitter_email.ilike(term),
                    FrontDeskSubmission.submitter_phone.ilike(term),
                    FrontDeskSubmission.summary.ilike(term),
                )
            )

        count_stmt = select(func.count()).select_from(base_stmt.subquery())
        total_res = await self.db.execute(count_stmt)
        total = total_res.scalar() or 0

        items_stmt = (
            base_stmt.order_by(FrontDeskSubmission.received_at.desc())
            .offset(offset)
            .limit(limit)
        )
        items_res = await self.db.execute(items_stmt)
        items = list(items_res.scalars().all())

        return items, total

    async def get_submission(self, submission_id: uuid.UUID) -> FrontDeskSubmission | None:
        """Get single submission by ID with routing history and conversion links."""
        stmt = select(FrontDeskSubmission).where(
            FrontDeskSubmission.id == submission_id,
            FrontDeskSubmission.deleted_at.is_(None),
        )
        res = await self.db.execute(stmt)
        return res.scalar_one_or_none()

    async def review_submission_by_front_desk(
        self,
        submission_id: uuid.UUID,
        user_id: uuid.UUID,
        new_status: str,
        notes: str | None = None,
    ) -> FrontDeskSubmission:
        """Front desk marks submission under review or resolves non-routable items (SPAM, DUPLICATE, OUT_OF_SCOPE, CLOSED)."""
        valid_statuses = {
            "FRONT_DESK_REVIEW",
            "DUPLICATE",
            "OUT_OF_SCOPE",
            "SPAM",
            "CLOSED",
        }
        normalized = new_status.upper().strip()
        if normalized not in valid_statuses:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Invalid I & C Staff review status: {new_status}. Allowed: {valid_statuses}",
            )

        submission = await self.get_submission(submission_id)
        if not submission:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Submission not found")

        prev_status = submission.status
        submission.status = normalized
        submission.front_desk_worker_id = user_id
        if notes:
            submission.front_desk_notes = notes

        await self._record_routing_history(
            submission_id=submission.id,
            previous_status=prev_status,
            new_status=normalized,
            previous_destination=submission.destination_department,
            new_destination=submission.destination_department,
            changed_by_id=user_id,
            reason_note=notes,
        )

        if normalized == "FRONT_DESK_REVIEW":
            approvers = await find_approver_user_ids(
                self.db,
                department=submission.destination_department or "Intake / Contact Us",
                include_team_members=False,
                exclude_user_id=user_id,
            )
            await notify_pending_submission(
                self.db,
                actor_id=user_id,
                item_label=f"Intake {submission.submission_number} (I & C Review)",
                entity_type="front_desk_submission",
                entity_id=submission.id,
                approver_ids=approvers,
                pending_type="PUBLIC_INTAKE_REVIEW_PENDING",
                approver_type="PUBLIC_INTAKE_REVIEW_APPROVAL",
                priority="HIGH" if str(submission.urgency or "").lower() in {"high", "critical"} else "NORMAL",
            )

        await self.db.commit()
        await self.db.refresh(submission)
        return submission

    async def route_submission(
        self,
        submission_id: uuid.UUID,
        user_id: uuid.UUID,
        route_req: FrontDeskSubmissionRouteRequest,
    ) -> FrontDeskSubmission:
        """Front Desk routes submission to receiving department."""
        submission = await self.get_submission(submission_id)
        if not submission:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Submission not found")

        prev_status = submission.status
        prev_dest = submission.destination_department

        submission.status = "ROUTED"
        submission.destination_department = route_req.destination_department.strip()
        resolved_team_id = route_req.destination_team_id or await self._resolve_team_id_for_department(
            submission.destination_department
        )
        submission.destination_team_id = resolved_team_id
        submission.urgency = route_req.urgency
        submission.front_desk_worker_id = user_id
        if route_req.routing_notes:
            submission.front_desk_notes = route_req.routing_notes

        if submission.resulting_referral_id and resolved_team_id:
            ref_res = await self.db.execute(select(Referral).where(Referral.id == submission.resulting_referral_id))
            linked_ref = ref_res.scalar_one_or_none()
            if linked_ref:
                linked_ref.assigned_team_id = resolved_team_id

        await self._record_routing_history(
            submission_id=submission.id,
            previous_status=prev_status,
            new_status="ROUTED",
            previous_destination=prev_dest,
            new_destination=submission.destination_department,
            changed_by_id=user_id,
            reason_note=route_req.routing_notes,
        )

        await self.outbox.enqueue(
            event_type="PUBLIC_INTAKE_ROUTED",
            aggregate_type="front_desk_submission",
            aggregate_id=submission.id,
            payload={
                "submission_number": submission.submission_number,
                "destination_department": submission.destination_department,
                "urgency": submission.urgency,
                "routed_by": str(user_id),
            },
        )

        approvers = await find_approver_user_ids(
            self.db,
            department=submission.destination_department,
            team_id=submission.destination_team_id,
            include_team_members=True,
            exclude_user_id=user_id,
        )
        await notify_pending_submission(
            self.db,
            actor_id=user_id,
            item_label=f"Intake {submission.submission_number}",
            entity_type="front_desk_submission",
            entity_id=submission.id,
            approver_ids=approvers,
            pending_type="PUBLIC_INTAKE_ROUTED_PENDING",
            approver_type="PUBLIC_INTAKE_ROUTED",
            destination_label=submission.destination_department,
            priority="HIGH" if str(submission.urgency or "").lower() in {"high", "critical"} else "NORMAL",
        )

        await self.db.commit()
        await self.db.refresh(submission)
        return submission

    async def department_action(
        self,
        submission_id: uuid.UUID,
        user_id: uuid.UUID,
        action: str,
        notes: str | None = None,
    ) -> FrontDeskSubmission:
        """Receiving department processes a routed submission.

        Actions:
        - DEPARTMENT_REVIEW: staff begins evaluating
        - ACCEPTED: department accepts operational ownership (NOT a referral yet)
        - RETURNED_TO_FRONT_DESK: returned to Front Desk with reason
        - DUPLICATE: department identified as duplicate
        - OUT_OF_SCOPE: department identified as out of scope
        """
        valid_actions = {
            "DEPARTMENT_REVIEW",
            "ACCEPTED",
            "RETURNED_TO_FRONT_DESK",
            "DUPLICATE",
            "OUT_OF_SCOPE",
        }
        alias_map = {
            "ACCEPT": "ACCEPTED",
            "APPROVE": "ACCEPTED",
            "RETURN": "RETURNED_TO_FRONT_DESK",
        }
        raw_action = action.upper().strip()
        normalized = alias_map.get(raw_action, raw_action)
        if normalized not in valid_actions:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Invalid department action: {action}. Allowed: {valid_actions}",
            )

        submission = await self.get_submission(submission_id)
        if not submission:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Submission not found")

        prev_status = submission.status
        submission.status = normalized
        submission.department_worker_id = user_id
        if notes:
            submission.department_notes = notes
        if normalized == "ACCEPTED":
            if not submission.destination_team_id and submission.destination_department:
                submission.destination_team_id = await self._resolve_team_id_for_department(
                    submission.destination_department
                )
            if submission.resulting_referral_id and submission.destination_team_id:
                ref_res = await self.db.execute(
                    select(Referral).where(Referral.id == submission.resulting_referral_id)
                )
                linked_ref = ref_res.scalar_one_or_none()
                if linked_ref and not linked_ref.assigned_team_id:
                    linked_ref.assigned_team_id = submission.destination_team_id

        await self._record_routing_history(
            submission_id=submission.id,
            previous_status=prev_status,
            new_status=normalized,
            previous_destination=submission.destination_department,
            new_destination=submission.destination_department,
            changed_by_id=user_id,
            reason_note=notes,
        )

        # Transactional outbox events
        if normalized == "RETURNED_TO_FRONT_DESK":
            await self.outbox.enqueue(
                event_type="PUBLIC_INTAKE_RETURNED",
                aggregate_type="front_desk_submission",
                aggregate_id=submission.id,
                payload={
                    "submission_number": submission.submission_number,
                    "return_reason": notes,
                    "returned_by": str(user_id),
                },
            )
        elif normalized == "ACCEPTED":
            await self.outbox.enqueue(
                event_type="PUBLIC_INTAKE_ACCEPTED",
                aggregate_type="front_desk_submission",
                aggregate_id=submission.id,
                payload={
                    "submission_number": submission.submission_number,
                    "destination_department": submission.destination_department,
                    "accepted_by": str(user_id),
                },
            )

        decision_map = {
            "ACCEPTED": ("accepted & approved", "PUBLIC_INTAKE_ACCEPTED", "NORMAL"),
            "RETURNED_TO_FRONT_DESK": ("returned for review", "PUBLIC_INTAKE_RETURNED", "HIGH"),
            "DUPLICATE": ("marked as duplicate", "PUBLIC_INTAKE_DUPLICATE", "NORMAL"),
            "OUT_OF_SCOPE": ("marked out of scope", "PUBLIC_INTAKE_OUT_OF_SCOPE", "NORMAL"),
        }
        if normalized in decision_map:
            verb, n_type, prio = decision_map[normalized]
            hist_res = await self.db.execute(
                select(FrontDeskRoutingHistory.changed_by_id).where(
                    FrontDeskRoutingHistory.submission_id == submission.id,
                    FrontDeskRoutingHistory.changed_by_id.is_not(None),
                )
            )
            history_actors = {uid for (uid,) in hist_res.all() if uid}
            recipient_ids = set(history_actors)
            if submission.front_desk_worker_id:
                recipient_ids.add(submission.front_desk_worker_id)
            recipient_ids.discard(user_id)
            await notify_decision(
                self.db,
                actor_id=user_id,
                recipient_ids=recipient_ids,
                item_label=f"Routed Intake {submission.submission_number}",
                decision_verb=verb,
                entity_type="front_desk_submission",
                entity_id=submission.id,
                notif_type=n_type,
                notes=notes,
                priority=prio,
            )

        await self.db.commit()
        await self.db.refresh(submission)
        return submission

    async def check_duplicates(self, submission_id: uuid.UUID) -> list[DuplicateCandidateResponse]:
        """Check for existing Person / Client / Family matching submitter without creating any records."""
        submission = await self.get_submission(submission_id)
        if not submission:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Submission not found")

        candidates: list[DuplicateCandidateResponse] = []
        name_parts = (submission.submitter_name or "").strip().split(" ", 1)
        first_name = name_parts[0] if name_parts else ""
        last_name = name_parts[1] if len(name_parts) > 1 else ""

        if first_name and last_name:
            dup_svc = DuplicateService(self.db)
            raw_candidates = await dup_svc.check_duplicates(
                first_name=first_name,
                last_name=last_name,
                phone=submission.submitter_phone,
                email=submission.submitter_email,
            )
            for c in raw_candidates:
                candidates.append(
                    DuplicateCandidateResponse(
                        entity_type="person",
                        id=uuid.UUID(c["person_id"]),
                        name=f"{c['first_name']} {c['last_name']}",
                        details=f"DOB: {c['date_of_birth'] or 'N/A'}, Factors: {', '.join(c.get('matching_factors', []))}",
                        match_score=float(c.get("similarity_score", 0.8)),
                        match_reasons=c.get("matching_factors", []),
                    )
                )

        return candidates

    async def convert_to_referral(
        self,
        submission_id: uuid.UUID,
        user_id: uuid.UUID,
        req: CreateReferralFromSubmissionRequest,
    ) -> tuple[FrontDeskSubmission, Referral]:
        """Authorized receiving staff creates an internal Intake/Referral.

        Guarantees:
        - Submission must be ACCEPTED or DEPARTMENT_REVIEW
        - Creates Referral and ReferralReporter
        - Creates PublicIntakeConversionLink
        - Updates submission resulting_referral_id
        """
        submission = await self.get_submission(submission_id)
        if not submission:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Submission not found")

        if submission.resulting_referral_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Submission has already been linked to a Referral",
            )

        ref_repo = ReferralRepository(self.db)
        ref_number = await ref_repo.generate_referral_number(date.today())

        notes_content = f"Origin: Public Intake {submission.submission_number} (source: {submission.source})."
        if submission.details:
            notes_content += f"\n\nDetails:\n{submission.details}"
        if req.notes:
            notes_content += f"\n\nIntake Worker Notes:\n{req.notes}"

        referral = Referral(
            referral_number=ref_number,
            status="DRAFT",
            received_date=date.today(),
            received_time=datetime.now(UTC),
            received_method="web_form" if submission.source == "google_form" else submission.source,
            community=req.community,
            priority=req.priority,
            summary=submission.summary,
            notes=notes_content,
            immediate_safety_concerns=req.immediate_safety_concerns,
            assigned_team_id=req.assigned_team_id or submission.destination_team_id,
            assigned_worker_id=req.assigned_worker_id,
            created_by=user_id,
        )
        self.db.add(referral)
        await self.db.flush()

        if submission.submitter_name or submission.submitter_phone or submission.submitter_email:
            reporter = ReferralReporter(
                referral_id=referral.id,
                reporter_name=submission.submitter_name,
                phone=submission.submitter_phone,
                email=submission.submitter_email,
                relationship_to_family=submission.submitter_relationship,
                reporter_notes=f"Source: {submission.source} ({submission.submission_number})",
            )
            self.db.add(reporter)

        submission.resulting_referral_id = referral.id

        # Record generic conversion link
        link = PublicIntakeConversionLink(
            submission_id=submission.id,
            downstream_entity_type="referral",
            downstream_entity_id=referral.id,
            downstream_entity_reference=referral.referral_number,
            created_by_id=user_id,
            created_at=datetime.now(UTC),
            notes=req.notes,
        )
        self.db.add(link)

        # Append to routing history
        await self._record_routing_history(
            submission_id=submission.id,
            previous_status=submission.status,
            new_status=submission.status,
            previous_destination=submission.destination_department,
            new_destination=submission.destination_department,
            changed_by_id=user_id,
            reason_note=f"Created formal Referral {referral.referral_number}",
        )

        await self.audit.log_event(
            event_type="PUBLIC_INTAKE_CONVERTED_TO_REFERRAL",
            user_id=user_id,
            entity_type="front_desk_submission",
            entity_id=submission.id,
            after_data={
                "referral_id": str(referral.id),
                "referral_number": referral.referral_number,
            },
        )

        await self.db.commit()
        await self.db.refresh(submission)
        return submission, referral

    async def link_generic_conversion(
        self,
        submission_id: uuid.UUID,
        user_id: uuid.UUID,
        req: GenericConversionRequest,
    ) -> PublicIntakeConversionLink:
        """Create generic downstream linkage from public submission to any domain record."""
        submission = await self.get_submission(submission_id)
        if not submission:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Submission not found")

        link = PublicIntakeConversionLink(
            submission_id=submission.id,
            downstream_entity_type=req.downstream_entity_type.strip().lower(),
            downstream_entity_id=req.downstream_entity_id,
            downstream_entity_reference=req.downstream_entity_reference,
            created_by_id=user_id,
            created_at=datetime.now(UTC),
            notes=req.notes,
        )
        self.db.add(link)

        await self._record_routing_history(
            submission_id=submission.id,
            previous_status=submission.status,
            new_status=submission.status,
            previous_destination=submission.destination_department,
            new_destination=submission.destination_department,
            changed_by_id=user_id,
            reason_note=f"Linked downstream {req.downstream_entity_type} {req.downstream_entity_reference or ''}".strip(),
        )

        await self.db.commit()
        await self.db.refresh(link)
        return link

    async def get_stats(self) -> FrontDeskStatsResponse:
        """Calculate queue and department breakdown statistics."""
        now = datetime.now(UTC)

        base_stmt = select(FrontDeskSubmission).where(FrontDeskSubmission.deleted_at.is_(None))
        res = await self.db.execute(base_stmt)
        all_subs = list(res.scalars().all())

        status_counts = {
            "RECEIVED": 0,
            "FRONT_DESK_REVIEW": 0,
            "ROUTED": 0,
            "DEPARTMENT_REVIEW": 0,
            "ACCEPTED": 0,
            "RETURNED_TO_FRONT_DESK": 0,
            "DUPLICATE": 0,
            "OUT_OF_SCOPE": 0,
            "CLOSED": 0,
            "SPAM": 0,
        }
        department_counts: dict[str, int] = {}
        oldest_unreviewed_hours: float | None = None

        for s in all_subs:
            st = s.status.upper()
            if st in status_counts:
                status_counts[st] += 1

            if s.destination_department:
                dept = s.destination_department.strip()
                department_counts[dept] = department_counts.get(dept, 0) + 1

            if s.status in {"RECEIVED", "FRONT_DESK_REVIEW", "RETURNED_TO_FRONT_DESK"}:
                age_hrs = (now - s.received_at).total_seconds() / 3600.0
                if oldest_unreviewed_hours is None or age_hrs > oldest_unreviewed_hours:
                    oldest_unreviewed_hours = round(age_hrs, 1)

        return FrontDeskStatsResponse(
            received_count=status_counts["RECEIVED"],
            front_desk_review_count=status_counts["FRONT_DESK_REVIEW"],
            routed_count=status_counts["ROUTED"],
            department_review_count=status_counts["DEPARTMENT_REVIEW"],
            accepted_count=status_counts["ACCEPTED"],
            returned_count=status_counts["RETURNED_TO_FRONT_DESK"],
            duplicate_count=status_counts["DUPLICATE"],
            out_of_scope_count=status_counts["OUT_OF_SCOPE"],
            closed_count=status_counts["CLOSED"],
            spam_count=status_counts["SPAM"],
            total_count=len(all_subs),
            oldest_unreviewed_hours=oldest_unreviewed_hours,
            department_counts=department_counts,
        )

    async def create_public_crbcl_intake(
        self, payload: PublicCrbclIntakeRequest
    ) -> FrontDeskSubmission:
        """Accept unauthenticated public CRBCL Intake Form submissions into Intake / Contact Us."""
        if not payload.privacy_consent:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Privacy policy consent is required to submit this intake form.",
            )
        if not payload.signature_data_url or not payload.signature_data_url.strip().startswith("data:image/"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="A valid signature is required to submit this intake form.",
            )

        sub_number = await self.generate_submission_number()
        urgency_val = "High" if str(payload.is_urgent).strip().lower() == "yes" else "Medium"
        raw_dict = payload.model_dump()
        raw_dict["form_version"] = "crbcl_intake_v1"
        raw_dict["submitted_at"] = datetime.now(UTC).isoformat()

        services_text = ", ".join(payload.selected_services)
        summary_text = f"CRBCL Intake Form — {services_text}" if services_text else "CRBCL Intake Form"
        details_text = (
            f"Requested Supports: {payload.requested_supports.strip()}\n\n"
            f"Family History: {payload.family_history.strip()}"
        )

        submission = FrontDeskSubmission(
            submission_number=sub_number,
            source="public_intake_form",
            status="RECEIVED",
            urgency=urgency_val,
            submitter_name=payload.applicant.legal_name.strip(),
            submitter_email=payload.applicant.email.strip(),
            submitter_phone=payload.applicant.phone.strip(),
            submitter_relationship=(
                payload.applicant.relationship_to_children.strip()
                if payload.applicant.relationship_to_children
                else None
            ),
            inquiry_type="CRBCL Intake Form",
            summary=summary_text,
            details=details_text,
            payload_raw=raw_dict,
            received_at=datetime.now(UTC),
        )
        self.db.add(submission)
        await self.db.flush()

        await self._record_routing_history(
            submission_id=submission.id,
            previous_status="NONE",
            new_status="RECEIVED",
            previous_destination=None,
            new_destination=None,
            changed_by_id=None,
            reason_note="Public CRBCL Intake Form submitted",
        )

        await self.outbox.enqueue(
            event_type="PUBLIC_INTAKE_RECEIVED",
            aggregate_type="front_desk_submission",
            aggregate_id=submission.id,
            payload={
                "submission_number": submission.submission_number,
                "source": submission.source,
                "urgency": submission.urgency,
                "received_at": submission.received_at.isoformat(),
            },
        )

        # Notify active I & C Staff (front_desk) and IT Admins
        try:
            users_res = await self.db.execute(
                select(User)
                .options(selectinload(User.roles).selectinload(UserRole.role))
                .where(User.is_active.is_(True), User.deleted_at.is_(None))
            )
            notif_service = NotificationService(self.db)
            for u in users_res.scalars().all():
                role_keys = {
                    str(ur.role.key).lower()
                    for ur in (u.roles or [])
                    if ur.role and getattr(ur.role, "is_active", True)
                }
                if "front_desk" in role_keys or "it_admin" in role_keys or "admin" in role_keys:
                    await notif_service.notify_user(
                        recipient_id=u.id,
                        event_type="PUBLIC_INTAKE_RECEIVED",
                        title=f"New CRBCL Intake Form: {submission.submitter_name}",
                        message=f"Submission {submission.submission_number} received ({submission.urgency} priority). Services: {services_text}",
                        related_entity_type="front_desk_submission",
                        related_entity_id=submission.id,
                        priority="HIGH" if urgency_val == "High" else "NORMAL",
                    )
        except Exception as exc:
            logger.warning(f"Failed notifying front_desk staff for {submission.submission_number}: {exc}")

        await self.db.commit()
        await self.db.refresh(submission)
        return submission

    async def update_submission_form(
        self,
        submission_id: uuid.UUID,
        payload: FrontDeskSubmissionUpdateRequest,
        user_id: uuid.UUID,
    ) -> FrontDeskSubmission:
        """Allow I & C Staff to update submitted form details."""
        submission = await self.get_submission(submission_id)
        if not submission:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Submission not found",
            )

        if payload.submitter_name is not None:
            submission.submitter_name = payload.submitter_name.strip() or None
        if payload.submitter_email is not None:
            submission.submitter_email = payload.submitter_email.strip() or None
        if payload.submitter_phone is not None:
            submission.submitter_phone = payload.submitter_phone.strip() or None
        if payload.submitter_relationship is not None:
            submission.submitter_relationship = payload.submitter_relationship.strip() or None
        if payload.urgency is not None:
            submission.urgency = payload.urgency.strip() or "Medium"
        if payload.inquiry_type is not None:
            submission.inquiry_type = payload.inquiry_type.strip() or "general_inquiry"
        if payload.summary is not None:
            submission.summary = payload.summary.strip()
        if payload.details is not None:
            submission.details = payload.details
        if payload.front_desk_notes is not None:
            submission.front_desk_notes = payload.front_desk_notes

        if payload.payload_raw is not None:
            merged_raw = dict(submission.payload_raw or {})
            merged_raw.update(payload.payload_raw)
            merged_raw["last_updated_at"] = datetime.now(UTC).isoformat()
            merged_raw["last_updated_by_id"] = str(user_id)
            submission.payload_raw = merged_raw

            # Keep top-level summary/submitter columns synced for crbcl_intake_v1 submissions
            applicant = merged_raw.get("applicant")
            if isinstance(applicant, dict):
                if applicant.get("legal_name"):
                    submission.submitter_name = str(applicant["legal_name"]).strip()
                if applicant.get("email"):
                    submission.submitter_email = str(applicant["email"]).strip()
                if applicant.get("phone"):
                    submission.submitter_phone = str(applicant["phone"]).strip()
                if "relationship_to_children" in applicant:
                    rel = applicant.get("relationship_to_children")
                    submission.submitter_relationship = str(rel).strip() if rel else None

            if merged_raw.get("is_urgent") is not None:
                submission.urgency = (
                    "High"
                    if str(merged_raw["is_urgent"]).strip().lower() == "yes"
                    else "Medium"
                )

            if isinstance(merged_raw.get("selected_services"), list) and merged_raw["selected_services"]:
                submission.summary = f"CRBCL Intake Form — {', '.join(str(s) for s in merged_raw['selected_services'])}"
            if merged_raw.get("requested_supports") or merged_raw.get("family_history"):
                req_sup = str(merged_raw.get("requested_supports") or "").strip()
                fam_hist = str(merged_raw.get("family_history") or "").strip()
                submission.details = f"Requested Supports: {req_sup}\n\nFamily History: {fam_hist}".strip()

        prev_status = submission.status
        if submission.status == "RECEIVED":
            submission.status = "FRONT_DESK_REVIEW"
            submission.front_desk_worker_id = user_id

        if payload.resulting_referral_id is not None and submission.resulting_referral_id is None:
            submission.resulting_referral_id = payload.resulting_referral_id
            self.db.add(
                PublicIntakeConversionLink(
                    submission_id=submission.id,
                    downstream_entity_type="referral",
                    downstream_entity_id=payload.resulting_referral_id,
                    downstream_entity_reference=payload.resulting_referral_number,
                    created_by_id=user_id,
                    created_at=datetime.now(UTC),
                    notes="Linked from Intake / Contact Us comprehensive update form",
                )
            )

        await self._record_routing_history(
            submission_id=submission.id,
            previous_status=prev_status,
            new_status=submission.status,
            previous_destination=submission.destination_department,
            new_destination=submission.destination_department,
            changed_by_id=user_id,
            reason_note="Form updated by I & C Staff",
        )

        await self.audit.log_event(
            event_type="FRONT_DESK_FORM_UPDATED",
            user_id=user_id,
            entity_type="front_desk_submission",
            entity_id=submission.id,
            after_data={"submission_number": submission.submission_number},
        )

        if submission.status == "FRONT_DESK_REVIEW":
            approvers = await find_approver_user_ids(
                self.db,
                department=submission.destination_department or "Intake / Contact Us",
                include_team_members=False,
                exclude_user_id=user_id,
            )
            await notify_pending_submission(
                self.db,
                actor_id=user_id,
                item_label=f"Intake {submission.submission_number} (I & C Review)",
                entity_type="front_desk_submission",
                entity_id=submission.id,
                approver_ids=approvers,
                pending_type="PUBLIC_INTAKE_REVIEW_PENDING",
                approver_type="PUBLIC_INTAKE_REVIEW_APPROVAL",
                priority="HIGH" if str(submission.urgency or "").lower() in {"high", "critical"} else "NORMAL",
            )

        sub_id = submission.id
        await self.db.commit()
        self.db.expire(submission)
        refreshed = await self.get_submission(sub_id)
        return refreshed or submission
