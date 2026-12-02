# CRBCL Activation Cohort — Redacted Role-Approval Package

> **Status**: `PENDING_APPROVAL` — Non-Authorizing Governance & Access Review Artifact  
> **Cohort Covered**: `21` verified non-vacant activation entries (`1` vacant entry excluded: `Director of Intervention & Healing` / `Growing Up Well - Intervention & Healing`).  
> **Redaction Guarantee**: Grouped by **position title and count only**. Zero staff names, emails, passwords, PINs, or invitation tokens appear in this document.

---

## 1. Security & Governance Boundaries

1. **Position vs. Access Separation**:
   - `position` (50 canonical values in `backend/app/constants/position.py` and `src/constants/positions.js`) is a **non-authorizing HR/directory label**.
   - `department` (`backend/app/constants/department.py`) is an **organizational classification** (`Policy & Data` blocked on public signup).
   - `role` (19 canonical keys in `backend/app/constants/role.py`) **grants RBAC permissions**.
   - `TeamMembership` / `UserTeamAccess` (`backend/app/models/team.py`) **grants team-level data scope** (separate from UI `team_access` preferences; `team_access=["all"]` must never be assigned just to render a dashboard).
   - `requested_role` (stored on public signup) **grants zero effective access** until explicit authorized admin approval.
2. **Draft Proposals Are Non-Effective**:
   - The 6 non-Policy draft proposals (`executive_officer`, `cfo_executive`, `hr_executive`, `program_director`, `cultural_director`, `navigator_supervisor`) live strictly in `backend/app/constants/role_proposals.py` with `status = "PENDING_APPROVAL"`.
   - None of the 6 draft keys are in `CANONICAL_ROLE_KEYS`, `PUBLIC_SIGNUP_ROLE_KEYS`, `ROLES_DATA`, `ROLE_PERMISSIONS_MAP`, `GET /api/v1/users/roles`, or frontend `ROLES` / `SIGNUP_ROLES`.
3. **Explicitly Excluded Unapproved Roles**:
   - `policy_governance`, `data_analyst`, `policy_staff`, `policy_analyst`, `policy_manager`, `mentor`, and any title-derived Policy/Data/Mentor security role are **not created**.

---

## 2. Unsafe Behaviors Verified in Existing Roles & Enforcement

1. **Unrestricted Role / Team-Scope Bypasses**:
   - `PermissionService.get_user_accessible_team_ids()` (`backend/app/permissions/service.py` L138-139) returns `None` (unrestricted all-team access) for `admin`, `it_admin`, `executive_director`, `ceo`, and `director_manager`.
   - `auth/router.py` L127-140 and `api/v1/users.py` L58-70 force `team_access=["all"]` for those roles **and** whenever `"admin.users.manage" in permissions` (which triggers on `hr_staff`).
2. **Administrative User / Team Permissions Bundled into HR Access**:
   - `hr_staff` (`backend/app/core/seed.py` L1043-1054, `10` keys) bundles `admin.users.manage` and `admin.teams.manage` alongside HR personnel permissions.
   - `admin.users.manage` grants `POST /api/v1/users`, `PATCH /api/v1/users/{id}`, and invitation/deactivation controls (only blocked from `/users/roles` and role edits requiring `admin.roles.manage`), forces `team_access=["all"]` (`auth/router.py` L129), and triggers admin team UI visibility in `src/pages/Teams.jsx` L94.
   - `admin.teams.manage` itself has **zero backend route enforcement** (`unenforced`).
3. **Executive Roles Granting Unrelated Clinical, Client, IT, or Audit Access**:
   - `ceo` and `executive_director` both map to all `265` keys in `PERMISSIONS_DATA` (`seed.py` L562-563) and trigger blanket overrides in `PermissionService.user_has_permission()` L167 and `AuthService._build_user_info()` L152 (granting clinical/child-welfare notes, case restrictions, IT admin `admin.*`, and audit logs; `user_has_permission` returns `True` even for all `327` `Permissions` enum values).
   - `director_manager` (`142` keys) bundles `hr.dashboard.read`, `hr.employee.read`, `hr.certification.read`, `admin.teams.manage`, `navigator.dashboard.read`, `board_action.read/write` (which unlocks `POST /ceo-dashboard/board-actions/{action_id}/decision`), `client.delete`, `case.close`, `case.restriction.manage`, and `assessment.template.manage`, plus the `None` all-team bypass.
