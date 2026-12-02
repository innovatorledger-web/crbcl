"""Authoritative non-authorizing catalog of CRBCL staff position titles.

IMPORTANT GOVERNANCE BOUNDARY:
Positions / job titles describe operational HR functions and are strictly separate from:
- canonical security `role` keys (`app.constants.role`), which determine RBAC permissions,
- operational `department` values (`app.constants.department`), and
- explicit `team_memberships` / `team_access`.

Assigning or holding a position title grants ZERO permissions, roles, or team access.
"""

from __future__ import annotations

import re

POSITION_CATALOG: tuple[dict[str, object], ...] = (
    {
        "title": "Accounting & Payroll Administrator",
        "divisions": ("Operations",),
        "workbook_departments": ("Finance",),
        "is_policy_only": False,
    },
    {
        "title": "Accounts Payable Coordinator",
        "divisions": ("Operations",),
        "workbook_departments": ("Finance",),
        "is_policy_only": False,
    },
    {
        "title": "Administrative Assistant",
        "divisions": ("Family Services", "Operations"),
        "workbook_departments": (
            "Growing Up Well - Intervention & Healing",
            "Growing Up Well - Young Adulthood",
            "Prevention",
            "Policy",
        ),
        "is_policy_only": False,
    },
    {
        "title": "Associate Executive Officer",
        "divisions": ("Operations",),
        "workbook_departments": ("Executive",),
        "is_policy_only": False,
        "is_ceo_only": True,
    },
    {
        "title": "Chief Executive Officer",
        "divisions": ("Operations",),
        "workbook_departments": ("Executive",),
        "is_policy_only": False,
    },
    {
        "title": "Chief Financial Officer",
        "divisions": ("Operations",),
        "workbook_departments": ("Executive", "Finance"),
        "is_policy_only": False,
    },
    {
        "title": "Communications Specialist",
        "divisions": ("Operations",),
        "workbook_departments": ("Communications",),
        "is_policy_only": False,
    },
    {
        "title": "Community Relations Worker",
        "divisions": ("Operations",),
        "workbook_departments": ("Communications",),
        "is_policy_only": False,
    },
    {
        "title": "Cultural Support Worker",
        "divisions": ("Culture & Wellness",),
        "workbook_departments": ("Culture & Wellness",),
        "is_policy_only": False,
    },
    {
        "title": "Data Manager",
        "divisions": ("Operations",),
        "workbook_departments": ("Data",),
        "is_policy_only": False,
    },
    {
        "title": "Director of Cultural Services",
        "divisions": ("Culture & Wellness",),
        "workbook_departments": ("Culture & Wellness",),
        "is_policy_only": False,
    },
    {
        "title": "Director of Human Resources",
        "divisions": ("Operations",),
        "workbook_departments": ("Human Resources",),
        "is_policy_only": False,
    },
    {
        "title": "Director of Intervention & Healing",
        "divisions": ("Family Services",),
        "workbook_departments": ("Growing Up Well - Intervention & Healing",),
        "is_policy_only": False,
    },
    {
        "title": "Director of Policy",
        "divisions": ("Operations",),
        "workbook_departments": ("Policy",),
        "is_policy_only": True,
    },
    {
        "title": "Director of Prevention",
        "divisions": ("Family Services",),
        "workbook_departments": ("Prevention",),
        "is_policy_only": False,
    },
    {
        "title": "Director of Resources",
        "divisions": ("Operations",),
        "workbook_departments": ("Resources",),
        "is_policy_only": False,
    },
    {
        "title": "Director of Young Adulthood",
        "divisions": ("Family Services",),
        "workbook_departments": ("Growing Up Well - Young Adulthood",),
        "is_policy_only": False,
    },
    {
        "title": "Early Years Coordinator (Ohpikawasowin)",
        "divisions": ("Family Services",),
        "workbook_departments": ("Prevention - Youth, Middle Years & Early Years Coordinators",),
        "is_policy_only": False,
    },
    {
        "title": "Executive Assistant",
        "divisions": ("Operations",),
        "workbook_departments": ("Executive Administration",),
        "is_policy_only": False,
        "is_ceo_only": True,
    },
    {
        "title": "Executive Director of Human Resources",
        "divisions": ("Operations",),
        "workbook_departments": ("Executive", "Human Resources"),
        "is_policy_only": False,
    },
    {
        "title": "Finance Coordinator",
        "divisions": ("Operations",),
        "workbook_departments": ("Finance",),
        "is_policy_only": False,
    },
    {
        "title": "Finance Manager",
        "divisions": ("Operations",),
        "workbook_departments": ("Finance",),
        "is_policy_only": False,
    },
    {
        "title": "Growing Up Well Worker",
        "divisions": ("Family Services",),
        "workbook_departments": ("Growing Up Well - Intervention & Healing",),
        "is_policy_only": False,
    },
    {
        "title": "Household Wellness Coordinator",
        "divisions": ("Family Services",),
        "workbook_departments": ("Prevention - Household Wellness",),
        "is_policy_only": False,
    },
    {
        "title": "Human Resources Coordinator",
        "divisions": ("Operations",),
        "workbook_departments": ("Human Resources",),
        "is_policy_only": False,
    },
    {
        "title": "Human Resources Generalist",
        "divisions": ("Operations",),
        "workbook_departments": ("Human Resources",),
        "is_policy_only": False,
    },
    {
        "title": "Kihew Waciston Family Support Worker",
        "divisions": ("Family Services",),
        "workbook_departments": ("Prevention - Eagle's Nest",),
        "is_policy_only": False,
    },
    {
        "title": "Kihew Waciston Supervisor",
        "divisions": ("Family Services",),
        "workbook_departments": ("Prevention - Eagle's Nest",),
        "is_policy_only": False,
    },
    {
        "title": "Kukom",
        "divisions": ("Culture & Wellness",),
        "workbook_departments": ("Culture & Wellness - Kukom/Mushoms",),
        "is_policy_only": False,
    },
    {
        "title": "Maintenance Worker",
        "divisions": ("Culture & Wellness",),
        "workbook_departments": ("Culture & Wellness",),
        "is_policy_only": False,
    },
    {
        "title": "Middle Years Coordinator (Awasisiwiwin)",
        "divisions": ("Family Services",),
        "workbook_departments": ("Prevention - Youth, Middle Years & Early Years Coordinators",),
        "is_policy_only": False,
    },
    {
        "title": "Miyo Mahcihowin Coordinator",
        "divisions": ("Family Services",),
        "workbook_departments": ("Prevention - Miyo Mahcihowin",),
        "is_policy_only": False,
    },
    {
        "title": "Off Reserve Navigator (Calgary)",
        "divisions": ("Family Services",),
        "workbook_departments": ("Prevention - Off-Reserve Navigators",),
        "is_policy_only": False,
    },
    {
        "title": "Off Reserve Navigator (Edmonton)",
        "divisions": ("Family Services",),
        "workbook_departments": ("Prevention - Off-Reserve Navigators",),
        "is_policy_only": False,
    },
    {
        "title": "Off Reserve Navigator (Regina)",
        "divisions": ("Family Services",),
        "workbook_departments": ("Prevention - Off-Reserve Navigators",),
        "is_policy_only": False,
    },
    {
        "title": "Off Reserve Navigator (Vancouver)",
        "divisions": ("Family Services",),
        "workbook_departments": ("Prevention - Off-Reserve Navigators",),
        "is_policy_only": False,
    },
    {
        "title": "Off Reserve Navigator (Winnipeg)",
        "divisions": ("Family Services",),
        "workbook_departments": ("Prevention - Off-Reserve Navigators",),
        "is_policy_only": False,
    },
    {
        "title": "Off Reserve Navigator Supervisor (Saskatoon)",
        "divisions": ("Family Services",),
        "workbook_departments": ("Prevention - Off-Reserve Navigators",),
        "is_policy_only": False,
    },
    {
        "title": "Office Administrative Assistant",
        "divisions": ("Operations",),
        "workbook_departments": ("Operations (section heading not shown)",),
        "is_policy_only": False,
    },
    {
        "title": "Office Coordinator",
        "divisions": ("Operations",),
        "workbook_departments": ("Operations (section heading not shown)",),
        "is_policy_only": False,
    },
    {
        "title": "Pathways Youth Mentor",
        "divisions": ("Family Services",),
        "workbook_departments": ("Growing Up Well - Young Adulthood",),
        "is_policy_only": False,
    },
    {
        "title": "Policy Analyst",
        "divisions": ("Operations",),
        "workbook_departments": ("Policy",),
        "is_policy_only": True,
    },
    {
        "title": "Prevention Supervisor",
        "divisions": ("Family Services",),
        "workbook_departments": ("Prevention",),
        "is_policy_only": False,
    },
    {
        "title": "Program Administrative Assistant",
        "divisions": ("Culture & Wellness", "Family Services"),
        "workbook_departments": ("Culture & Wellness", "Prevention"),
        "is_policy_only": False,
    },
    {
        "title": "Service Response Coordinator",
        "divisions": ("Family Services",),
        "workbook_departments": ("Prevention",),
        "is_policy_only": False,
    },
    {
        "title": "Supervisor of Intervention & Healing",
        "divisions": ("Family Services",),
        "workbook_departments": ("Growing Up Well - Intervention & Healing",),
        "is_policy_only": False,
    },
    {
        "title": "Supervisor of Young Adulthood",
        "divisions": ("Family Services",),
        "workbook_departments": ("Growing Up Well - Young Adulthood",),
        "is_policy_only": False,
    },
    {
        "title": "Wahkohtowin Coordinator",
        "divisions": ("Culture & Wellness",),
        "workbook_departments": ("Culture & Wellness",),
        "is_policy_only": False,
    },
    {
        "title": "Young Adulthood Case Worker",
        "divisions": ("Family Services",),
        "workbook_departments": ("Growing Up Well - Young Adulthood",),
        "is_policy_only": False,
    },
    {
        "title": "Youth Coordinator",
        "divisions": ("Family Services",),
        "workbook_departments": ("Prevention - Youth, Middle Years & Early Years Coordinators",),
        "is_policy_only": False,
    },
)

