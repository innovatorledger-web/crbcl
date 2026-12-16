"""Shared workflow notification and department-alias matching helpers."""

from __future__ import annotations

import json
import logging
import uuid
from collections.abc import Iterable
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.notification import Notification
from app.models.role import Role, UserRole
from app.models.team import Team, TeamMembership, UserTeamAccess
from app.models.user import User, UserPreference
from app.permissions.service import PermissionService

logger = logging.getLogger(__name__)

ROLE_DISPLAY_LABELS: dict[str, str] = {
    "ceo": "CEO",
    "executive_director": "Executive Director",
    "executive_officer": "Associate CEO",
    "executive_assistant": "Executive Assistant",
    "director_manager": "Director",
    "program_director": "Program Director",
    "cultural_director": "Cultural Director",
    "resource_director": "Resource Director",
    "supervisor": "Supervisor",
    "navigator_supervisor": "Navigator Supervisor",
    "resource_supervisor": "Resource Supervisor",
    "it_admin": "IT Admin",
    "admin": "IT Admin",
    "super_admin": "IT Admin",
    "administrator": "IT Admin",
    "system administrator": "IT Admin",
    "front_desk": "I & C Staff",
    "caseworker": "Caseworker",
    "case_aide": "Case Aide",
    "resource_worker": "Resource Worker",
    "cultural_worker": "Cultural Worker",
    "clinical_staff": "Clinical Staff",
    "navigator": "Navigator",
    "office_coordinator": "Office Coordinator",
    "hr_staff": "HR Staff",
    "hr_executive": "HR Executive",
    "finance_staff": "Finance Staff",
    "cfo_executive": "CFO",
    "policy_staff": "Policy Staff",
    "policy_analyst": "Policy Analyst",
    "policy_manager": "Policy Manager",
    "mentor": "Mentor",
    "admin_assistant": "Admin Assistant",
    "board_member": "Board Member",
    "external_worker": "External Worker",
}

ROLE_LABEL_PRIORITY: list[str] = [
    "ceo",
    "executive_director",
    "executive_officer",
    "director_manager",
    "program_director",
    "cultural_director",
    "resource_director",
    "supervisor",
    "navigator_supervisor",
    "resource_supervisor",
    "it_admin",
    "admin",
    "super_admin",
    "front_desk",
    "cfo_executive",
    "hr_executive",
    "policy_manager",
    "caseworker",
    "resource_worker",
    "navigator",
    "office_coordinator",
    "finance_staff",
    "hr_staff",
]

APPROVER_ROLE_KEYS: set[str] = {
    "supervisor",
    "navigator_supervisor",
    "resource_supervisor",
    "director_manager",
    "program_director",
    "cultural_director",
    "resource_director",
    "it_admin",
    "admin",
    "super_admin",
    "administrator",
    "system administrator",
    "ceo",
    "executive_director",
    "executive_officer",
}

