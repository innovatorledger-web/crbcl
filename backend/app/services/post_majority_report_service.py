"""Young Adulthood / Post-Majority Monthly Service Statistics service, validation, and CSV export."""

from __future__ import annotations

import csv
import io
from datetime import date
from typing import Any, Literal

from pydantic import BaseModel, Field, field_validator, model_validator

POST_MAJORITY_DATASET_KEY = "post_majority_monthly_report"

MONTH_NAMES = [
    "",
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
]


class CountMetric(BaseModel):
    """
    Distinctly represents a non-negative integer count vs blank/not_reported,
    unknown, and not_applicable without coercing blanks or unknowns to zero.
    """

    status: Literal["reported", "not_reported", "unknown", "not_applicable"] = "not_reported"
    value: int | None = None

    @field_validator("value", mode="before")
    @classmethod
    def validate_raw_int(cls, v: Any) -> int | None:
        if v is None or v == "":
            return None
        if isinstance(v, bool) or isinstance(v, float):
            raise ValueError("Count metric must be a non-negative whole integer.")
        if isinstance(v, str):
            stripped = v.strip()
            if not stripped.isdigit():
                raise ValueError("Count metric must be a non-negative whole integer.")
            v = int(stripped)
        if not isinstance(v, int):
            raise ValueError("Count metric must be a non-negative whole integer.")
        if v < 0:
            raise ValueError("Count metric cannot be negative.")
        return v

    @model_validator(mode="after")
    def validate_status_value_pair(self) -> CountMetric:
        if self.status == "reported":
            if self.value is None or self.value < 0:
                raise ValueError("Reported count metrics require a non-negative integer value.")
        elif self.value is not None:
            raise ValueError("Count value must be null when status is not 'reported'.")
        return self


class PeriodAndStaffSection(BaseModel):
    reporting_year: int = Field(default=2026, ge=2020, le=2100)
    reporting_month: int = Field(default=1, ge=1, le=12)
    reporting_cutoff_date: date | None = None
    staff_name: str = ""
    staff_position: str = ""
    program_unit: str = "Young Adulthood / Post-Majority (Team 22)"
    submission_date: date | None = None


class CaseloadSection(BaseModel):
    total_caseload_count: CountMetric = Field(default_factory=CountMetric)
    active_cases_count: CountMetric = Field(default_factory=CountMetric)
    new_intakes_count: CountMetric = Field(default_factory=CountMetric)
    transitions_graduations_count: CountMetric = Field(default_factory=CountMetric)
    cases_closed_count: CountMetric = Field(default_factory=CountMetric)


class NewReferralsSection(BaseModel):
    new_referrals_total: CountMetric = Field(default_factory=CountMetric)
    self_referral: CountMetric = Field(default_factory=CountMetric)
    internal_crbcl_transfer: CountMetric = Field(default_factory=CountMetric)
    child_welfare_agency: CountMetric = Field(default_factory=CountMetric)
    first_nation_band: CountMetric = Field(default_factory=CountMetric)
    school_post_secondary: CountMetric = Field(default_factory=CountMetric)
    community_partner: CountMetric = Field(default_factory=CountMetric)
    family_kinship_referral: CountMetric = Field(default_factory=CountMetric)
    other_referral_source: CountMetric = Field(default_factory=CountMetric)
    notes: str = ""


class HousingSection(BaseModel):
    independent_market_housing: CountMetric = Field(default_factory=CountMetric)
    transitional_supportive_housing: CountMetric = Field(default_factory=CountMetric)
    family_kinship_living: CountMetric = Field(default_factory=CountMetric)
    post_secondary_residence: CountMetric = Field(default_factory=CountMetric)
    housing_at_risk_precarious: CountMetric = Field(default_factory=CountMetric)
    emergency_shelter_unhoused: CountMetric = Field(default_factory=CountMetric)
    other_housing_stability: CountMetric = Field(default_factory=CountMetric)
    on_reserve_community: CountMetric = Field(default_factory=CountMetric)
    urban_in_province: CountMetric = Field(default_factory=CountMetric)
    rural_in_province: CountMetric = Field(default_factory=CountMetric)
    out_of_province: CountMetric = Field(default_factory=CountMetric)
    location_unknown_or_transient: CountMetric = Field(default_factory=CountMetric)