CANONICAL_POSITIONS: tuple[str, ...] = tuple(str(item["title"]) for item in POSITION_CATALOG)
CANONICAL_POSITION_SET: frozenset[str] = frozenset(CANONICAL_POSITIONS)
POLICY_ONLY_POSITIONS: frozenset[str] = frozenset(
    str(item["title"]) for item in POSITION_CATALOG if bool(item.get("is_policy_only"))
)
CEO_ONLY_POSITIONS: frozenset[str] = frozenset(
    str(item["title"]) for item in POSITION_CATALOG if bool(item.get("is_ceo_only"))
)
ADMIN_ASSIGNABLE_POSITIONS: tuple[str, ...] = tuple(
    str(item["title"]) for item in POSITION_CATALOG if not bool(item.get("is_ceo_only"))
)
PUBLIC_SIGNUP_POSITIONS: tuple[str, ...] = tuple(
    str(item["title"])
    for item in POSITION_CATALOG
    if not bool(item.get("is_policy_only")) and not bool(item.get("is_ceo_only"))
)

_POSITIONS_BY_NORMALIZED_KEY: dict[str, str] = {
    re.sub(r"\s+", " ", str(item["title"]).strip().lower()): str(item["title"])
    for item in POSITION_CATALOG
}


def normalize_position(value: str | None) -> str | None:
    """Validate and normalize a position title to its exact canonical CRBCL spelling."""
    if value is None:
        return None
    if not isinstance(value, str):
        raise ValueError("Position must be a string")
    collapsed = re.sub(r"\s+", " ", value.strip())
    if not collapsed:
        return None
    canonical = _POSITIONS_BY_NORMALIZED_KEY.get(collapsed.lower())
    if not canonical:
        raise ValueError(f"Unsupported CRBCL staff position: {value!r}")
    return canonical


def is_policy_only_position(value: str | None) -> bool:
    """Return True if the normalized position belongs exclusively to Policy governance."""
    if not value:
        return False
    canonical = normalize_position(value)
    return bool(canonical and canonical in POLICY_ONLY_POSITIONS)


def is_ceo_only_position(value: str | None) -> bool:
    """Return True if the normalized position can only be provisioned by the CEO."""
    if not value:
        return False
    canonical = normalize_position(value)
    return bool(canonical and canonical in CEO_ONLY_POSITIONS)