DEPARTMENT_TEAM_ALIASES: dict[str, set[str]] = {
    "executive_leadership": {
        "executive_leadership",
        "executive leadership",
        "governance & executive leadership",
        "executive",
        "executive administration",
    },
    "cfs_protection": {
        "cfs_protection",
        "child & family services",
        "child & family services (protection)",
        "case management",
    },
    "prevention": {
        "prevention",
        "prevention & healing",
        "enhancement & preservation (prevention services)",
        "prevention - miyo mahcihowin",
        "prevention - eagle's nest",
        "prevention - household wellness",
        "prevention - youth, middle years & early years coordinators",
    },
    "sacred_wolf_lodge": {
        "sacred_wolf_lodge",
        "sacred wolf lodge",
    },
    "housing": {
        "housing",
        "home fire",
        "housing (home fire)",
    },
    "good_life_program": {
        "good_life_program",
        "good life program",
        "family support liaison",
    },
    "cultural_connections": {
        "cultural_connections",
        "cultural connections",
        "cultural & traditional healing",
        "culture & traditional healing",
        "culture & wellness",
        "culture & wellness - kukom/mushoms",
    },
    "youth_engagement": {
        "youth_engagement",
        "youth engagement",
        "youth & children programs",
        "early learning / daycare",
    },
    "clinical_wellness": {
        "clinical_wellness",
        "clinical & wellness",
        "nursing",
        "therapy",
    },
    "intake_investigations": {
        "intake_investigations",
        "intake & assessment",
        "intake & investigations",
        "intake & referrals",
    },
    "quality_assurance": {
        "quality_assurance",
        "quality assurance & practice",
        "quality assurance & practice standards",
    },
    "legal_jurisdiction": {
        "legal_jurisdiction",
        "legal & jurisdiction",
    },
    "human_resources": {
        "human_resources",
        "human resources",
    },
    "finance": {
        "finance",
        "finance & administration",
        "administration",
    },
    "it_asset_mgmt": {
        "it_asset_mgmt",
        "it & asset management",
        "it & innovation",
        "it & systems",
    },
    "communications": {
        "communications",
        "communications & community",
    },
    "training": {
        "training",
        "training & professional development",
        "training & professional dev.",
    },
    "research_data": {
        "research_data",
        "research, data & reporting",
        "data",
    },
    "navigation_coordination": {
        "navigation_coordination",
        "navigation",
        "navigation / case coordination",
        "navigation team",
        "prevention - off-reserve navigators",
    },
    "growing_up_well": {
        "growing_up_well",
        "growing up well",
        "growing up well (protection services)",
        "growing up well - intervention & healing",
    },
    "culture_team": {
        "culture_team",
        "culture team",
        "culture & traditional healing",
        "culture & wellness",
    },
    "post_majority": {
        "post_majority",
        "post majority",
        "post-majority",
        "post-majority (young adults)",
        "post majority (young adult) team",
        "growing up well - young adulthood",
        "young adulthood",
        "young adulthood (post-majority)",
    },
    "office_coordinator": {
        "office_coordinator",
        "office coordination & facilities",
        "operations & facilities",
        "maintenance & facilities",
        "operations",
    },
    "intake_contact_us": {
        "intake_contact_us",
        "intake / contact us",
        "front desk / first impression",
        "i & c staff",
    },
    "policy_data": {
        "policy_data",
        "policy & data",
        "policy",
    },
    "resource_team": {
        "resource_team",
        "resource team",
        "resources",
    },
}

TEAM_NUMBER_TO_CODE: dict[str, str] = {
    "1": "executive_leadership",
    "2": "cfs_protection",
    "3": "prevention",
    "4": "sacred_wolf_lodge",
    "5": "housing",
    "6": "good_life_program",
    "7": "cultural_connections",
    "8": "youth_engagement",
    "9": "clinical_wellness",
    "10": "intake_investigations",
    "11": "quality_assurance",
    "12": "legal_jurisdiction",
    "13": "human_resources",
    "14": "finance",
    "15": "it_asset_mgmt",
    "16": "communications",
    "17": "training",
    "18": "research_data",
    "19": "navigation_coordination",
    "20": "growing_up_well",
    "21": "culture_team",
    "22": "post_majority",
    "23": "office_coordinator",
    "24": "intake_contact_us",
    "25": "policy_data",
}


def resolve_department_aliases(
    department: str | None = None,
    team_code: str | None = None,
) -> set[str]:
    """Return all normalized lowercase department/team aliases matching inputs."""
    matched: set[str] = set()
    seeds: list[str] = []
    if team_code:
        tc = str(team_code).strip().lower()
        seeds.append(tc)
        if tc in TEAM_NUMBER_TO_CODE:
            seeds.append(TEAM_NUMBER_TO_CODE[tc])
    if department:
        seeds.append(str(department).strip().lower())

    for s in seeds:
        if not s:
            continue
        matched.add(s)
        for canonical_code, aliases in DEPARTMENT_TEAM_ALIASES.items():
            if s == canonical_code or s in aliases:
                matched.add(canonical_code)
                matched.update(aliases)

    return matched