4. **Cross-Team Read/Write Exposure & Unseeded/Unenforced Permission Keys**:
   - Only **5** backend modules invoke `get_user_accessible_team_ids` or `user_can_access_team`: `api/v1/cases.py`, `api/v1/clients.py`, `api/v1/families.py`, `services/case_service.py`, and `services/person_service.py`.
   - `api/v1/referrals.py`, `api/v1/front_desk.py`, `api/v1/finance.py`, `api/v1/ceo_dashboard.py` (`GET` routes), `api/v1/prevention_healing.py`, `api/v1/reporting.py`, and Resource Unit routers (`resource_recruitments.py`, `resource_complaints.py`, `resource_monitoring.py`, `resource_outcomes.py`, `caregiver_supports.py`, `caregiver_training.py`, `background_checks.py`) do **not** filter rows by `TeamMembership`/`UserTeamAccess`.
   - **62** of `327` `Permissions` enum keys (`backend/app/permissions/constants.py`) are missing from `PERMISSIONS_DATA` (`seed.py`), including `grant.manage`, `program.manage`, `report.read`, `report.save`, and `report.export` (so `permission_sync.py` does not seed them into Postgres). `GET /programs`, `GET/POST /incidents`, and `GET /appointments` (`sprint_b_legacy.py`) check `get_current_user` with zero `require_permission(...)` gates.

---

## 3. Role-Approval Package by Cohort Position Group (`21` Non-Vacant)

### Group 1 — `Chief Executive Officer` (`1`) — Existing Role `ceo`
1. **Position & Count**: `Chief Executive Officer` (`1`).
2. **Current Permission Keys (`265` in `PERMISSIONS_DATA`; `user_has_permission` bypasses all `327` `Permissions` enum keys)**:
   - **Read**: All `PERMISSIONS_DATA` `.read` keys (`executive_dashboard.read`, `executive_initiative.read`, `board_dashboard.read`, `board_action.read`, `department_update.read`, `finance.*.read`, `hr.*.read`, `client.*`, `case.*`, `case_note.read`, `assessment.*`, `plan.*`, `ph.*`, `resource_*`, `audit.read`, `access_event.read`).
   - **Write**: All `PERMISSIONS_DATA` `.write`/`.create`/`.update`/`.approve`/`.delete`/`.close`/`.lock`/`.unlock` keys.
   - **Admin**: `admin.users.manage`, `admin.roles.manage`, `admin.teams.manage`, `admin.configuration.manage`, `admin.dashboard.control`.
   - **Data Access**: Blanket all-team and all-permission superuser bypass.
3. **Explicitly Denied Permission Families**: None currently denied (`ceo` is an unrestricted superuser).
4. **Dashboard / API Routes**: `/ceo`, `/executive`, `/board`, `/director`, `/finance`, `/hr`, `/cases`, `/clients`, `/admin` (`/api/v1/ceo-dashboard*`, `/api/v1/board/*`, all protected APIs).
5. **Required Team Scope & Enforcement**: Organization-wide executive visibility; `PermissionService.get_user_accessible_team_ids()` returns `None` and `_build_user_info` sets `team_access=["all"]`.
6. **Missing / Unenforced / Scope Gaps**: Grants clinical child-welfare notes, case restrictions, IT admin, and raw audit access without executive-only scoping.
7. **Status**: **`requires redesign`** (confirm whether CRBCL CEO is an intentional blanket superuser or should be restricted to executive/board/aggregate governance).

