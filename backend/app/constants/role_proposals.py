"""Non-authorizing draft role proposals for CRBCL activation onboarding.

IMPORTANT GOVERNANCE & SECURITY BOUNDARY:
- Every entry in this module has status ``PENDING_APPROVAL``.
- This module is a documentation and audit-alignment artifact ONLY.
- It MUST NEVER be imported into ``app.constants.role``, ``app.core.seed``,
  ``app.core.permission_sync``, ``app.permissions.service``, ``app.auth``,
  or ``app.api.v1.users`` to make any role active, assignable, or permission-granting.
- Importing this module grants ZERO roles, ZERO permissions, ZERO dashboard
  access, and ZERO team scope.
- Excluded unapproved Policy / Data / Mentor role names are intentionally kept
  out of all active catalogs and proposals until explicitly approved.
"""

from __future__ import annotations

from types import MappingProxyType

from app.permissions.constants import Permissions

PROPOSAL_STATUS = "PENDING_APPROVAL"

PROMOTED_APPROVED_ROLE_KEYS: tuple[str, ...] = (
    "executive_officer",
    "cfo_executive",
    "hr_executive",
    "program_director",
    "cultural_director",
    "navigator_supervisor",
)

PROPOSED_ROLE_KEYS: tuple[str, ...] = ()

EXCLUDED_UNAPPROVED_ROLE_KEYS: tuple[str, ...] = (
    "policy_governance",
    "data_analyst",
    "policy_staff",
    "policy_analyst",
    "policy_manager",
    "mentor",
)

UNRESOLVED_COHORT_POSITIONS: tuple[dict[str, object], ...] = (
    {
        "position": "Director of Policy",
        "count": 1,
        "division": "Operations",
        "workbook_department": "Policy",
        "status": "unresolved",
        "reason": (
            "Zero policy.* permissions or Policy API/UI modules exist in the backend. "
            "No policy_* security role may be created without explicit governance approval; "
            "admin-provisioned only and blocked from public signup."
        ),
    },
    {
        "position": "Data Manager",
        "count": 1,
        "division": "Operations",
        "workbook_department": "Data",
        "status": "unresolved",
        "reason": (
            "Zero data_governance.* permissions exist; report.read / report.save / report.export "
            "are missing from PERMISSIONS_DATA in app.core.seed; and /reports endpoints lack "
            "team-scoping and de-identification guarantees. No data_analyst role may be created."
        ),
    },
    {
        "position": "Pathways Youth Mentor",
        "count": 1,
        "division": "Family Services",
        "workbook_department": "Growing Up Well - Young Adulthood",
        "status": "unresolved",
        "reason": (
            "Job-title label only. Program-owner decision required between assigning existing "
            "team-scoped `case_aide` (post_majority Team 22) or defining and approving a "
            "narrower mentor scope. No mentor role may be invented."
        ),
    },
)


def _freeze_proposal(
    *,
    key: str,
    name: str,
    intended_positions: tuple[tuple[str, int], ...],
    read_permissions: tuple[Permissions, ...],
    write_permissions: tuple[Permissions, ...],
    admin_permissions: tuple[Permissions, ...],
    data_access_permissions: tuple[Permissions, ...],
    unenforced_or_unseeded_candidates: tuple[tuple[Permissions, str], ...],
    denied_permission_families: tuple[str, ...],
    dashboard_routes: tuple[str, ...],
    api_routes: tuple[str, ...],
    required_team_scope: str,
    backend_team_enforcement: str,
    missing_or_unscoped_gaps: tuple[str, ...],
    approval_status: str,
    design_notes: str,
) -> MappingProxyType:
    """Build an immutable non-authorizing proposal definition."""
    return MappingProxyType(
        {
            "key": key,
            "name": name,
            "status": PROPOSAL_STATUS,
            "approval_status": approval_status,
            "intended_positions": tuple(
                MappingProxyType({"position": pos, "count": cnt}) for pos, cnt in intended_positions
            ),
            "enforced_proposed_permissions": MappingProxyType(
                {
                    "read": tuple(p.value for p in read_permissions),
                    "write": tuple(p.value for p in write_permissions),
                    "admin": tuple(p.value for p in admin_permissions),
                    "data_access": tuple(p.value for p in data_access_permissions),
                }
            ),
            "unenforced_or_unseeded_candidates": tuple(
                MappingProxyType({"permission": p.value, "gap": reason})
                for p, reason in unenforced_or_unseeded_candidates
            ),
            "denied_permission_families": denied_permission_families,
            "dashboard_routes": dashboard_routes,
            "api_routes": api_routes,
            "required_team_scope": required_team_scope,
            "backend_team_enforcement": backend_team_enforcement,
            "missing_or_unscoped_gaps": missing_or_unscoped_gaps,
            "design_notes": design_notes,
        }
    )