async def format_actor_name_and_role(
    db: AsyncSession,
    user_id: uuid.UUID,
) -> tuple[str, str, str]:
    """Return (full_name, role_label, 'Full Name (Role Label)') for notifications."""
    user_res = await db.execute(select(User).where(User.id == user_id))
    user = user_res.scalar_one_or_none()
    if not user:
        return ("Staff Member", "Staff", "Staff Member (Staff)")

    full_name = (user.full_name or user.display_name or user.email or "Staff Member").strip()
    perm_service = PermissionService(db)
    roles = await perm_service.get_user_roles(user_id)
    if (user.email or "").lower().strip() == "admin@crbcl.ca" or getattr(user, "is_system", False):
        roles.add("it_admin")

    chosen_key = None
    for candidate in ROLE_LABEL_PRIORITY:
        if candidate in roles:
            chosen_key = candidate
            break
    if not chosen_key and roles:
        chosen_key = sorted(roles)[0]

    role_label = (
        ROLE_DISPLAY_LABELS.get(chosen_key)
        or (user.position.strip() if getattr(user, "position", None) else None)
        or (chosen_key.replace("_", " ").title() if chosen_key else "Staff")
    )
    return (full_name, role_label, f"{full_name} ({role_label})")


async def find_approver_user_ids(
    db: AsyncSession,
    *,
    department: str | None = None,
    team_id: uuid.UUID | None = None,
    team_code: str | None = None,
    include_team_members: bool = False,
    include_roles: set[str] | None = None,
    exclude_user_id: uuid.UUID | None = None,
) -> list[uuid.UUID]:
    """Resolve user IDs for Supervisors, Directors, IT Admins, CEO, and optional team staff."""
    target_roles = include_roles if include_roles is not None else APPROVER_ROLE_KEYS
    aliases = resolve_department_aliases(department, team_code)

    recipient_ids: set[uuid.UUID] = set()

    # 1. Active verified users holding any approver role
    role_res = await db.execute(
        select(User.id, Role.key)
        .join(UserRole, UserRole.user_id == User.id)
        .join(Role, Role.id == UserRole.role_id)
        .where(
            User.is_active.is_(True),
            User.deleted_at.is_(None),
            Role.is_active.is_(True),
        )
    )
    for uid, role_key in role_res.all():
        if str(role_key or "").lower().strip() in target_roles:
            recipient_ids.add(uid)

    # 2. System/Admin account safeguard
    sys_res = await db.execute(
        select(User.id).where(
            User.is_active.is_(True),
            User.deleted_at.is_(None),
            User.email == "admin@crbcl.ca",
        )
    )
    for (uid,) in sys_res.all():
        recipient_ids.add(uid)

    # 3. Optional team / department staff members for routed queue notifications
    if include_team_members and (team_id or aliases):
        matching_team_ids: set[uuid.UUID] = set()
        if team_id:
            matching_team_ids.add(team_id)
        if aliases:
            team_res = await db.execute(select(Team.id, Team.code, Team.name).where(Team.is_active.is_(True)))
            for t_id, t_code, t_name in team_res.all():
                if (
                    str(t_code or "").lower().strip() in aliases
                    or str(t_name or "").lower().strip() in aliases
                ):
                    matching_team_ids.add(t_id)

        if matching_team_ids:
            tm_res = await db.execute(
                select(TeamMembership.user_id).where(
                    TeamMembership.team_id.in_(matching_team_ids),
                    TeamMembership.is_active.is_(True),
                )
            )
            recipient_ids.update(uid for (uid,) in tm_res.all())

            uta_res = await db.execute(
                select(UserTeamAccess.user_id).where(
                    UserTeamAccess.team_id.in_(matching_team_ids),
                    UserTeamAccess.is_active.is_(True),
                )
            )
            recipient_ids.update(uid for (uid,) in uta_res.all())

        if aliases:
            dept_users_res = await db.execute(
                select(User.id, User.department).where(
                    User.is_active.is_(True),
                    User.deleted_at.is_(None),
                    User.department.is_not(None),
                )
            )
            for uid, dept in dept_users_res.all():
                if str(dept or "").lower().strip() in aliases:
                    recipient_ids.add(uid)

            # Match UserPreference team_access JSON arrays containing team number or code
            reverse_team_nums = {
                num
                for num, code in TEAM_NUMBER_TO_CODE.items()
                if code in aliases or DEPARTMENT_TEAM_ALIASES.get(code, set()) & aliases
            }
            if reverse_team_nums:
                pref_res = await db.execute(
                    select(UserPreference.user_id, UserPreference.value).where(
                        UserPreference.key == "team_access"
                    )
                )
                for uid, raw_val in pref_res.all():
                    if not raw_val:
                        continue
                    try:
                        parsed = json.loads(raw_val)
                        if isinstance(parsed, list):
                            tokens = {str(x).lower().strip() for x in parsed}
                            if tokens & reverse_team_nums or tokens & aliases:
                                recipient_ids.add(uid)
                    except Exception:
                        continue

    if exclude_user_id:
        recipient_ids.discard(exclude_user_id)

    return list(recipient_ids)


