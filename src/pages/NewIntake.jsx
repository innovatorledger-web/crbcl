import React, { useState, useEffect } from "react";
import { useNavigate, useSearchParams, useLocation } from "react-router-dom";
import {
  Inbox, Plus, Trash2, ArrowLeft, AlertTriangle, Users, FileText, Lock, UserPlus, MapPin
} from "lucide-react";
import { referralsApi } from "@/api/referrals";
import { clientsApi } from "@/api/clients";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { useToast } from "@/components/ui/use-toast";
import CrbclIntakeFormBody, {
  buildCrBclIntakePayload,
  createEmptyCrBclIntakeState,
} from "@/components/intake/CrbclIntakeFormBody";

const CONCERN_TYPES = [
  { key: "physical_abuse", label: "Physical Abuse / Non-Accidental Injury" },
  { key: "neglect", label: "Severe Neglect / Basic Needs Unmet" },
  { key: "emotional_harm", label: "Emotional Harm / Mental Cruelty" },
  { key: "sexual_abuse", label: "Sexual Abuse / Child Exploitation" },
  { key: "domestic_violence", label: "Domestic / Intimate Partner Violence in Home" },
  { key: "substance_use", label: "Caregiver Substance Misuse / Impairment" },
  { key: "food_insecurity", label: "Severe Food Insecurity" },
  { key: "housing_insecurity", label: "Housing Insecurity / Inadequate Shelter" },
  { key: "caregiver_incapacity", label: "Caregiver Incapacity / Abandonment" },
  { key: "welfare_concern", label: "General Family Welfare / Support Concern" },
  { key: "other", label: "Other Structured Concern" },
];

