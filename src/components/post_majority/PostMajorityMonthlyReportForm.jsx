import React, { useState, useEffect, useMemo, useContext, useRef } from "react";
import { postMajorityReportsApi } from "@/api/postMajorityReports";
import { signaturesApi } from "@/api/signatures";
import { config } from "@/lib/config";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/components/ui/use-toast";
import jsPDF from "jspdf";
import {
  FileText,
  Save,
  Send,
  AlertTriangle,
  ShieldCheck,
  Download,
  Paperclip,
  Trash2,
  History,
  Upload,
  Loader2,
  CheckCircle2,
  LockOpen,
  Lock,
  ShieldAlert,
  XCircle,
  PenTool,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";

const FormLockContext = React.createContext(false);

export const MONTH_OPTIONS = [
  { value: 1, label: "January" },
  { value: 2, label: "February" },
  { value: 3, label: "March" },
  { value: 4, label: "April" },
  { value: 5, label: "May" },
  { value: 6, label: "June" },
  { value: 7, label: "July" },
  { value: 8, label: "August" },
  { value: 9, label: "September" },
  { value: 10, label: "October" },
  { value: 11, label: "November" },
  { value: 12, label: "December" },
];

const emptyMetric = () => ({ status: "not_reported", value: null });

export function createInitialFormState(staffName = "", staffPosition = "") {
  const now = new Date();
  return {
    period_and_staff: {
      reporting_year: now.getFullYear() >= 2020 ? now.getFullYear() : 2026,
      reporting_month: now.getMonth() + 1,
      reporting_cutoff_date: "",
      staff_name: staffName || "",
      staff_position: staffPosition || "",
      program_unit: "Young Adulthood / Post-Majority (Team 22)",
      submission_date: now.toISOString().slice(0, 10),
    },
    caseload: {
      total_caseload_count: emptyMetric(),
      active_cases_count: emptyMetric(),
      new_intakes_count: emptyMetric(),
      transitions_graduations_count: emptyMetric(),
      cases_closed_count: emptyMetric(),
    },
    new_referrals: {
      new_referrals_total: emptyMetric(),
      self_referral: emptyMetric(),
      internal_crbcl_transfer: emptyMetric(),
      child_welfare_agency: emptyMetric(),
      first_nation_band: emptyMetric(),
      school_post_secondary: emptyMetric(),
      community_partner: emptyMetric(),
      family_kinship_referral: emptyMetric(),
      other_referral_source: emptyMetric(),
      notes: "",
    },
    housing: {
      independent_market_housing: emptyMetric(),
      transitional_supportive_housing: emptyMetric(),
      family_kinship_living: emptyMetric(),
      post_secondary_residence: emptyMetric(),
      housing_at_risk_precarious: emptyMetric(),
      emergency_shelter_unhoused: emptyMetric(),
      other_housing_stability: emptyMetric(),
      on_reserve_community: emptyMetric(),
      urban_in_province: emptyMetric(),
      rural_in_province: emptyMetric(),
      out_of_province: emptyMetric(),
      location_unknown_or_transient: emptyMetric(),
    },
    employment: {
      employed_full_time: emptyMetric(),
      employed_part_time_casual: emptyMetric(),
      actively_seeking_employment: emptyMetric(),
      resume_interview_prep_sessions: emptyMetric(),
      job_placements_secured: emptyMetric(),
      employment_program_referrals: emptyMetric(),
    },
    education: {
      high_school_ged_enrolled: emptyMetric(),
      post_secondary_enrolled: emptyMetric(),
      vocational_trades_enrolled: emptyMetric(),
      tutoring_academic_supports: emptyMetric(),
      education_completions_milestones: emptyMetric(),
    },
    life_skills: {
      life_skills_sessions_total: emptyMetric(),
      budgeting_financial_literacy: emptyMetric(),
      id_vital_documents_assisted: emptyMetric(),
      driver_licensing_prep: emptyMetric(),
      independent_living_cooking_home: emptyMetric(),
      parenting_family_skills: emptyMetric(),
      wellness_self_advocacy: emptyMetric(),
    },
    external_referrals: {
      external_referrals_total: emptyMetric(),
      health_medical_referrals: emptyMetric(),
      mental_health_addictions_referrals: emptyMetric(),
      housing_authority_referrals: emptyMetric(),
      legal_advocacy_referrals: emptyMetric(),
      income_assistance_referrals: emptyMetric(),
      outcome_connected_receiving_service: emptyMetric(),
      outcome_waitlisted: emptyMetric(),
      outcome_pending_follow_up: emptyMetric(),
      outcome_declined_or_unable: emptyMetric(),
    },
    food_security: {
      food_hampers_provided: emptyMetric(),
      grocery_vouchers_cards: emptyMetric(),
      community_meal_programs: emptyMetric(),
      emergency_food_supports: emptyMetric(),
    },
    financial_support: {
      financial_grants_issued_count: emptyMetric(),
      rent_damage_deposit_supports: emptyMetric(),
      utilities_phone_supports: emptyMetric(),
      education_bursary_supplies_supports: emptyMetric(),
      clothing_household_essentials: emptyMetric(),
      emergency_financial_assistance: emptyMetric(),
    },
    transportation: {
      bus_transit_passes_provided: emptyMetric(),
      staff_direct_rides_provided: emptyMetric(),
      fuel_mileage_vouchers: emptyMetric(),
      intercity_travel_assistance: emptyMetric(),
    },
    case_management: {
      in_person_visits_count: emptyMetric(),
      phone_video_contacts_count: emptyMetric(),
      text_email_contacts_count: emptyMetric(),
      case_conferences_staffings_count: emptyMetric(),
      transition_plans_created_or_updated: emptyMetric(),
      safety_or_crisis_interventions_count: emptyMetric(),
    },
    cultural_mentorship: {
      cultural_events_ceremonies_attended: emptyMetric(),
      elder_mentorship_connections: emptyMetric(),
      land_based_activities_count: emptyMetric(),
      language_heritage_sessions: emptyMetric(),
      peer_mentorship_group_sessions: emptyMetric(),
    },
    summary: {
      overall_summary: "",
      key_successes: "",
      program_challenges: "",
      additional_comments: "",
    },
    declaration: {
      attested: false,
      declarant_name: staffName || "",
      declaration_date: now.toISOString().slice(0, 10),
      signature_data_url: "",
    },
  };
}

function mergeWithInitial(initial, loadedData) {
  if (!loadedData || typeof loadedData !== "object") return initial;
  const merged = { ...initial };
  Object.keys(initial).forEach((sec) => {
    if (loadedData[sec] && typeof loadedData[sec] === "object") {
      merged[sec] = { ...initial[sec], ...loadedData[sec] };
    }
  });
  return merged;
}

function resolveDownloadUrl(rawUrl) {
  if (!rawUrl) return "#";
  if (rawUrl.startsWith("http://") || rawUrl.startsWith("https://")) return rawUrl;
  const base = (config.apiBaseUrl || "").replace(/\/+$/, "");
  return `${base}${rawUrl.startsWith("/") ? "" : "/"}${rawUrl}`;
}

function SignaturePad({ value, onChange, disabled = false }) {
  const canvasRef = useRef(null);
  const drawingRef = useRef(false);
  const hasDrawnRef = useRef(false);
  const [savedSig, setSavedSig] = useState(null);

  useEffect(() => {
    let active = true;
    const fetchSaved = () => {
      signaturesApi
        .getMySignature()
        .then((data) => {
          if (active) setSavedSig(data);
        })
        .catch(() => {});
    };
    fetchSaved();
    window.addEventListener("crbcl:signature-updated", fetchSaved);
    return () => {
      active = false;
      window.removeEventListener("crbcl:signature-updated", fetchSaved);
    };
  }, []);

  const drawWhiteBackdrop = (ctx, width, height) => {
    ctx.save();
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(20, height - 32);
    ctx.lineTo(width - 20, height - 32);
    ctx.stroke();
    ctx.restore();
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    drawWhiteBackdrop(ctx, canvas.width, canvas.height);

    if (value && typeof value === "string" && value.startsWith("data:image/")) {
      const img = new Image();
      img.onload = () => {
        drawWhiteBackdrop(ctx, canvas.width, canvas.height);
        const scale = Math.min(
          canvas.width / (img.width || canvas.width),
          canvas.height / (img.height || canvas.height)
        );
        const dw = (img.width || canvas.width) * scale;
        const dh = (img.height || canvas.height) * scale;
        ctx.drawImage(img, (canvas.width - dw) / 2, (canvas.height - dh) / 2, dw, dh);
        hasDrawnRef.current = true;
      };
      img.src = value;
    } else {
      hasDrawnRef.current = false;
    }
  }, [value]);

  const getCoords = (e) => {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handlePointerDown = (e) => {
    if (disabled) return;
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture?.(e.pointerId);
    const ctx = canvas.getContext("2d");
    const { x, y } = getCoords(e);
    drawingRef.current = true;
    hasDrawnRef.current = true;
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 2.4;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(x, y);
  };

  const handlePointerMove = (e) => {
    if (disabled || !drawingRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const { x, y } = getCoords(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const finishStroke = (e) => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      canvas.releasePointerCapture?.(e.pointerId);
    } catch {}
    if (hasDrawnRef.current && onChange) {
      onChange(canvas.toDataURL("image/png"));
    }
  };

  const handleClear = () => {
    if (disabled) return;
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext("2d");
      drawWhiteBackdrop(ctx, canvas.width, canvas.height);
    }
    hasDrawnRef.current = false;
    if (onChange) onChange("");
  };

  const handleUseSaved = () => {
    if (disabled || !savedSig?.can_use_saved || !savedSig?.approved_data_url) return;
    if (onChange) {
      onChange(savedSig.approved_data_url);
    }
    toast({
      title: "Saved Signature Applied",
      description: "Your approved profile signature has been placed in this form.",
    });
  };

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label className="text-xs font-semibold flex items-center gap-1.5">
          <PenTool className="w-3.5 h-3.5 text-primary" />
          Staff Signature (Draw with mouse or touch) <span className="text-destructive">*</span>
        </Label>
        {!disabled && (
          <div className="flex items-center gap-1.5">
            {savedSig?.can_use_saved && savedSig?.approved_data_url && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleUseSaved}
                className="h-7 px-2.5 text-xs border-emerald-500/40 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 gap-1"
              >
                <CheckCircle2 className="w-3 h-3" /> Use My Saved Signature
              </Button>
            )}
            {savedSig?.status === "PENDING" && (
              <span className="text-[11px] px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 border border-amber-200 font-medium">
                Saved Signature Pending Admin Approval
              </span>
            )}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleClear}
              className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground gap-1"
            >
              <RotateCcw className="w-3 h-3" /> Clear Signature
            </Button>
          </div>
        )}
      </div>

      <div className={`relative rounded-xl border-2 overflow-hidden bg-white ${
        value ? "border-emerald-500/50" : "border-dashed border-border"
      } ${disabled ? "opacity-80" : ""}`}>
        <canvas
          ref={canvasRef}
          width={560}
          height={150}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishStroke}
          onPointerCancel={finishStroke}
          className={`w-full h-[140px] block select-none ${disabled ? "cursor-not-allowed" : "cursor-crosshair"}`}
          style={{ touchAction: "none" }}
        />
        {!value && !disabled && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs text-slate-400">
            Hold mouse button or finger and sign above the line
          </div>
        )}
      </div>
      <p className="text-[11px] text-muted-foreground">
        {value ? "Signature captured and will be saved with this report." : "Required before submitting for supervisor approval."}
      </p>
    </div>
  );
}