async def create_notifications(
    db: AsyncSession,
    recipient_ids: Iterable[uuid.UUID | None],
    *,
    notif_type: str,
    title: str,
    message: str,
    related_entity_type: str | None = None,
    related_entity_id: uuid.UUID | None = None,
    priority: str = "NORMAL",
) -> int:
    """Insert in-app notifications safely inside a SAVEPOINT."""
    unique_ids: list[uuid.UUID] = []
    seen: set[uuid.UUID] = set()
    for rid in recipient_ids:
        if rid and rid not in seen:
            seen.add(rid)
            unique_ids.append(rid)

    if not unique_ids:
        return 0

    now = datetime.now(UTC)
    safe_title = title[:250]
    safe_priority = priority if priority in {"LOW", "NORMAL", "HIGH", "URGENT"} else "NORMAL"
    try:
        async with db.begin_nested():
            for rid in unique_ids:
                db.add(
                    Notification(
                        recipient_id=rid,
                        type=notif_type,
                        title=safe_title,
                        message=message,
                        related_entity_type=related_entity_type,
                        related_entity_id=related_entity_id,
                        priority=safe_priority,
                        is_read=False,
                        created_at=now,
                    )
                )
            await db.flush()
        return len(unique_ids)
    except Exception as exc:
        logger.warning("Failed to create workflow notifications (%s): %s", notif_type, exc)
        return 0


async def notify_pending_submission(
    db: AsyncSession,
    *,
    actor_id: uuid.UUID,
    item_label: str,
    entity_type: str,
    entity_id: uuid.UUID | None,
    approver_ids: Iterable[uuid.UUID],
    pending_type: str,
    approver_type: str,
    destination_label: str | None = None,
    priority: str = "NORMAL",
) -> None:
    """Notify both submitter (pending confirmation) and approvers/team (action needed)."""
    _, _, actor_label = await format_actor_name_and_role(db, actor_id)
    dest_suffix = f" to {destination_label}" if destination_label else ""

    await create_notifications(
        db,
        [actor_id],
        notif_type=pending_type,
        title=f"Sent & Pending Approval: {item_label}",
        message=f"Your {item_label} has been sent{dest_suffix} and is pending approval.",
        related_entity_type=entity_type,
        related_entity_id=entity_id,
        priority="NORMAL",
    )

    reviewer_ids = [uid for uid in approver_ids if uid and uid != actor_id]
    if reviewer_ids:
        await create_notifications(
            db,
            reviewer_ids,
            notif_type=approver_type,
            title=f"Pending Approval: {item_label}",
            message=f"{item_label} was submitted{dest_suffix} by {actor_label} and requires review/approval.",
            related_entity_type=entity_type,
            related_entity_id=entity_id,
            priority=priority,
        )


async def notify_decision(
    db: AsyncSession,
    *,
    actor_id: uuid.UUID,
    recipient_ids: Iterable[uuid.UUID | None],
    item_label: str,
    decision_verb: str,
    entity_type: str,
    entity_id: uuid.UUID | None,
    notif_type: str,
    notes: str | None = None,
    priority: str = "NORMAL",
) -> None:
    """Notify involved staff with explicit '<Approver Name> (<Approver Role>)' attribution."""
    _, _, actor_label = await format_actor_name_and_role(db, actor_id)
    notes_suffix = f" Notes: {notes.strip()}" if notes and notes.strip() else ""
    targets = [uid for uid in recipient_ids if uid]
    if not targets:
        return

    await create_notifications(
        db,
        targets,
        notif_type=notif_type,
        title=f"{item_label} {decision_verb.capitalize()}",
        message=f"{item_label} was {decision_verb} by {actor_label}.{notes_suffix}",
        related_entity_type=entity_type,
        related_entity_id=entity_id,
        priority=priority,
    )