class EmploymentSection(BaseModel):
    employed_full_time: CountMetric = Field(default_factory=CountMetric)
    employed_part_time_casual: CountMetric = Field(default_factory=CountMetric)
    actively_seeking_employment: CountMetric = Field(default_factory=CountMetric)
    resume_interview_prep_sessions: CountMetric = Field(default_factory=CountMetric)
    job_placements_secured: CountMetric = Field(default_factory=CountMetric)
    employment_program_referrals: CountMetric = Field(default_factory=CountMetric)


class EducationSection(BaseModel):
    high_school_ged_enrolled: CountMetric = Field(default_factory=CountMetric)
    post_secondary_enrolled: CountMetric = Field(default_factory=CountMetric)
    vocational_trades_enrolled: CountMetric = Field(default_factory=CountMetric)
    tutoring_academic_supports: CountMetric = Field(default_factory=CountMetric)
    education_completions_milestones: CountMetric = Field(default_factory=CountMetric)


class LifeSkillsSection(BaseModel):
    life_skills_sessions_total: CountMetric = Field(default_factory=CountMetric)
    budgeting_financial_literacy: CountMetric = Field(default_factory=CountMetric)
    id_vital_documents_assisted: CountMetric = Field(default_factory=CountMetric)
    driver_licensing_prep: CountMetric = Field(default_factory=CountMetric)
    independent_living_cooking_home: CountMetric = Field(default_factory=CountMetric)
    parenting_family_skills: CountMetric = Field(default_factory=CountMetric)
    wellness_self_advocacy: CountMetric = Field(default_factory=CountMetric)


class ExternalReferralsSection(BaseModel):
    external_referrals_total: CountMetric = Field(default_factory=CountMetric)
    health_medical_referrals: CountMetric = Field(default_factory=CountMetric)
    mental_health_addictions_referrals: CountMetric = Field(default_factory=CountMetric)
    housing_authority_referrals: CountMetric = Field(default_factory=CountMetric)
    legal_advocacy_referrals: CountMetric = Field(default_factory=CountMetric)
    income_assistance_referrals: CountMetric = Field(default_factory=CountMetric)
    outcome_connected_receiving_service: CountMetric = Field(default_factory=CountMetric)
    outcome_waitlisted: CountMetric = Field(default_factory=CountMetric)
    outcome_pending_follow_up: CountMetric = Field(default_factory=CountMetric)
    outcome_declined_or_unable: CountMetric = Field(default_factory=CountMetric)


class FoodSecuritySection(BaseModel):
    food_hampers_provided: CountMetric = Field(default_factory=CountMetric)
    grocery_vouchers_cards: CountMetric = Field(default_factory=CountMetric)
    community_meal_programs: CountMetric = Field(default_factory=CountMetric)
    emergency_food_supports: CountMetric = Field(default_factory=CountMetric)


class FinancialSupportSection(BaseModel):
    financial_grants_issued_count: CountMetric = Field(default_factory=CountMetric)
    rent_damage_deposit_supports: CountMetric = Field(default_factory=CountMetric)
    utilities_phone_supports: CountMetric = Field(default_factory=CountMetric)
    education_bursary_supplies_supports: CountMetric = Field(default_factory=CountMetric)
    clothing_household_essentials: CountMetric = Field(default_factory=CountMetric)
    emergency_financial_assistance: CountMetric = Field(default_factory=CountMetric)


class TransportationSection(BaseModel):
    bus_transit_passes_provided: CountMetric = Field(default_factory=CountMetric)
    staff_direct_rides_provided: CountMetric = Field(default_factory=CountMetric)
    fuel_mileage_vouchers: CountMetric = Field(default_factory=CountMetric)
    intercity_travel_assistance: CountMetric = Field(default_factory=CountMetric)