### Group 2 — `Director of Resources` (`1`) — Existing Role `resource_director`
1. **Position & Count**: `Director of Resources` (`1`).
2. **Current Permission Keys (`64` total: `50` enforced, `14` unenforced)**:
   - **Read (enforced)**: `client.read`, `resource_dashboard.read`, `resource_home.read`, `resource_recruitment.read`, `placement_home.read`, `placement_home.contact.read`, `placement_home.map.read`, `placement_home.background_check.read`, `background_check.read`, `assessment.read`, `assessment.compare`, `caregiver_training.read`, `resource_matching.read`, `resource_monitoring.read`, `resource_complaint.read`, `resource_complaint.sensitive.read`, `caregiver_support.read`, `resource_reporting.read`, `resource_outcomes.read`, `document.read`, `timeline.read`.
   - **Write (enforced)**: `client.submit`, `client.approve`, `client.delete`, `resource_home.write`, `resource_recruitment.write`, `resource_recruitment.approve`, `placement_home.create`, `placement_home.update`, `placement_home.archive`, `placement_home.member.manage`, `placement_home.visit.create`, `placement_home.contact.create`, `placement_home.background_check.manage`, `placement_home.license.manage`, `background_check.write`, `resource_clearance.adjudicate`, `assessment.create`, `assessment.update`, `assessment.complete`, `assessment.lock`, `assessment.unlock`, `assessment.reassign`, `caregiver_training.write`, `caregiver_training.verify`, `resource_monitoring.manage`, `resource_complaint.manage`, `resource_complaint.disposition`, `caregiver_support.manage`, `document.upload`.
   - **Admin**: None.
   - **Data Access**: Scoped via `TeamMembership` / `UserTeamAccess` (no all-team bypass).
   - **Unenforced (`14`)**: `client.return`, `client.decline`, `placement_home.capacity.read`, `placement_home.capacity.manage`, `placement_home.assessment.read`, `placement_home.assessment.create`, `assessment.template.read`, `placement_home.visit.read`, `placement_home.visit.update`, `placement_home.document.read`, `placement_home.document.manage`, `placement_home.license.read`, `placement_home.inspection.manage`, `resource_reporting.export`.
3. **Explicitly Denied Permission Families**: `admin.*`, `audit.*`, `hr.*`, `finance.*`, `case.*`, `case_note.*`, `plan.*`, `court.*`, `removal.*`.
4. **Dashboard / API Routes**: `/resource-team`, `/resource-team/recruitment`, `/placement-homes`, `/placement-matching` (`/api/v1/resource-recruitment*`, `/api/v1/placement-homes*`, `/api/v1/placement-matching/evaluate`, `/api/v1/background-checks*`, `/api/v1/caregiver-training*`, `/api/v1/caregiver-supports*`, `/api/v1/resource-complaints*`, `/api/v1/resource-monitoring*`, `/api/v1/resource-outcomes*`).
5. **Required Team Scope & Enforcement**: `resource_team` UUID (`TeamMembership` / `UserTeamAccess`); enforced on `/clients` only.
6. **Missing / Unenforced / Scope Gaps**: Resource Unit endpoints do not filter rows by `TeamMembership`; `/reports/canned/resource-*` requires `report.read` (not in `resource_director` and missing from `PERMISSIONS_DATA`); `client.delete` is present.
7. **Status**: **`suitable for approval`** (confirm `client.delete` retention and attach `resource_team` `TeamMembership` UUID).

### Group 3 — `Finance Manager` (`1`) — Existing Role `finance_staff`
1. **Position & Count**: `Finance Manager` (`1`).
2. **Current Permission Keys (`24` total: `18` enforced, `6` unenforced)**:
   - **Read (enforced)**: `client.read`, `provider.read`, `document.read`, `finance.request.read`, `finance.budget.read`, `finance.rate.read`, `finance.invoice.read`.
   - **Write (enforced)**: `document.upload`, `finance.request.create`, `finance.request.submit`, `finance.request.approve`, `finance.request.return`, `finance.request.deny`, `finance.budget.manage`, `finance.rate.manage`, `finance.invoice.generate`, `finance.invoice.finalize`, `finance.invoice.void`.
   - **Admin**: None.
   - **Data Access**: Team-scoped on `/clients` via `TeamMembership`; no all-team bypass.
   - **Unenforced (`6`)**: `client.identifiers.read`, `finance.request.update`, `finance.invoice.review`, `finance.ledger.read`, `finance.export`, `notification.read`.
3. **Explicitly Denied Permission Families**: `admin.*`, `audit.*`, `hr.*`, `case.*`, `case_note.*`, `assessment.*`, `plan.*`, `intake.*`, `court.*`, `removal.*`, `executive_dashboard.read`, `board_*`.
4. **Dashboard / API Routes**: `/finance`, `/finance/requests`, `/finance/invoices`, `/finance/rates`, `/finance/budget-lines` (`/api/v1/finance/*`).
5. **Required Team Scope & Enforcement**: `finance` team UUID (`TeamMembership`); `finance.py` has zero team filtering (`team_checks=[]`), while `/clients` enforces `TeamMembership`.
6. **Missing / Unenforced / Scope Gaps**: `/finance/ledger` and `/finance/ledger/export` called by `src/api/finance.js` do not exist on backend; `grant.manage` is unseeded/omitted; no maker-checker separation between request create/submit and approve/finalize/void; `/finance/spending/cases/{case_id}` lacks `TeamMembership` check.
7. **Status**: **`suitable for approval`** (interim Finance Manager baseline without all-team bypass; attach `finance` `TeamMembership` UUID).

