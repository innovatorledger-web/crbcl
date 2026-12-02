/**
 * Canonical CRBCL Security Roles (25 Approved Access-Role Keys)
 *
 * Client-side canonical metadata aligned 1:1 with `backend/app/constants/role.py`.
 * Admin role selectors fetch live authoritative options from `/api/v1/users/roles`;
 * public self-registration presents these same 25 options strictly as role requests
 * subject to administrator approval (conferring zero roles or permissions at signup).
 */

export const ROLES = [
  { key: "ceo", label: "CEO (Chief Executive Officer)" },
  { key: "executive_director", label: "Executive Director" },
  { key: "director_manager", label: "Director / Manager" },
  { key: "supervisor", label: "Supervisor" },
  { key: "caseworker", label: "Caseworker" },
  { key: "case_aide", label: "Case Aide" },
  { key: "finance_staff", label: "Finance Staff" },
  { key: "hr_staff", label: "HR Staff" },
  { key: "it_admin", label: "IT Admin (IT Administrator)" },
  { key: "cultural_worker", label: "Cultural Worker" },
  { key: "clinical_staff", label: "LPN / Clinical Staff" },
  { key: "external_worker", label: "External Worker" },
  { key: "resource_director", label: "Resource Director" },
  { key: "resource_supervisor", label: "Resource Supervisor" },
  { key: "resource_worker", label: "Resource Worker" },
  { key: "front_desk", label: "Front Desk / Intake Reception" },
  { key: "board_member", label: "Board Member" },
  { key: "navigator", label: "Navigator / System Navigation Specialist" },
  { key: "office_coordinator", label: "Office Coordinator" },
  { key: "executive_officer", label: "Executive Officer" },
  { key: "cfo_executive", label: "CFO (Chief Financial Officer)" },
  { key: "hr_executive", label: "HR Executive / Leadership" },
  { key: "program_director", label: "Program Director" },
  { key: "cultural_director", label: "Cultural Director" },
  { key: "navigator_supervisor", label: "Navigator Supervisor" },
  { key: "executive_assistant", label: "Executive Assistant" },
];

export const CANONICAL_ROLES = ROLES;

// Roles restricted exclusively to CEO-only provisioning/management via /ceo.
export const CEO_ONLY_ROLE_KEYS = ["executive_officer", "executive_assistant"];

// IT Admin catalog & assignment exclude CEO-only roles (24 roles).
export const ADMIN_ROLES = ROLES.filter((r) => !CEO_ONLY_ROLE_KEYS.includes(r.key));

// Public signup exposes all 24 non-CEO-only canonical roles strictly as requested roles
// subject to administrator verification and approval.
export const SIGNUP_ROLES = ADMIN_ROLES;

export function getDashboardPathForRole(roleKey) {
  if (roleKey === "ceo" || roleKey === "executive_officer" || roleKey === "executive_assistant") return "/ceo (CEO Dashboard)";
  if (roleKey === "executive_director") return "/executive (Executive Dashboard)";
  if (roleKey === "director_manager" || roleKey === "program_director") return "/director (Director's Dashboard)";
  if (roleKey === "supervisor") return "/teams (Team Dashboard — Casework Approvals)";
  if (roleKey === "it_admin") return "/admin (IT Admin Portal)";
  if (roleKey === "board_member") return "/board (Board Governance Portal)";
  if (roleKey === "front_desk") return "/front-desk (Front Desk & Public Intake)";
  if (roleKey === "office_coordinator") return "/office-coordinator (Office Coordinator)";
  if (roleKey === "navigator" || roleKey === "navigator_supervisor") return "/navigator (Navigator Workspace)";
  if (roleKey === "finance_staff" || roleKey === "cfo_executive") return "/finance (Finance & Billing)";
  if (roleKey === "hr_staff" || roleKey === "hr_executive") return "/hr (Human Resources)";
  if (roleKey === "cultural_director") return "/teams/7 (Cultural Connections)";
  if (roleKey && roleKey.startsWith("resource_")) return "/resource-team (Resource Team Dashboard)";
  return "/ (Staff Dashboard)";
}
