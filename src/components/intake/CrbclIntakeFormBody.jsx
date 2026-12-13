import React, { useEffect, useRef, useState } from "react";
import { CheckCircle2, Loader2, Pencil, PenTool, Plus, RotateCcw, Trash2 } from "lucide-react";
import { signaturesApi } from "@/api/signatures";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/use-toast";

export const CRBCL_GENDER_OPTIONS = [
  "Female",
  "Male",
  "Non-Binary",
  "Two-Spirit",
  "Prefer not to say",
  "Other",
];

export const CRBCL_PROVINCE_OPTIONS = [
  "Saskatchewan",
  "Alberta",
  "Manitoba",
  "British Columbia",
  "Ontario",
  "Quebec",
  "New Brunswick",
  "Nova Scotia",
  "Prince Edward Island",
  "Newfoundland and Labrador",
  "Northwest Territories",
  "Yukon",
  "Nunavut",
];

export const CRBCL_REFERRAL_SOURCES = [
  "Google/Web Search",
  "Social Media",
  "Word of Mouth",
  "Referral",
  "Other",
];

export const CRBCL_SERVICE_OPTIONS = [
  "Miyo Mahcihowin (Wholistic Wellness)",
  "Ohpikinawasowin (Early Years)",
  "Ayawawasowin (Prenatal)",
  "Awasisiwiwin (Traditional Birthing)",
  "Home Fire (Household Wellness Program)",
  "Cultural Support",
  "Eagle Nest (In-home)",
  "Young Adulthood (Post-Majority)",
  "Growing Up Well (Intervention/Advocacy)",
];

export const CRBCL_PROFESSIONALS_OPTIONS = [
  "Social Services (Child Family Services)",
  "Chief Red Bear Children's Lodge",
  "Cowessess First Nation",
  "Other",
];

export function createEmptyCrBclIntakeState(initial = null) {
  const src = initial && typeof initial === "object" ? initial : {};
  const applicant = src.applicant && typeof src.applicant === "object" ? src.applicant : {};
  const address = applicant.address && typeof applicant.address === "object" ? applicant.address : {};
  const mailingAddress =
    applicant.mailing_address && typeof applicant.mailing_address === "object"
      ? applicant.mailing_address
      : {};
  const emailVal = applicant.email || "";
  return {
    form_version: "crbcl_intake_v1",
    past_crbcl_supports: src.past_crbcl_supports || "",
    is_urgent: src.is_urgent || "",
    applicant: {
      legal_name: applicant.legal_name || "",
      gender: applicant.gender || "",
      date_of_birth: applicant.date_of_birth || "",
      band: applicant.band || "",
      status_number: applicant.status_number || "",
      health_number: applicant.health_number || "",
      phone: applicant.phone || "",
      email: emailVal,
      confirm_email: applicant.confirm_email ?? emailVal,
      relationship_to_children: applicant.relationship_to_children || "",
      address: {
        street_address: address.street_address || "",
        address_line_2: address.address_line_2 || "",
        city: address.city || "",
        province: address.province || "",
        postal_code: address.postal_code || "",
      },
      mailing_same_as_address: Boolean(applicant.mailing_same_as_address),
      mailing_address: {
        street_address: mailingAddress.street_address || "",
        address_line_2: mailingAddress.address_line_2 || "",
        city: mailingAddress.city || "",
        province: mailingAddress.province || "",
        postal_code: mailingAddress.postal_code || "",
      },
    },
    children_count: src.children_count !== undefined && src.children_count !== null ? String(src.children_count) : "0",
    children: Array.isArray(src.children) ? src.children : [],
    other_family_members: Array.isArray(src.other_family_members) ? src.other_family_members : [],
    referral_source: src.referral_source || "",
    referral_details: src.referral_details || "",
    family_history: src.family_history || "",
    selected_services: Array.isArray(src.selected_services) ? src.selected_services : [],
    requested_supports: src.requested_supports || "",
    professionals_involved: Array.isArray(src.professionals_involved) ? src.professionals_involved : [],
    professionals_details: src.professionals_details || "",
    privacy_consent: Boolean(src.privacy_consent),
    signature_data_url: src.signature_data_url || "",
  };
}

export function validateCrBclIntakeState(state, { requireSignature = true } = {}) {
  const a = state.applicant || {};
  const addr = a.address || {};
  if (!state.is_urgent) return "Please indicate whether this request is urgent.";
  if (
    !String(a.legal_name || "").trim() ||
    !a.date_of_birth ||
    !String(a.band || "").trim() ||
    !String(a.status_number || "").trim() ||
    !String(a.health_number || "").trim() ||
    !String(a.phone || "").trim()
  ) {
    return "Please complete all required personal fields in Your Information.";
  }
  if (
    !String(a.email || "").trim() ||
    !String(a.confirm_email || "").trim() ||
    String(a.email).trim().toLowerCase() !== String(a.confirm_email).trim().toLowerCase()
  ) {
    return "Please enter and confirm matching email addresses.";
  }
  if (
    !String(addr.street_address || "").trim() ||
    !String(addr.city || "").trim() ||
    !String(addr.province || "").trim() ||
    !String(addr.postal_code || "").trim()
  ) {
    return "Please complete Street Address, City/Town/Reservation, Province, and Postal Code.";
  }
  if (state.children_count === "" || Number(state.children_count) < 0) {
    return "Please enter how many children are involved.";
  }
  if (!state.referral_source) {
    return "Please select how you heard about Chief Red Bear Children's Lodge.";
  }
  if (!String(state.family_history || "").trim()) {
    return "Please complete Family History.";
  }
  if (!Array.isArray(state.selected_services) || state.selected_services.length === 0) {
    return "Please select at least one service of interest.";
  }
  if (!String(state.requested_supports || "").trim()) {
    return "Please complete Requested Supports.";
  }
  if (!state.privacy_consent) {
    return "Please check the Privacy Policy release consent box.";
  }
  if (requireSignature && !state.signature_data_url) {
    return "Please provide a signature before submitting.";
  }
  return null;
}