class CaseManagementSection(BaseModel):
    in_person_visits_count: CountMetric = Field(default_factory=CountMetric)
    phone_video_contacts_count: CountMetric = Field(default_factory=CountMetric)
    text_email_contacts_count: CountMetric = Field(default_factory=CountMetric)
    case_conferences_staffings_count: CountMetric = Field(default_factory=CountMetric)
    transition_plans_created_or_updated: CountMetric = Field(default_factory=CountMetric)
    safety_or_crisis_interventions_count: CountMetric = Field(default_factory=CountMetric)


class CulturalMentorshipSection(BaseModel):
    cultural_events_ceremonies_attended: CountMetric = Field(default_factory=CountMetric)
    elder_mentorship_connections: CountMetric = Field(default_factory=CountMetric)
    land_based_activities_count: CountMetric = Field(default_factory=CountMetric)
    language_heritage_sessions: CountMetric = Field(default_factory=CountMetric)
    peer_mentorship_group_sessions: CountMetric = Field(default_factory=CountMetric)


class SummarySection(BaseModel):
    overall_summary: str = ""
    key_successes: str = ""
    program_challenges: str = ""
    additional_comments: str = ""


class DeclarationSection(BaseModel):
    attested: bool = False
    declarant_name: str = ""
    declaration_date: date | None = None
    signature_data_url: str | None = None

    @field_validator("signature_data_url", mode="before")
    @classmethod
    def validate_signature_data_url(cls, v: Any) -> str | None:
        if v is None or v == "":
            return None
        if not isinstance(v, str):
            raise ValueError("Signature must be a valid image data URL.")
        stripped = v.strip()
        if not stripped:
            return None
        if not stripped.startswith("data:image/"):
            raise ValueError("Signature must be a valid image data URL starting with 'data:image/'.")
        if len(stripped) > 300_000:
            raise ValueError("Signature image exceeds maximum size limit (300KB).")
        return stripped


class PostMajorityReportPayload(BaseModel):
    period_and_staff: PeriodAndStaffSection = Field(default_factory=PeriodAndStaffSection)
    caseload: CaseloadSection = Field(default_factory=CaseloadSection)
    new_referrals: NewReferralsSection = Field(default_factory=NewReferralsSection)
    housing: HousingSection = Field(default_factory=HousingSection)
    employment: EmploymentSection = Field(default_factory=EmploymentSection)
    education: EducationSection = Field(default_factory=EducationSection)
    life_skills: LifeSkillsSection = Field(default_factory=LifeSkillsSection)
    external_referrals: ExternalReferralsSection = Field(default_factory=ExternalReferralsSection)
    food_security: FoodSecuritySection = Field(default_factory=FoodSecuritySection)
    financial_support: FinancialSupportSection = Field(default_factory=FinancialSupportSection)
    transportation: TransportationSection = Field(default_factory=TransportationSection)
    case_management: CaseManagementSection = Field(default_factory=CaseManagementSection)
    cultural_mentorship: CulturalMentorshipSection = Field(default_factory=CulturalMentorshipSection)
    summary: SummarySection = Field(default_factory=SummarySection)
    declaration: DeclarationSection = Field(default_factory=DeclarationSection)
    action: Literal["draft", "submit"] = "draft"
    correction_reason: str = ""


class PostMajorityCorrectionRequest(BaseModel):
    reason: str = Field(..., min_length=3, max_length=1000)


class PostMajorityReviewAction(BaseModel):
    decision: Literal["APPROVE", "RETURN_FOR_REVISION", "APPROVE_CORRECTION", "DECLINE_CORRECTION"]
    review_notes: str = ""


def _reported_val(metric: CountMetric) -> int | None:
    if metric.status == "reported" and metric.value is not None:
        return metric.value
    return None


def _sum_reported(metrics: list[CountMetric]) -> tuple[int, bool]:
    reported = [m.value for m in metrics if m.status == "reported" and m.value is not None]
    return sum(reported), len(reported) > 0