### Group 4 — `Young Adulthood Case Worker` (`3`) — Existing Role `caseworker`
1. **Position & Count**: `Young Adulthood Case Worker` (`3`).
2. **Current Permission Keys (`129` total: `106` enforced, `23` unenforced)**:
   - **Read (enforced)**: `public_intake.read`, `intake.read`, `intake.reporter.read`, `intake.history.read`, `intake.link.read`, `client.read`, `client.medical.read`, `client.school.read`, `client.documents.read`, `family.read`, `family.relationships.read`, `household.read`, `provider.read`, `school.read`, `case.read`, `case.people.read`, `case.assignment.read`, `case.external_worker.read`, `case.source.read`, `case.link.read`, `case.restriction.read`, `case.transfer.read`, `case_note.read`, `assessment.read`, `assessment.compare`, `plan.read`, `plan.safety.read`, `plan.case.read`, `active_efforts.read`, `background_check.read`, `placement.read`, `removal.read`, `permanency.read`, `visitation.read`, `court.read`, `placement_home.read`, `placement_home.background_check.read`, `placement_home.contact.read`, `placement_home.map.read`, `document.read`, `timeline.read`.
   - **Write (enforced)**: `public_intake.note`, `intake.create`, `intake.update`, `intake.submit`, `intake.reporter.write`, `intake.decision.write`, `intake.link.write`, `client.create`, `client.update`, `client.submit`, `client.identifiers.write`, `client.medical.write`, `client.school.write`, `family.create`, `family.update`, `family.relationships.write`, `household.write`, `provider.write`, `school.write`, `case.create`, `case.update`, `case.people.write`, `case.external_worker.write`, `case.source.write`, `case.link.write`, `case.transfer.create`, `case_note.create`, `case_note.update`, `case_note.complete`, `case_note.lock`, `case_note.addendum`, `case_note.export`, `assessment.create`, `assessment.update`, `assessment.complete`, `assessment.lock`, `plan.create`, `plan.update`, `plan.submit`, `plan.finalize`, `plan.clone`, `plan.print`, `plan.safety.write`, `plan.case.write`, `plan.goal.create`, `plan.goal.update`, `plan.goal.complete`, `plan.activity.create`, `plan.activity.update`, `plan.activity.complete`, `plan.signature.capture`, `active_efforts.write`, `background_check.write`, `placement.write`, `removal.write`, `permanency.write`, `visitation.write`, `court.write`, `placement_home.create`, `placement_home.update`, `placement_home.member.manage`, `placement_home.background_check.manage`, `placement_home.visit.create`, `placement_home.contact.create`, `document.upload`.
   - **Admin**: None.
   - **Data Access**: Team-scoped via `TeamMembership` / `UserTeamAccess`.
   - **Unenforced (`23`)**: `intake.decision.read`, `client.identifiers.read`, `client.cultural.read`, `client.cultural.write`, `client.documents.write`, `assessment.print`, `assessment.home.read`, `assessment.home.write`, `assessment.threat.read`, `assessment.threat.write`, `assessment.aiei.read`, `assessment.aiei.write`, `assessment.template.read`, `plan.signature.read`, `placement_home.member.read`, `placement_home.license.read`, `placement_home.assessment.read`, `placement_home.assessment.create`, `placement_home.visit.read`, `placement_home.visit.update`, `placement_home.document.read`, `placement_home.document.manage`, `placement_home.capacity.read`.
3. **Explicitly Denied Permission Families**: `admin.*`, `audit.*`, `hr.*`, `finance.*`, `client.delete`, `client.approve`, `intake.approve`, `case.close`, `case.reopen`, `case.restriction.manage`, `plan.approve`, `executive_*`, `board_*`.
4. **Dashboard / API Routes**: `/`, `/teams/22`, `/cases`, `/clients`, `/families`, `/intake` (`/api/v1/cases*`, `/api/v1/clients*`, `/api/v1/families*`, `/api/v1/plans*`, `/api/v1/assessments*`, `/api/v1/referrals*`).
5. **Required Team Scope & Enforcement**: Explicit `post_majority` (Team `22`) `TeamMembership` UUID + UI `team_access=["22"]`, **never** `["all"]`. Enforced on `/cases`, `/clients`, `/families`, `CaseService`, `PersonService`.
6. **Missing / Unenforced / Scope Gaps**: `referrals.py` (`GET /referrals`) does not enforce `get_user_accessible_team_ids`.
7. **Status**: **`suitable for approval`** (with explicit `post_majority` Team `22` `TeamMembership` UUID).