export default function NewIntake() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const isReferral = searchParams.get("type") === "referral";
  const basePath = location.pathname.startsWith("/admin/intake") ? "/admin/intake" : "/intake";
  const { toast } = useToast();
  const [submitting, setSubmitting] = useState(false);

  // Section 1: Form State
  const [receivedDate, setReceivedDate] = useState(new Date().toISOString().split("T")[0]);
  const [receivedMethod, setReceivedMethod] = useState("phone");
  const [priority, setPriority] = useState("");
  const [priorityError, setPriorityError] = useState(false);
  const [riskLevel, setRiskLevel] = useState("Moderate");
  const [community, setCommunity] = useState("");
  const [originAgency, setOriginAgency] = useState("");
  const [additionalNotes, setAdditionalNotes] = useState("");
  const [immediateSafety, setImmediateSafety] = useState(false);
  const [lawEnforcement, setLawEnforcement] = useState(false);
  const [policeFileNumber, setPoliceFileNumber] = useState("");
  const [officerInfo, setOfficerInfo] = useState("");

  // Section 2: Confidential Reporter
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [isMandated, setIsMandated] = useState(false);
  const [wantsNotification, setWantsNotification] = useState(false);
  const [preferredContactMethod, setPreferredContactMethod] = useState("phone");
  const [reporterName, setReporterName] = useState("");
  const [reporterOrg, setReporterOrg] = useState("");
  const [reporterPhone, setReporterPhone] = useState("");
  const [reporterEmail, setReporterEmail] = useState("");
  const [reporterRelationship, setReporterRelationship] = useState("");
  const [reporterNotes, setReporterNotes] = useState("");

  // Section 3: People List
  const [people, setPeople] = useState([]);
  const [availablePersons, setAvailablePersons] = useState([]);
  const [selectedPersonId, setSelectedPersonId] = useState("");
  const [personRole, setPersonRole] = useState("child");
  const [relationshipToChild, setRelationshipToChild] = useState("");
  const [isPrimaryCaregiver, setIsPrimaryCaregiver] = useState(false);
  const [isSubjectOfConcern, setIsSubjectOfConcern] = useState(false);

  // Quick Register New Person sub-form
  const [showQuickRegister, setShowQuickRegister] = useState(false);
  const [creatingPerson, setCreatingPerson] = useState(false);
  const [newPersonFirstName, setNewPersonFirstName] = useState("");
  const [newPersonLastName, setNewPersonLastName] = useState("");
  const [newPersonDob, setNewPersonDob] = useState("");
  const [newPersonGender, setNewPersonGender] = useState("unspecified");
  const [newPersonPhone, setNewPersonPhone] = useState("");
  const [newPersonIndigenousId, setNewPersonIndigenousId] = useState("unspecified");
  const [newPersonBandNation, setNewPersonBandNation] = useState("");

  // Section 4: Concerns
  const [concerns, setConcerns] = useState([
    { concern_type: "neglect", is_primary: true, severity: "Moderate", description: "" }
  ]);

  // Section 5: Specific Incidents (Optional)
  const [incidents, setIncidents] = useState([]);

  // Section 6: Narrative Summary
  const [summary, setSummary] = useState("");

  // Section 7: Missing CRBCL Family & Program Intake Questions
  const [crbclForm, setCrbclForm] = useState(() => createEmptyCrBclIntakeState());

  // Load canonical persons for dropdown selection (with safe fallback to clients that have person_id)
  useEffect(() => {
    referralsApi.listPersons({ limit: 200 })
      .then((res) => {
        const items = res?.items || res || [];
        setAvailablePersons(items.filter((p) => Boolean(p?.id)));
      })
      .catch(() => {
        clientsApi.list({ limit: 100 })
          .then((res) => {
            const items = res?.items || res || [];
            const mapped = items
              .filter((c) => Boolean(c?.person_id))
              .map((c) => ({
                id: c.person_id,
                first_name: c.first_name,
                last_name: c.last_name,
                person_id_number: c.person_id_number,
                client_type: c.client_type,
              }));
            setAvailablePersons(mapped);
          })
          .catch(() => {});
      });
  }, []);

  const handleAddPerson = () => {
    if (!selectedPersonId) {
      toast({ title: "Select a person", description: "Please select an existing person or register a new individual", variant: "destructive" });
      return;
    }
    const person = availablePersons.find((p) => p.id === selectedPersonId);
    if (!person) return;

    if (people.some((p) => p.person_id === selectedPersonId)) {
      toast({ title: "Person already added", description: "This person is already in the intake roster", variant: "destructive" });
      return;
    }

    setPeople([
      ...people,
      {
        person_id: person.id,
        name: `${person.first_name || ""} ${person.last_name || ""}`.trim(),
        person_id_number: person.person_id_number || null,
        role: personRole,
        relationship_to_child: relationshipToChild,
        is_primary_caregiver: isPrimaryCaregiver,
        is_subject_of_concern: isSubjectOfConcern,
      },
    ]);

    setSelectedPersonId("");
    setRelationshipToChild("");
    setIsPrimaryCaregiver(false);
    setIsSubjectOfConcern(false);
  };

  const handleQuickRegisterPerson = async () => {
    if (!newPersonFirstName.trim() || !newPersonLastName.trim()) {
      toast({
        title: "Name required",
        description: "First name and last name are required to register a person",
        variant: "destructive",
      });
      return;
    }

    try {
      setCreatingPerson(true);
      const created = await referralsApi.createPerson({
        first_name: newPersonFirstName.trim(),
        last_name: newPersonLastName.trim(),
        date_of_birth: newPersonDob || undefined,
        gender: newPersonGender !== "unspecified" ? newPersonGender : undefined,
        phone: newPersonPhone.trim() || undefined,
        indigenous_identity: newPersonIndigenousId !== "unspecified" ? newPersonIndigenousId : undefined,
        band_nation: newPersonBandNation.trim() || undefined,
      });

      if (!created?.id) {
        throw new Error("Server did not return a created person record");
      }

      setAvailablePersons((prev) => [created, ...prev]);
      setPeople((prev) => [
        ...prev,
        {
          person_id: created.id,
          name: `${created.first_name} ${created.last_name}`.trim(),
          person_id_number: created.person_id_number || null,
          role: personRole,
          relationship_to_child: relationshipToChild,
          is_primary_caregiver: isPrimaryCaregiver,
          is_subject_of_concern: isSubjectOfConcern,
        },
      ]);

      setNewPersonFirstName("");
      setNewPersonLastName("");
      setNewPersonDob("");
      setNewPersonGender("unspecified");
      setNewPersonPhone("");
      setNewPersonIndigenousId("unspecified");
      setNewPersonBandNation("");
      setRelationshipToChild("");
      setIsPrimaryCaregiver(false);
      setIsSubjectOfConcern(false);
      setShowQuickRegister(false);

      toast({
        title: "Person Registered & Added",
        description: `${created.first_name} ${created.last_name} added to this intake.`,
      });
    } catch (err) {
      toast({
        title: "Failed to register person",
        description: err.message || "Could not create person record",
        variant: "destructive",
      });
    } finally {
      setCreatingPerson(false);
    }
  };

  const handleRemovePerson = (idx) => {
    setPeople(people.filter((_, i) => i !== idx));
  };

  const handleAddConcern = () => {
    setConcerns([
      ...concerns,
      { concern_type: "welfare_concern", is_primary: false, severity: "Moderate", description: "" },
    ]);
  };

  const handleRemoveConcern = (idx) => {
    const removed = concerns[idx];
    const remaining = concerns.filter((_, i) => i !== idx);
    if (removed?.is_primary && remaining.length > 0 && !remaining.some((c) => c.is_primary)) {
      remaining[0] = { ...remaining[0], is_primary: true };
    }
    setConcerns(remaining);
  };

  const handleSetPrimaryConcern = (idx) => {
    setConcerns(concerns.map((c, i) => ({ ...c, is_primary: i === idx })));
  };

  const handleAddIncident = () => {
    setIncidents([
      ...incidents,
      {
        incident_date: receivedDate,
        location_description: "",
        community: community || "",
        description: "",
        immediate_danger: false,
      },
    ]);
  };

  const handleRemoveIncident = (idx) => {
    setIncidents(incidents.filter((_, i) => i !== idx));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!summary.trim()) {
      toast({ title: "Summary required", description: "Please enter an intake narrative summary", variant: "destructive" });
      return;
    }
    if (!priority) {
      setPriorityError(true);
      toast({
        title: "Initial Priority Required",
        description: "Please select an Initial Priority option before submitting.",
        variant: "destructive",
      });
      const el = document.getElementById("priority");
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        el.focus?.();
      }
      return;
    }

    try {
      setSubmitting(true);

      const crbclApplicant = crbclForm.applicant || {};
      const hasCrBclData = Boolean(
        crbclForm.past_crbcl_supports ||
        crbclForm.is_urgent ||
        crbclApplicant.legal_name?.trim() ||
        crbclApplicant.band?.trim() ||
        crbclApplicant.status_number?.trim() ||
        crbclApplicant.health_number?.trim() ||
        crbclForm.children?.length > 0 ||
        crbclForm.other_family_members?.length > 0 ||
        crbclForm.referral_source ||
        crbclForm.family_history?.trim() ||
        crbclForm.selected_services?.length > 0 ||
        crbclForm.requested_supports?.trim() ||
        crbclForm.professionals_involved?.length > 0 ||
        crbclForm.privacy_consent ||
        crbclForm.signature_data_url
      );

      const notesPayload = hasCrBclData
        ? JSON.stringify({
            ...buildCrBclIntakePayload(crbclForm),
            additional_notes: additionalNotes.trim() || undefined,
          })
        : additionalNotes.trim() || undefined;

      const payload = {
        received_date: receivedDate,
        received_method: receivedMethod,
        priority,
        risk_level: riskLevel,
        community: community.trim() || crbclApplicant.band?.trim() || undefined,
        origin_agency: originAgency.trim() || crbclForm.referral_source || undefined,
        notes: notesPayload,
        summary: summary.trim(),
        immediate_safety_concerns: immediateSafety,
        law_enforcement_involved: lawEnforcement,
        law_enforcement_file_number: lawEnforcement ? policeFileNumber.trim() || undefined : undefined,
        law_enforcement_officer_info: lawEnforcement ? officerInfo.trim() || undefined : undefined,
        reporter: {
          is_anonymous: isAnonymous,
          is_mandated_reporter: isMandated,
          wants_notification: wantsNotification,
          reporter_name: isAnonymous ? undefined : reporterName.trim() || undefined,
          organization: reporterOrg.trim() || undefined,
          phone: isAnonymous ? undefined : reporterPhone.trim() || undefined,
          email: isAnonymous ? undefined : reporterEmail.trim() || undefined,
          preferred_contact_method: isAnonymous ? undefined : preferredContactMethod || undefined,
          relationship_to_family: reporterRelationship.trim() || undefined,
          reporter_notes: reporterNotes.trim() || undefined,
        },
        people: people.map((p) => ({
          person_id: p.person_id,
          role: p.role,
          relationship_to_child: p.relationship_to_child || undefined,
          is_primary_caregiver: p.is_primary_caregiver,
          is_subject_of_concern: p.is_subject_of_concern,
        })),
        concerns: concerns.map((c) => ({
          concern_type: c.concern_type,
          is_primary: c.is_primary,
          severity: c.severity,
          description: c.description.trim() || undefined,
        })),
        incidents: incidents
          .filter((inc) => inc.description.trim())
          .map((inc) => ({
            incident_date: inc.incident_date || undefined,
            location_description: inc.location_description.trim() || undefined,
            community: inc.community.trim() || undefined,
            description: inc.description.trim(),
            immediate_danger: Boolean(inc.immediate_danger),
            law_enforcement_involved: lawEnforcement,
            police_file_number: lawEnforcement ? policeFileNumber.trim() || undefined : undefined,
            officer_info: lawEnforcement ? officerInfo.trim() || undefined : undefined,
          })),
      };

      const created = await referralsApi.create(payload);
      if (!created?.id) {
        throw new Error("Server did not return a created referral ID");
      }

      toast({
        title: isReferral ? "Referral Initiated" : "Intake Referral Created",
        description: `Reference #${created.referral_number || "Draft"} saved successfully.`,
      });

      navigate(`${basePath}/${created.id}`);
    } catch (err) {
      toast({
        title: "Failed to create intake",
        description: err.message || "An error occurred while saving the referral",
        variant: "destructive",
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6 pb-16">
      {/* Header */}
      <div className="flex items-center justify-between border-b pb-4">
        <div className="flex items-center gap-3">
          <Button type="button" variant="ghost" size="icon" onClick={() => navigate(basePath)}>
            <ArrowLeft className="w-5 h-5" />
          </Button>
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Badge variant="outline" className="text-xs bg-primary/10 text-primary border-primary/20">
                {isReferral ? "Community Referral" : "Intake Referral"}
              </Badge>
            </div>
            <h1 className="text-2xl font-bold font-heading text-foreground">
              {isReferral ? "Initiate Community Referral" : "Log New Intake Referral"}
            </h1>
            <p className="text-xs text-muted-foreground">
              {isReferral
                ? "Connect individuals and families to lodge navigation services, community resources, and programs"
                : "Capture front-door referral details, confidential reporter, involved persons, incidents, and screening concerns"}
            </p>
          </div>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Section 1: Referral Channel & Details */}
        <Card className="border shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-semibold flex items-center gap-2">
              <Inbox className="w-4 h-4 text-primary" />
              <span>1. Intake Reception & Origin</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="receivedDate">Received Date *</Label>
                <Input
                  id="receivedDate"
                  type="date"
                  value={receivedDate}
                  onChange={(e) => setReceivedDate(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="receivedMethod">Intake Channel *</Label>
                <Select value={receivedMethod} onValueChange={setReceivedMethod}>
                  <SelectTrigger id="receivedMethod">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="phone">Telephone Call</SelectItem>
                    <SelectItem value="in_person">In Person / Walk-In</SelectItem>
                    <SelectItem value="electronic">Electronic / Web Portal</SelectItem>
                    <SelectItem value="law_enforcement">Law Enforcement / Police</SelectItem>
                    <SelectItem value="school">School / Educator</SelectItem>
                    <SelectItem value="healthcare">Healthcare / Hospital</SelectItem>
                    <SelectItem value="self_referral">Child / Youth Self-Referral</SelectItem>
                    <SelectItem value="community_member">Community Member / Relative</SelectItem>
                    <SelectItem value="other">Other</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="community">Nation / Community</Label>
                <Input
                  id="community"
                  placeholder="e.g. Muscowpetung Saulteaux Nation, Regina"
                  value={community}
                  onChange={(e) => setCommunity(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="originAgency">Originating Agency / Source</Label>
                <Input
                  id="originAgency"
                  placeholder="e.g. Ministry of Social Services, Tribal Council"
                  value={originAgency}
                  onChange={(e) => setOriginAgency(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="riskLevel">Risk Assessment Level</Label>
                <Select value={riskLevel} onValueChange={setRiskLevel}>
                  <SelectTrigger id="riskLevel">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Critical">Critical</SelectItem>
                    <SelectItem value="High">High</SelectItem>
                    <SelectItem value="Moderate">Moderate</SelectItem>
                    <SelectItem value="Low">Low</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="additionalNotes">Additional Intake Notes</Label>
              <Textarea
                id="additionalNotes"
                rows={2}
                placeholder="Screening context, cultural protocols requested, or routing notes..."
                value={additionalNotes}
                onChange={(e) => setAdditionalNotes(e.target.value)}
              />
            </div>

            <div className="pt-2 flex flex-col sm:flex-row gap-6 border-t">
              <div className="flex items-center space-x-2">
                <Checkbox
                  id="immediateSafety"
                  checked={immediateSafety}
                  onCheckedChange={setImmediateSafety}
                />
                <Label htmlFor="immediateSafety" className="text-sm font-medium text-red-600 cursor-pointer">
                  Immediate safety / protection danger flags present
                </Label>
              </div>

              <div className="flex items-center space-x-2">
                <Checkbox
                  id="lawEnforcement"
                  checked={lawEnforcement}
                  onCheckedChange={setLawEnforcement}
                />
                <Label htmlFor="lawEnforcement" className="text-sm font-medium cursor-pointer">
                  Law Enforcement / Police currently involved
                </Label>
              </div>
            </div>

            {lawEnforcement && (
              <div className="p-3 bg-muted/40 rounded-lg grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="policeFile">Police File / Occurrence Number</Label>
                  <Input
                    id="policeFile"
                    placeholder="e.g. RCMP File #2026-98124"
                    value={policeFileNumber}
                    onChange={(e) => setPoliceFileNumber(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="officerInfo">Police Officer Name / Detachment</Label>
                  <Input
                    id="officerInfo"
                    placeholder="e.g. Cst. J. Smith, Fort Qu'Appelle RCMP"
                    value={officerInfo}
                    onChange={(e) => setOfficerInfo(e.target.value)}
                  />
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Section 2: Confidential Reporter */}
        <Card className="border shadow-sm border-amber-200/60 bg-amber-50/10">
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-semibold flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-amber-600" />
                <span>2. Confidential Reporter Information</span>
              </div>
              <Badge variant="outline" className="text-xs bg-amber-100 text-amber-900 border-amber-300">
                Protected by Privacy Rules
              </Badge>
            </CardTitle>
            <CardDescription className="text-xs">
              Reporter identity is strictly confidential and protected by backend authorization.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-center gap-6 pb-2 border-b">
              <div className="flex items-center space-x-2">
                <Checkbox
                  id="isAnonymous"
                  checked={isAnonymous}
                  onCheckedChange={setIsAnonymous}
                />
                <Label htmlFor="isAnonymous" className="text-sm font-medium cursor-pointer">
                  Reporter requests full anonymity
                </Label>
              </div>

              <div className="flex items-center space-x-2">
                <Checkbox
                  id="isMandated"
                  checked={isMandated}
                  onCheckedChange={setIsMandated}
                />
                <Label htmlFor="isMandated" className="text-sm font-medium cursor-pointer">
                  Mandated Reporter (Medical, School, Police, Social Worker)
                </Label>
              </div>

              {!isAnonymous && (
                <div className="flex items-center space-x-2">
                  <Checkbox
                    id="wantsNotification"
                    checked={wantsNotification}
                    onCheckedChange={setWantsNotification}
                  />
                  <Label htmlFor="wantsNotification" className="text-sm font-medium cursor-pointer">
                    Reporter requests outcome notification
                  </Label>
                </div>
              )}
            </div>

            {!isAnonymous ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="repName">Reporter Full Name</Label>
                  <Input
                    id="repName"
                    placeholder="Full Name"
                    value={reporterName}
                    onChange={(e) => setReporterName(e.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="repOrg">Organization / Agency</Label>
                  <Input
                    id="repOrg"
                    placeholder="e.g. Muscowpetung School, Regina General Hospital"
                    value={reporterOrg}
                    onChange={(e) => setReporterOrg(e.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="repPhone">Phone Number</Label>
                  <Input
                    id="repPhone"
                    placeholder="306-..."
                    value={reporterPhone}
                    onChange={(e) => setReporterPhone(e.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="repEmail">Email Address</Label>
                  <Input
                    id="repEmail"
                    type="email"
                    placeholder="reporter@agency.ca"
                    value={reporterEmail}
                    onChange={(e) => setReporterEmail(e.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="repContactMethod">Preferred Contact Method</Label>
                  <Select value={preferredContactMethod} onValueChange={setPreferredContactMethod}>
                    <SelectTrigger id="repContactMethod">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="phone">Telephone Call</SelectItem>
                      <SelectItem value="email">Email</SelectItem>
                      <SelectItem value="in_person">In Person</SelectItem>
                      <SelectItem value="mail">Written Mail</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="repRel">Relationship to Family / Children</Label>
                  <Input
                    id="repRel"
                    placeholder="e.g. Teacher, Neighbor, Aunt, Public Health Nurse"
                    value={reporterRelationship}
                    onChange={(e) => setReporterRelationship(e.target.value)}
                  />
                </div>
              </div>
            ) : (
              <div className="p-3 bg-muted rounded-lg text-xs text-muted-foreground">
                Anonymous reporter: Identity details are withheld.
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="repNotes">Confidential Reporter Notes</Label>
              <Textarea
                id="repNotes"
                rows={2}
                placeholder="Safety instructions for contacting reporter, best call times, or confidentiality context..."
                value={reporterNotes}
                onChange={(e) => setReporterNotes(e.target.value)}
              />
            </div>
          </CardContent>
        </Card>

        {/* Section 3: Involved Persons */}
        <Card className="border shadow-sm">
          <CardHeader className="pb-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base font-semibold flex items-center gap-2">
                  <Users className="w-4 h-4 text-primary" />
                  <span>3. Involved Individuals & Family Members</span>
                </CardTitle>
                <CardDescription className="text-xs">
                  Link existing canonical person records or quickly register a new person for this intake.
                </CardDescription>
              </div>
              <Button
                type="button"
                size="sm"
                variant={showQuickRegister ? "secondary" : "outline"}
                onClick={() => setShowQuickRegister(!showQuickRegister)}
                className="gap-1.5 h-8 self-start sm:self-auto"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>{showQuickRegister ? "Close Quick Register" : "+ Quick Register New Person"}</span>
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Inline Quick Register Sub-Form */}
            {showQuickRegister && (
              <div className="p-4 border border-primary/25 bg-primary/5 rounded-lg space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-primary">
                    Quick Register New Person (uses selected Intake Role & Relationship below)
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs">First Name *</Label>
                    <Input
                      className="h-9 bg-background"
                      placeholder="First Name"
                      value={newPersonFirstName}
                      onChange={(e) => setNewPersonFirstName(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Last Name *</Label>
                    <Input
                      className="h-9 bg-background"
                      placeholder="Last Name"
                      value={newPersonLastName}
                      onChange={(e) => setNewPersonLastName(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Date of Birth</Label>
                    <Input
                      className="h-9 bg-background"
                      type="date"
                      value={newPersonDob}
                      onChange={(e) => setNewPersonDob(e.target.value)}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs">Gender</Label>
                    <Select value={newPersonGender} onValueChange={setNewPersonGender}>
                      <SelectTrigger className="h-9 bg-background">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="unspecified">Unspecified</SelectItem>
                        <SelectItem value="Female">Female</SelectItem>
                        <SelectItem value="Male">Male</SelectItem>
                        <SelectItem value="Non-binary">Non-binary</SelectItem>
                        <SelectItem value="Two-Spirit">Two-Spirit</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Phone</Label>
                    <Input
                      className="h-9 bg-background"
                      placeholder="306-..."
                      value={newPersonPhone}
                      onChange={(e) => setNewPersonPhone(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Indigenous Identity</Label>
                    <Select value={newPersonIndigenousId} onValueChange={setNewPersonIndigenousId}>
                      <SelectTrigger className="h-9 bg-background">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="unspecified">Unspecified</SelectItem>
                        <SelectItem value="First Nations">First Nations</SelectItem>
                        <SelectItem value="Métis">Métis</SelectItem>
                        <SelectItem value="Inuit">Inuit</SelectItem>
                        <SelectItem value="Non-Indigenous">Non-Indigenous</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Band / Nation</Label>
                    <Input
                      className="h-9 bg-background"
                      placeholder="e.g. Muscowpetung"
                      value={newPersonBandNation}
                      onChange={(e) => setNewPersonBandNation(e.target.value)}
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-1">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setShowQuickRegister(false)}
                    disabled={creatingPerson}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleQuickRegisterPerson}
                    disabled={creatingPerson}
                    className="gap-1.5"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>{creatingPerson ? "Registering..." : "Create & Add to Intake"}</span>
                  </Button>
                </div>
              </div>
            )}

            {/* Person Adder Bar */}
            <div className="p-3 bg-muted/30 border rounded-lg space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">Select Individual</Label>
                  <Select value={selectedPersonId} onValueChange={setSelectedPersonId}>
                    <SelectTrigger className="h-9">
                      <SelectValue placeholder="Choose Person..." />
                    </SelectTrigger>
                    <SelectContent>
                      {availablePersons.length === 0 ? (
                        <SelectItem value="__none" disabled>
                          No existing persons loaded — use Quick Register above
                        </SelectItem>
                      ) : (
                        availablePersons.map((p) => (
                          <SelectItem key={p.id} value={p.id}>
                            {p.first_name} {p.last_name}
                            {p.person_id_number ? ` (#${p.person_id_number})` : ""}
                          </SelectItem>
                        ))
                      )}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs">Role in Intake</Label>
                  <Select value={personRole} onValueChange={setPersonRole}>
                    <SelectTrigger className="h-9">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="child">Child / Youth (Subject of Intake)</SelectItem>
                      <SelectItem value="parent">Parent / Biological Parent</SelectItem>
                      <SelectItem value="guardian">Legal Guardian / Custodian</SelectItem>
                      <SelectItem value="alleged_person_of_concern">Alleged Person of Concern</SelectItem>
                      <SelectItem value="relative">Extended Kin / Relative</SelectItem>
                      <SelectItem value="other_adult">Household Adult / Other</SelectItem>
                      <SelectItem value="collateral">Collateral Contact</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs">Relationship Context</Label>
                  <Input
                    className="h-9"
                    placeholder="e.g. Mother, Eldest Child"
                    value={relationshipToChild}
                    onChange={(e) => setRelationshipToChild(e.target.value)}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex flex-wrap items-center gap-5">
                  <div className="flex items-center space-x-2">
                    <Checkbox
                      id="isCaregiver"
                      checked={isPrimaryCaregiver}
                      onCheckedChange={setIsPrimaryCaregiver}
                    />
                    <Label htmlFor="isCaregiver" className="text-xs cursor-pointer">
                      Primary Caregiver in Household
                    </Label>
                  </div>

                  <div className="flex items-center space-x-2">
                    <Checkbox
                      id="isSubjectOfConcern"
                      checked={isSubjectOfConcern}
                      onCheckedChange={setIsSubjectOfConcern}
                    />
                    <Label htmlFor="isSubjectOfConcern" className="text-xs cursor-pointer text-amber-700 font-medium">
                      Subject of Protection Concern
                    </Label>
                  </div>
                </div>

                <Button type="button" size="sm" onClick={handleAddPerson} className="h-8 gap-1">
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add to Intake</span>
                </Button>
              </div>
            </div>

            {/* People Table */}
            {people.length > 0 ? (
              <div className="border rounded-lg overflow-hidden">
                <table className="w-full text-xs text-left">
                  <thead className="bg-muted/50 text-muted-foreground border-b font-medium">
                    <tr>
                      <th className="px-3 py-2">Name</th>
                      <th className="px-3 py-2">Role</th>
                      <th className="px-3 py-2">Relationship</th>
                      <th className="px-3 py-2">Caregiver</th>
                      <th className="px-3 py-2">Subject of Concern</th>
                      <th className="px-3 py-2 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {people.map((p, idx) => (
                      <tr key={p.person_id} className="hover:bg-muted/20">
                        <td className="px-3 py-2 font-medium">
                          {p.name}
                          {p.person_id_number && (
                            <span className="ml-1.5 text-[10px] font-mono text-muted-foreground">
                              #{p.person_id_number}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2 capitalize">
                          <Badge variant={p.role === "child" ? "default" : "secondary"} className="text-[10px]">
                            {p.role.replace(/_/g, " ")}
                          </Badge>
                        </td>
                        <td className="px-3 py-2 text-muted-foreground">{p.relationship_to_child || "—"}</td>
                        <td className="px-3 py-2">{p.is_primary_caregiver ? "Yes" : "No"}</td>
                        <td className="px-3 py-2">
                          {p.is_subject_of_concern ? (
                            <Badge variant="outline" className="text-[10px] border-amber-300 text-amber-800 bg-amber-50">
                              Yes
                            </Badge>
                          ) : (
                            "No"
                          )}
                        </td>
                        <td className="px-3 py-2 text-right">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6 text-red-500 hover:text-red-700"
                            onClick={() => handleRemovePerson(idx)}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground italic">
                No individuals added yet. Select an existing person or use "+ Quick Register New Person" above.
              </p>
            )}
          </CardContent>
        </Card>

        {/* Section 4: Structured Concerns */}
        <Card className="border shadow-sm">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-base font-semibold flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-500" />
                  <span>4. Structured Screening Concerns</span>
                </CardTitle>
                <CardDescription className="text-xs">
                  Categorized safety concerns and allegations. Exactly one must be marked Primary.
                </CardDescription>
              </div>
              <Button type="button" size="sm" variant="outline" onClick={handleAddConcern} className="gap-1 h-8">
                <Plus className="w-3.5 h-3.5" />
                <span>Add Concern</span>
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {concerns.map((c, idx) => (
              <div key={idx} className="p-3 border rounded-lg bg-muted/10 space-y-2">
                <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                  <div className="flex-1 space-y-1">
                    <Label className="text-xs">Concern Type</Label>
                    <Select
                      value={c.concern_type}
                      onValueChange={(val) => {
                        const updated = [...concerns];
                        updated[idx].concern_type = val;
                        setConcerns(updated);
                      }}
                    >
                      <SelectTrigger className="h-9">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {CONCERN_TYPES.map((ct) => (
                          <SelectItem key={ct.key} value={ct.key}>{ct.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="w-32 space-y-1">
                    <Label className="text-xs">Severity</Label>
                    <Select
                      value={c.severity}
                      onValueChange={(val) => {
                        const updated = [...concerns];
                        updated[idx].severity = val;
                        setConcerns(updated);
                      }}
                    >
                      <SelectTrigger className="h-9">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Low">Low</SelectItem>
                        <SelectItem value="Moderate">Moderate</SelectItem>
                        <SelectItem value="High">High</SelectItem>
                        <SelectItem value="Critical">Critical</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="flex items-center gap-4 pt-4">
                    <div className="flex items-center space-x-2">
                      <Checkbox
                        id={`primary-${idx}`}
                        checked={c.is_primary}
                        onCheckedChange={() => handleSetPrimaryConcern(idx)}
                      />
                      <Label htmlFor={`primary-${idx}`} className="text-xs font-semibold cursor-pointer text-primary">
                        Primary Concern
                      </Label>
                    </div>

                    {concerns.length > 1 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-red-500"
                        onClick={() => handleRemoveConcern(idx)}
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    )}
                  </div>
                </div>

                <div>
                  <Input
                    className="h-8 text-xs"
                    placeholder="Specific clinical details regarding this concern..."
                    value={c.description}
                    onChange={(e) => {
                      const updated = [...concerns];
                      updated[idx].description = e.target.value;
                      setConcerns(updated);
                    }}
                  />
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        {/* Section 5: Specific Incident Details (Optional) */}
        <Card className="border shadow-sm">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-base font-semibold flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-primary" />
                  <span>5. Specific Incident Details (Optional)</span>
                </CardTitle>
                <CardDescription className="text-xs">
                  Log discrete incident events, dates, and locations linked to this referral.
                </CardDescription>
              </div>
              <Button type="button" size="sm" variant="outline" onClick={handleAddIncident} className="gap-1 h-8">
                <Plus className="w-3.5 h-3.5" />
                <span>Add Incident</span>
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {incidents.length === 0 ? (
              <p className="text-xs text-muted-foreground italic">
                No specific incidents added yet. Click "+ Add Incident" if there is a discrete dated event to document.
              </p>
            ) : (
              incidents.map((inc, idx) => (
                <div key={idx} className="p-3 border rounded-lg bg-muted/10 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <Label className="text-xs">Incident Date</Label>
                      <Input
                        type="date"
                        className="h-9"
                        value={inc.incident_date}
                        onChange={(e) => {
                          const updated = [...incidents];
                          updated[idx].incident_date = e.target.value;
                          setIncidents(updated);
                        }}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Location</Label>
                      <Input
                        className="h-9"
                        placeholder="e.g. Family residence, School"
                        value={inc.location_description}
                        onChange={(e) => {
                          const updated = [...incidents];
                          updated[idx].location_description = e.target.value;
                          setIncidents(updated);
                        }}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Community</Label>
                      <Input
                        className="h-9"
                        placeholder="Community / Reserve"
                        value={inc.community}
                        onChange={(e) => {
                          const updated = [...incidents];
                          updated[idx].community = e.target.value;
                          setIncidents(updated);
                        }}
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs">Incident Description</Label>
                    <Textarea
                      rows={2}
                      placeholder="Describe what happened, who was present, and immediate impact..."
                      value={inc.description}
                      onChange={(e) => {
                        const updated = [...incidents];
                        updated[idx].description = e.target.value;
                        setIncidents(updated);
                      }}
                    />
                  </div>

                  <div className="flex items-center justify-between">
                    <div className="flex items-center space-x-2">
                      <Checkbox
                        id={`inc-danger-${idx}`}
                        checked={inc.immediate_danger}
                        onCheckedChange={(val) => {
                          const updated = [...incidents];
                          updated[idx].immediate_danger = Boolean(val);
                          setIncidents(updated);
                        }}
                      />
                      <Label htmlFor={`inc-danger-${idx}`} className="text-xs font-medium text-red-600 cursor-pointer">
                        Immediate danger to child reported in this event
                      </Label>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 text-xs text-red-500 hover:text-red-700 gap-1"
                      onClick={() => handleRemoveIncident(idx)}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Remove</span>
                    </Button>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        {/* Section 6: Narrative Summary */}
        <Card className="border shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-semibold flex items-center gap-2">
              <FileText className="w-4 h-4 text-primary" />
              <span>6. Incident Narrative & Initial Summary *</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Textarea
              rows={4}
              placeholder="Provide a comprehensive factual summary of the incident or concern reported during intake..."
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              required
            />
          </CardContent>
        </Card>

        {/* Section 7: CRBCL Family & Service Intake Questions */}
        <div className="pt-2 space-y-4">
          <div className="border-b pb-2">
            <h2 className="text-base font-semibold text-foreground">
              7. Family Information, Services &amp; Authorization
            </h2>
          </div>
          <CrbclIntakeFormBody
            value={crbclForm}
            onChange={setCrbclForm}
            allowSavedSignature
            required={false}
            footerSlot={
              <div className="space-y-1.5 max-w-md">
                <Label htmlFor="priority">
                  Initial Priority <span className="text-destructive">*</span>
                </Label>
                <Select
                  value={priority}
                  onValueChange={(val) => {
                    setPriority(val);
                    setPriorityError(false);
                  }}
                >
                  <SelectTrigger
                    id="priority"
                    className={
                      priorityError && !priority
                        ? "border-destructive ring-1 ring-destructive"
                        : ""
                    }
                  >
                    <SelectValue placeholder="Select priority" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Crisis">Crisis (Immediate Safety Intervention)</SelectItem>
                    <SelectItem value="High">High (Within 24 Hours)</SelectItem>
                    <SelectItem value="Medium">Medium (Standard Assessment)</SelectItem>
                    <SelectItem value="Low">Low (Routine Support)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            }
          />
        </div>

        {/* Action Bar */}
        <div className="flex items-center justify-end gap-3 pt-4 border-t">
          <Button type="button" variant="outline" onClick={() => navigate(basePath)}>
            Cancel
          </Button>
          <Button type="submit" disabled={submitting} className="min-w-[140px]">
            {submitting ? "Saving..." : isReferral ? "Create Referral" : "Log Intake Referral"}
          </Button>
        </div>
      </form>
    </div>
  );
}