def compute_consistency_flags(payload: PostMajorityReportPayload) -> list[dict[str, str]]:
    """
    Advisory consistency review checks. Never alters or rejects entered figures.
    """
    flags: list[dict[str, str]] = []

    total_caseload = _reported_val(payload.caseload.total_caseload_count)
    active_cases = _reported_val(payload.caseload.active_cases_count)

    # 1. Active cases > total caseload
    if total_caseload is not None and active_cases is not None and active_cases > total_caseload:
        flags.append(
            {
                "code": "ACTIVE_EXCEEDS_TOTAL_CASELOAD",
                "section": "caseload",
                "severity": "warning",
                "message": (
                    f"Active cases ({active_cases}) exceeds total caseload ({total_caseload}). "
                    "Confirm whether inactive/closed cases are excluded or counts overlap."
                ),
            }
        )

    # 2. Sum of reported housing stability > total caseload
    stability_sum, has_stability = _sum_reported(
        [
            payload.housing.independent_market_housing,
            payload.housing.transitional_supportive_housing,
            payload.housing.family_kinship_living,
            payload.housing.post_secondary_residence,
            payload.housing.housing_at_risk_precarious,
            payload.housing.emergency_shelter_unhoused,
            payload.housing.other_housing_stability,
        ]
    )
    if total_caseload is not None and has_stability and stability_sum > total_caseload:
        flags.append(
            {
                "code": "HOUSING_STABILITY_EXCEEDS_CASELOAD",
                "section": "housing",
                "severity": "warning",
                "message": (
                    f"Housing stability counts total {stability_sum}, which exceeds total caseload ({total_caseload}). "
                    "Review if a client moved housing during the month or categories overlap."
                ),
            }
        )

    # 3. Sum of reported housing locations != total caseload
    location_sum, has_location = _sum_reported(
        [
            payload.housing.on_reserve_community,
            payload.housing.urban_in_province,
            payload.housing.rural_in_province,
            payload.housing.out_of_province,
            payload.housing.location_unknown_or_transient,
        ]
    )
    if total_caseload is not None and has_location and location_sum != total_caseload:
        flags.append(
            {
                "code": "HOUSING_LOCATION_DIFFERS_FROM_CASELOAD",
                "section": "housing",
                "severity": "warning",
                "message": (
                    f"Housing location breakdown totals {location_sum}, which differs from total caseload ({total_caseload})."
                ),
            }
        )

    # 4. Sum of referral sources != new referrals total
    new_ref_total = _reported_val(payload.new_referrals.new_referrals_total)
    ref_sources_sum, has_ref_sources = _sum_reported(
        [
            payload.new_referrals.self_referral,
            payload.new_referrals.internal_crbcl_transfer,
            payload.new_referrals.child_welfare_agency,
            payload.new_referrals.first_nation_band,
            payload.new_referrals.school_post_secondary,
            payload.new_referrals.community_partner,
            payload.new_referrals.family_kinship_referral,
            payload.new_referrals.other_referral_source,
        ]
    )
    if new_ref_total is not None and has_ref_sources and ref_sources_sum != new_ref_total:
        flags.append(
            {
                "code": "REFERRAL_SOURCES_MISMATCH",
                "section": "new_referrals",
                "severity": "warning",
                "message": (
                    f"Referral source categories total {ref_sources_sum}, differing from total new referrals ({new_ref_total})."
                ),
            }
        )

    # 5. External referral outcomes > external referrals total
    ext_ref_total = _reported_val(payload.external_referrals.external_referrals_total)
    ext_outcomes_sum, has_ext_outcomes = _sum_reported(
        [
            payload.external_referrals.outcome_connected_receiving_service,
            payload.external_referrals.outcome_waitlisted,
            payload.external_referrals.outcome_pending_follow_up,
            payload.external_referrals.outcome_declined_or_unable,
        ]
    )
    if ext_ref_total is not None and has_ext_outcomes and ext_outcomes_sum > ext_ref_total:
        flags.append(
            {
                "code": "EXTERNAL_OUTCOMES_EXCEED_TOTAL",
                "section": "external_referrals",
                "severity": "warning",
                "message": (
                    f"External referral outcomes total {ext_outcomes_sum}, exceeding external referrals total ({ext_ref_total})."
                ),
            }
        )

    return flags


