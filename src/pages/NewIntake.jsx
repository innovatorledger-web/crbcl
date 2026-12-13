import React, { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  CheckCircle2,
  Loader2,
  Pencil,
  PenTool,
  Plus,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { referralsApi } from "@/api/referrals";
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

const GENDER_OPTIONS = [
  "Female",
  "Male",
  "Non-Binary",
  "Two-Spirit",
  "Prefer not to say",
  "Other",
];

const PROVINCE_OPTIONS = [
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

const REFERRAL_SOURCES = [
  "Google/Web Search",
  "Social Media",
  "Word of Mouth",
  "Referral",
  "Other",
];

const SERVICE_OPTIONS = [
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

const PROFESSIONALS_OPTIONS = [
  "Social Services (Child Family Services)",
  "Chief Red Bear Children's Lodge",
  "Cowessess First Nation",
  "Other",
];

function splitLegalName(fullName) {
  const cleaned = String(fullName || "").trim();
  if (!cleaned) return { first_name: "Unknown", last_name: "Applicant" };
  const parts = cleaned.split(/\s+/);
  if (parts.length === 1) return { first_name: parts[0], last_name: parts[0] };
  return {
    first_name: parts.slice(0, -1).join(" "),
    last_name: parts[parts.length - 1],
  };
}

function IntakeSignaturePad({ value, onChange }) {
  const canvasRef = useRef(null);
  const drawingRef = useRef(false);
  const hasDrawnRef = useRef(false);
  const [savedSig, setSavedSig] = useState(null);

  useEffect(() => {
    let active = true;
    signaturesApi
      .getMySignature()
      .then((data) => {
        if (active) setSavedSig(data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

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
    hasDrawnRef.current = true;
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
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext("2d");
      drawBackdrop(ctx, canvas.width, canvas.height);
    }
    hasDrawnRef.current = false;
    if (onChange) onChange("");
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-end gap-2">
        {savedSig?.can_use_saved && savedSig?.approved_data_url && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onChange(savedSig.approved_data_url)}
            className="h-7 px-2.5 text-xs border-emerald-500/40 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 gap-1"
          >
            <CheckCircle2 className="w-3 h-3" /> Use My Saved Signature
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
            Draw signature above the line
          </div>
        )}
      </div>
    </div>
  );
}

export default function NewIntake() {
  const navigate = useNavigate();
  const location = useLocation();
  const basePath = location.pathname.startsWith("/admin/intake") ? "/admin/intake" : "/intake";
  const { toast } = useToast();
  const [submitting, setSubmitting] = useState(false);

  // Family Information
  const [pastCrBclSupports, setPastCrBclSupports] = useState("");

  // Your Information
  const [isUrgent, setIsUrgent] = useState("");
  const [legalName, setLegalName] = useState("");
  const [gender, setGender] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [band, setBand] = useState("");
  const [statusNumber, setStatusNumber] = useState("");
  const [healthNumber, setHealthNumber] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [confirmEmail, setConfirmEmail] = useState("");
  const [relationshipToChildren, setRelationshipToChildren] = useState("");
  const [streetAddress, setStreetAddress] = useState("");
  const [addressLine2, setAddressLine2] = useState("");
  const [city, setCity] = useState("");
  const [province, setProvince] = useState("Saskatchewan");
  const [postalCode, setPostalCode] = useState("");

  // Children
  const [childrenCount, setChildrenCount] = useState("0");
  const [childrenList, setChildrenList] = useState([]);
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

  // Other Family Members
  const [familyMembers, setFamilyMembers] = useState([]);
  const [memberDialogOpen, setMemberDialogOpen] = useState(false);
  const [editingMemberIndex, setEditingMemberIndex] = useState(null);
  const [memberDraft, setMemberDraft] = useState({
    legal_name: "",
    date_of_birth: "",
    relationship_to_child: "",
    band: "",
    phone: "",
  });

  // Referral Information
  const [referralSource, setReferralSource] = useState("");
  const [referralDetails, setReferralDetails] = useState("");

  // History
  const [familyHistory, setFamilyHistory] = useState("");

  // Services
  const [selectedServices, setSelectedServices] = useState([]);
  const [requestedSupports, setRequestedSupports] = useState("");

  // Professionals or Organizations Involved
  const [professionalsInvolved, setProfessionalsInvolved] = useState([]);
  const [professionalsDetails, setProfessionalsDetails] = useState("");

  // Consent & Authorization
  const [privacyConsent, setPrivacyConsent] = useState(false);
  const [signatureDataUrl, setSignatureDataUrl] = useState("");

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
    setChildDraft({ ...childrenList[idx] });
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
    const next = [...childrenList];
    if (editingChildIndex !== null) {
      next[editingChildIndex] = { ...childDraft, legal_name: childDraft.legal_name.trim() };
    } else {
      next.push({ ...childDraft, legal_name: childDraft.legal_name.trim() });
    }
    setChildrenList(next);
    if (Number(childrenCount || 0) < next.length) {
      setChildrenCount(String(next.length));
    }
    setChildDialogOpen(false);
  };

  const deleteChild = (idx) => {
    setChildrenList(childrenList.filter((_, i) => i !== idx));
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
    setMemberDraft({ ...familyMembers[idx] });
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
    const next = [...familyMembers];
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
    setFamilyMembers(next);
    setMemberDialogOpen(false);
  };

  const deleteMember = (idx) => {
    setFamilyMembers(familyMembers.filter((_, i) => i !== idx));
  };

  const toggleService = (service) => {
    setSelectedServices((prev) =>
      prev.includes(service) ? prev.filter((s) => s !== service) : [...prev, service]
    );
  };

  const toggleProfessional = (prof) => {
    setProfessionalsInvolved((prev) =>
      prev.includes(prof) ? prev.filter((p) => p !== prof) : [...prev, prof]
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!isUrgent) {
      toast({ variant: "destructive", title: "Required", description: "Please indicate whether this request is urgent." });
      return;
    }
    if (!legalName.trim() || !dateOfBirth || !band.trim() || !statusNumber.trim() || !healthNumber.trim() || !phone.trim()) {
      toast({ variant: "destructive", title: "Required fields missing", description: "Please complete all required personal fields in Your Information." });
      return;
    }
    if (!email.trim() || !confirmEmail.trim() || email.trim().toLowerCase() !== confirmEmail.trim().toLowerCase()) {
      toast({ variant: "destructive", title: "Email mismatch", description: "Please enter and confirm matching email addresses." });
      return;
    }
    if (!streetAddress.trim() || !city.trim() || !postalCode.trim()) {
      toast({ variant: "destructive", title: "Address required", description: "Please complete Street Address, City/Town/Reservation, and Postal Code." });
      return;
    }
    if (Number(childrenCount) < 0 || childrenCount === "") {
      toast({ variant: "destructive", title: "Required", description: "Please enter how many children are involved." });
      return;
    }
    if (!referralSource) {
      toast({ variant: "destructive", title: "Required", description: "Please select how you heard about Chief Red Bear Children's Lodge." });
      return;
    }
    if (!familyHistory.trim()) {
      toast({ variant: "destructive", title: "Required", description: "Please complete Family History." });
      return;
    }
    if (selectedServices.length === 0) {
      toast({ variant: "destructive", title: "Required", description: "Please select at least one service of interest." });
      return;
    }
    if (!requestedSupports.trim()) {
      toast({ variant: "destructive", title: "Required", description: "Please complete Requested Supports." });
      return;
    }
    if (!privacyConsent) {
      toast({ variant: "destructive", title: "Consent required", description: "Please check the Privacy Policy release consent box." });
      return;
    }
    if (!signatureDataUrl) {
      toast({ variant: "destructive", title: "Signature required", description: "Please provide your signature before submitting." });
      return;
    }

    setSubmitting(true);
    try {
      const linkedPeople = [];

      // Best-effort canonical Person creation for applicant, children, and other family members
      try {
        const applicantNames = splitLegalName(legalName);
        const applicantPerson = await referralsApi.createPerson({
          first_name: applicantNames.first_name,
          last_name: applicantNames.last_name,
          date_of_birth: dateOfBirth || undefined,
          gender: gender || undefined,
          phone: phone.trim() || undefined,
          band_nation: band.trim() || undefined,
        });
        if (applicantPerson?.id) {
          linkedPeople.push({
            person_id: applicantPerson.id,
            role: "parent",
            relationship_to_child: relationshipToChildren.trim() || undefined,
            is_primary_caregiver: true,
            is_subject_of_concern: false,
          });
        }
      } catch {}

      for (const child of childrenList) {
        try {
          const childNames = splitLegalName(child.legal_name);
          const childPerson = await referralsApi.createPerson({
            first_name: childNames.first_name,
            last_name: childNames.last_name,
            date_of_birth: child.date_of_birth || undefined,
            gender: child.gender || undefined,
            band_nation: child.band || band.trim() || undefined,
          });
          if (childPerson?.id) {
            linkedPeople.push({
              person_id: childPerson.id,
              role: "child",
              is_primary_caregiver: false,
              is_subject_of_concern: false,
            });
          }
        } catch {}
      }

      for (const member of familyMembers) {
        try {
          const memberNames = splitLegalName(member.legal_name);
          const memberPerson = await referralsApi.createPerson({
            first_name: memberNames.first_name,
            last_name: memberNames.last_name,
            date_of_birth: member.date_of_birth || undefined,
            phone: member.phone || undefined,
            band_nation: member.band || undefined,
          });
          if (memberPerson?.id) {
            linkedPeople.push({
              person_id: memberPerson.id,
              role: "relative",
              relationship_to_child: member.relationship_to_child || undefined,
              is_primary_caregiver: false,
              is_subject_of_concern: false,
            });
          }
        } catch {}
      }

      const structuredIntakeData = {
        form_version: "crbcl_intake_v1",
        past_crbcl_supports: pastCrBclSupports || null,
        is_urgent: isUrgent,
        applicant: {
          legal_name: legalName.trim(),
          gender: gender || null,
          date_of_birth: dateOfBirth,
          band: band.trim(),
          status_number: statusNumber.trim(),
          health_number: healthNumber.trim(),
          phone: phone.trim(),
          email: email.trim(),
          relationship_to_children: relationshipToChildren.trim() || null,
          address: {
            street_address: streetAddress.trim(),
            address_line_2: addressLine2.trim() || null,
            city: city.trim(),
            province,
            postal_code: postalCode.trim(),
          },
        },
        children_count: Number(childrenCount || 0),
        children: childrenList,
        other_family_members: familyMembers,
        referral_source: referralSource,
        referral_details: referralDetails.trim() || null,
        family_history: familyHistory.trim(),
        selected_services: selectedServices,
        requested_supports: requestedSupports.trim(),
        professionals_involved: professionalsInvolved,
        professionals_details: professionalsDetails.trim() || null,
        privacy_consent: privacyConsent,
        signature_data_url: signatureDataUrl,
        submitted_at: new Date().toISOString(),
      };

      const payload = {
        received_date: new Date().toISOString().split("T")[0],
        received_method: "electronic",
        priority: isUrgent === "Yes" ? "High" : "Medium",
        risk_level: isUrgent === "Yes" ? "High" : "Moderate",
        immediate_safety_concerns: isUrgent === "Yes",
        community: band.trim() || city.trim() || undefined,
        origin_agency:
          [referralSource, ...professionalsInvolved].filter(Boolean).join(", ") || undefined,
        summary: `Services Requested: ${selectedServices.join(", ")}\n\nRequested Supports: ${requestedSupports.trim()}\n\nFamily History: ${familyHistory.trim()}`,
        notes: JSON.stringify(structuredIntakeData),
        reporter: {
          is_anonymous: false,
          is_mandated_reporter: false,
          wants_notification: true,
          reporter_name: legalName.trim(),
          organization: professionalsInvolved.join(", ") || undefined,
          phone: phone.trim(),
          email: email.trim(),
          preferred_contact_method: "phone",
          relationship_to_family: relationshipToChildren.trim() || undefined,
        },
        people: linkedPeople,
        concerns: [
          {
            concern_type: "welfare_concern",
            is_primary: true,
            severity: isUrgent === "Yes" ? "High" : "Moderate",
            description: selectedServices.join(", "),
          },
        ],
        incidents: [],
      };

      const created = await referralsApi.create(payload);
      if (!created?.id) {
        throw new Error("Server did not return a created intake ID");
      }

      toast({
        title: "Intake Form Submitted",
        description: `Reference #${created.referral_number || "Saved"} created successfully.`,
      });
      navigate(`${basePath}/${created.id}`);
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Failed to submit intake form",
        description: err?.message || "An error occurred while saving the intake form.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-16">
      <div className="flex items-center gap-3 border-b pb-4">
        <Button type="button" variant="ghost" size="icon" onClick={() => navigate(basePath)}>
          <ArrowLeft className="w-5 h-5" />
        </Button>
        <div>
          <h1 className="text-2xl font-bold font-heading text-foreground">CRBCL Intake Form</h1>
          <p className="text-xs text-muted-foreground">
            <span className="text-destructive font-semibold">"*"</span> indicates required fields
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* 1. Family Information */}
        <Card className="border shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-semibold">Family Information</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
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
                      name="pastCrBclSupports"
                      value={opt}
                      checked={pastCrBclSupports === opt}
                      onChange={(e) => setPastCrBclSupports(e.target.value)}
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
        <Card className="border shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-semibold">Your Information</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label className="text-sm font-medium">
                Is this request urgent?<span className="text-destructive">*</span>
              </Label>
              <div className="flex items-center gap-6">
                {["Yes", "No"].map((opt) => (
                  <label key={opt} className="inline-flex items-center gap-2 text-sm cursor-pointer">
                    <input
                      type="radio"
                      name="isUrgent"
                      value={opt}
                      checked={isUrgent === opt}
                      onChange={(e) => setIsUrgent(e.target.value)}
                      className="accent-primary"
                    />
                    <span>{opt}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5 md:col-span-2">
                <Label htmlFor="legalName">
                  Legal Name<span className="text-destructive">*</span>
                </Label>
                <Input
                  id="legalName"
                  placeholder="Ex: Barbara Nicole (Stonechild) Morin"
                  value={legalName}
                  onChange={(e) => setLegalName(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="gender">Gender</Label>
                <Select value={gender} onValueChange={setGender}>
                  <SelectTrigger id="gender">
                    <SelectValue placeholder="Select gender" />
                  </SelectTrigger>
                  <SelectContent>
                    {GENDER_OPTIONS.map((g) => (
                      <SelectItem key={g} value={g}>
                        {g}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="dob">
                  Date of Birth<span className="text-destructive">*</span>
                </Label>
                <Input
                  id="dob"
                  type="date"
                  value={dateOfBirth}
                  onChange={(e) => setDateOfBirth(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="band">
                  Band<span className="text-destructive">*</span>
                </Label>
                <Input
                  id="band"
                  value={band}
                  onChange={(e) => setBand(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="statusNumber">
                  Status #<span className="text-destructive">*</span>
                </Label>
                <Input
                  id="statusNumber"
                  value={statusNumber}
                  onChange={(e) => setStatusNumber(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="healthNumber">
                  Health #<span className="text-destructive">*</span>
                </Label>
                <Input
                  id="healthNumber"
                  value={healthNumber}
                  onChange={(e) => setHealthNumber(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="phone">
                  Phone<span className="text-destructive">*</span>
                </Label>
                <Input
                  id="phone"
                  type="tel"
                  placeholder="(306) 555-1234"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="email">
                  Email<span className="text-destructive">*</span> — Enter Email
                </Label>
                <Input
                  id="email"
                  type="email"
                  placeholder="you@gmail.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="confirmEmail">Confirm Email</Label>
                <Input
                  id="confirmEmail"
                  type="email"
                  placeholder="you@gmail.com"
                  value={confirmEmail}
                  onChange={(e) => setConfirmEmail(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-1.5 md:col-span-2">
                <Label htmlFor="relationshipToChildren">Relationship to Child(ren)</Label>
                <Input
                  id="relationshipToChildren"
                  placeholder="Mother, legal guardian, etc"
                  value={relationshipToChildren}
                  onChange={(e) => setRelationshipToChildren(e.target.value)}
                />
              </div>
            </div>

            {/* Address */}
            <div className="space-y-3 pt-2 border-t">
              <Label className="text-sm font-medium block">
                Address<span className="text-destructive">*</span>
              </Label>

              <div className="space-y-1.5">
                <Label htmlFor="streetAddress" className="text-xs text-muted-foreground">
                  Street Address
                </Label>
                <Input
                  id="streetAddress"
                  placeholder="Street Address"
                  value={streetAddress}
                  onChange={(e) => setStreetAddress(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="addressLine2" className="text-xs text-muted-foreground">
                  Address Line 2
                </Label>
                <Input
                  id="addressLine2"
                  placeholder="Address Line 2"
                  value={addressLine2}
                  onChange={(e) => setAddressLine2(e.target.value)}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="city" className="text-xs text-muted-foreground">
                    City/Town/Reservation
                  </Label>
                  <Input
                    id="city"
                    placeholder="City"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="province" className="text-xs text-muted-foreground">
                    Province
                  </Label>
                  <Select value={province} onValueChange={setProvince}>
                    <SelectTrigger id="province">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {PROVINCE_OPTIONS.map((prov) => (
                        <SelectItem key={prov} value={prov}>
                          {prov}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="postalCode" className="text-xs text-muted-foreground">
                    Postal Code
                  </Label>
                  <Input
                    id="postalCode"
                    placeholder="Postal Code"
                    value={postalCode}
                    onChange={(e) => setPostalCode(e.target.value)}
                    required
                  />
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* 3. Children */}
        <Card className="border shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-semibold">Children</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-xs text-muted-foreground">
              Provide legal names and personal information for all children involved.
            </p>

            <div className="space-y-1.5 max-w-xs">
              <Label htmlFor="childrenCount">
                How many children are involved?<span className="text-destructive">*</span>
              </Label>
              <Input
                id="childrenCount"
                type="number"
                min={0}
                value={childrenCount}
                onChange={(e) => setChildrenCount(e.target.value)}
                required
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
                    {childrenList.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-4 py-6 text-center text-xs text-muted-foreground">
                          There are no Children.
                        </td>
                      </tr>
                    ) : (
                      childrenList.map((child, idx) => (
                        <tr key={idx}>
                          <td className="px-4 py-2.5 font-medium">{child.legal_name}</td>
                          <td className="px-4 py-2.5 text-muted-foreground">{child.date_of_birth || "—"}</td>
                          <td className="px-4 py-2.5 text-muted-foreground">{child.band || "—"}</td>
                          <td className="px-4 py-2.5 text-right space-x-1">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => openEditChild(idx)}
                            >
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
        <Card className="border shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-semibold">Other Family Members</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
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
                    {familyMembers.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-4 py-6 text-center text-xs text-muted-foreground">
                          There are no Family Members.
                        </td>
                      </tr>
                    ) : (
                      familyMembers.map((member, idx) => (
                        <tr key={idx}>
                          <td className="px-4 py-2.5 font-medium">{member.legal_name}</td>
                          <td className="px-4 py-2.5 text-muted-foreground">{member.date_of_birth || "—"}</td>
                          <td className="px-4 py-2.5 text-muted-foreground">{member.relationship_to_child}</td>
                          <td className="px-4 py-2.5 text-right space-x-1">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => openEditMember(idx)}
                            >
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
        <Card className="border shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-semibold">Referral Information</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <Label className="text-sm font-medium block">
              How did you hear about Chief Red Bear Children's Lodge?<span className="text-destructive">*</span>
            </Label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {REFERRAL_SOURCES.map((src) => (
                <label key={src} className="inline-flex items-center gap-2 text-sm cursor-pointer">
                  <input
                    type="radio"
                    name="referralSource"
                    value={src}
                    checked={referralSource === src}
                    onChange={(e) => setReferralSource(e.target.value)}
                    className="accent-primary"
                  />
                  <span>{src}</span>
                </label>
              ))}
            </div>
            {(referralSource === "Referral" || referralSource === "Other") && (
              <Input
                placeholder="Please specify referral source or details"
                value={referralDetails}
                onChange={(e) => setReferralDetails(e.target.value)}
              />
            )}
          </CardContent>
        </Card>

        {/* 6. History */}
        <Card className="border shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-semibold">History</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-xs text-muted-foreground leading-relaxed">
              Please tell us a little about your family's current situation. What challenges or circumstances is your family experiencing at this time? What factors have led you to seek support through CRBCL programs and services? Any information you are comfortable sharing will help us better understand your needs and determine how we can best support your family.
            </p>
            <div className="space-y-1.5">
              <Label htmlFor="familyHistory">
                Family History<span className="text-destructive">*</span>
              </Label>
              <Textarea
                id="familyHistory"
                rows={4}
                placeholder="Type a brief history of your situation here..."
                value={familyHistory}
                onChange={(e) => setFamilyHistory(e.target.value)}
                required
              />
            </div>
          </CardContent>
        </Card>

        {/* 7. Services */}
        <Card className="border shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-semibold">Services</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label className="text-sm font-medium block">
                Select Services<span className="text-destructive">*</span>
              </Label>
              <p className="text-xs text-muted-foreground">
                Please check all services of interest for your family.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                {SERVICE_OPTIONS.map((service) => (
                  <label
                    key={service}
                    className="flex items-center gap-2.5 p-2.5 rounded-lg border border-border hover:bg-muted/40 cursor-pointer text-sm"
                  >
                    <Checkbox
                      checked={selectedServices.includes(service)}
                      onCheckedChange={() => toggleService(service)}
                    />
                    <span>{service}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="space-y-1.5 pt-2">
              <Label htmlFor="requestedSupports">
                Requested Supports<span className="text-destructive">*</span>
              </Label>
              <p className="text-xs text-muted-foreground">
                Provide a brief explanation of the support(s) you are seeking for your family.
              </p>
              <Textarea
                id="requestedSupports"
                rows={4}
                placeholder="Type your message here..."
                value={requestedSupports}
                onChange={(e) => setRequestedSupports(e.target.value)}
                required
              />
            </div>
          </CardContent>
        </Card>

        {/* 8. Professionals or Organizations Involved */}
        <Card className="border shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-semibold">
              Professionals or Organizations Involved
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-xs text-muted-foreground">
              Provide details of all other professionals or organizations involved, such as social workers, lawyers, counsellors, healthcare professionals, etc.
            </p>
            <Label className="text-sm font-medium block">Professionals/Organizations Involved</Label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {PROFESSIONALS_OPTIONS.map((prof) => (
                <label
                  key={prof}
                  className="flex items-center gap-2.5 p-2.5 rounded-lg border border-border hover:bg-muted/40 cursor-pointer text-sm"
                >
                  <Checkbox
                    checked={professionalsInvolved.includes(prof)}
                    onCheckedChange={() => toggleProfessional(prof)}
                  />
                  <span>{prof}</span>
                </label>
              ))}
            </div>
            <Textarea
              rows={2}
              placeholder="Names, roles, or contact details of involved professionals/organizations (optional)"
              value={professionalsDetails}
              onChange={(e) => setProfessionalsDetails(e.target.value)}
            />
          </CardContent>
        </Card>

        {/* 9. Consent & Authorization */}
        <Card className="border shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-semibold">Consent &amp; Authorization</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="space-y-3">
              <Label className="text-sm font-semibold block">
                Privacy Policy<span className="text-destructive">*</span>
              </Label>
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
                  checked={privacyConsent}
                  onCheckedChange={(checked) => setPrivacyConsent(Boolean(checked))}
                  className="mt-0.5"
                />
                <span>
                  I hereby consent to the release of my information for the purpose of referral to internal or external services.
                </span>
              </label>
            </div>

            <div className="space-y-2.5 pt-2 border-t">
              <Label className="text-sm font-semibold flex items-center gap-1.5">
                <PenTool className="w-4 h-4 text-primary" />
                <span>
                  Signature<span className="text-destructive">*</span>
                </span>
              </Label>
              <p className="text-xs text-muted-foreground leading-relaxed">
                By signing below, I certify that the information provided in this form is accurate and true to the best of my knowledge. I have read and understand CRBCL's privacy statement and consent to the use of the information provided on this form to open a file for services.
              </p>
              <IntakeSignaturePad value={signatureDataUrl} onChange={setSignatureDataUrl} />
            </div>

            <div className="pt-2 flex justify-end">
              <Button type="submit" disabled={submitting} className="min-w-[180px] gap-2">
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Submitting...
                  </>
                ) : (
                  "Submit Intake Form"
                )}
              </Button>
            </div>
          </CardContent>
        </Card>
      </form>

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
                    <SelectValue placeholder="Select gender" />
                  </SelectTrigger>
                  <SelectContent>
                    {GENDER_OPTIONS.map((g) => (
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
