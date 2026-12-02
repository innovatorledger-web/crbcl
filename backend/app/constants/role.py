"""Authoritative backend source of truth for CRBCL approved security roles."""

from __future__ import annotations

CANONICAL_ROLES: tuple[dict[str, object], ...] = (
    {
        "key": "ceo",
        "name": "Chief Executive Officer (CEO)",
        "label": "CEO (Chief Executive Officer)",
        "description": "Executive leadership with organization-wide strategy, board reporting, and capital allocation.",
        "is_system": True,
    },
    {
        "key": "executive_director",
        "name": "Executive Director",
        "label": "Executive Director",
        "description": "Executive leadership with organization-wide governance and oversight.",
        "is_system": True,
    },
    {
        "key": "director_manager",
        "name": "Director / Manager",
        "label": "Director / Manager",
        "description": "Department and program directors managing teams and services.",
        "is_system": True,
    },
    {
        "key": "supervisor",
        "name": "Supervisor",
        "label": "Supervisor",
        "description": "Clinical and case supervisors reviewing and approving casework.",
        "is_system": True,
    },
    {
        "key": "caseworker",
        "name": "Caseworker",
        "label": "Caseworker",
        "description": "Primary case managers handling client files, plans, and case notes.",
        "is_system": True,
    },
    {
        "key": "case_aide",
        "name": "Case Aide",
        "label": "Case Aide",
        "description": "Support staff assisting caseworkers with administrative tasks.",
        "is_system": True,
    },
    {
        "key": "finance_staff",
        "name": "Finance Staff",
        "label": "Finance Staff",
        "description": "Financial administration, funding management, and payments.",
        "is_system": True,
    },
    {
        "key": "hr_staff",
        "name": "HR Staff",
        "label": "HR Staff",
        "description": "Human resources and personnel management.",
        "is_system": True,
    },
    {
        "key": "it_admin",
        "name": "IT Admin",
        "label": "IT Admin (IT Administrator)",
        "description": "Technical system administrator. Manages users, configuration, and audit logs. NO access to case/client data.",
        "is_system": True,
    },
    {
        "key": "cultural_worker",
        "name": "Cultural Worker",
        "label": "Cultural Worker",
        "description": "Elders, Knowledge Keepers, and cultural connections staff.",
        "is_system": True,
    },
    {
        "key": "clinical_staff",
        "name": "LPN / Clinical Staff",
        "label": "LPN / Clinical Staff",
        "description": "Clinical practitioners, nurses, and wellness counsellors.",
        "is_system": True,
    },
    {
        "key": "external_worker",
        "name": "External Worker",
        "label": "External Worker",
        "description": "Partner agency workers with restricted read-only case access.",
        "is_system": True,
    },
    {
        "key": "resource_director",
        "name": "Resource Director",
        "label": "Resource Director",
        "description": "Resource Unit leadership, customary care licensing, recruitment pipeline, and placement capacity oversight.",
        "is_system": True,
    },
    {
        "key": "resource_supervisor",
        "name": "Resource Supervisor",
        "label": "Resource Supervisor",
        "description": "Resource Unit supervisory approvals, caregiver recruitment reviews, home study oversight, and license renewals.",
        "is_system": True,
    },
    {
        "key": "resource_worker",
        "name": "Resource Worker",
        "label": "Resource Worker",
        "description": "Kinship and foster caregiver recruitment, applicant assessments, placement home support, and orientation.",
        "is_system": True,
    },
    {
        "key": "front_desk",
        "name": "Front Desk / Intake Reception",
        "label": "Front Desk / Intake Reception",
        "description": "Reception, public intake Google Form triage, community inquiry processing, and referral drafting.",
        "is_system": True,
    },
    {
        "key": "board_member",
        "name": "Board Member",
        "label": "Board Member",
        "description": "Board of Governors member with governance oversight and board action review. NO operational child welfare, clinical, finance detail, or staff HR access.",
        "is_system": True,
    },
    {
        "key": "navigator",
        "name": "Navigator / System Navigation Specialist",
        "label": "Navigator / System Navigation Specialist",
        "description": "System navigation support, community referral coordination, and intake reception.",
        "is_system": True,
    },
    {
        "key": "office_coordinator",
        "name": "Office Coordinator",
        "label": "Office Coordinator",
        "description": "Operations, facilities work orders, advance vehicle reservations, key accountability, supply inventory, and room scheduling.",
        "is_system": True,
    },
    {
        "key": "executive_officer",
        "name": "Executive Officer",
        "label": "Executive Officer",
        "description": "Scoped executive oversight for strategic initiatives, board actions, department updates, and aggregate finance/HR summaries.",
        "is_system": True,
    },
    {
        "key": "cfo_executive",
        "name": "Chief Financial Officer (CFO)",
        "label": "CFO (Chief Financial Officer)",
        "description": "Executive financial management, grants, budgeting, rate cards, invoicing, and department updates without child-welfare clinical/case access.",
        "is_system": True,
    },
    {
        "key": "hr_executive",
        "name": "HR Executive / Leadership",
        "label": "HR Executive / Leadership",
        "description": "HR leadership for personnel directory, certifications, and department updates without implicit IT user/team administration.",
        "is_system": True,
    },
    {
        "key": "program_director",
        "name": "Program Director",
        "label": "Program Director",
        "description": "Team-scoped division leadership for program supervision, approvals, Prevention & Healing oversight, and department executive updates.",
        "is_system": True,
    },
    {
        "key": "cultural_director",
        "name": "Cultural Director",
        "label": "Cultural Director",
        "description": "Team-scoped Culture & Wellness leadership for cultural programs, Prevention & Healing reporting, and department updates.",
        "is_system": True,
    },
    {
        "key": "navigator_supervisor",
        "name": "Navigator Supervisor",
        "label": "Navigator Supervisor",
        "description": "Supervisory oversight for Off-Reserve Navigation intake approvals, returns, and public intake triage/routing.",
        "is_system": True,
    },
    {
        "key": "executive_assistant",
        "name": "Executive Assistant",
        "label": "Executive Assistant",
        "description": "CEO-delegated executive support account with per-user configurable CEO Dashboard visibility and controls.",
        "is_system": True,
    },
)