function MetricCountInput({ label, metric, onChange, disabled = false }) {
  const locked = useContext(FormLockContext) || disabled;
  const m = metric || { status: "not_reported", value: null };
  const [invalidMsg, setInvalidMsg] = useState("");
  const isSpecialStatus = m.status === "unknown" || m.status === "not_applicable";
  const displayInputValue =
    m.status === "reported" && m.value !== null && m.value !== undefined ? String(m.value) : "";

  const handleNumberInput = (e) => {
    const raw = e.target.value;
    if (raw === "") {
      setInvalidMsg("");
      onChange({ status: "not_reported", value: null });
      return;
    }
    if (!/^\d+$/.test(raw.trim())) {
      setInvalidMsg("Whole non-negative integers only");
      return;
    }
    const num = Number.parseInt(raw.trim(), 10);
    if (Number.isNaN(num) || num < 0) {
      setInvalidMsg("Must be 0 or greater");
      return;
    }
    setInvalidMsg("");
    onChange({ status: "reported", value: num });
  };

  const handleStatusChange = (nextStatus) => {
    setInvalidMsg("");
    if (nextStatus === "reported") {
      onChange({ status: "reported", value: m.value !== null && m.value !== undefined ? m.value : 0 });
    } else {
      onChange({ status: nextStatus, value: null });
    }
  };

  return (
    <div className="space-y-1 p-2.5 rounded-lg border border-border/70 bg-background/60 min-w-0">
      <Label className="text-xs font-medium text-foreground block">{label}</Label>
      <div className="flex items-center gap-1.5 min-w-0">
        {isSpecialStatus ? (
          <div className="flex-1 min-w-0 h-8 px-2.5 rounded-md border border-border bg-muted/40 flex items-center text-xs font-medium text-muted-foreground truncate">
            {m.status === "unknown" ? "Marked: Unknown" : "Marked: N/A"}
          </div>
        ) : (
          <Input
            type="number"
            min={0}
            step={1}
            disabled={locked}
            placeholder="Blank"
            value={displayInputValue}
            onChange={handleNumberInput}
            className="h-8 text-xs flex-1 min-w-[60px]"
          />
        )}
        <Select value={m.status} onValueChange={handleStatusChange} disabled={locked}>
          <SelectTrigger className="h-8 w-[106px] text-[11px] shrink-0">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="not_reported">Blank</SelectItem>
            <SelectItem value="reported">Count / 0</SelectItem>
            <SelectItem value="unknown">Unknown</SelectItem>
            <SelectItem value="not_applicable">N/A</SelectItem>
          </SelectContent>
        </Select>
      </div>
      {invalidMsg && <p className="text-[11px] text-destructive font-medium">{invalidMsg}</p>}
    </div>
  );
}

function reportedVal(m) {
  return m && m.status === "reported" && typeof m.value === "number" ? m.value : null;
}

function sumReported(list) {
  const vals = list.map(reportedVal).filter((v) => v !== null);
  return { sum: vals.reduce((a, b) => a + b, 0), hasAny: vals.length > 0 };
}

function computeClientConsistencyFlags(form) {
  const flags = [];
  const totalCaseload = reportedVal(form.caseload.total_caseload_count);
  const activeCases = reportedVal(form.caseload.active_cases_count);

  if (totalCaseload !== null && activeCases !== null && activeCases > totalCaseload) {
    flags.push(`Active cases (${activeCases}) exceeds total caseload (${totalCaseload}).`);
  }

  const stability = sumReported([
    form.housing.independent_market_housing,
    form.housing.transitional_supportive_housing,
    form.housing.family_kinship_living,
    form.housing.post_secondary_residence,
    form.housing.housing_at_risk_precarious,
    form.housing.emergency_shelter_unhoused,
    form.housing.other_housing_stability,
  ]);
  if (totalCaseload !== null && stability.hasAny && stability.sum > totalCaseload) {
    flags.push(`Housing stability counts total ${stability.sum}, exceeding total caseload (${totalCaseload}).`);
  }

  const location = sumReported([
    form.housing.on_reserve_community,
    form.housing.urban_in_province,
    form.housing.rural_in_province,
    form.housing.out_of_province,
    form.housing.location_unknown_or_transient,
  ]);
  if (totalCaseload !== null && location.hasAny && location.sum !== totalCaseload) {
    flags.push(`Housing location breakdown (${location.sum}) differs from total caseload (${totalCaseload}).`);
  }

  const newRefTotal = reportedVal(form.new_referrals.new_referrals_total);
  const refSources = sumReported([
    form.new_referrals.self_referral,
    form.new_referrals.internal_crbcl_transfer,
    form.new_referrals.child_welfare_agency,
    form.new_referrals.first_nation_band,
    form.new_referrals.school_post_secondary,
    form.new_referrals.community_partner,
    form.new_referrals.family_kinship_referral,
    form.new_referrals.other_referral_source,
  ]);
  if (newRefTotal !== null && refSources.hasAny && refSources.sum !== newRefTotal) {
    flags.push(`Referral sources (${refSources.sum}) differ from total new referrals (${newRefTotal}).`);
  }

  const extTotal = reportedVal(form.external_referrals.external_referrals_total);
  const extOutcomes = sumReported([
    form.external_referrals.outcome_connected_receiving_service,
    form.external_referrals.outcome_waitlisted,
    form.external_referrals.outcome_pending_follow_up,
    form.external_referrals.outcome_declined_or_unable,
  ]);
  if (extTotal !== null && extOutcomes.hasAny && extOutcomes.sum > extTotal) {
    flags.push(`External referral outcomes (${extOutcomes.sum}) exceed total external referrals (${extTotal}).`);
  }

  return flags;
}