### Group 5 — Unit Supervisors (`4`) — Existing Role `supervisor`
1. **Position & Count**: `Supervisor of Intervention & Healing` (`1`), `Supervisor of Young Adulthood` (`1`), `Prevention Supervisor` (`1`), `Kihew Waciston Supervisor` (`1`) (**4** total).
2. **Current Permission Keys (`152` total: `123` enforced, `29` unenforced)**:
   - **Read / Write (enforced)**: All `caseworker` enforced keys plus `navigator.dashboard.read`, `intake.approve`, `intake.return`, `client.approve`, `client.delete`, `case.close`, `case.reopen`, `case.assignment.write`, `case.restriction.manage`, `case.transfer.approve`, `assessment.unlock`, `plan.approve`, `plan.return`, `plan.lock`, `plan.unlock`, `background_check.adjudicate`, `placement.discharge`, `placement_home.archive`, `placement_home.license.manage`.
   - **Admin / Data Access**: No `admin.*`; not in `PermissionService` `None` bypass.
   - **Unenforced (`29`)**: `caseworker` unenforced set plus `intake.assign`, `client.return`, `client.decline`, `case.assign`, `case_note.unlock`, `placement_home.capacity.manage`.
3. **Explicitly Denied Permission Families**: `admin.*`, `audit.*`, `hr.*`, `finance.*`, `ph.*`, `executive_*`, `board_*`.
4. **Dashboard / API Routes**: `/`, `/teams/:id`, `/cases`, `/clients`, `/intake/approvals` (`/api/v1/cases*`, `/api/v1/clients*`, `/api/v1/referrals/approvals/queue`, `/api/v1/plans*`).
5. **Required Team Scope & Enforcement**: Unit-specific `TeamMembership` UUID (`growing_up_well`, `post_majority`, `prevention`, `sacred_wolf_lodge` / unit mapping). Enforced on `/cases`, `/clients`, `/families` ONLY.
6. **Missing / Unenforced / Scope Gaps**: `referrals.py` (`/referrals`, `/referrals/approvals/queue`, `/referrals/{id}/approve`) does NOT filter by `TeamMembership`; `supervisor` grants **zero** `ph.*` permissions (needed for Prevention); bundles `navigator.dashboard.read` and `client.delete`.
7. **Status**: **`requires redesign`** (confirm unit team UUIDs, add `TeamMembership` scoping to `referrals.py`, confirm `client.delete` & `navigator.dashboard.read` removal, and confirm `ph.*` needs for Prevention).

### Group 6 — `Off Reserve Navigator Supervisor (Saskatoon)` (`1`) — Draft Proposal `navigator_supervisor` (`PENDING_APPROVAL`)
1. **Position & Count**: `Off Reserve Navigator Supervisor (Saskatoon)` (`1`).
2. **Proposed Permission Keys**:
   - **Read (enforced)**: `navigator.dashboard.read`, `public_intake.read`, `intake.read`, `intake.reporter.read`, `intake.history.read`, `intake.link.read`, `client.read`, `document.read`, `timeline.read`.
   - **Write (enforced)**: `public_intake.triage`, `public_intake.route`, `public_intake.note`, `intake.create`, `intake.update`, `intake.submit`, `intake.approve`, `intake.return`, `intake.reporter.write`, `intake.link.write`, `client.submit`, `document.upload`.
   - **Admin / Data Access**: None (draft stored in `backend/app/constants/role_proposals.py`).
   - **Unenforced (`3`)**: `intake.assign`, `intake.decision.read`, `notification.read`.