def format_metric_display(metric_dict: Any) -> tuple[str, str]:
    """Return (status_label, value_display) preserving 0 vs Not Reported vs Unknown vs N/A."""
    if not isinstance(metric_dict, dict):
        return "Not Reported", ""
    st = metric_dict.get("status", "not_reported")
    val = metric_dict.get("value")
    if st == "reported" and val is not None:
        return "Reported", str(val)
    if st == "unknown":
        return "Unknown", "Unknown"
    if st == "not_applicable":
        return "Not Applicable", "N/A"
    return "Not Reported", "Not Reported"


def build_csv_export(report_dict: dict[str, Any]) -> bytes:
    """Serialize all 15 sections of a Post-Majority monthly report into a flat CSV."""
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["Section", "Field", "Status", "Value"])

    data = report_dict.get("data") or {}
    period = data.get("period_and_staff") or {}
    writer.writerow(["Report Header", "Report ID", "Metadata", report_dict.get("id", "")])
    writer.writerow(["Report Header", "Status", "Metadata", report_dict.get("status", "")])
    writer.writerow(["Report Header", "Version", "Metadata", str(report_dict.get("version", 1))])
    writer.writerow(["1. Period & Staff", "Reporting Year", "Metadata", str(period.get("reporting_year", ""))])
    writer.writerow(["1. Period & Staff", "Reporting Month", "Metadata", str(period.get("reporting_month", ""))])
    writer.writerow(["1. Period & Staff", "Reporting Cutoff Date", "Metadata", str(period.get("reporting_cutoff_date") or "")])
    writer.writerow(["1. Period & Staff", "Staff Name", "Metadata", period.get("staff_name", "")])
    writer.writerow(["1. Period & Staff", "Staff Position", "Metadata", period.get("staff_position", "")])
    writer.writerow(["1. Period & Staff", "Program Unit", "Metadata", period.get("program_unit", "")])
    writer.writerow(["1. Period & Staff", "Submission Date", "Metadata", str(period.get("submission_date") or "")])

    section_labels = [
        ("caseload", "2. Caseload & Active Cases"),
        ("new_referrals", "3. New Referrals & Sources"),
        ("housing", "4. Housing Stability & Location"),
        ("employment", "5. Employment & Job Support"),
        ("education", "6. Education & Training"),
        ("life_skills", "7. Life Skills Participation"),
        ("external_referrals", "8. External Referrals & Outcomes"),
        ("food_security", "9. Food Security Supports"),
        ("financial_support", "10. Financial Support Categories"),
        ("transportation", "11. Transportation Supports"),
        ("case_management", "12. Case Management Activity"),
        ("cultural_mentorship", "13. Cultural Connection & Mentorship"),
    ]

    for key, label in section_labels:
        section_obj = data.get(key) or {}
        for field_name, field_val in section_obj.items():
            pretty_field = field_name.replace("_", " ").title()
            if isinstance(field_val, dict) and "status" in field_val:
                st_label, val_disp = format_metric_display(field_val)
                writer.writerow([label, pretty_field, st_label, val_disp])
            else:
                writer.writerow([label, pretty_field, "Text", str(field_val or "")])

    summary = data.get("summary") or {}
    for field_name in ("overall_summary", "key_successes", "program_challenges", "additional_comments"):
        writer.writerow(["14. Overall Summary & Narrative", field_name.replace("_", " ").title(), "Narrative", summary.get(field_name, "")])

    decl = data.get("declaration") or {}
    writer.writerow(["15. Staff Declaration", "Attested", "Boolean", "Yes" if decl.get("attested") else "No"])
    writer.writerow(["15. Staff Declaration", "Declarant Name", "Text", decl.get("declarant_name", "")])
    writer.writerow(["15. Staff Declaration", "Declaration Date", "Date", str(decl.get("declaration_date") or "")])
    writer.writerow(["15. Staff Declaration", "Staff Signature", "Signature", "Signed" if decl.get("signature_data_url") else "Not Signed"])

    return output.getvalue().encode("utf-8-sig")