export default function PostMajorityMonthlyReportForm({
  reportId = null,
  staffName = "",
  staffPosition = "",
  canReview = false,
  onSaved,
  onClose,
}) {
  const [currentReportId, setCurrentReportId] = useState(reportId);
  const [status, setStatus] = useState("DRAFT");
  const [version, setVersion] = useState(1);
  const [approvedAt, setApprovedAt] = useState(null);
  const [approvedByName, setApprovedByName] = useState(null);
  const [correctionRequest, setCorrectionRequest] = useState(null);
  const [revisionHistory, setRevisionHistory] = useState([]);
  const [attachments, setAttachments] = useState([]);
  const [loadingReport, setLoadingReport] = useState(Boolean(reportId));
  const [saving, setSaving] = useState(false);
  const [actingDecision, setActingDecision] = useState(false);
  const [activeTab, setActiveTab] = useState("caseload");
  const [correctionReason, setCorrectionReason] = useState("");
  const [correctionPromptOpen, setCorrectionPromptOpen] = useState(false);
  const [correctionRequestReason, setCorrectionRequestReason] = useState("");
  const [showHistory, setShowHistory] = useState(false);

  const isLocked = ["SUBMITTED", "APPROVED", "CORRECTION_REQUESTED"].includes(status);

  const [form, setForm] = useState(() => createInitialFormState(staffName, staffPosition));

  // Attachment state
  const [attFile, setAttFile] = useState(null);
  const [attDesc, setAttDesc] = useState("");
  const [attUploading, setAttUploading] = useState(false);

  useEffect(() => {
    setCurrentReportId(reportId);
    if (!reportId) {
      setStatus("DRAFT");
      setVersion(1);
      setApprovedAt(null);
      setApprovedByName(null);
      setCorrectionRequest(null);
      setRevisionHistory([]);
      setAttachments([]);
      setForm(createInitialFormState(staffName, staffPosition));
      setLoadingReport(false);
      return;
    }

    let cancelled = false;
    async function fetchDetail() {
      setLoadingReport(true);
      try {
        const res = await postMajorityReportsApi.get(reportId);
        if (cancelled) return;
        const base = createInitialFormState(staffName, staffPosition);
        setForm(mergeWithInitial(base, res.data));
        setStatus(res.status || "DRAFT");
        setVersion(res.version || 1);
        setApprovedAt(res.approved_at || null);
        setApprovedByName(res.approved_by_name || null);
        setCorrectionRequest(res.correction_request || null);
        setRevisionHistory(res.revision_history || []);
        setAttachments(res.attachments || []);
      } catch (err) {
        if (!cancelled) {
          toast({ title: "Load failed", description: err.message || "Could not load report.", variant: "destructive" });
        }
      } finally {
        if (!cancelled) setLoadingReport(false);
      }
    }
    fetchDetail();
    return () => {
      cancelled = true;
    };
  }, [reportId, staffName, staffPosition]);

  const consistencyWarnings = useMemo(() => computeClientConsistencyFlags(form), [form]);

  const updateField = (section, field, val) => {
    setForm((prev) => ({
      ...prev,
      [section]: {
        ...prev[section],
        [field]: val,
      },
    }));
  };

  const countReportedInSections = (sectionKeys) => {
    let total = 0;
    let filled = 0;
    sectionKeys.forEach((sk) => {
      Object.values(form[sk] || {}).forEach((v) => {
        if (v && typeof v === "object" && "status" in v) {
          total += 1;
          if (v.status !== "not_reported") filled += 1;
        }
      });
    });
    return `${filled}/${total}`;
  };

  const buildPayload = (actionType) => ({
    ...form,
    period_and_staff: {
      ...form.period_and_staff,
      reporting_cutoff_date: form.period_and_staff.reporting_cutoff_date || null,
      submission_date: form.period_and_staff.submission_date || null,
    },
    declaration: {
      ...form.declaration,
      declaration_date: form.declaration.declaration_date || null,
    },
    action: actionType,
    correction_reason: correctionReason,
  });

  const handleSave = async (actionType) => {
    if (isLocked) return;
    if (actionType === "submit") {
      if (!form.period_and_staff.staff_name.trim()) {
        toast({ title: "Staff name required", description: "Please enter the reporting staff name.", variant: "destructive" });
        setActiveTab("caseload");
        return;
      }
      if (!form.declaration.attested) {
        toast({ title: "Attestation required", description: "Please confirm the staff attestation before submitting.", variant: "destructive" });
        setActiveTab("summary");
        return;
      }
      if (!form.declaration.signature_data_url) {
        toast({ title: "Signature required", description: "Please draw your staff signature before submitting for approval.", variant: "destructive" });
        setActiveTab("summary");
        return;
      }
    }

    setSaving(true);
    try {
      const payload = buildPayload(actionType);
      const saved = currentReportId
        ? await postMajorityReportsApi.update(currentReportId, payload)
        : await postMajorityReportsApi.create(payload);

      setCurrentReportId(saved.id);
      setStatus(saved.status);
      setVersion(saved.version || 1);
      setApprovedAt(saved.approved_at || null);
      setApprovedByName(saved.approved_by_name || null);
      setCorrectionRequest(saved.correction_request || null);
      setRevisionHistory(saved.revision_history || []);
      setAttachments(saved.attachments || []);
      setCorrectionReason("");

      if (onSaved) onSaved(saved);
      toast({
        title: actionType === "submit" ? "Submitted for Approval" : "Draft Saved",
        description: `Saved v${saved.version || 1} (${saved.status}).`,
      });
    } catch (err) {
      toast({
        title: "Save failed",
        description: err.message || "Could not save monthly report.",
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleRequestCorrection = async (e) => {
    e?.preventDefault();
    if (!currentReportId || correctionRequestReason.trim().length < 3) {
      toast({ title: "Reason required", description: "Enter at least 3 characters explaining what needs correction.", variant: "destructive" });
      return;
    }
    setActingDecision(true);
    try {
      const updated = await postMajorityReportsApi.requestCorrection(currentReportId, correctionRequestReason.trim());
      setStatus(updated.status);
      setVersion(updated.version || version);
      setCorrectionRequest(updated.correction_request || null);
      setRevisionHistory(updated.revision_history || []);
      setCorrectionPromptOpen(false);
      setCorrectionRequestReason("");
      if (onSaved) onSaved(updated);
      toast({ title: "Correction Approval Requested", description: "Supervisors and higher leadership have been notified." });
    } catch (err) {
      toast({ title: "Request failed", description: err.message || "Could not submit correction request.", variant: "destructive" });
    } finally {
      setActingDecision(false);
    }
  };

  const handleSupervisorDecision = async (decision, promptNotes = false) => {
    if (!currentReportId) return;
    let notes = "";
    if (promptNotes) {
      const input = window.prompt("Enter notes / reason for staff (optional):", "");
      if (input === null) return;
      notes = input;
    }
    setActingDecision(true);
    try {
      const updated = await postMajorityReportsApi.review(currentReportId, { decision, review_notes: notes });
      setStatus(updated.status);
      setVersion(updated.version || version);
      setApprovedAt(updated.approved_at || null);
      setApprovedByName(updated.approved_by_name || null);
      setCorrectionRequest(updated.correction_request || null);
      setRevisionHistory(updated.revision_history || []);
      if (onSaved) onSaved(updated);
      toast({
        title:
          decision === "APPROVE"
            ? "Report Approved (Final)"
            : decision === "APPROVE_CORRECTION"
              ? "Correction Approved — Report Unlocked"
              : decision === "DECLINE_CORRECTION"
                ? "Correction Request Declined"
                : "Returned for Revision",
        description: `Status updated to ${updated.status} (v${updated.version}).`,
      });
    } catch (err) {
      toast({ title: "Decision failed", description: err.message || "Could not record supervisor decision.", variant: "destructive" });
    } finally {
      setActingDecision(false);
    }
  };

  const handleUploadAttachment = async (e) => {
    e.preventDefault();
    if (!attFile) return;
    setAttUploading(true);
    try {
      let targetId = currentReportId;
      if (!targetId) {
        const created = await postMajorityReportsApi.create(buildPayload("draft"));
        targetId = created.id;
        setCurrentReportId(created.id);
        setStatus(created.status);
        setVersion(created.version || 1);
        setRevisionHistory(created.revision_history || []);
        if (onSaved) onSaved(created);
      }
      const fd = new FormData();
      fd.append("file", attFile);
      fd.append("description", attDesc);
      const uploaded = await postMajorityReportsApi.uploadAttachment(targetId, fd);
      setAttachments((prev) => [uploaded, ...prev]);
      setAttFile(null);
      setAttDesc("");
      toast({ title: "Supporting file attached", description: uploaded.original_filename });
    } catch (err) {
      toast({ title: "Upload failed", description: err.message || "Could not attach file.", variant: "destructive" });
    } finally {
      setAttUploading(false);
    }
  };

  const handleDeleteAttachment = async (docId) => {
    if (!currentReportId) return;
    try {
      await postMajorityReportsApi.deleteAttachment(currentReportId, docId);
      setAttachments((prev) => prev.filter((a) => a.id !== docId));
      toast({ title: "Attachment removed" });
    } catch (err) {
      toast({ title: "Remove failed", description: err.message || "Could not remove attachment.", variant: "destructive" });
    }
  };

  const handleExportPdf = () => {
    const pdf = new jsPDF({ unit: "pt", format: "letter" });
    const monthLabel = MONTH_OPTIONS.find((m) => m.value === Number(form.period_and_staff.reporting_month))?.label || form.period_and_staff.reporting_month;
    let y = 42;
    pdf.setFontSize(14);
    pdf.text(`CRBCL Young Adulthood / Post-Majority Monthly Statistics`, 36, y);
    y += 18;
    pdf.setFontSize(9.5);
    pdf.text(
      `Period: ${monthLabel} ${form.period_and_staff.reporting_year} | Staff: ${form.period_and_staff.staff_name || "N/A"} | Status: ${status} (v${version})`,
      36,
      y
    );
    y += 20;

    const addSection = (title, obj) => {
      if (y > 700) {
        pdf.addPage();
        y = 42;
      }
      pdf.setFontSize(11);
      pdf.text(title, 36, y);
      y += 14;
      pdf.setFontSize(8.5);
      Object.entries(obj || {}).forEach(([k, v]) => {
        if (y > 740) {
          pdf.addPage();
          y = 42;
        }
        const label = k.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
        let valText = "";
        if (v && typeof v === "object" && "status" in v) {
          if (v.status === "reported" && v.value !== null) valText = String(v.value);
          else if (v.status === "unknown") valText = "Unknown";
          else if (v.status === "not_applicable") valText = "N/A";
          else valText = "Not Reported";
        } else {
          valText = String(v || "—");
        }
        pdf.text(`- ${label}: ${valText.slice(0, 85)}`, 44, y);
        y += 12;
      });
      y += 6;
    };

    addSection("2. Caseload & Active Cases", form.caseload);
    addSection("3. New Referrals & Sources", form.new_referrals);
    addSection("4. Housing Stability & Location", form.housing);
    addSection("5. Employment & Job Support", form.employment);
    addSection("6. Education & Training", form.education);
    addSection("7. Life Skills Participation", form.life_skills);
    addSection("8. External Referrals & Outcomes", form.external_referrals);
    addSection("9. Food Security", form.food_security);
    addSection("10. Financial Support", form.financial_support);
    addSection("11. Transportation", form.transportation);
    addSection("12. Case Management Activity", form.case_management);
    addSection("13. Cultural Connection & Mentorship", form.cultural_mentorship);
    addSection("14. Summary & Narrative", form.summary);

    if (form.declaration?.signature_data_url) {
      if (y > 650) {
        pdf.addPage();
        y = 42;
      }
      pdf.setFontSize(11);
      pdf.text("15. Staff Declaration & Signature", 36, y);
      y += 14;
      pdf.setFontSize(8.5);
      pdf.text(
        `Declarant: ${form.declaration.declarant_name || form.period_and_staff.staff_name || "N/A"} | Date: ${form.declaration.declaration_date || "N/A"}`,
        44,
        y
      );
      y += 10;
      try {
        pdf.addImage(form.declaration.signature_data_url, "PNG", 44, y, 220, 60);
        y += 70;
      } catch {
        pdf.text("Signature: Signed electronically", 44, y);
      }
    }

    pdf.save(`crbcl-post-majority-${form.period_and_staff.reporting_year}-${form.period_and_staff.reporting_month}.pdf`);
  };

  if (loadingReport) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 className="w-7 h-7 animate-spin text-primary" />
      </div>
    );
  }

  const tabsScrollRef = useRef(null);
  const scrollTabs = (delta) => {
    if (tabsScrollRef.current) {
      tabsScrollRef.current.scrollBy({ left: delta, behavior: "smooth" });
    }
  };

  const tabs = [
    { id: "caseload", label: `Period & Caseload (${countReportedInSections(["caseload"])})` },
    { id: "referrals_housing", label: `Referrals & Housing (${countReportedInSections(["new_referrals", "housing"])})` },
    { id: "emp_edu", label: `Employment & Education (${countReportedInSections(["employment", "education"])})` },
    { id: "skills_ext", label: `Life Skills & Ext. Referrals (${countReportedInSections(["life_skills", "external_referrals"])})` },
    { id: "supports", label: `Food, Finance & Transport (${countReportedInSections(["food_security", "financial_support", "transportation"])})` },
    { id: "mgmt_culture", label: `Case Mgmt & Culture (${countReportedInSections(["case_management", "cultural_mentorship"])})` },
    { id: "summary", label: "Summary, Files & Sign-off" },
  ];

  return (
    <div className="space-y-4 w-full min-w-0 max-w-full overflow-x-hidden">
      {/* Status & Version Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-muted/40 border border-border rounded-xl p-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Badge variant={status === "SUBMITTED" ? "default" : status === "NEEDS_REVISION" ? "destructive" : "secondary"}>
            {status}
          </Badge>
          <Badge variant="outline">Version v{version}</Badge>
          <span className="text-muted-foreground">
            Aggregate program statistics only — separated from individual client case records.
          </span>
        </div>
        <div className="flex items-center gap-2">
          {currentReportId && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                postMajorityReportsApi.downloadCsv(
                  currentReportId,
                  `crbcl-post-majority-${form.period_and_staff.reporting_year}-${form.period_and_staff.reporting_month}.csv`
                )
              }
              className="h-7 text-xs gap-1"
            >
              <Download className="w-3.5 h-3.5" /> CSV
            </Button>
          )}
          <Button type="button" size="sm" variant="outline" onClick={handleExportPdf} className="h-7 text-xs gap-1">
            <Download className="w-3.5 h-3.5" /> PDF
          </Button>
          {revisionHistory.length > 0 && (
            <Button type="button" size="sm" variant="ghost" onClick={() => setShowHistory((v) => !v)} className="h-7 text-xs gap-1">
              <History className="w-3.5 h-3.5" /> History ({revisionHistory.length})
            </Button>
          )}
        </div>
      </div>

      {/* Advisory Consistency Flags */}
      {consistencyWarnings.length > 0 && (
        <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs space-y-1">
          <div className="font-semibold text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4" /> Advisory Consistency Review (Non-Blocking)
          </div>
          <ul className="list-disc pl-5 text-muted-foreground space-y-0.5">
            {consistencyWarnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Audited Revision History Drawer */}
      {showHistory && revisionHistory.length > 0 && (
        <div className="p-3 rounded-xl border border-border bg-card space-y-2 text-xs">
          <div className="font-semibold text-foreground">Audited Revision & Correction Log</div>
          <div className="divide-y divide-border max-h-40 overflow-y-auto">
            {revisionHistory
              .slice()
              .reverse()
              .map((rev, idx) => (
                <div key={idx} className="py-1.5 flex flex-wrap items-center justify-between gap-2">
                  <span>
                    <strong>v{rev.version}</strong> • {rev.action} ({rev.status}) by <strong>{rev.actor_name}</strong>
                    {rev.reason ? ` — "${rev.reason}"` : ""}
                  </span>
                  <span className="text-muted-foreground">{rev.timestamp ? new Date(rev.timestamp).toLocaleString() : ""}</span>
                </div>
              ))}
          </div>
        </div>
      )}

      {/* Workflow Governance Status Banners */}
      {status === "APPROVED" && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-start gap-2">
              <Lock className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-emerald-700 dark:text-emerald-300">Final Approved Report — Locked</p>
                <p className="text-muted-foreground">
                  Approved by <strong>{approvedByName || "Supervisor"}</strong>
                  {approvedAt ? ` on ${new Date(approvedAt).toLocaleString()}` : ""}. Edits are locked. If a correction is required, submit a correction approval request to a supervisor or higher.
                </p>
              </div>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setCorrectionPromptOpen((v) => !v)}
              className="h-7 text-xs gap-1.5 border-emerald-500/40"
            >
              <LockOpen className="w-3.5 h-3.5" /> Request Correction Approval
            </Button>
          </div>
          {correctionPromptOpen && (
            <form onSubmit={handleRequestCorrection} className="flex flex-col sm:flex-row gap-2 pt-1 border-t border-emerald-500/20">
              <Input
                value={correctionRequestReason}
                onChange={(e) => setCorrectionRequestReason(e.target.value)}
                placeholder="Explain what needs correction and why..."
                className="h-8 text-xs flex-1"
                required
              />
              <Button type="submit" size="sm" disabled={actingDecision} className="h-8 text-xs gap-1">
                {actingDecision ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                Submit Correction Request
              </Button>
            </form>
          )}
        </div>
      )}

      {status === "CORRECTION_REQUESTED" && (
        <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/35 text-xs flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2">
            <ShieldAlert className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-amber-700 dark:text-amber-300">
                Correction Approval Pending — Locked Until Approved
              </p>
              <p className="text-muted-foreground">
                Requested by <strong>{correctionRequest?.requested_by_name || "Staff"}</strong>
                {correctionRequest?.reason ? `: "${correctionRequest.reason}"` : "."}
              </p>
            </div>
          </div>
          {canReview && (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                disabled={actingDecision}
                onClick={() => handleSupervisorDecision("APPROVE_CORRECTION", true)}
                className="h-7 text-xs gap-1"
              >
                <LockOpen className="w-3.5 h-3.5" /> Approve Correction (Unlock)
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={actingDecision}
                onClick={() => handleSupervisorDecision("DECLINE_CORRECTION", true)}
                className="h-7 text-xs gap-1"
              >
                <XCircle className="w-3.5 h-3.5" /> Decline (Keep Final)
              </Button>
            </div>
          )}
        </div>
      )}

      {status === "SUBMITTED" && (
        <div className="p-3.5 rounded-xl bg-blue-500/10 border border-blue-500/30 text-xs flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2">
            <Lock className="w-4 h-4 text-blue-500 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-blue-700 dark:text-blue-300">
                Submitted — Awaiting Supervisor or Higher Approval
              </p>
              <p className="text-muted-foreground">
                Report is locked during review. Once a supervisor or higher approves, it becomes final.
              </p>
            </div>
          </div>
          {canReview && (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                disabled={actingDecision}
                onClick={() => handleSupervisorDecision("APPROVE", true)}
                className="h-7 text-xs gap-1 bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                <CheckCircle2 className="w-3.5 h-3.5" /> Approve Report (Final)
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={actingDecision}
                onClick={() => handleSupervisorDecision("RETURN_FOR_REVISION", true)}
                className="h-7 text-xs gap-1"
              >
                Return for Revision
              </Button>
            </div>
          )}
        </div>
      )}

      {status === "CORRECTION_APPROVED" && (
        <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/35 text-xs flex items-start gap-2">
          <LockOpen className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold text-amber-700 dark:text-amber-300">
              Correction Approved — Unlocked for Editing
            </p>
            <p className="text-muted-foreground">
              Make the approved corrections across the form, optionally add a correction note on the Sign-off tab, and click <strong>Resubmit for Approval</strong> when ready.
            </p>
          </div>
        </div>
      )}

      {status === "NEEDS_REVISION" && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold text-rose-700 dark:text-rose-300">Returned for Revision</p>
            <p className="text-muted-foreground">Review supervisor feedback in Revision History, update the figures, and resubmit for approval.</p>
          </div>
        </div>
      )}

      {/* Navigation Tabs with Dedicated Horizontal Scroll Below */}
      <div className="flex items-center gap-1 border-b border-border pb-1 w-full min-w-0">
        <button
          type="button"
          onClick={() => scrollTabs(-200)}
          aria-label="Scroll tabs left"
          className="h-7 w-7 shrink-0 rounded-md border border-border bg-muted/40 hover:bg-muted flex items-center justify-center text-muted-foreground hover:text-foreground mb-1"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <div
          ref={tabsScrollRef}
          className="flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto pb-1.5"
        >
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`pb-2 pt-1 px-3 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === tab.id
                  ? "border-primary text-primary font-semibold"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => scrollTabs(200)}
          aria-label="Scroll tabs right"
          className="h-7 w-7 shrink-0 rounded-md border border-border bg-muted/40 hover:bg-muted flex items-center justify-center text-muted-foreground hover:text-foreground mb-1"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      <FormLockContext.Provider value={isLocked}>
      <fieldset disabled={isLocked} className="space-y-4 min-w-0 w-full max-w-full border-0 p-0 m-0">
      {/* TAB 1: Sections 1 & 2 */}
      {activeTab === "caseload" && (
        <div className="space-y-5">
          <div className="space-y-3">
            <h4 className="text-sm font-semibold text-foreground">1. Reporting Month & Staff Submission Details</h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 bg-muted/30 rounded-xl border border-border">
              <div>
                <Label className="text-xs">Reporting Month *</Label>
                <Select
                  disabled={isLocked}
                  value={String(form.period_and_staff.reporting_month)}
                  onValueChange={(v) => updateField("period_and_staff", "reporting_month", Number(v))}
                >
                  <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {MONTH_OPTIONS.map((m) => (
                      <SelectItem key={m.value} value={String(m.value)}>{m.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs">Reporting Year *</Label>
                <Select
                  disabled={isLocked}
                  value={String(form.period_and_staff.reporting_year)}
                  onValueChange={(v) => updateField("period_and_staff", "reporting_year", Number(v))}
                >
                  <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {[2025, 2026, 2027, 2028].map((y) => (
                      <SelectItem key={y} value={String(y)}>{y}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs">Reporting Cutoff Date</Label>
                <Input
                  type="date"
                  value={form.period_and_staff.reporting_cutoff_date || ""}
                  onChange={(e) => updateField("period_and_staff", "reporting_cutoff_date", e.target.value)}
                  className="h-8 text-xs"
                />
              </div>
              <div>
                <Label className="text-xs">Reporting Staff Name *</Label>
                <Input
                  value={form.period_and_staff.staff_name}
                  onChange={(e) => updateField("period_and_staff", "staff_name", e.target.value)}
                  className="h-8 text-xs"
                />
              </div>
              <div>
                <Label className="text-xs">Staff Position / Role</Label>
                <Input
                  value={form.period_and_staff.staff_position}
                  onChange={(e) => updateField("period_and_staff", "staff_position", e.target.value)}
                  placeholder="e.g. Young Adulthood Caseworker"
                  className="h-8 text-xs"
                />
              </div>
              <div>
                <Label className="text-xs">Submission Date</Label>
                <Input
                  type="date"
                  value={form.period_and_staff.submission_date || ""}
                  onChange={(e) => updateField("period_and_staff", "submission_date", e.target.value)}
                  className="h-8 text-xs"
                />
              </div>
            </div>
          </div>

          <div className="space-y-3">
            <h4 className="text-sm font-semibold text-foreground">2. Caseload Count & Active-Case Count</h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <MetricCountInput label="Total Caseload Count" metric={form.caseload.total_caseload_count} onChange={(v) => updateField("caseload", "total_caseload_count", v)} />
              <MetricCountInput label="Active Cases Count" metric={form.caseload.active_cases_count} onChange={(v) => updateField("caseload", "active_cases_count", v)} />
              <MetricCountInput label="New Intakes This Month" metric={form.caseload.new_intakes_count} onChange={(v) => updateField("caseload", "new_intakes_count", v)} />
              <MetricCountInput label="Transitions / Graduations" metric={form.caseload.transitions_graduations_count} onChange={(v) => updateField("caseload", "transitions_graduations_count", v)} />
              <MetricCountInput label="Cases Closed This Month" metric={form.caseload.cases_closed_count} onChange={(v) => updateField("caseload", "cases_closed_count", v)} />
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Sections 3 & 4 */}
      {activeTab === "referrals_housing" && (
        <div className="space-y-5">
          <div className="space-y-3">
            <h4 className="text-sm font-semibold text-foreground">3. New Referrals & Referral-Source Categories</h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <MetricCountInput label="Total New Referrals" metric={form.new_referrals.new_referrals_total} onChange={(v) => updateField("new_referrals", "new_referrals_total", v)} />
              <MetricCountInput label="Self-Referral" metric={form.new_referrals.self_referral} onChange={(v) => updateField("new_referrals", "self_referral", v)} />
              <MetricCountInput label="Internal CRBCL Transfer" metric={form.new_referrals.internal_crbcl_transfer} onChange={(v) => updateField("new_referrals", "internal_crbcl_transfer", v)} />
              <MetricCountInput label="Child Welfare / MSS Agency" metric={form.new_referrals.child_welfare_agency} onChange={(v) => updateField("new_referrals", "child_welfare_agency", v)} />
              <MetricCountInput label="First Nation / Band Office" metric={form.new_referrals.first_nation_band} onChange={(v) => updateField("new_referrals", "first_nation_band", v)} />
              <MetricCountInput label="School / Post-Secondary" metric={form.new_referrals.school_post_secondary} onChange={(v) => updateField("new_referrals", "school_post_secondary", v)} />
              <MetricCountInput label="Community Partner" metric={form.new_referrals.community_partner} onChange={(v) => updateField("new_referrals", "community_partner", v)} />
              <MetricCountInput label="Family / Kinship Referral" metric={form.new_referrals.family_kinship_referral} onChange={(v) => updateField("new_referrals", "family_kinship_referral", v)} />
              <MetricCountInput label="Other Referral Source" metric={form.new_referrals.other_referral_source} onChange={(v) => updateField("new_referrals", "other_referral_source", v)} />
            </div>
            <div>
              <Label className="text-xs">Referral Source Category Notes (Non-Identifying)</Label>
              <Input
                value={form.new_referrals.notes}
                onChange={(e) => updateField("new_referrals", "notes", e.target.value)}
                placeholder="Aggregate trend notes only..."
                className="text-xs mt-1"
              />
            </div>
          </div>

          <div className="space-y-3">
            <h4 className="text-sm font-semibold text-foreground">4. Housing Stability & Location Categories</h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <MetricCountInput label="Independent Market Housing" metric={form.housing.independent_market_housing} onChange={(v) => updateField("housing", "independent_market_housing", v)} />
              <MetricCountInput label="Transitional / Supportive Housing" metric={form.housing.transitional_supportive_housing} onChange={(v) => updateField("housing", "transitional_supportive_housing", v)} />
              <MetricCountInput label="Family / Kinship Living" metric={form.housing.family_kinship_living} onChange={(v) => updateField("housing", "family_kinship_living", v)} />
              <MetricCountInput label="Post-Secondary Residence" metric={form.housing.post_secondary_residence} onChange={(v) => updateField("housing", "post_secondary_residence", v)} />
              <MetricCountInput label="Housing At-Risk / Precarious" metric={form.housing.housing_at_risk_precarious} onChange={(v) => updateField("housing", "housing_at_risk_precarious", v)} />
              <MetricCountInput label="Emergency Shelter / Unhoused" metric={form.housing.emergency_shelter_unhoused} onChange={(v) => updateField("housing", "emergency_shelter_unhoused", v)} />
              <MetricCountInput label="Other Housing Stability" metric={form.housing.other_housing_stability} onChange={(v) => updateField("housing", "other_housing_stability", v)} />
              <MetricCountInput label="Location: On-Reserve Community" metric={form.housing.on_reserve_community} onChange={(v) => updateField("housing", "on_reserve_community", v)} />
              <MetricCountInput label="Location: Urban In-Province" metric={form.housing.urban_in_province} onChange={(v) => updateField("housing", "urban_in_province", v)} />
              <MetricCountInput label="Location: Rural In-Province" metric={form.housing.rural_in_province} onChange={(v) => updateField("housing", "rural_in_province", v)} />
              <MetricCountInput label="Location: Out-of-Province" metric={form.housing.out_of_province} onChange={(v) => updateField("housing", "out_of_province", v)} />
              <MetricCountInput label="Location: Unknown / Transient" metric={form.housing.location_unknown_or_transient} onChange={(v) => updateField("housing", "location_unknown_or_transient", v)} />
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: Sections 5 & 6 */}
      {activeTab === "emp_edu" && (
        <div className="space-y-5">
          <div className="space-y-3">
            <h4 className="text-sm font-semibold text-foreground">5. Employment & Job-Support Activity</h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <MetricCountInput label="Employed (Full-Time)" metric={form.employment.employed_full_time} onChange={(v) => updateField("employment", "employed_full_time", v)} />
              <MetricCountInput label="Employed (Part-Time / Casual)" metric={form.employment.employed_part_time_casual} onChange={(v) => updateField("employment", "employed_part_time_casual", v)} />
              <MetricCountInput label="Actively Seeking Employment" metric={form.employment.actively_seeking_employment} onChange={(v) => updateField("employment", "actively_seeking_employment", v)} />
              <MetricCountInput label="Resume & Interview Prep Sessions" metric={form.employment.resume_interview_prep_sessions} onChange={(v) => updateField("employment", "resume_interview_prep_sessions", v)} />
              <MetricCountInput label="Job Placements Secured" metric={form.employment.job_placements_secured} onChange={(v) => updateField("employment", "job_placements_secured", v)} />
              <MetricCountInput label="Employment Program Referrals" metric={form.employment.employment_program_referrals} onChange={(v) => updateField("employment", "employment_program_referrals", v)} />
            </div>
          </div>

          <div className="space-y-3">
            <h4 className="text-sm font-semibold text-foreground">6. Education & Training Activity</h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <MetricCountInput label="High School / Adult Basic Ed (GED)" metric={form.education.high_school_ged_enrolled} onChange={(v) => updateField("education", "high_school_ged_enrolled", v)} />
              <MetricCountInput label="Post-Secondary / University" metric={form.education.post_secondary_enrolled} onChange={(v) => updateField("education", "post_secondary_enrolled", v)} />
              <MetricCountInput label="Vocational / Trades Training" metric={form.education.vocational_trades_enrolled} onChange={(v) => updateField("education", "vocational_trades_enrolled", v)} />
              <MetricCountInput label="Tutoring & Academic Supports" metric={form.education.tutoring_academic_supports} onChange={(v) => updateField("education", "tutoring_academic_supports", v)} />
              <MetricCountInput label="Education Completions / Milestones" metric={form.education.education_completions_milestones} onChange={(v) => updateField("education", "education_completions_milestones", v)} />
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: Sections 7 & 8 */}
      {activeTab === "skills_ext" && (
        <div className="space-y-5">
          <div className="space-y-3">
            <h4 className="text-sm font-semibold text-foreground">7. Life-Skills Participation & Support Categories</h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <MetricCountInput label="Total Life-Skills Sessions" metric={form.life_skills.life_skills_sessions_total} onChange={(v) => updateField("life_skills", "life_skills_sessions_total", v)} />
              <MetricCountInput label="Budgeting & Financial Literacy" metric={form.life_skills.budgeting_financial_literacy} onChange={(v) => updateField("life_skills", "budgeting_financial_literacy", v)} />
              <MetricCountInput label="ID & Vital Documents Assisted" metric={form.life_skills.id_vital_documents_assisted} onChange={(v) => updateField("life_skills", "id_vital_documents_assisted", v)} />
              <MetricCountInput label="Driver Licensing Preparation" metric={form.life_skills.driver_licensing_prep} onChange={(v) => updateField("life_skills", "driver_licensing_prep", v)} />
              <MetricCountInput label="Independent Living / Home Mgmt" metric={form.life_skills.independent_living_cooking_home} onChange={(v) => updateField("life_skills", "independent_living_cooking_home", v)} />
              <MetricCountInput label="Parenting & Family Life Skills" metric={form.life_skills.parenting_family_skills} onChange={(v) => updateField("life_skills", "parenting_family_skills", v)} />
              <MetricCountInput label="Wellness & Self-Advocacy" metric={form.life_skills.wellness_self_advocacy} onChange={(v) => updateField("life_skills", "wellness_self_advocacy", v)} />
            </div>
          </div>

          <div className="space-y-3">
            <h4 className="text-sm font-semibold text-foreground">8. External Referral Counts & Outcome Categories</h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <MetricCountInput label="Total External Referrals" metric={form.external_referrals.external_referrals_total} onChange={(v) => updateField("external_referrals", "external_referrals_total", v)} />
              <MetricCountInput label="Health & Medical Referrals" metric={form.external_referrals.health_medical_referrals} onChange={(v) => updateField("external_referrals", "health_medical_referrals", v)} />
              <MetricCountInput label="Mental Health & Addictions Referrals" metric={form.external_referrals.mental_health_addictions_referrals} onChange={(v) => updateField("external_referrals", "mental_health_addictions_referrals", v)} />
              <MetricCountInput label="Housing Authority Referrals" metric={form.external_referrals.housing_authority_referrals} onChange={(v) => updateField("external_referrals", "housing_authority_referrals", v)} />
              <MetricCountInput label="Legal & Advocacy Referrals" metric={form.external_referrals.legal_advocacy_referrals} onChange={(v) => updateField("external_referrals", "legal_advocacy_referrals", v)} />
              <MetricCountInput label="Income Assistance Referrals" metric={form.external_referrals.income_assistance_referrals} onChange={(v) => updateField("external_referrals", "income_assistance_referrals", v)} />
              <MetricCountInput label="Outcome: Connected / Receiving Service" metric={form.external_referrals.outcome_connected_receiving_service} onChange={(v) => updateField("external_referrals", "outcome_connected_receiving_service", v)} />
              <MetricCountInput label="Outcome: Waitlisted" metric={form.external_referrals.outcome_waitlisted} onChange={(v) => updateField("external_referrals", "outcome_waitlisted", v)} />
              <MetricCountInput label="Outcome: Pending Follow-Up" metric={form.external_referrals.outcome_pending_follow_up} onChange={(v) => updateField("external_referrals", "outcome_pending_follow_up", v)} />
              <MetricCountInput label="Outcome: Declined / Unable to Connect" metric={form.external_referrals.outcome_declined_or_unable} onChange={(v) => updateField("external_referrals", "outcome_declined_or_unable", v)} />
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: Sections 9, 10 & 11 */}
      {activeTab === "supports" && (
        <div className="space-y-5">
          <div className="space-y-3">
            <h4 className="text-sm font-semibold text-foreground">9. Food-Security Supports</h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <MetricCountInput label="Food Hampers Provided" metric={form.food_security.food_hampers_provided} onChange={(v) => updateField("food_security", "food_hampers_provided", v)} />
              <MetricCountInput label="Grocery Vouchers / Gift Cards" metric={form.food_security.grocery_vouchers_cards} onChange={(v) => updateField("food_security", "grocery_vouchers_cards", v)} />
              <MetricCountInput label="Community Meal Programs" metric={form.food_security.community_meal_programs} onChange={(v) => updateField("food_security", "community_meal_programs", v)} />
              <MetricCountInput label="Emergency Food Supports" metric={form.food_security.emergency_food_supports} onChange={(v) => updateField("food_security", "emergency_food_supports", v)} />
            </div>
          </div>

          <div className="space-y-3">
            <h4 className="text-sm font-semibold text-foreground">10. Financial-Support Categories (Counts)</h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <MetricCountInput label="Financial Grants Issued" metric={form.financial_support.financial_grants_issued_count} onChange={(v) => updateField("financial_support", "financial_grants_issued_count", v)} />
              <MetricCountInput label="Rent & Damage Deposit Supports" metric={form.financial_support.rent_damage_deposit_supports} onChange={(v) => updateField("financial_support", "rent_damage_deposit_supports", v)} />
              <MetricCountInput label="Utilities & Phone Supports" metric={form.financial_support.utilities_phone_supports} onChange={(v) => updateField("financial_support", "utilities_phone_supports", v)} />
              <MetricCountInput label="Education Bursary / Supplies" metric={form.financial_support.education_bursary_supplies_supports} onChange={(v) => updateField("financial_support", "education_bursary_supplies_supports", v)} />
              <MetricCountInput label="Clothing & Household Essentials" metric={form.financial_support.clothing_household_essentials} onChange={(v) => updateField("financial_support", "clothing_household_essentials", v)} />
              <MetricCountInput label="Emergency Financial Assistance" metric={form.financial_support.emergency_financial_assistance} onChange={(v) => updateField("financial_support", "emergency_financial_assistance", v)} />
            </div>
          </div>

          <div className="space-y-3">
            <h4 className="text-sm font-semibold text-foreground">11. Transportation Supports</h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <MetricCountInput label="Bus / Transit Passes" metric={form.transportation.bus_transit_passes_provided} onChange={(v) => updateField("transportation", "bus_transit_passes_provided", v)} />
              <MetricCountInput label="Staff Direct Rides" metric={form.transportation.staff_direct_rides_provided} onChange={(v) => updateField("transportation", "staff_direct_rides_provided", v)} />
              <MetricCountInput label="Fuel / Mileage Vouchers" metric={form.transportation.fuel_mileage_vouchers} onChange={(v) => updateField("transportation", "fuel_mileage_vouchers", v)} />
              <MetricCountInput label="Intercity Travel Assistance" metric={form.transportation.intercity_travel_assistance} onChange={(v) => updateField("transportation", "intercity_travel_assistance", v)} />
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: Sections 12 & 13 */}
      {activeTab === "mgmt_culture" && (
        <div className="space-y-5">
          <div className="space-y-3">
            <h4 className="text-sm font-semibold text-foreground">12. Case-Management Activity Counts</h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <MetricCountInput label="In-Person Visits" metric={form.case_management.in_person_visits_count} onChange={(v) => updateField("case_management", "in_person_visits_count", v)} />
              <MetricCountInput label="Phone / Video Contacts" metric={form.case_management.phone_video_contacts_count} onChange={(v) => updateField("case_management", "phone_video_contacts_count", v)} />
              <MetricCountInput label="Text / Email Contacts" metric={form.case_management.text_email_contacts_count} onChange={(v) => updateField("case_management", "text_email_contacts_count", v)} />
              <MetricCountInput label="Case Conferences / Staffings" metric={form.case_management.case_conferences_staffings_count} onChange={(v) => updateField("case_management", "case_conferences_staffings_count", v)} />
              <MetricCountInput label="Transition Plans Created / Updated" metric={form.case_management.transition_plans_created_or_updated} onChange={(v) => updateField("case_management", "transition_plans_created_or_updated", v)} />
              <MetricCountInput label="Safety / Crisis Interventions" metric={form.case_management.safety_or_crisis_interventions_count} onChange={(v) => updateField("case_management", "safety_or_crisis_interventions_count", v)} />
            </div>
          </div>

          <div className="space-y-3">
            <h4 className="text-sm font-semibold text-foreground">13. Cultural Connection & Mentorship Activity</h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <MetricCountInput label="Cultural Events & Ceremonies" metric={form.cultural_mentorship.cultural_events_ceremonies_attended} onChange={(v) => updateField("cultural_mentorship", "cultural_events_ceremonies_attended", v)} />
              <MetricCountInput label="Elder Mentorship Connections" metric={form.cultural_mentorship.elder_mentorship_connections} onChange={(v) => updateField("cultural_mentorship", "elder_mentorship_connections", v)} />
              <MetricCountInput label="Land-Based Activities" metric={form.cultural_mentorship.land_based_activities_count} onChange={(v) => updateField("cultural_mentorship", "land_based_activities_count", v)} />
              <MetricCountInput label="Language & Heritage Sessions" metric={form.cultural_mentorship.language_heritage_sessions} onChange={(v) => updateField("cultural_mentorship", "language_heritage_sessions", v)} />
              <MetricCountInput label="Peer Mentorship Group Sessions" metric={form.cultural_mentorship.peer_mentorship_group_sessions} onChange={(v) => updateField("cultural_mentorship", "peer_mentorship_group_sessions", v)} />
            </div>
          </div>
        </div>
      )}

      {/* TAB 7: Sections 14 & 15 + Attachments */}
      {activeTab === "summary" && (
        <div className="space-y-5">
          <div className="p-3.5 rounded-xl bg-blue-500/10 border border-blue-500/25 text-xs space-y-1">
            <p className="font-semibold text-foreground">Privacy & Case-Record Separation Notice</p>
            <p className="text-muted-foreground">
              Enter aggregate program summaries only. Do <strong>not</strong> enter client names, initials, birthdates, health diagnoses, or legal case narratives here — record client-specific events in the authorized individual Case Record.
            </p>
          </div>

          <div className="space-y-3">
            <h4 className="text-sm font-semibold text-foreground">14. Overall Summary, Successes, Challenges & Comments</h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Overall Monthly Summary</Label>
                <Textarea rows={3} value={form.summary.overall_summary} onChange={(e) => updateField("summary", "overall_summary", e.target.value)} placeholder="Non-identifying overview of monthly service trends..." />
              </div>
              <div>
                <Label className="text-xs">Key Program Successes</Label>
                <Textarea rows={3} value={form.summary.key_successes} onChange={(e) => updateField("summary", "key_successes", e.target.value)} placeholder="Non-identifying milestones achieved..." />
              </div>
              <div>
                <Label className="text-xs">Challenges & Systemic Gaps</Label>
                <Textarea rows={3} value={form.summary.program_challenges} onChange={(e) => updateField("summary", "program_challenges", e.target.value)} placeholder="Housing bottlenecks, waitlists, resource barriers..." />
              </div>
              <div>
                <Label className="text-xs">Additional Comments</Label>
                <Textarea rows={3} value={form.summary.additional_comments} onChange={(e) => updateField("summary", "additional_comments", e.target.value)} placeholder="Additional notes for program leadership..." />
              </div>
            </div>
          </div>

          {/* Supporting Attachments (Unparsed) */}
          <div className="p-4 rounded-xl border border-border bg-card space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <Paperclip className="w-4 h-4 text-primary" /> Supporting Attachments ({attachments.length})
              </div>
              <span className="text-[11px] text-muted-foreground">
                Supporting attachment only — files are not automatically parsed or sent to external AI/OCR.
              </span>
            </div>

            <form onSubmit={handleUploadAttachment} className="grid grid-cols-1 md:grid-cols-12 gap-2 items-end">
              <div className="md:col-span-5">
                <Input
                  type="file"
                  accept=".pdf,.docx,.xlsx,.csv,.png,.jpg,.jpeg"
                  onChange={(e) => setAttFile(e.target.files?.[0] || null)}
                  className="text-xs cursor-pointer"
                />
              </div>
              <div className="md:col-span-5">
                <Input
                  placeholder="Optional description (e.g. Monthly sign-in tallies)"
                  value={attDesc}
                  onChange={(e) => setAttDesc(e.target.value)}
                  className="text-xs"
                />
              </div>
              <div className="md:col-span-2">
                <Button type="submit" size="sm" disabled={!attFile || attUploading} className="w-full gap-1 text-xs">
                  {attUploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                  Attach
                </Button>
              </div>
            </form>

            {attachments.length > 0 && (
              <div className="divide-y divide-border border border-border rounded-lg overflow-hidden">
                {attachments.map((att) => (
                  <div key={att.id} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-medium text-foreground truncate">{att.original_filename}</p>
                      {att.description && <p className="text-muted-foreground truncate">{att.description}</p>}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button size="sm" variant="outline" asChild className="h-7 text-xs gap-1">
                        <a href={resolveDownloadUrl(att.download_url)} target="_blank" rel="noopener noreferrer">
                          <Download className="w-3 h-3" /> Download
                        </a>
                      </Button>
                      <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive" onClick={() => handleDeleteAttachment(att.id)}>
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Section 15: Staff Declaration */}
          <div className="p-4 rounded-xl bg-primary/5 border border-primary/20 space-y-3">
            <h4 className="text-sm font-semibold flex items-center gap-2 text-foreground">
              <ShieldCheck className="w-4 h-4 text-primary" /> 15. Staff Declaration & Submission Information
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Declarant Name</Label>
                <Input
                  value={form.declaration.declarant_name}
                  onChange={(e) => updateField("declaration", "declarant_name", e.target.value)}
                  className="h-8 text-xs"
                />
              </div>
              <div>
                <Label className="text-xs">Declaration Date</Label>
                <Input
                  type="date"
                  value={form.declaration.declaration_date || ""}
                  onChange={(e) => updateField("declaration", "declaration_date", e.target.value)}
                  className="h-8 text-xs"
                />
              </div>
            </div>
            <label className="flex items-start gap-2.5 text-xs cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={Boolean(form.declaration.attested)}
                onChange={(e) => updateField("declaration", "attested", e.target.checked)}
                className="mt-0.5 rounded border-border"
              />
              <span className="text-muted-foreground leading-relaxed">
                I attest that these aggregate service statistics accurately reflect Young Adulthood / Post-Majority services delivered for the selected reporting month, and contain no individual client-identifying clinical or legal narratives.
              </span>
            </label>

            <SignaturePad
              value={form.declaration.signature_data_url}
              onChange={(val) => updateField("declaration", "signature_data_url", val)}
              disabled={isLocked}
            />

            {status === "CORRECTION_APPROVED" && (
              <div className="pt-2 border-t border-primary/15 space-y-1.5">
                <Label className="text-xs flex items-center gap-1.5">
                  <LockOpen className="w-3.5 h-3.5 text-amber-500" /> Correction Note (Recorded in audit history)
                </Label>
                <Input
                  value={correctionReason}
                  onChange={(e) => setCorrectionReason(e.target.value)}
                  placeholder="Briefly summarize the approved correction made..."
                  className="h-8 text-xs"
                />
              </div>
            )}
          </div>
        </div>
      )}
      </fieldset>
      </FormLockContext.Provider>

      {/* Persistent Action Footer */}
      <div className="pt-4 border-t border-border flex flex-wrap items-center justify-between gap-2">
        {!isLocked ? (
          <Button type="button" variant="outline" size="sm" disabled={saving} onClick={() => handleSave("draft")} className="gap-1.5">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            {status === "CORRECTION_APPROVED" ? "Save Correction Draft" : "Save Draft"}
          </Button>
        ) : (
          <span className="text-xs text-muted-foreground flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5" /> Editing is locked in {status.replace(/_/g, " ")} state.
          </span>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {onClose && (
            <Button type="button" variant="ghost" size="sm" onClick={onClose}>
              Close
            </Button>
          )}
          {!isLocked && (
            <Button type="button" size="sm" disabled={saving} onClick={() => handleSave("submit")} className="gap-1.5">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              {status === "CORRECTION_APPROVED" ? "Resubmit for Approval" : "Submit for Approval"}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