3. **Explicitly Denied Permission Families**: `admin.*`, `audit.*`, `finance.*`, `hr.*`, `case.close`, `case.restriction.manage`, `client.delete`, `assessment.unlock`, `plan.approve`, `court.*`, `removal.*`, `background_check.adjudicate`, `placement_home.license.manage`.
4. **Dashboard / API Routes**: `/navigator`, `/intake`, `/intake/approvals`, `/front-desk` (`/api/v1/referrals*`, `/api/v1/front-desk/*`, `/api/v1/clients*`).
5. **Required Team Scope & Enforcement**: `navigation_coordination` (`Team 19`) `TeamMembership`; **currently unenforced** on `referrals.py` and `front_desk.py`.
6. **Missing / Unenforced / Scope Gaps**: `referrals.py` & `front_desk.py` lack `TeamMembership` isolation (granting `intake.approve` exposes/approves all agency intakes); `intake.assign` has no backend route.
7. **Status**: **`requires redesign`** (draft only; must add `TeamMembership` isolation to `referrals.py`/`front_desk.py` before approval).

### Group 7 — Program Directors (`2`) — Draft Proposal `program_director` (`PENDING_APPROVAL`) vs Unsafe `director_manager`
1. **Position & Count**: `Director of Prevention` (`1`), `Director of Young Adulthood` (`1`) (**2** total).
2. **Proposed Permission Keys (`program_director` draft)**:
   - **Read / Write (enforced)**: Team-scoped unit operational keys from `supervisor` (excluding `client.delete`, `case.restriction.manage`, `navigator.dashboard.read`) + `department_update.read/write`, `executive_initiative.read`, `board_action.read`, and `ph.record.read` / `ph.report.read` (for Prevention).
   - **Admin / Data Access**: None; **must not** include `admin.teams.manage`, `hr.*`, or `director_manager` all-team bypass.
   - **Unenforced**: `intake.assign`, `case.assign`, `case_note.unlock`, `client.return`, `client.decline`, `assessment.print`.
3. **Explicitly Denied Permission Families**: `admin.*`, `audit.*`, `hr.*`, `finance.*`, `client.delete`, `case.restriction.manage`, `assessment.template.manage`, `board_action.write` (currently unlocks `/board-actions/{id}/decision`), `board_decision.record`, `board_publication.manage`, unrestricted all-team bypass.
4. **Dashboard / API Routes**: `/director`, `/teams/3`, `/teams/22`, `/cases`, `/clients`, `/ph/*`.
5. **Required Team Scope & Enforcement**: Strictly scoped to `prevention` (Team `3`) or `post_majority` (Team `22`) via `TeamMembership` / `UserTeamAccess`.
6. **Missing / Unenforced / Scope Gaps**: Existing `director_manager` triggers `None` all-team bypass (`PermissionService` L138) + `team_access=["all"]` (`auth/router.py` L130) + bundles HR/admin/decision-write; `DirectorsDashboard.jsx` calls non-existent `/api/v1/intake/approvals` and unprotected `GET /incidents`; `dashboard_registry_service.py` maps `/director` to `executive_dashboard.read`; `referrals.py` & `prevention_healing.py` lack team isolation.
7. **Status**: **`requires redesign`** (do not assign `director_manager`; finalize `program_director` + `/director` route alignment).

### Group 8 — `Director of Cultural Services` (`1`) — Draft Proposal `cultural_director` (`PENDING_APPROVAL`)
1. **Position & Count**: `Director of Cultural Services` (`1`).
2. **Proposed Permission Keys**:
   - **Read (enforced)**: `client.read`, `family.read`, `case.read`, `case_note.read`, `assessment.read`, `plan.read`, `document.read`, `timeline.read`, `department_update.read`, `executive_initiative.read`, `ph.record.read`, `ph.report.read`.
   - **Write (enforced)**: `client.submit`, `case_note.create`, `plan.signature.capture`, `document.upload`, `department_update.write`.
   - **Admin / Data Access**: None (`program.manage` is **missing from `PERMISSIONS_DATA`** and only checked on `POST /programs`).
   - **Unenforced / Unseeded (`9`)**: `program.manage` (unseeded), `client.cultural.read`, `client.cultural.write`, `assessment.aiei.read`, `assessment.aiei.write`, `assessment.print`, `plan.signature.read`, `notification.read`.