export function buildCrBclIntakePayload(state) {
  const a = state.applicant || {};
  const addr = a.address || {};
  const mailSame = Boolean(a.mailing_same_as_address);
  const mailAddr = a.mailing_address || {};
  const normalizedAddress = {
    street_address: String(addr.street_address || "").trim(),
    address_line_2: String(addr.address_line_2 || "").trim() || null,
    city: String(addr.city || "").trim(),
    province: addr.province || "",
    postal_code: String(addr.postal_code || "").trim(),
  };
  const normalizedMailing = mailSame
    ? { ...normalizedAddress }
    : {
        street_address: String(mailAddr.street_address || "").trim(),
        address_line_2: String(mailAddr.address_line_2 || "").trim() || null,
        city: String(mailAddr.city || "").trim(),
        province: mailAddr.province || "",
        postal_code: String(mailAddr.postal_code || "").trim(),
      };
  return {
    form_version: "crbcl_intake_v1",
    past_crbcl_supports: state.past_crbcl_supports || null,
    is_urgent: state.is_urgent,
    applicant: {
      legal_name: String(a.legal_name || "").trim(),
      gender: a.gender || null,
      date_of_birth: a.date_of_birth || "",
      band: String(a.band || "").trim(),
      status_number: String(a.status_number || "").trim(),
      health_number: String(a.health_number || "").trim(),
      phone: String(a.phone || "").trim(),
      email: String(a.email || "").trim(),
      relationship_to_children: String(a.relationship_to_children || "").trim() || null,
      address: normalizedAddress,
      mailing_same_as_address: mailSame,
      mailing_address: normalizedMailing,
    },
    children_count: Number(state.children_count || 0),
    children: state.children || [],
    other_family_members: state.other_family_members || [],
    referral_source: state.referral_source || "",
    referral_details: String(state.referral_details || "").trim() || null,
    family_history: String(state.family_history || "").trim(),
    selected_services: state.selected_services || [],
    requested_supports: String(state.requested_supports || "").trim(),
    professionals_involved: state.professionals_involved || [],
    professionals_details: String(state.professionals_details || "").trim() || null,
    privacy_consent: Boolean(state.privacy_consent),
    signature_data_url: state.signature_data_url || "",
  };
}

export function IntakeSignaturePad({ value, onChange, allowSavedSignature = false }) {
  const { toast } = useToast();
  const canvasRef = useRef(null);
  const drawingRef = useRef(false);
  const hasDrawnRef = useRef(false);
  const movedRef = useRef(false);
  const [savedSig, setSavedSig] = useState(null);
  const [loadingSaved, setLoadingSaved] = useState(false);

  useEffect(() => {
    if (!allowSavedSignature) return;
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
  }, [allowSavedSignature]);

  const drawBackdrop = (ctx, width, height) => {
    ctx.save();
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(20, height - 30);
    ctx.lineTo(width - 20, height - 30);
    ctx.stroke();
    ctx.restore();
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    drawBackdrop(ctx, canvas.width, canvas.height);

    if (value && typeof value === "string" && value.startsWith("data:image/")) {
      const img = new Image();
      img.onload = () => {
        drawBackdrop(ctx, canvas.width, canvas.height);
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
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture?.(e.pointerId);
    const ctx = canvas.getContext("2d");
    const { x, y } = getCoords(e);
    drawingRef.current = true;
    movedRef.current = false;
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 2.4;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(x, y);
  };

  const handlePointerMove = (e) => {
    if (!drawingRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const { x, y } = getCoords(e);
    movedRef.current = true;
    hasDrawnRef.current = true;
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
    if (movedRef.current && hasDrawnRef.current && onChange) {
      onChange(canvas.toDataURL("image/png"));
    }
    movedRef.current = false;
  };

  const handleClear = () => {
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext("2d");
      drawBackdrop(ctx, canvas.width, canvas.height);
    }
    hasDrawnRef.current = false;
    movedRef.current = false;
    if (onChange) onChange("");
  };

  const handleUseSaved = async () => {
    const cachedUrl =
      savedSig?.can_use_saved && (savedSig?.approved_data_url || savedSig?.data_url);
    if (cachedUrl) {
      onChange?.(cachedUrl);
      toast({ title: "Saved Signature Applied" });
      return;
    }

    setLoadingSaved(true);
    try {
      const fresh = await signaturesApi.getMySignature();
      setSavedSig(fresh);
      const freshUrl =
        fresh?.can_use_saved && (fresh?.approved_data_url || fresh?.data_url);
      if (freshUrl) {
        onChange?.(freshUrl);
        toast({ title: "Saved Signature Applied" });
      } else if (fresh?.status === "PENDING") {
        toast({
          variant: "destructive",
          title: "Signature Pending Approval",
          description: "Your saved signature is awaiting IT Administrator approval.",
        });
      } else if (fresh?.status === "DECLINED") {
        toast({
          variant: "destructive",
          title: "Signature Declined",
          description: "Update your signature in My Profile → Signature.",
        });
      } else {
        toast({
          variant: "destructive",
          title: "No Saved Signature",
          description: "Save a signature in My Profile → Signature first.",
        });
      }
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Failed to load signature",
        description: err?.message || "Could not retrieve your saved signature.",
      });
    } finally {
      setLoadingSaved(false);
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-end gap-2">
        {allowSavedSignature && savedSig?.status === "PENDING" && (
          <span className="text-[11px] px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 border border-amber-200 font-medium">
            Pending Approval
          </span>
        )}
        {allowSavedSignature && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={loadingSaved}
            onClick={handleUseSaved}
            className="h-7 px-2.5 text-xs border-emerald-500/40 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 gap-1"
          >
            {loadingSaved ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <CheckCircle2 className="w-3 h-3" />
            )}
            Use My Saved Signature
          </Button>
        )}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={handleClear}
          className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground gap-1"
        >
          <RotateCcw className="w-3 h-3" /> Clear
        </Button>
      </div>

      <div
        className={`relative rounded-xl border-2 overflow-hidden bg-white ${
          value ? "border-emerald-500/50" : "border-dashed border-border"
        }`}
      >
        <canvas
          ref={canvasRef}
          width={600}
          height={160}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishStroke}
          onPointerCancel={finishStroke}
          className="w-full h-[150px] block select-none cursor-crosshair"
          style={{ touchAction: "none" }}
        />
        {!value && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs text-slate-400">
            Sign above the line
          </div>
        )}
      </div>
    </div>
  );
}