CANONICAL_ROLE_KEYS: frozenset[str] = frozenset(str(r["key"]) for r in CANONICAL_ROLES)
CANONICAL_ROLES_BY_KEY: dict[str, dict[str, object]] = {str(r["key"]): r for r in CANONICAL_ROLES}

# Roles that ONLY the CEO can create, configure, and delete from the CEO Dashboard.
CEO_ONLY_ROLE_KEYS: frozenset[str] = frozenset({"executive_officer", "executive_assistant"})

# IT Admin user management / assignment endpoints exclude CEO-only roles.
ADMIN_ASSIGNABLE_ROLE_KEYS: frozenset[str] = CANONICAL_ROLE_KEYS - CEO_ONLY_ROLE_KEYS

# Public self-registration allows requesting any non-CEO-only canonical role (24 roles).
# Selecting a role at signup stores a pending role request ONLY and confers zero permissions.
PUBLIC_SIGNUP_ROLE_KEYS: frozenset[str] = CANONICAL_ROLE_KEYS - CEO_ONLY_ROLE_KEYS


def normalize_role_key(value: str) -> str:
    """Normalize a canonical role key string."""
    if not isinstance(value, str):
        raise ValueError("Role key must be a string")
    return value.strip().lower()


def validate_canonical_role_keys(keys: list[str], *, allow_empty: bool = False) -> list[str]:
    """Validate and deduplicate a sequence of role keys against CANONICAL_ROLE_KEYS."""
    if not keys and not allow_empty:
        raise ValueError("At least one valid canonical role key is required")

    normalized: list[str] = []
    invalid: list[str] = []
    seen: set[str] = set()
    for raw in keys:
        key = normalize_role_key(raw)
        if not key or key not in CANONICAL_ROLE_KEYS:
            invalid.append(repr(raw))
        elif key not in seen:
            normalized.append(key)
            seen.add(key)

    if invalid:
        raise ValueError(f"Unsupported role key(s): {', '.join(invalid)}")
    return normalized