3. **Explicitly Denied Permission Families**: `admin.*`, `audit.*`, `finance.*`, `hr.*`, `client.delete`, `client.approve`, `intake.approve`, `case.close`, `case.reopen`, `case.restriction.manage`, `court.*`, `removal.*`.
4. **Dashboard / API Routes**: `/teams/7`, `/programs`, `/ceo-dashboard/department-updates`, `/ph/*`.
5. **Required Team Scope & Enforcement**: `cultural_connections` (Team `7`) `TeamMembership`; `/cases`/`/clients` are team-scoped, `/ph/*` and `/programs` are not.
6. **Missing / Unenforced / Scope Gaps**: `program.manage` missing from `PERMISSIONS_DATA`; `GET /programs` unchecked; `client.cultural.*` and `assessment.aiei.*` unenforced.
7. **Status**: **`requires redesign`** (seed `program.manage`, protect `GET /programs`, clarify `/ph/*` team isolation).

### Group 9 — HR Leadership (`2`) — Draft Proposal `hr_executive` (`PENDING_APPROVAL`) vs Unsafe `hr_staff`
1. **Position & Count**: `Executive Director of Human Resources` (`1`), `Director of Human Resources` (`1`) (**2** total).
2. **Proposed Permission Keys (`hr_executive` draft)**:
   - **Read (enforced)**: `hr.dashboard.read`, `hr.employee.read`, `department_update.read`.
   - **Write (enforced)**: `hr.employee.create`, `hr.certification.manage`, `department_update.write`.
   - **Admin / Data Access**: None (withholding `admin.users.manage` & `admin.teams.manage` unless explicitly approved).
   - **Unenforced (`4`)**: `hr.employee.update`, `hr.employee.archive`, `hr.certification.read`, `notification.read`.
3. **Explicitly Denied Permission Families**: `admin.roles.manage`, `admin.configuration.manage`, `admin.dashboard.control`, `admin.users.manage` (pending explicit decision), `audit.*`, `client.*`, `case.*`, `finance.*`, `intake.*`, `ph.record.*`.
4. **Dashboard / API Routes**: `/hr`, `/employees` (`/api/v1/hr-dashboard`, `/api/v1/employees`, `/api/v1/employees/{id}/certifications`, `/api/v1/ceo-dashboard/department-updates`).
5. **Required Team Scope & Enforcement**: Personnel domain only; no child-welfare `TeamMembership`; existing `hr_staff` triggers `team_access=["all"]` via `auth/router.py` L129 (`"admin.users.manage" in permissions`).
6. **Missing / Unenforced / Scope Gaps**: `hr.employee.update`, `hr.employee.archive`, `hr.certification.read` have no backend endpoints; `hr_staff` bundles `admin.users.manage`/`admin.teams.manage`.
7. **Status**: **`requires redesign`** (program-owner must decide whether HR retains user provisioning or splits `admin.users.manage` away from HR).

### Group 10 — `Chief Financial Officer` (`1`) — Draft Proposal `cfo_executive` (`PENDING_APPROVAL`)
1. **Position & Count**: `Chief Financial Officer` (`1`).
2. **Proposed Permission Keys**:
   - **Read (enforced)**: `executive_dashboard.read`, `department_update.read`, `finance.budget.read`, `finance.rate.read`, `finance.request.read`, `finance.invoice.read`, `client.read`, `provider.read`, `document.read`.
   - **Write (enforced)**: `department_update.write`, `finance.budget.manage`, `finance.rate.manage`, `finance.request.create/submit/approve/return/deny`, `finance.invoice.generate/finalize/void`, `document.upload`.
   - **Admin / Data Access**: None (`grant.manage` is **missing from `PERMISSIONS_DATA`**).
   - **Unenforced / Unseeded (`8`)**: `grant.manage` (unseeded), `finance.export`, `finance.ledger.read`, `board_report.read`, `finance.request.update`, `finance.invoice.review`, `client.identifiers.read`, `notification.read`.
3. **Explicitly Denied Permission Families**: `admin.*`, `audit.*`, `case.*`, `case_note.*`, `assessment.*`, `plan.*`, `intake.*`, `hr.*`, `board_decision.record`, `board_publication.manage`.
4. **Dashboard / API Routes**: `/finance`, `/funding`, `/ceo` (if `executive_dashboard.read` approved).
5. **Required Team Scope & Enforcement**: `finance` `TeamMembership` if `client.read` retained; `finance.py` has zero team filtering.
6. **Missing / Unenforced / Scope Gaps**: `grant.manage` missing from `PERMISSIONS_DATA`; `/finance/ledger` missing; `executive_dashboard.read` exposes case/placement/workforce aggregates; `client.read` + `document.read` risk PII exposure without fiscal-only scoping.
7. **Status**: **`requires redesign`** (or assign interim `finance_staff` only after confirming `grant.manage` / `executive_dashboard.read` scope).