export default function CrbclIntakeFormBody({
  value,
  onChange,
  allowSavedSignature = false,
  required = true,
  hideConsentAndSignature = false,
  beforeConsentSlot = null,
  footerSlot = null,
  applicantSignatureReadOnlyUrl = null,
  staffSignatureValue = "",
  onStaffSignatureChange = null,
  requireStaffSignature = false,
}) {
  const { toast } = useToast();
  const state = value;

  const setField = (updater) => {
    onChange((prev) => (typeof updater === "function" ? updater(prev) : { ...prev, ...updater }));
  };

  const setApplicantField = (field, val) => {
    setField((prev) => ({
      ...prev,
      applicant: {
        ...prev.applicant,
        [field]: val,
      },
    }));
  };

  const setAddressField = (field, val) => {
    setField((prev) => ({
      ...prev,
      applicant: {
        ...prev.applicant,
        address: {
          ...prev.applicant.address,
          [field]: val,
        },
      },
    }));
  };

  const setMailingAddressField = (field, val) => {
    setField((prev) => ({
      ...prev,
      applicant: {
        ...prev.applicant,
        mailing_address: {
          ...(prev.applicant.mailing_address || {}),
          [field]: val,
        },
      },
    }));
  };

  const [childDialogOpen, setChildDialogOpen] = useState(false);
  const [editingChildIndex, setEditingChildIndex] = useState(null);
  const [childDraft, setChildDraft] = useState({
    legal_name: "",
    date_of_birth: "",
    gender: "",
    band: "",
    status_number: "",
    health_number: "",
  });

  const [memberDialogOpen, setMemberDialogOpen] = useState(false);
  const [editingMemberIndex, setEditingMemberIndex] = useState(null);
  const [memberDraft, setMemberDraft] = useState({
    legal_name: "",
    date_of_birth: "",
    relationship_to_child: "",
    band: "",
    phone: "",
  });

  const openAddChild = () => {
    setEditingChildIndex(null);
    setChildDraft({
      legal_name: "",
      date_of_birth: "",
      gender: "",
      band: "",
      status_number: "",
      health_number: "",
    });
    setChildDialogOpen(true);
  };

  const openEditChild = (idx) => {
    setEditingChildIndex(idx);
    setChildDraft({ ...state.children[idx] });
    setChildDialogOpen(true);
  };

  const saveChild = () => {
    if (!childDraft.legal_name.trim()) {
      toast({
        variant: "destructive",
        title: "Legal Name required",
        description: "Please enter the child's full legal name.",
      });
      return;
    }
    const next = [...state.children];
    if (editingChildIndex !== null) {
      next[editingChildIndex] = { ...childDraft, legal_name: childDraft.legal_name.trim() };
    } else {
      next.push({ ...childDraft, legal_name: childDraft.legal_name.trim() });
    }
    setField((prev) => ({
      ...prev,
      children: next,
      children_count:
        Number(prev.children_count || 0) < next.length ? String(next.length) : prev.children_count,
    }));
    setChildDialogOpen(false);
  };

  const deleteChild = (idx) => {
    setField((prev) => ({
      ...prev,
      children: prev.children.filter((_, i) => i !== idx),
    }));
  };

  const openAddMember = () => {
    setEditingMemberIndex(null);
    setMemberDraft({
      legal_name: "",
      date_of_birth: "",
      relationship_to_child: "",
      band: "",
      phone: "",
    });
    setMemberDialogOpen(true);
  };

  const openEditMember = (idx) => {
    setEditingMemberIndex(idx);
    setMemberDraft({ ...state.other_family_members[idx] });
    setMemberDialogOpen(true);
  };

  const saveMember = () => {
    if (!memberDraft.legal_name.trim()) {
      toast({
        variant: "destructive",
        title: "Legal Name required",
        description: "Please enter the family member's full legal name.",
      });
      return;
    }
    if (!memberDraft.relationship_to_child.trim()) {
      toast({
        variant: "destructive",
        title: "Relationship required",
        description: "Please indicate the relationship to the child(ren).",
      });
      return;
    }
    const next = [...state.other_family_members];
    if (editingMemberIndex !== null) {
      next[editingMemberIndex] = {
        ...memberDraft,
        legal_name: memberDraft.legal_name.trim(),
        relationship_to_child: memberDraft.relationship_to_child.trim(),
      };
    } else {
      next.push({
        ...memberDraft,
        legal_name: memberDraft.legal_name.trim(),
        relationship_to_child: memberDraft.relationship_to_child.trim(),
      });
    }
    setField((prev) => ({ ...prev, other_family_members: next }));
    setMemberDialogOpen(false);
  };

  const deleteMember = (idx) => {
    setField((prev) => ({
      ...prev,
      other_family_members: prev.other_family_members.filter((_, i) => i !== idx),
    }));
  };

  const toggleService = (service) => {
    setField((prev) => ({
      ...prev,
      selected_services: prev.selected_services.includes(service)
        ? prev.selected_services.filter((s) => s !== service)
        : [...prev.selected_services, service],
    }));
  };

  const toggleProfessional = (prof) => {
    setField((prev) => ({
      ...prev,
      professionals_involved: prev.professionals_involved.includes(prof)
        ? prev.professionals_involved.filter((p) => p !== prof)
        : [...prev.professionals_involved, prof],
    }));
  };

  const reqMark = required ? <span className="text-destructive">*</span> : null;

  return (
    <div className="intake-light-surface space-y-6 text-[#1A1512]">
      {/* 1. Family Information */}
      <Card className="border border-[#E8E0DA] bg-white shadow-sm rounded-xl">
        <CardHeader className="pb-3 border-b border-[#EFEAE6]">
          <CardTitle className="text-base font-semibold text-[#1F1A17] border-l-4 border-[#7A1C1C] pl-2.5">Family Information</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 pt-4">
          <p className="text-xs text-muted-foreground leading-relaxed">
            In all sections, provide full legal first, middle and last names as they show on government-issued identification. If any names have been legally changed, provide the previous legal name in brackets, as shown in the example below.
          </p>

          <div className="space-y-2">
            <Label className="text-sm font-medium">
              Have you ever received supports from CRBCL in the past?
            </Label>
            <div className="flex items-center gap-6">
              {["Yes", "No"].map((opt) => (
                <label key={opt} className="inline-flex items-center gap-2 text-sm cursor-pointer">
                  <input
                    type="radio"
                    name={`pastCrBclSupports-${required}`}
                    value={opt}
                    checked={state.past_crbcl_supports === opt}
                    onChange={(e) => setField({ past_crbcl_supports: e.target.value })}
                    className="accent-primary"
                  />
                  <span>{opt}</span>
                </label>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 2. Your Information */}
      <Card className="border border-[#E8E0DA] bg-white shadow-sm rounded-xl">
        <CardHeader className="pb-3 border-b border-[#EFEAE6]">
          <CardTitle className="text-base font-semibold text-[#1F1A17] border-l-4 border-[#7A1C1C] pl-2.5">Your Information</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 pt-4">
          <div className="space-y-2">
            <Label className="text-sm font-medium">
              Is this request urgent?{reqMark}
            </Label>
            <div className="flex items-center gap-6">
              {["Yes", "No"].map((opt) => (
                <label key={opt} className="inline-flex items-center gap-2 text-sm cursor-pointer">
                  <input
                    type="radio"
                    name={`isUrgent-${required}`}
                    value={opt}
                    checked={state.is_urgent === opt}
                    onChange={(e) => setField({ is_urgent: e.target.value })}
                    className="accent-primary"
                  />
                  <span>{opt}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5 md:col-span-2">
              <Label>Legal Name{reqMark}</Label>
              <Input
                placeholder="Ex: Barbara Nicole (Stonechild) Morin"
                value={state.applicant.legal_name}
                onChange={(e) => setApplicantField("legal_name", e.target.value)}
                required={required}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Gender</Label>
              <Select
                value={state.applicant.gender}
                onValueChange={(val) => setApplicantField("gender", val)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select..." />
                </SelectTrigger>
                <SelectContent>
                  {CRBCL_GENDER_OPTIONS.map((g) => (
                    <SelectItem key={g} value={g}>
                      {g}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label>Date of Birth{reqMark}</Label>
              <Input
                type="date"
                value={state.applicant.date_of_birth}
                onChange={(e) => setApplicantField("date_of_birth", e.target.value)}
                required={required}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Band{reqMark}</Label>
              <Input
                value={state.applicant.band}
                onChange={(e) => setApplicantField("band", e.target.value)}
                required={required}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Status #{reqMark}</Label>
              <Input
                value={state.applicant.status_number}
                onChange={(e) => setApplicantField("status_number", e.target.value)}
                required={required}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Health #{reqMark}</Label>
              <Input
                value={state.applicant.health_number}
                onChange={(e) => setApplicantField("health_number", e.target.value)}
                required={required}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Phone{reqMark}</Label>
              <Input
                type="tel"
                placeholder="(306) 555-1234"
                value={state.applicant.phone}
                onChange={(e) => setApplicantField("phone", e.target.value)}
                required={required}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Email{reqMark} — Enter Email</Label>
              <Input
                type="email"
                placeholder="you@gmail.com"
                value={state.applicant.email}
                onChange={(e) => setApplicantField("email", e.target.value)}
                required={required}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Confirm Email</Label>
              <Input
                type="email"
                placeholder="you@gmail.com"
                value={state.applicant.confirm_email}
                onChange={(e) => setApplicantField("confirm_email", e.target.value)}
                required={required}
              />
            </div>

            <div className="space-y-1.5 md:col-span-2">
              <Label>Relationship to Child(ren)</Label>
              <Input
                placeholder="Mother, legal guardian, etc"
                value={state.applicant.relationship_to_children}
                onChange={(e) => setApplicantField("relationship_to_children", e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-3 pt-2 border-t">
            <Label className="text-sm font-medium block">Address{reqMark}</Label>

            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Street Address</Label>
              <Input
                placeholder="Street Address"
                value={state.applicant.address.street_address}
                onChange={(e) => setAddressField("street_address", e.target.value)}
                required={required}
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Address Line 2</Label>
              <Input
                placeholder="Address Line 2"
                value={state.applicant.address.address_line_2}
                onChange={(e) => setAddressField("address_line_2", e.target.value)}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">City/Town/Reservation</Label>
                <Input
                  placeholder="City"
                  value={state.applicant.address.city}
                  onChange={(e) => setAddressField("city", e.target.value)}
                  required={required}
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Province</Label>
                <Select
                  value={state.applicant.address.province}
                  onValueChange={(val) => setAddressField("province", val)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select..." />
                  </SelectTrigger>
                  <SelectContent>
                    {CRBCL_PROVINCE_OPTIONS.map((prov) => (
                      <SelectItem key={prov} value={prov}>
                        {prov}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Postal Code</Label>
                <Input
                  placeholder="Postal Code"
                  value={state.applicant.address.postal_code}
                  onChange={(e) => setAddressField("postal_code", e.target.value)}
                  required={required}
                />
              </div>
            </div>
          </div>

          <div className="space-y-3 pt-2 border-t">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label className="text-sm font-medium block">Mailing Address</Label>
              <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                <Checkbox
                  checked={Boolean(state.applicant.mailing_same_as_address)}
                  onCheckedChange={(checked) =>
                    setApplicantField("mailing_same_as_address", Boolean(checked))
                  }
                />
                <span>Same as address above</span>
              </label>
            </div>

            {!state.applicant.mailing_same_as_address && (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">Street Address / PO Box</Label>
                  <Input
                    placeholder="Street Address or PO Box"
                    value={state.applicant.mailing_address?.street_address || ""}
                    onChange={(e) => setMailingAddressField("street_address", e.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">Address Line 2</Label>
                  <Input
                    placeholder="Address Line 2"
                    value={state.applicant.mailing_address?.address_line_2 || ""}
                    onChange={(e) => setMailingAddressField("address_line_2", e.target.value)}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="space-y-1.5">
                    <Label className="text-xs text-muted-foreground">City/Town/Reservation</Label>
                    <Input
                      placeholder="City"
                      value={state.applicant.mailing_address?.city || ""}
                      onChange={(e) => setMailingAddressField("city", e.target.value)}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs text-muted-foreground">Province</Label>
                    <Select
                      value={state.applicant.mailing_address?.province || ""}
                      onValueChange={(val) => setMailingAddressField("province", val)}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select..." />
                      </SelectTrigger>
                      <SelectContent>
                        {CRBCL_PROVINCE_OPTIONS.map((prov) => (
                          <SelectItem key={prov} value={prov}>
                            {prov}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs text-muted-foreground">Postal Code</Label>
                    <Input
                      placeholder="Postal Code"
                      value={state.applicant.mailing_address?.postal_code || ""}
                      onChange={(e) => setMailingAddressField("postal_code", e.target.value)}
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* 3. Children */}
      <Card className="border border-[#E8E0DA] bg-white shadow-sm rounded-xl">
        <CardHeader className="pb-3 border-b border-[#EFEAE6]">
          <CardTitle className="text-base font-semibold text-[#1F1A17] border-l-4 border-[#7A1C1C] pl-2.5">Children</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 pt-4">
          <p className="text-xs text-muted-foreground">
            Provide legal names and personal information for all children involved.
          </p>

          <div className="space-y-1.5 max-w-xs">
            <Label>How many children are involved?{reqMark}</Label>
            <Input
              type="number"
              min={0}
              value={state.children_count}
              onChange={(e) => setField({ children_count: e.target.value })}
              required={required}
            />
          </div>

          <div className="space-y-2">
            <Label className="text-sm font-medium block">List All Children</Label>
            <div className="rounded-lg border overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-muted/50 border-b text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Legal Name</th>
                    <th className="px-4 py-2.5 font-medium">Date of Birth</th>
                    <th className="px-4 py-2.5 font-medium">Band</th>
                    <th className="px-4 py-2.5 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {state.children.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-6 text-center text-xs text-muted-foreground">
                        There are no Children.
                      </td>
                    </tr>
                  ) : (
                    state.children.map((child, idx) => (
                      <tr key={idx}>
                        <td className="px-4 py-2.5 font-medium">{child.legal_name}</td>
                        <td className="px-4 py-2.5 text-muted-foreground">{child.date_of_birth || "—"}</td>
                        <td className="px-4 py-2.5 text-muted-foreground">{child.band || "—"}</td>
                        <td className="px-4 py-2.5 text-right space-x-1">
                          <Button type="button" variant="ghost" size="sm" onClick={() => openEditChild(idx)}>
                            <Pencil className="w-3.5 h-3.5" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => deleteChild(idx)}
                            className="text-destructive hover:text-destructive"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={openAddChild} className="gap-1.5">
              <Plus className="w-4 h-4" /> Add Child
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* 4. Other Family Members */}
      <Card className="border border-[#E8E0DA] bg-white shadow-sm rounded-xl">
        <CardHeader className="pb-3 border-b border-[#EFEAE6]">
          <CardTitle className="text-base font-semibold text-[#1F1A17] border-l-4 border-[#7A1C1C] pl-2.5">Other Family Members</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 pt-4">
          <p className="text-xs text-muted-foreground">
            Provide legal names and information for all other family members in the household and indicate their relationship to the child(ren).
          </p>

          <div className="space-y-2">
            <Label className="text-sm font-medium block">List All Family Members</Label>
            <div className="rounded-lg border overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-muted/50 border-b text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Legal Name</th>
                    <th className="px-4 py-2.5 font-medium">Date of Birth</th>
                    <th className="px-4 py-2.5 font-medium">Relationship to Child(ren)</th>
                    <th className="px-4 py-2.5 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {state.other_family_members.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-6 text-center text-xs text-muted-foreground">
                        There are no Family Members.
                      </td>
                    </tr>
                  ) : (
                    state.other_family_members.map((member, idx) => (
                      <tr key={idx}>
                        <td className="px-4 py-2.5 font-medium">{member.legal_name}</td>
                        <td className="px-4 py-2.5 text-muted-foreground">{member.date_of_birth || "—"}</td>
                        <td className="px-4 py-2.5 text-muted-foreground">{member.relationship_to_child}</td>
                        <td className="px-4 py-2.5 text-right space-x-1">
                          <Button type="button" variant="ghost" size="sm" onClick={() => openEditMember(idx)}>
                            <Pencil className="w-3.5 h-3.5" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => deleteMember(idx)}
                            className="text-destructive hover:text-destructive"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={openAddMember} className="gap-1.5">
              <Plus className="w-4 h-4" /> Add Family Member
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* 5. Referral Information */}
      <Card className="border border-[#E8E0DA] bg-white shadow-sm rounded-xl">
        <CardHeader className="pb-3 border-b border-[#EFEAE6]">
          <CardTitle className="text-base font-semibold text-[#1F1A17] border-l-4 border-[#7A1C1C] pl-2.5">Referral Information</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 pt-4">
          <Label className="text-sm font-medium block">
            How did you hear about Chief Red Bear Children's Lodge?{reqMark}
          </Label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {CRBCL_REFERRAL_SOURCES.map((src) => (
              <label key={src} className="inline-flex items-center gap-2 text-sm cursor-pointer">
                <input
                  type="radio"
                  name={`referralSource-${required}`}
                  value={src}
                  checked={state.referral_source === src}
                  onChange={(e) => setField({ referral_source: e.target.value })}
                  className="accent-primary"
                />
                <span>{src}</span>
              </label>
            ))}
          </div>
          {(state.referral_source === "Referral" || state.referral_source === "Other") && (
            <Input
              placeholder="Please specify referral source or details"
              value={state.referral_details}
              onChange={(e) => setField({ referral_details: e.target.value })}
            />
          )}
        </CardContent>
      </Card>

      {/* 6. History */}
      <Card className="border border-[#E8E0DA] bg-white shadow-sm rounded-xl">
        <CardHeader className="pb-3 border-b border-[#EFEAE6]">
          <CardTitle className="text-base font-semibold text-[#1F1A17] border-l-4 border-[#7A1C1C] pl-2.5">History</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 pt-4">
          <p className="text-xs text-muted-foreground leading-relaxed">
            Please tell us a little about your family's current situation. What challenges or circumstances is your family experiencing at this time? What factors have led you to seek support through CRBCL programs and services? Any information you are comfortable sharing will help us better understand your needs and determine how we can best support your family.
          </p>
          <div className="space-y-1.5">
            <Label>Family History{reqMark}</Label>
            <Textarea
              rows={4}
              placeholder="Type a brief history of your situation here..."
              value={state.family_history}
              onChange={(e) => setField({ family_history: e.target.value })}
              required={required}
            />
          </div>
        </CardContent>
      </Card>

      {/* 7. Services */}
      <Card className="border border-[#E8E0DA] bg-white shadow-sm rounded-xl">
        <CardHeader className="pb-3 border-b border-[#EFEAE6]">
          <CardTitle className="text-base font-semibold text-[#1F1A17] border-l-4 border-[#7A1C1C] pl-2.5">Services</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 pt-4">
          <div className="space-y-2">
            <Label className="text-sm font-medium block">Select Services{reqMark}</Label>
            <p className="text-xs text-muted-foreground">
              Please check all services of interest for your family.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              {CRBCL_SERVICE_OPTIONS.map((service) => (
                <label
                  key={service}
                  className="flex items-center gap-2.5 p-2.5 rounded-lg border border-border hover:bg-muted/40 cursor-pointer text-sm"
                >
                  <Checkbox
                    checked={state.selected_services.includes(service)}
                    onCheckedChange={() => toggleService(service)}
                  />
                  <span>{service}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="space-y-1.5 pt-2">
            <Label>Requested Supports{reqMark}</Label>
            <p className="text-xs text-muted-foreground">
              Provide a brief explanation of the support(s) you are seeking for your family.
            </p>
            <Textarea
              rows={4}
              placeholder="Type your message here..."
              value={state.requested_supports}
              onChange={(e) => setField({ requested_supports: e.target.value })}
              required={required}
            />
          </div>
        </CardContent>
      </Card>

      {/* 8. Professionals or Organizations Involved */}
      <Card className="border border-[#E8E0DA] bg-white shadow-sm rounded-xl">
        <CardHeader className="pb-3 border-b border-[#EFEAE6]">
          <CardTitle className="text-base font-semibold text-[#1F1A17] border-l-4 border-[#7A1C1C] pl-2.5">
            Professionals or Organizations Involved
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 pt-4">
          <p className="text-xs text-muted-foreground">
            Provide details of all other professionals or organizations involved, such as social workers, lawyers, counsellors, healthcare professionals, etc.
          </p>
          <Label className="text-sm font-medium block">Professionals/Organizations Involved</Label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {CRBCL_PROFESSIONALS_OPTIONS.map((prof) => (
              <label
                key={prof}
                className="flex items-center gap-2.5 p-2.5 rounded-lg border border-border hover:bg-muted/40 cursor-pointer text-sm"
              >
                <Checkbox
                  checked={state.professionals_involved.includes(prof)}
                  onCheckedChange={() => toggleProfessional(prof)}
                />
                <span>{prof}</span>
              </label>
            ))}
          </div>
          <Textarea
            rows={2}
            placeholder="Names, roles, or contact details (optional)"
            value={state.professionals_details}
            onChange={(e) => setField({ professionals_details: e.target.value })}
          />
        </CardContent>
      </Card>

      {beforeConsentSlot}

      {/* 9. Consent & Authorization */}
      {!hideConsentAndSignature && (
        <Card className="border border-[#E8E0DA] bg-white shadow-sm rounded-xl">
          <CardHeader className="pb-3 border-b border-[#EFEAE6]">
            <CardTitle className="text-base font-semibold text-[#1F1A17] border-l-4 border-[#7A1C1C] pl-2.5">Consent &amp; Authorization</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5 pt-4">
            <div className="space-y-3">
              <Label className="text-sm font-semibold block">Privacy Policy{reqMark}</Label>
              <div className="p-4 rounded-xl bg-muted/30 border text-xs text-muted-foreground space-y-3 leading-relaxed">
                <p>
                  Personal information collected by Chief Red Bear Children's Lodge ("CRBCL") is considered private and confidential. Your information will be used by authorized personnel for the purpose of assessing client needs, providing services, referring to external service providers, and any other business activities that fall under child welfare and family service operations. This information will not be disclosed by CRBCL without your permission, except in cases where required by law, or there are threats of imminent harm to another person, or a child's safety is at risk. If you have questions about the use of your personal information, email contactus@redbearlodge.ca.
                </p>
                <p>
                  Our services may include referrals to third-party service providers that may retain your information while building a support plan and delivering services. We require your consent to make referrals to internal or external services on your behalf. By checking the box below, you give your explicit consent for CRBCL to share your information with referral partners as needed.
                </p>
              </div>
              <label className="flex items-start gap-2.5 text-sm cursor-pointer pt-1">
                <Checkbox
                  checked={state.privacy_consent}
                  onCheckedChange={(checked) => setField({ privacy_consent: Boolean(checked) })}
                  className="mt-0.5"
                />
                <span>
                  I hereby consent to the release of my information for the purpose of referral to internal or external services.
                </span>
              </label>
            </div>

            {applicantSignatureReadOnlyUrl && (
              <div className="space-y-2 pt-2 border-t">
                <Label className="text-sm font-semibold flex items-center gap-1.5">
                  <PenTool className="w-4 h-4 text-[#7A1C1C]" />
                  <span>Applicant Signature (Submitted)</span>
                </Label>
                <div className="rounded-xl border border-[#E8E0DA] bg-white p-3 inline-flex">
                  <img
                    src={applicantSignatureReadOnlyUrl}
                    alt="Applicant Signature"
                    className="max-h-28 w-auto object-contain"
                  />
                </div>
              </div>
            )}

            {onStaffSignatureChange ? (
              <div className="space-y-2.5 pt-2 border-t">
                <Label className="text-sm font-semibold flex items-center gap-1.5">
                  <PenTool className="w-4 h-4 text-[#7A1C1C]" />
                  <span>
                    Intake Staff Signature
                    {requireStaffSignature && <span className="text-destructive">*</span>}
                  </span>
                </Label>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  By signing below, I certify that the information provided in this form is accurate and true to the best of my knowledge. I have read and understand CRBCL's privacy statement and consent to the use of the information provided on this form to open a file for services.
                </p>
                <IntakeSignaturePad
                  value={staffSignatureValue}
                  onChange={onStaffSignatureChange}
                  allowSavedSignature={allowSavedSignature}
                />
              </div>
            ) : (
              <div className="space-y-2.5 pt-2 border-t">
                <Label className="text-sm font-semibold flex items-center gap-1.5">
                  <PenTool className="w-4 h-4 text-primary" />
                  <span>Signature{reqMark}</span>
                </Label>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  By signing below, I certify that the information provided in this form is accurate and true to the best of my knowledge. I have read and understand CRBCL's privacy statement and consent to the use of the information provided on this form to open a file for services.
                </p>
                <IntakeSignaturePad
                  value={state.signature_data_url}
                  onChange={(url) => setField({ signature_data_url: url })}
                  allowSavedSignature={allowSavedSignature}
                />
              </div>
            )}

            {footerSlot && <div className="pt-4 border-t">{footerSlot}</div>}
          </CardContent>
        </Card>
      )}

      {/* Add / Edit Child Dialog */}
      <Dialog open={childDialogOpen} onOpenChange={setChildDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingChildIndex !== null ? "Edit Child" : "Add Child"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1.5">
              <Label>
                Legal Name<span className="text-destructive">*</span>
              </Label>
              <Input
                placeholder="Full legal first, middle and last name"
                value={childDraft.legal_name}
                onChange={(e) => setChildDraft({ ...childDraft, legal_name: e.target.value })}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Date of Birth</Label>
                <Input
                  type="date"
                  value={childDraft.date_of_birth}
                  onChange={(e) => setChildDraft({ ...childDraft, date_of_birth: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Gender</Label>
                <Select
                  value={childDraft.gender}
                  onValueChange={(val) => setChildDraft({ ...childDraft, gender: val })}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select..." />
                  </SelectTrigger>
                  <SelectContent>
                    {CRBCL_GENDER_OPTIONS.map((g) => (
                      <SelectItem key={g} value={g}>
                        {g}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Band</Label>
                <Input
                  value={childDraft.band}
                  onChange={(e) => setChildDraft({ ...childDraft, band: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Status #</Label>
                <Input
                  value={childDraft.status_number}
                  onChange={(e) => setChildDraft({ ...childDraft, status_number: e.target.value })}
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Health #</Label>
                <Input
                  value={childDraft.health_number}
                  onChange={(e) => setChildDraft({ ...childDraft, health_number: e.target.value })}
                />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setChildDialogOpen(false)}>
              Cancel
            </Button>
            <Button type="button" onClick={saveChild}>
              {editingChildIndex !== null ? "Update Child" : "Add Child"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add / Edit Family Member Dialog */}
      <Dialog open={memberDialogOpen} onOpenChange={setMemberDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editingMemberIndex !== null ? "Edit Family Member" : "Add Family Member"}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1.5">
              <Label>
                Legal Name<span className="text-destructive">*</span>
              </Label>
              <Input
                placeholder="Full legal first, middle and last name"
                value={memberDraft.legal_name}
                onChange={(e) => setMemberDraft({ ...memberDraft, legal_name: e.target.value })}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Date of Birth</Label>
                <Input
                  type="date"
                  value={memberDraft.date_of_birth}
                  onChange={(e) =>
                    setMemberDraft({ ...memberDraft, date_of_birth: e.target.value })
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label>
                  Relationship to Child(ren)<span className="text-destructive">*</span>
                </Label>
                <Input
                  placeholder="Father, grandmother, aunt, etc."
                  value={memberDraft.relationship_to_child}
                  onChange={(e) =>
                    setMemberDraft({ ...memberDraft, relationship_to_child: e.target.value })
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label>Band</Label>
                <Input
                  value={memberDraft.band}
                  onChange={(e) => setMemberDraft({ ...memberDraft, band: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Phone</Label>
                <Input
                  type="tel"
                  placeholder="(306) 555-1234"
                  value={memberDraft.phone}
                  onChange={(e) => setMemberDraft({ ...memberDraft, phone: e.target.value })}
                />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setMemberDialogOpen(false)}>
              Cancel
            </Button>
            <Button type="button" onClick={saveMember}>
              {editingMemberIndex !== null ? "Update Family Member" : "Add Family Member"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
