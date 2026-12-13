# backend/app/constants/department.py
"""Backend source of truth for department names.
Only used for validation of the optional `department` field on user creation / update.
The list mirrors `src/constants/departments.js`.
"""

DEPARTMENTS = [
    "Resource Team",
    "Growing Up Well (Protection Services)",
    "Enhancement & Preservation (Prevention Services)",
    "Post-Majority (Young Adults)",
    "Culture & Traditional Healing",
    "Early Learning / Daycare",
    "Sacred Wolf Lodge",
    "Nursing",
    "Therapy",
    "Policy & Data",
    "Finance & Administration",
    "Human Resources",
    "Operations & Facilities",
    "Intake / Contact Us",
    "Intake & Referrals",
    "Housing (Home Fire)",
    "IT & Systems",
    "Communications",
    "Governance & Executive Leadership",
    # Reconciled CRBCL Employee Contact List departments
    "Executive",
    "Executive Administration",
    "Finance",
    "Operations",
    "Policy",
    "Data",
    "Resources",
    "Growing Up Well - Intervention & Healing",
    "Growing Up Well - Young Adulthood",
    "Prevention",
    "Prevention - Eagle's Nest",
    "Prevention - Youth, Middle Years & Early Years Coordinators",
    "Prevention - Miyo Mahcihowin",
    "Prevention - Household Wellness",
    "Prevention - Off-Reserve Navigators",
    "Culture & Wellness",
    "Culture & Wellness - Kukom/Mushoms",
    # Legacy aliases retained for backward-compatible test data
    "Front Desk / First Impression",
    "Post Majority",
    "Case Management",
    "Administration",
]