### Group 11 — `Associate Executive Officer` (`1`) — Draft Proposal `executive_officer` (`PENDING_APPROVAL`)
1. **Position & Count**: `Associate Executive Officer` (`1`).
2. **Proposed Permission Keys**:
   - **Read (enforced)**: `executive_dashboard.read`, `executive_initiative.read`, `board_action.read`, `department_update.read`, `finance.budget.read`, `hr.dashboard.read`.
   - **Write (enforced)**: `executive_initiative.write`, `department_update.write`, `board_action.write`.
   - **Admin / Data Access**: None.
   - **Unenforced (`3`)**: `board_report.read`, `finance.ledger.read`, `notification.read`.
3. **Explicitly Denied Permission Families**: `admin.*`, `audit.*`, `client.*`, `family.*`, `case.*`, `case_note.*`, `clinical.note.*`, `assessment.*`, `plan.*`, `intake.*`, `placement.*`, `finance.request.approve`, `finance.invoice.*`, `hr.employee.create`, `ph.*`.
4. **Dashboard / API Routes**: `/ceo` (`/api/v1/ceo-dashboard*`, `/api/v1/finance/funding-sources`, `/api/v1/finance/budget-lines`, `/api/v1/hr-dashboard`).
5. **Required Team Scope & Enforcement**: Aggregate executive oversight only; no client/case `TeamMembership` and no `team_access=["all"]` bypass.
6. **Missing / Unenforced / Scope Gaps**: `board_report.read` and `finance.ledger.read` unenforced; `board_action.write` unlocks `POST /ceo-dashboard/board-actions/{id}/decision`; `/executive` (`ExecutiveDashboard.jsx`) calls `/cases`, `/families`, `/programs`, `/employees` rather than `/ceo-dashboard`.
7. **Status**: **`requires redesign`** (align `/executive` to aggregate endpoints and restrict `board_action/{id}/decision` if executive-only).

### Group 12 — Unresolved Governance & Youth Mentor Positions (`3`)
1. **Position & Count**: `Director of Policy` (`1`), `Data Manager` (`1`), `Pathways Youth Mentor` (`1`) (**3** total).
2. **Current Permission Keys**: **None proposed** (`role_keys=[]` held pending).
3. **Explicitly Denied Permission Families**: All `policy_*`, `data_analyst`, `mentor` role creations are prohibited; no `admin.*` / `client.*` / `case.*` / `it_admin` fallback allowed.
4. **Dashboard / API Routes**: None until approved (`Director of Policy` / `Data Manager` stay excluded from public signup).
5. **Required Team Scope & Enforcement**: `Pathways Youth Mentor` requires `post_majority` (Team `22`) if mapped to `case_aide`; Policy/Data have no backend modules yet.
6. **Missing / Unenforced / Scope Gaps**: Zero `policy.*` or `data_governance.*` permissions exist; `report.read`/`report.save`/`report.export` are missing from `PERMISSIONS_DATA`; `/reports` lacks team-scoping/de-identification.
7. **Status**: **`unresolved`** (explicit program-owner definition required).

---

## 4. Decisions Required From Program Owners Before Activation

1. **Executive Scope (`ceo`, `executive_officer`, `cfo_executive`)**: Confirm whether `ceo` retains full superuser access or narrows to governance/aggregates, whether CFO requires `grant.manage` + `executive_dashboard.read`, and whether `executive_officer` should be excluded from recording Board decisions (`/board-actions/{id}/decision`).
2. **HR Account Provisioning (`hr_staff` vs `hr_executive`)**: Decide whether HR leadership should retain `admin.users.manage` (and fix `auth/router.py` auto `team_access=["all"]`) or separate HR personnel management from IT account creation/deactivation.
3. **Director & Supervisor Scoping (`program_director`, `supervisor`, `cultural_director`, `navigator_supervisor`)**: Approve removing `director_manager`'s all-team bypass, adding `TeamMembership` filtering to `referrals.py`/`front_desk.py`/`prevention_healing.py`, and confirming unit team UUIDs + `ph.*` access for Prevention.
4. **Unresolved Positions (`Director of Policy`, `Data Manager`, `Pathways Youth Mentor`)**: Approve whether `Pathways Youth Mentor` uses existing team-scoped `case_aide` (Team `22`) and define explicit requirements before any Policy or Data Governance permissions/roles are created.
