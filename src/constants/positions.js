/**
 * Canonical CRBCL Non-Authorizing Staff Position Catalog
 *
 * Reconciled from the CRBCL Employee Contact List.
 * Mirrors `backend/app/constants/position.py`.
 *
 * SECURITY BOUNDARY:
 * Position titles describe organizational job roles for HR/directory context only.
 * They are strictly separate from canonical RBAC security `roles`, `department`,
 * and `team_access` and NEVER grant permissions or portal access.
 */

export const POSITION_CATALOG = [
  { title: "Accounting & Payroll Administrator", divisions: ["Operations"], isPolicyOnly: false },
  { title: "Accounts Payable Coordinator", divisions: ["Operations"], isPolicyOnly: false },
  { title: "Administrative Assistant", divisions: ["Family Services", "Operations"], isPolicyOnly: false },
  { title: "Associate Executive Officer", divisions: ["Operations"], isPolicyOnly: false, isCeoOnly: true },
  { title: "Chief Executive Officer", divisions: ["Operations"], isPolicyOnly: false },
  { title: "Chief Financial Officer", divisions: ["Operations"], isPolicyOnly: false },
  { title: "Communications Specialist", divisions: ["Operations"], isPolicyOnly: false },
  { title: "Community Relations Worker", divisions: ["Operations"], isPolicyOnly: false },
  { title: "Cultural Support Worker", divisions: ["Culture & Wellness"], isPolicyOnly: false },
  { title: "Data Manager", divisions: ["Operations"], isPolicyOnly: false },
  { title: "Director of Cultural Services", divisions: ["Culture & Wellness"], isPolicyOnly: false },
  { title: "Director of Human Resources", divisions: ["Operations"], isPolicyOnly: false },
  { title: "Director of Intervention & Healing", divisions: ["Family Services"], isPolicyOnly: false },
  { title: "Director of Policy", divisions: ["Operations"], isPolicyOnly: true },
  { title: "Director of Prevention", divisions: ["Family Services"], isPolicyOnly: false },
  { title: "Director of Resources", divisions: ["Operations"], isPolicyOnly: false },
  { title: "Director of Young Adulthood", divisions: ["Family Services"], isPolicyOnly: false },
  { title: "Early Years Coordinator (Ohpikawasowin)", divisions: ["Family Services"], isPolicyOnly: false },
  { title: "Executive Assistant", divisions: ["Operations"], isPolicyOnly: false, isCeoOnly: true },
  { title: "Executive Director of Human Resources", divisions: ["Operations"], isPolicyOnly: false },
  { title: "Finance Coordinator", divisions: ["Operations"], isPolicyOnly: false },
  { title: "Finance Manager", divisions: ["Operations"], isPolicyOnly: false },
  { title: "Growing Up Well Worker", divisions: ["Family Services"], isPolicyOnly: false },
  { title: "Household Wellness Coordinator", divisions: ["Family Services"], isPolicyOnly: false },
  { title: "Human Resources Coordinator", divisions: ["Operations"], isPolicyOnly: false },
  { title: "Human Resources Generalist", divisions: ["Operations"], isPolicyOnly: false },
  { title: "Kihew Waciston Family Support Worker", divisions: ["Family Services"], isPolicyOnly: false },
  { title: "Kihew Waciston Supervisor", divisions: ["Family Services"], isPolicyOnly: false },
  { title: "Kukom", divisions: ["Culture & Wellness"], isPolicyOnly: false },
  { title: "Maintenance Worker", divisions: ["Culture & Wellness"], isPolicyOnly: false },
  { title: "Middle Years Coordinator (Awasisiwiwin)", divisions: ["Family Services"], isPolicyOnly: false },
  { title: "Miyo Mahcihowin Coordinator", divisions: ["Family Services"], isPolicyOnly: false },
  { title: "Off Reserve Navigator (Calgary)", divisions: ["Family Services"], isPolicyOnly: false },
  { title: "Off Reserve Navigator (Edmonton)", divisions: ["Family Services"], isPolicyOnly: false },
  { title: "Off Reserve Navigator (Regina)", divisions: ["Family Services"], isPolicyOnly: false },
  { title: "Off Reserve Navigator (Vancouver)", divisions: ["Family Services"], isPolicyOnly: false },
  { title: "Off Reserve Navigator (Winnipeg)", divisions: ["Family Services"], isPolicyOnly: false },
  { title: "Off Reserve Navigator Supervisor (Saskatoon)", divisions: ["Family Services"], isPolicyOnly: false },
  { title: "Office Administrative Assistant", divisions: ["Operations"], isPolicyOnly: false },
  { title: "Office Coordinator", divisions: ["Operations"], isPolicyOnly: false },
  { title: "Pathways Youth Mentor", divisions: ["Family Services"], isPolicyOnly: false },
  { title: "Policy Analyst", divisions: ["Operations"], isPolicyOnly: true },
  { title: "Prevention Supervisor", divisions: ["Family Services"], isPolicyOnly: false },
  { title: "Program Administrative Assistant", divisions: ["Culture & Wellness", "Family Services"], isPolicyOnly: false },
  { title: "Service Response Coordinator", divisions: ["Family Services"], isPolicyOnly: false },
  { title: "Supervisor of Intervention & Healing", divisions: ["Family Services"], isPolicyOnly: false },
  { title: "Supervisor of Young Adulthood", divisions: ["Family Services"], isPolicyOnly: false },
  { title: "Wahkohtowin Coordinator", divisions: ["Culture & Wellness"], isPolicyOnly: false },
  { title: "Young Adulthood Case Worker", divisions: ["Family Services"], isPolicyOnly: false },
  { title: "Youth Coordinator", divisions: ["Family Services"], isPolicyOnly: false },
];

export const POSITIONS = POSITION_CATALOG.map((p) => p.title);

export const POLICY_ONLY_POSITIONS = POSITION_CATALOG
  .filter((p) => p.isPolicyOnly)
  .map((p) => p.title);

export const CEO_ONLY_POSITIONS = POSITION_CATALOG
  .filter((p) => p.isCeoOnly)
  .map((p) => p.title);

export const ADMIN_POSITIONS = POSITION_CATALOG
  .filter((p) => !p.isCeoOnly)
  .map((p) => p.title);

export const PUBLIC_SIGNUP_POSITIONS = POSITION_CATALOG
  .filter((p) => !p.isPolicyOnly && !p.isCeoOnly)
  .map((p) => p.title);