PROPOSED_ROLE_PROPOSALS: tuple[MappingProxyType, ...] = (
    _freeze_proposal(
        key="executive_officer",
        name="Executive Officer (Draft — Scoped Executive Oversight)",
        intended_positions=(("Associate Executive Officer", 1),),
        read_permissions=(
            Permissions.EXECUTIVE_DASHBOARD_READ,
            Permissions.EXECUTIVE_INITIATIVE_READ,
            Permissions.BOARD_ACTION_READ,
            Permissions.DEPARTMENT_UPDATE_READ,
            Permissions.FINANCE_BUDGET_READ,
            Permissions.HR_DASHBOARD_READ,
        ),
        write_permissions=(
            Permissions.EXECUTIVE_INITIATIVE_WRITE,
            Permissions.DEPARTMENT_UPDATE_WRITE,
            Permissions.BOARD_ACTION_WRITE,
        ),
        admin_permissions=(),
        data_access_permissions=(),
        unenforced_or_unseeded_candidates=(
            (Permissions.BOARD_REPORT_READ, "In PERMISSIONS_DATA; not enforced in any backend route or service."),
            (Permissions.FINANCE_LEDGER_READ, "In PERMISSIONS_DATA; no /finance/ledger route exists or checks it."),
            (Permissions.NOTIFICATION_READ, "In PERMISSIONS_DATA; /notifications inbox endpoints only check get_current_user."),
        ),
        denied_permission_families=(
            "admin.*",
            "audit.*",
            "access_event.read",
            "client.*",
            "family.*",
            "household.*",
            "case.*",
            "case_note.*",
            "clinical.note.*",
            "assessment.*",
            "plan.*",
            "intake.*",
            "public_intake.*",
            "placement.*",
            "placement_home.*",
            "court.*",
            "removal.*",
            "finance.request.approve",
            "finance.invoice.*",
            "hr.employee.create",
            "ph.*",
        ),
        dashboard_routes=("/ceo", "/executive (currently broken without case/family/hr.employee.read)"),
        api_routes=(
            "GET /api/v1/ceo-dashboard",
            "GET/POST/PATCH /api/v1/ceo-dashboard/initiatives*",
            "GET/POST/PATCH /api/v1/ceo-dashboard/board-actions*",
            "POST /api/v1/ceo-dashboard/board-actions/{action_id}/decision",
            "GET/POST /api/v1/ceo-dashboard/department-updates*",
            "GET /api/v1/finance/funding-sources",
            "GET /api/v1/finance/budget-lines",
            "GET /api/v1/hr-dashboard",
        ),
        required_team_scope=(
            "No client/case TeamMembership required; organization-wide aggregate KPIs only. "
            "Do NOT add to PermissionService all-team bypass or set team_access=['all'] unless explicitly required for non-client UI filters."
        ),
        backend_team_enforcement=(
            "ceo_dashboard.py enforces _assert_department_scope on write endpoints (POST/PATCH initiatives, "
            "POST board-actions, POST department-updates), while GET endpoints return all departments without row filtering."
        ),
        missing_or_unscoped_gaps=(
            "board_report.read and finance.ledger.read are unenforced in routes.",
            "board_action.write permits POST /ceo-dashboard/board-actions/{action_id}/decision (Board decision recording).",
            "Frontend /executive (ExecutiveDashboard.jsx) queries /cases, /families, /programs, and /employees rather than /ceo-dashboard.",
        ),
        approval_status="requires redesign",
        design_notes=(
            "Replaces assigning superuser `executive_director` (265 perms). Before approval, clarify whether "
            "`board_action.write` may record board decisions and align `/executive` UI to `/ceo-dashboard` aggregates."
        ),
    ),
    _freeze_proposal(
        key="cfo_executive",
        name="CFO / Executive Finance (Draft — Scoped Fiscal Executive)",
        intended_positions=(("Chief Financial Officer", 1),),
        read_permissions=(
            Permissions.EXECUTIVE_DASHBOARD_READ,
            Permissions.DEPARTMENT_UPDATE_READ,
            Permissions.FINANCE_BUDGET_READ,
            Permissions.FINANCE_RATE_READ,
            Permissions.FINANCE_REQUEST_READ,
            Permissions.FINANCE_INVOICE_READ,
            Permissions.CLIENT_READ,
            Permissions.PROVIDER_READ,
            Permissions.DOCUMENT_READ,
        ),
        write_permissions=(
            Permissions.DEPARTMENT_UPDATE_WRITE,
            Permissions.FINANCE_BUDGET_MANAGE,
            Permissions.FINANCE_RATE_MANAGE,
            Permissions.FINANCE_REQUEST_CREATE,
            Permissions.FINANCE_REQUEST_SUBMIT,
            Permissions.FINANCE_REQUEST_APPROVE,
            Permissions.FINANCE_REQUEST_RETURN,
            Permissions.FINANCE_REQUEST_DENY,
            Permissions.FINANCE_INVOICE_GENERATE,
            Permissions.FINANCE_INVOICE_FINALIZE,
            Permissions.FINANCE_INVOICE_VOID,
            Permissions.DOCUMENT_UPLOAD,
        ),
        admin_permissions=(),
        data_access_permissions=(),
        unenforced_or_unseeded_candidates=(
            (
                Permissions.GRANT_MANAGE,
                "Enforced on GET/POST /grants in sprint_b_legacy.py, but MISSING from PERMISSIONS_DATA in app.core.seed so DB sync will not create it.",
            ),
            (Permissions.FINANCE_EXPORT, "In PERMISSIONS_DATA; not enforced in any backend route or service."),
            (Permissions.FINANCE_LEDGER_READ, "In PERMISSIONS_DATA; /finance/ledger route does not exist in backend."),
            (Permissions.BOARD_REPORT_READ, "In PERMISSIONS_DATA; not enforced in any backend route or service."),
            (Permissions.FINANCE_REQUEST_UPDATE, "In PERMISSIONS_DATA; not enforced in finance.py."),
            (Permissions.FINANCE_INVOICE_REVIEW, "In PERMISSIONS_DATA; not enforced in finance.py."),
            (Permissions.CLIENT_IDENTIFIERS_READ, "In PERMISSIONS_DATA; not enforced in clients.py or person_service.py."),
            (Permissions.NOTIFICATION_READ, "In PERMISSIONS_DATA; /notifications inbox endpoints only check get_current_user."),
        ),
        denied_permission_families=(
            "admin.*",
            "audit.*",
            "access_event.read",
            "case.*",
            "case_note.*",
            "clinical.note.*",
            "assessment.*",
            "plan.*",
            "intake.*",
            "public_intake.*",
            "placement.*",
            "court.*",
            "removal.*",
            "hr.*",
            "board_decision.record",
            "board_publication.manage",
        ),
        dashboard_routes=("/finance", "/ceo (only if executive_dashboard.read is approved)", "/funding"),
        api_routes=(
            "GET/POST /api/v1/finance/funding-sources",
            "GET/POST /api/v1/finance/budget-lines",
            "GET/POST /api/v1/finance/requests*",
            "GET/POST /api/v1/finance/rates",
            "GET/POST /api/v1/finance/invoices*",
            "GET /api/v1/finance/dashboard-metrics",
            "GET /api/v1/finance/spending/cases/{case_id}",
            "GET /api/v1/finance/spending/families/{family_id}",
            "GET/POST /api/v1/grants (requires adding grant.manage to PERMISSIONS_DATA)",
            "GET/POST /api/v1/ceo-dashboard/department-updates*",
            "GET /api/v1/ceo-dashboard (if executive_dashboard.read retained)",
        ),
        required_team_scope=(
            "Requires `finance` TeamMembership if client.read is retained for placement invoice context; "
            "must NOT have PermissionService all-team bypass."
        ),
        backend_team_enforcement=(
            "finance.py and sprint_b_legacy.py do NOT invoke get_user_accessible_team_ids or user_can_access_team "
            "(all 21 finance endpoints return org-wide financial records once permitted); clients.py enforces team membership on /clients."
        ),
        missing_or_unscoped_gaps=(
            "grant.manage is missing from PERMISSIONS_DATA in app.core.seed.",
            "/finance/ledger and /finance/ledger/export called by src/api/finance.js do not exist on backend.",
            "executive_dashboard.read exposes agency-wide case, placement, and workforce counts on /ceo-dashboard.",
            "client.read + document.read expose named client profiles if finance UserTeamAccess includes service teams; no team filter on /finance/spending/cases/{case_id}.",
            "Same role holds finance.request.create/submit AND approve/finalize/void (no maker-checker separation).",
        ),
        approval_status="requires redesign",
        design_notes=(
            "Interim finance baseline (`finance_staff`) exists without exec/grant access, whereas `cfo_executive` "
            "needs decision on `executive_dashboard.read`, `client.read` removal/scoping, `grant.manage` seeding, and ledger endpoints."
        ),
    ),
    _freeze_proposal(
        key="hr_executive",
        name="HR Executive / Leadership (Draft — Personnel Without Implicit IT Admin)",
        intended_positions=(
            ("Executive Director of Human Resources", 1),
            ("Director of Human Resources", 1),
        ),
        read_permissions=(
            Permissions.HR_DASHBOARD_READ,
            Permissions.HR_EMPLOYEE_READ,
            Permissions.DEPARTMENT_UPDATE_READ,
        ),
        write_permissions=(
            Permissions.HR_EMPLOYEE_CREATE,
            Permissions.HR_CERTIFICATION_MANAGE,
            Permissions.DEPARTMENT_UPDATE_WRITE,
        ),
        admin_permissions=(),
        data_access_permissions=(),
        unenforced_or_unseeded_candidates=(
            (Permissions.HR_EMPLOYEE_UPDATE, "In PERMISSIONS_DATA; no PATCH/PUT /employees route enforces it in org_ops.py."),
            (Permissions.HR_EMPLOYEE_ARCHIVE, "In PERMISSIONS_DATA; no archive/DELETE /employees route exists in org_ops.py."),
            (Permissions.HR_CERTIFICATION_READ, "In PERMISSIONS_DATA; org_ops.py GET /hr-dashboard uses HR_DASHBOARD_READ or HR_EMPLOYEE_READ."),
            (Permissions.NOTIFICATION_READ, "In PERMISSIONS_DATA; /notifications inbox endpoints only check get_current_user."),
        ),
        denied_permission_families=(
            "admin.roles.manage",
            "admin.configuration.manage",
            "admin.dashboard.control",
            "admin.users.manage (held out unless HR account provisioning is explicitly approved)",
            "audit.*",
            "access_event.read",
            "client.*",
            "family.*",
            "case.*",
            "case_note.*",
            "assessment.*",
            "plan.*",
            "intake.*",
            "finance.*",
            "ph.record.*",
        ),
        dashboard_routes=("/hr", "/employees"),
        api_routes=(
            "GET /api/v1/hr-dashboard",
            "GET/POST /api/v1/employees",
            "POST /api/v1/employees/{employee_id}/certifications",
            "GET/POST /api/v1/ceo-dashboard/department-updates*",
        ),
        required_team_scope=(
            "Personnel directory domain (`human_resources` team context); no child-welfare team membership and "
            "NO auto-granted team_access=['all']."
        ),
        backend_team_enforcement=(
            "org_ops.py checks HR permissions via require_permission / require_any_permission; no team filtering applied to employees. "
            "WARNING: existing `hr_staff` includes admin.users.manage, causing auth/router.py L129 to force team_access=['all'] and Teams.jsx L94 to treat user as team admin."
        ),
        missing_or_unscoped_gaps=(
            "hr.employee.update, hr.employee.archive, and hr.certification.read have no backend route handlers.",
            "Separating admin.users.manage from HR requires program-owner confirmation (who creates/suspends logins vs manages personnel roster).",
        ),
        approval_status="requires redesign",
        design_notes=(
            "Do NOT assign `executive_director` (265 perms) or `hr_staff` without resolving the `admin.users.manage` -> `team_access=['all']` bundling."
        ),
    ),
    _freeze_proposal(
        key="program_director",
        name="Program Director (Draft — Team-Scoped Division Leadership)",
        intended_positions=(
            ("Director of Prevention", 1),
            ("Director of Young Adulthood", 1),
        ),
        read_permissions=(
            Permissions.DEPARTMENT_UPDATE_READ,
            Permissions.EXECUTIVE_INITIATIVE_READ,
            Permissions.BOARD_ACTION_READ,
            Permissions.INTAKE_READ,
            Permissions.INTAKE_REPORTER_READ,
            Permissions.INTAKE_HISTORY_READ,
            Permissions.INTAKE_LINK_READ,
            Permissions.CLIENT_READ,
            Permissions.CLIENT_MEDICAL_READ,
            Permissions.CLIENT_SCHOOL_READ,
            Permissions.CLIENT_DOCUMENTS_READ,
            Permissions.FAMILY_READ,
            Permissions.FAMILY_RELATIONSHIPS_READ,
            Permissions.HOUSEHOLD_READ,
            Permissions.PROVIDER_READ,
            Permissions.SCHOOL_READ,
            Permissions.CASE_READ,
            Permissions.CASE_PEOPLE_READ,
            Permissions.CASE_ASSIGNMENT_READ,
            Permissions.CASE_EXTERNAL_WORKER_READ,
            Permissions.CASE_SOURCE_READ,
            Permissions.CASE_LINK_READ,
            Permissions.CASE_RESTRICTION_READ,
            Permissions.CASE_TRANSFER_READ,
            Permissions.CASE_NOTE_READ,
            Permissions.ASSESSMENT_READ,
            Permissions.ASSESSMENT_COMPARE,
            Permissions.PLAN_READ,
            Permissions.PLAN_SAFETY_READ,
            Permissions.PLAN_CASE_READ,
            Permissions.ACTIVE_EFFORTS_READ,
            Permissions.BACKGROUND_CHECK_READ,
            Permissions.PLACEMENT_READ,
            Permissions.REMOVAL_READ,
            Permissions.PERMANENCY_READ,
            Permissions.VISITATION_READ,
            Permissions.COURT_READ,
            Permissions.PLACEMENT_HOME_READ,
            Permissions.PLACEMENT_HOME_BACKGROUND_CHECK_READ,
            Permissions.PLACEMENT_HOME_MAP_READ,
            Permissions.DOCUMENT_READ,
            Permissions.TIMELINE_READ,
            Permissions.PH_RECORD_READ,
            Permissions.PH_REPORT_READ,
        ),
        write_permissions=(
            Permissions.DEPARTMENT_UPDATE_WRITE,
            Permissions.INTAKE_CREATE,
            Permissions.INTAKE_UPDATE,
            Permissions.INTAKE_SUBMIT,
            Permissions.INTAKE_APPROVE,
            Permissions.INTAKE_RETURN,
            Permissions.INTAKE_DECISION_WRITE,
            Permissions.INTAKE_REPORTER_WRITE,
            Permissions.INTAKE_LINK_WRITE,
            Permissions.CLIENT_CREATE,
            Permissions.CLIENT_UPDATE,
            Permissions.CLIENT_SUBMIT,
            Permissions.CLIENT_APPROVE,
            Permissions.CLIENT_IDENTIFIERS_WRITE,
            Permissions.CLIENT_MEDICAL_WRITE,
            Permissions.CLIENT_SCHOOL_WRITE,
            Permissions.FAMILY_CREATE,
            Permissions.FAMILY_UPDATE,
            Permissions.FAMILY_RELATIONSHIPS_WRITE,
            Permissions.HOUSEHOLD_WRITE,
            Permissions.PROVIDER_WRITE,
            Permissions.SCHOOL_WRITE,
            Permissions.CASE_CREATE,
            Permissions.CASE_UPDATE,
            Permissions.CASE_CLOSE,
            Permissions.CASE_REOPEN,
            Permissions.CASE_PEOPLE_WRITE,
            Permissions.CASE_ASSIGNMENT_WRITE,
            Permissions.CASE_EXTERNAL_WORKER_WRITE,
            Permissions.CASE_SOURCE_WRITE,
            Permissions.CASE_LINK_WRITE,
            Permissions.CASE_TRANSFER_CREATE,
            Permissions.CASE_TRANSFER_APPROVE,
            Permissions.CASE_NOTE_CREATE,
            Permissions.CASE_NOTE_UPDATE,
            Permissions.CASE_NOTE_COMPLETE,
            Permissions.CASE_NOTE_LOCK,
            Permissions.CASE_NOTE_ADDENDUM,
            Permissions.CASE_NOTE_EXPORT,
            Permissions.ASSESSMENT_CREATE,
            Permissions.ASSESSMENT_UPDATE,
            Permissions.ASSESSMENT_COMPLETE,
            Permissions.ASSESSMENT_LOCK,
            Permissions.ASSESSMENT_UNLOCK,
            Permissions.PLAN_CREATE,
            Permissions.PLAN_UPDATE,
            Permissions.PLAN_SUBMIT,
            Permissions.PLAN_APPROVE,
            Permissions.PLAN_RETURN,
            Permissions.PLAN_FINALIZE,
            Permissions.PLAN_LOCK,
            Permissions.PLAN_UNLOCK,
            Permissions.PLAN_CLONE,
            Permissions.PLAN_PRINT,
            Permissions.PLAN_SIGNATURE_CAPTURE,
            Permissions.ACTIVE_EFFORTS_WRITE,
            Permissions.BACKGROUND_CHECK_WRITE,
            Permissions.BACKGROUND_CHECK_ADJUDICATE,
            Permissions.PLACEMENT_WRITE,
            Permissions.PLACEMENT_DISCHARGE,
            Permissions.REMOVAL_WRITE,
            Permissions.PERMANENCY_WRITE,
            Permissions.VISITATION_WRITE,
            Permissions.COURT_WRITE,
            Permissions.PLACEMENT_HOME_CREATE,
            Permissions.PLACEMENT_HOME_UPDATE,
            Permissions.PLACEMENT_HOME_ARCHIVE,
            Permissions.PLACEMENT_HOME_MEMBER_MANAGE,
            Permissions.PLACEMENT_HOME_LICENSE_MANAGE,
            Permissions.PLACEMENT_HOME_BACKGROUND_CHECK_MANAGE,
            Permissions.DOCUMENT_UPLOAD,
        ),
        admin_permissions=(),
        data_access_permissions=(),
        unenforced_or_unseeded_candidates=(
            (Permissions.INTAKE_ASSIGN, "In PERMISSIONS_DATA; not enforced in referrals.py."),
            (Permissions.CASE_ASSIGN, "In PERMISSIONS_DATA; not enforced in cases.py (uses case.assignment.write)."),
            (Permissions.CASE_NOTE_UNLOCK, "In PERMISSIONS_DATA; not enforced in case_notes.py."),
            (Permissions.CLIENT_RETURN, "In PERMISSIONS_DATA; not enforced in clients.py."),
            (Permissions.CLIENT_DECLINE, "In PERMISSIONS_DATA; not enforced in clients.py."),
            (Permissions.ASSESSMENT_PRINT, "In PERMISSIONS_DATA; not enforced in assessments.py."),
        ),
        denied_permission_families=(
            "admin.*",
            "audit.*",
            "access_event.read",
            "hr.*",
            "finance.*",
            "client.delete",
            "case.restriction.manage",
            "assessment.template.manage",
            "board_action.write (excluded pending split of /board-actions/{id}/decision)",
            "board_decision.record",
            "board_publication.manage",
            "all-team unrestricted bypass",
        ),
        dashboard_routes=("/director", "/teams/3 (Prevention)", "/teams/22 (Post-Majority)", "/cases", "/clients"),
        api_routes=(
            "GET/POST /api/v1/cases*",
            "GET/POST /api/v1/clients*",
            "GET/POST /api/v1/families*",
            "GET/POST /api/v1/referrals*",
            "GET/POST /api/v1/plans*",
            "GET /api/v1/ph/* (required for Prevention)",
            "GET /api/v1/ceo-dashboard/initiatives",
            "GET/POST /api/v1/ceo-dashboard/department-updates",
        ),
        required_team_scope=(
            "Strictly scoped via TeamMembership / UserTeamAccess to assigned division team UUID(s) ONLY "
            "(`prevention` / Team 3 for Director of Prevention; `post_majority` / Team 22 for Director of Young Adulthood). "
            "MUST NEVER trigger PermissionService all-team bypass (`None`)."
        ),
        backend_team_enforcement=(
            "Existing `director_manager` bypasses ALL team isolation (PermissionService.get_user_accessible_team_ids -> None, "
            "auth/router.py L130 -> team_access=['all']). Even without bypass, referrals.py, prevention_healing.py, and "
            "GET /ceo-dashboard/* currently do not filter rows by UserTeamAccess / TeamMembership."
        ),
        missing_or_unscoped_gaps=(
            "Existing `director_manager` grants unrestricted all-team bypass, HR, admin.teams.manage, client.delete, and board_action decision write.",
            "DirectorsDashboard.jsx (/director) calls GET /api/v1/intake/approvals which does not exist in backend routers, and Incident.list (GET /incidents has no permission check).",
            "dashboard_registry_service.py maps `directors_dashboard` to `executive_dashboard.read`, which `director_manager` lacks.",
            "referrals.py and prevention_healing.py lack server-side TeamMembership filtering.",
        ),
        approval_status="requires redesign",
        design_notes=(
            "Must NOT use `director_manager` until all-team bypass, HR bundling, `client.delete`, and `/director` route checks are redesigned."
        ),
    ),
    _freeze_proposal(
        key="cultural_director",
        name="Cultural Director (Draft — Culture & Wellness Leadership)",
        intended_positions=(("Director of Cultural Services", 1),),
        read_permissions=(
            Permissions.CLIENT_READ,
            Permissions.FAMILY_READ,
            Permissions.CASE_READ,
            Permissions.CASE_NOTE_READ,
            Permissions.ASSESSMENT_READ,
            Permissions.PLAN_READ,
            Permissions.DOCUMENT_READ,
            Permissions.TIMELINE_READ,
            Permissions.DEPARTMENT_UPDATE_READ,
            Permissions.EXECUTIVE_INITIATIVE_READ,
            Permissions.PH_RECORD_READ,
            Permissions.PH_REPORT_READ,
        ),
        write_permissions=(
            Permissions.CLIENT_SUBMIT,
            Permissions.CASE_NOTE_CREATE,
            Permissions.PLAN_SIGNATURE_CAPTURE,
            Permissions.DOCUMENT_UPLOAD,
            Permissions.DEPARTMENT_UPDATE_WRITE,
        ),
        admin_permissions=(),
        data_access_permissions=(),
        unenforced_or_unseeded_candidates=(
            (
                Permissions.PROGRAM_MANAGE,
                "Enforced on POST /programs in sprint_b_legacy.py, but MISSING from PERMISSIONS_DATA in app.core.seed; GET /programs has no permission check.",
            ),
            (Permissions.CLIENT_CULTURAL_READ, "In PERMISSIONS_DATA; not enforced in clients.py."),
            (Permissions.CLIENT_CULTURAL_WRITE, "In PERMISSIONS_DATA; not enforced in clients.py."),
            (Permissions.ASSESSMENT_AIEI_READ, "In PERMISSIONS_DATA; not enforced in assessments.py."),
            (Permissions.ASSESSMENT_AIEI_WRITE, "In PERMISSIONS_DATA; not enforced in assessments.py."),
            (Permissions.ASSESSMENT_PRINT, "In PERMISSIONS_DATA; not enforced in assessments.py."),
            (Permissions.PLAN_SIGNATURE_READ, "In PERMISSIONS_DATA; not enforced in plans.py/plan_service.py."),
            (Permissions.NOTIFICATION_READ, "In PERMISSIONS_DATA; /notifications inbox endpoints only check get_current_user."),
        ),
        denied_permission_families=(
            "admin.*",
            "audit.*",
            "finance.*",
            "hr.*",
            "client.delete",
            "client.approve",
            "intake.approve",
            "case.close",
            "case.reopen",
            "case.restriction.manage",
            "court.*",
            "removal.*",
            "placement_home.license.manage",
        ),
        dashboard_routes=("/teams/7 (Cultural Connections)", "/programs"),
        api_routes=(
            "GET /api/v1/clients* (team-scoped)",
            "GET/POST /api/v1/cases/{case_id}/notes (team-scoped)",
            "GET /api/v1/plans* / POST signature",
            "GET /api/v1/ph/* (ph.record.read / ph.report.read)",
            "GET/POST /api/v1/programs (POST requires program.manage in PERMISSIONS_DATA)",
            "GET/POST /api/v1/ceo-dashboard/department-updates*",
            "GET /api/v1/ceo-dashboard/initiatives",
        ),
        required_team_scope=(
            "TeamMembership / UserTeamAccess scoped to Cultural Connections team UUID (`cultural_connections` / Team 7) "
            "plus department check on /ceo-dashboard/department-updates."
        ),
        backend_team_enforcement=(
            "cases.py, clients.py, and families.py enforce TeamMembership; prevention_healing.py (/ph/*) and "
            "sprint_b_legacy.py (/programs) do NOT enforce TeamMembership scoping."
        ),
        missing_or_unscoped_gaps=(
            "program.manage is missing from PERMISSIONS_DATA; GET /programs has no permission check.",
            "client.cultural.* and assessment.aiei.* keys are unenforced in routes.",
            "ph.* routes lack TeamMembership isolation if Culture & Wellness records are co-located in Prevention modules.",
        ),
        approval_status="requires redesign",
        design_notes=(
            "Replaces `director_manager` for Cultural Services without granting child-protection write/close/court powers."
        ),
    ),
    _freeze_proposal(
        key="navigator_supervisor",
        name="Navigator Supervisor (Draft — Off-Reserve Intake & Navigation Supervision)",
        intended_positions=(("Off Reserve Navigator Supervisor (Saskatoon)", 1),),
        read_permissions=(
            Permissions.NAVIGATOR_DASHBOARD_READ,
            Permissions.PUBLIC_INTAKE_READ,
            Permissions.INTAKE_READ,
            Permissions.INTAKE_REPORTER_READ,
            Permissions.INTAKE_HISTORY_READ,
            Permissions.INTAKE_LINK_READ,
            Permissions.CLIENT_READ,
            Permissions.DOCUMENT_READ,
            Permissions.TIMELINE_READ,
        ),
        write_permissions=(
            Permissions.PUBLIC_INTAKE_TRIAGE,
            Permissions.PUBLIC_INTAKE_ROUTE,
            Permissions.PUBLIC_INTAKE_NOTE,
            Permissions.INTAKE_CREATE,
            Permissions.INTAKE_UPDATE,
            Permissions.INTAKE_SUBMIT,
            Permissions.INTAKE_APPROVE,
            Permissions.INTAKE_RETURN,
            Permissions.INTAKE_REPORTER_WRITE,
            Permissions.INTAKE_LINK_WRITE,
            Permissions.CLIENT_SUBMIT,
            Permissions.DOCUMENT_UPLOAD,
        ),
        admin_permissions=(),
        data_access_permissions=(),
        unenforced_or_unseeded_candidates=(
            (Permissions.INTAKE_ASSIGN, "In PERMISSIONS_DATA; no /referrals/*/assign route or service check exists."),
            (Permissions.INTAKE_DECISION_READ, "In PERMISSIONS_DATA; not enforced in referrals.py."),
            (Permissions.NOTIFICATION_READ, "In PERMISSIONS_DATA; /notifications inbox endpoints only check get_current_user."),
        ),
        denied_permission_families=(
            "admin.*",
            "audit.*",
            "finance.*",
            "hr.*",
            "case.close",
            "case.restriction.manage",
            "client.delete",
            "assessment.unlock",
            "plan.approve",
            "court.*",
            "removal.*",
            "background_check.adjudicate",
            "placement_home.license.manage",
        ),
        dashboard_routes=("/navigator", "/intake", "/intake/approvals", "/front-desk"),
        api_routes=(
            "GET/POST /api/v1/referrals*",
            "GET /api/v1/referrals/approvals/queue",
            "POST /api/v1/referrals/{referral_id}/approve",
            "POST /api/v1/referrals/{referral_id}/return",
            "GET/POST/PATCH /api/v1/front-desk/*",
            "GET /api/v1/clients* (team-scoped)",
        ),
        required_team_scope=(
            "Strictly scoped via TeamMembership / UserTeamAccess to `navigation_coordination` (Team 19) ONLY."
        ),
        backend_team_enforcement=(
            "CRITICAL GAP: referrals.py (list_referrals, list_supervisor_approval_queue, get_referral_detail, "
            "approve_referral, return_referral) and front_desk.py do NOT call get_user_accessible_team_ids or "
            "user_can_access_team; team_id on referrals.py is an optional query filter only."
        ),
        missing_or_unscoped_gaps=(
            "referrals.py and front_desk.py are NOT team-scoped on backend — granting intake.approve would expose/approve across all agency intakes.",
            "intake.assign has no backend endpoint enforcement.",
        ),
        approval_status="requires redesign",
        design_notes=(
            "Needed to avoid assigning 152-perm child-welfare `supervisor`; cannot be approved for production until "
            "referrals.py / front_desk.py enforce TeamMembership isolation to Navigation / Case Coordination."
        ),
    ),
)

PROPOSALS_BY_KEY: MappingProxyType = MappingProxyType(
    {proposal["key"]: proposal for proposal in PROPOSED_ROLE_PROPOSALS}
)
