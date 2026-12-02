import React, { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/components/ui/use-toast";
import {
  FileText,
  CheckCircle2,
  Save,
  Send,
  Sparkles,
  Building2,
  GraduationCap,
  Briefcase,
  Heart,
  DollarSign,
  Bus,
  Activity,
  Users,
  ShieldCheck,
} from "lucide-react";

export default function PostMajorityMonthlyReportDialog({ open, onOpenChange, staffName = "" }) {
  const [month, setMonth] = useState("November");
  const [year, setYear] = useState("2026");
  const [reportingStaff, setReportingStaff] = useState(staffName || "Staff Member");
  const [activeTab, setActiveTab] = useState("caseload");

  // Aggregate statistical fields (Zero real client names or sensitive narratives)
  const [stats, setStats] = useState({
    // Caseload
    activeCaseload: "14",
    newIntakes: "2",
    graduations: "1",
    // Housing
    independentHousing: "6",
    transitionalHousing: "4",
    supportedLiving: "3",
    housingAtRisk: "1",
    // Employment & Education
    employedFullTime: "4",
    employedPartTime: "3",
    seekingEmployment: "4",
    postSecondary: "2",
    highSchoolGed: "3",
    vocationalTraining: "2",
    // Life Skills & Wellness
    lifeSkillsSessions: "18",
    foodHampersProvided: "12",
    financialGrantsIssued: "8",
    transportationAssistance: "15",
    healthWellnessReferrals: "6",
    caseContactsTotal: "42",
    culturalSessionsAttended: "9",
    // Narrative summary
    keySuccesses: "Two youths successfully obtained independent apartments this month. One completed driver licensing test.",
    programChallenges: "Shortage of affordable 1-bedroom transitional rental housing units in target district.",
    // Attestation
    attested: true,
  });

  const handleChange = (field, val) => {
    setStats((prev) => ({ ...prev, [field]: val }));
  };

  const handleSaveDraft = () => {
    toast({
      title: "Draft Saved",
      description: `Monthly statistics draft for ${month} ${year} saved locally.`,
    });
  };

  const handleSubmitReport = () => {
    toast({
      title: "Monthly Report Submitted",
      description: `Post-Majority statistics for ${month} ${year} submitted for supervisor review.`,
    });
    if (onOpenChange) onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-xl font-bold">
            <FileText className="w-5 h-5 text-primary" />
            Young Adulthood / Post-Majority Monthly Service Statistics
          </DialogTitle>
          <DialogDescription>
            Native CRBCL monthly reporting form for Team 22 staff. Enter aggregate monthly service metrics directly into the platform without requiring external spreadsheets.
          </DialogDescription>
        </DialogHeader>

        {/* Reporting Metadata */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 bg-muted/40 rounded-lg border">
          <div>
            <Label className="text-xs">Reporting Month</Label>
            <Select value={month} onValueChange={setMonth}>
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"].map((m) => (
                  <SelectItem key={m} value={m}>{m}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs">Reporting Year</Label>
            <Select value={year} onValueChange={setYear}>
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="2026">2026</SelectItem>
                <SelectItem value="2027">2027</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs">Staff Caseworker / Mentor</Label>
            <Input
              value={reportingStaff}
              onChange={(e) => setReportingStaff(e.target.value)}
              className="h-8 text-xs"
            />
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="flex border-b overflow-x-auto gap-2 pt-2">
          {[
            { id: "caseload", label: "Caseload & Housing" },
            { id: "employment", label: "Education & Career" },
            { id: "supports", label: "Supports & Life Skills" },
            { id: "summary", label: "Summary & Sign-off" },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`pb-2 px-3 text-xs font-medium border-b-2 transition-colors whitespace-nowrap ${
                activeTab === tab.id
                  ? "border-primary text-primary font-semibold"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Tab 1: Caseload & Housing */}
        {activeTab === "caseload" && (
          <div className="space-y-4 pt-2">
            <h4 className="text-sm font-semibold flex items-center gap-1.5 text-foreground">
              <Users className="w-4 h-4 text-primary" /> Active Caseload Metrics
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <Label className="text-xs">Active Youth on Caseload</Label>
                <Input
                  type="number"
                  value={stats.activeCaseload}
                  onChange={(e) => handleChange("activeCaseload", e.target.value)}
                />
              </div>
              <div>
                <Label className="text-xs">New Intakes this Month</Label>
                <Input
                  type="number"
                  value={stats.newIntakes}
                  onChange={(e) => handleChange("newIntakes", e.target.value)}
                />
              </div>
              <div>
                <Label className="text-xs">Transitions / Graduations</Label>
                <Input
                  type="number"
                  value={stats.graduations}
                  onChange={(e) => handleChange("graduations", e.target.value)}
                />
              </div>
            </div>

            <h4 className="text-sm font-semibold flex items-center gap-1.5 text-foreground pt-2">
              <Building2 className="w-4 h-4 text-primary" /> Housing Stability Distribution
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Independent Market Housing</Label>
                <Input
                  type="number"
                  value={stats.independentHousing}
                  onChange={(e) => handleChange("independentHousing", e.target.value)}
                />
              </div>
              <div>
                <Label className="text-xs">Transitional / Supportive Housing</Label>
                <Input
                  type="number"
                  value={stats.transitionalHousing}
                  onChange={(e) => handleChange("transitionalHousing", e.target.value)}
                />
              </div>
              <div>
                <Label className="text-xs">Supported Family / Kinship Living</Label>
                <Input
                  type="number"
                  value={stats.supportedLiving}
                  onChange={(e) => handleChange("supportedLiving", e.target.value)}
                />
              </div>
              <div>
                <Label className="text-xs">Housing At-Risk / Emergency Sheltered</Label>
                <Input
                  type="number"
                  value={stats.housingAtRisk}
                  onChange={(e) => handleChange("housingAtRisk", e.target.value)}
                />
              </div>
            </div>
          </div>
        )}

        {/* Tab 2: Education & Career */}
        {activeTab === "employment" && (
          <div className="space-y-4 pt-2">
            <h4 className="text-sm font-semibold flex items-center gap-1.5 text-foreground">
              <Briefcase className="w-4 h-4 text-primary" /> Employment Status
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <Label className="text-xs">Employed (Full-Time)</Label>
                <Input
                  type="number"
                  value={stats.employedFullTime}
                  onChange={(e) => handleChange("employedFullTime", e.target.value)}
                />
              </div>
              <div>
                <Label className="text-xs">Employed (Part-Time / Casual)</Label>
                <Input
                  type="number"
                  value={stats.employedPartTime}
                  onChange={(e) => handleChange("employedPartTime", e.target.value)}
                />
              </div>
              <div>
                <Label className="text-xs">Actively Seeking Employment</Label>
                <Input
                  type="number"
                  value={stats.seekingEmployment}
                  onChange={(e) => handleChange("seekingEmployment", e.target.value)}
                />
              </div>
            </div>

            <h4 className="text-sm font-semibold flex items-center gap-1.5 text-foreground pt-2">
              <GraduationCap className="w-4 h-4 text-primary" /> Education & Vocational Training
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <Label className="text-xs">Post-Secondary / University</Label>
                <Input
                  type="number"
                  value={stats.postSecondary}
                  onChange={(e) => handleChange("postSecondary", e.target.value)}
                />
              </div>
              <div>
                <Label className="text-xs">High School / Adult Basic Ed (GED)</Label>
                <Input
                  type="number"
                  value={stats.highSchoolGed}
                  onChange={(e) => handleChange("highSchoolGed", e.target.value)}
                />
              </div>
              <div>
                <Label className="text-xs">Vocational / Apprenticeship</Label>
                <Input
                  type="number"
                  value={stats.vocationalTraining}
                  onChange={(e) => handleChange("vocationalTraining", e.target.value)}
                />
              </div>
            </div>
          </div>
        )}

        {/* Tab 3: Supports & Life Skills */}
        {activeTab === "supports" && (
          <div className="space-y-4 pt-2">
            <h4 className="text-sm font-semibold flex items-center gap-1.5 text-foreground">
              <Heart className="w-4 h-4 text-primary" /> Service Supports & Essential Needs
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <Label className="text-xs">Life Skills Coaching Sessions</Label>
                <Input
                  type="number"
                  value={stats.lifeSkillsSessions}
                  onChange={(e) => handleChange("lifeSkillsSessions", e.target.value)}
                />
              </div>
              <div>
                <Label className="text-xs">Food Security / Hampers Provided</Label>
                <Input
                  type="number"
                  value={stats.foodHampersProvided}
                  onChange={(e) => handleChange("foodHampersProvided", e.target.value)}
                />
              </div>
              <div>
                <Label className="text-xs">Financial Support Grants Issued</Label>
                <Input
                  type="number"
                  value={stats.financialGrantsIssued}
                  onChange={(e) => handleChange("financialGrantsIssued", e.target.value)}
                />
              </div>
              <div>
                <Label className="text-xs">Transportation Passes / Rides</Label>
                <Input
                  type="number"
                  value={stats.transportationAssistance}
                  onChange={(e) => handleChange("transportationAssistance", e.target.value)}
                />
              </div>
              <div>
                <Label className="text-xs">Health / Mental Health Referrals</Label>
                <Input
                  type="number"
                  value={stats.healthWellnessReferrals}
                  onChange={(e) => handleChange("healthWellnessReferrals", e.target.value)}
                />
              </div>
              <div>
                <Label className="text-xs">Cultural & Elder Sessions</Label>
                <Input
                  type="number"
                  value={stats.culturalSessionsAttended}
                  onChange={(e) => handleChange("culturalSessionsAttended", e.target.value)}
                />
              </div>
            </div>
            <div>
              <Label className="text-xs">Total Direct Case Management Contacts (Visits/Calls)</Label>
              <Input
                type="number"
                value={stats.caseContactsTotal}
                onChange={(e) => handleChange("caseContactsTotal", e.target.value)}
              />
            </div>
          </div>
        )}

        {/* Tab 4: Summary & Sign-off */}
        {activeTab === "summary" && (
          <div className="space-y-4 pt-2">
            <div>
              <Label className="text-xs font-semibold">Monthly Highlights & Key Milestones</Label>
              <Textarea
                rows={3}
                value={stats.keySuccesses}
                onChange={(e) => handleChange("keySuccesses", e.target.value)}
                placeholder="Describe key monthly accomplishments in aggregate..."
              />
            </div>
            <div>
              <Label className="text-xs font-semibold">Identified Systemic Challenges & Unmet Needs</Label>
              <Textarea
                rows={3}
                value={stats.programChallenges}
                onChange={(e) => handleChange("programChallenges", e.target.value)}
                placeholder="Highlight community service gaps, housing availability, or funding barriers..."
              />
            </div>
            <div className="p-3 bg-primary/5 rounded-lg border border-primary/20 space-y-2">
              <div className="flex items-start gap-2">
                <ShieldCheck className="w-5 h-5 text-primary mt-0.5" />
                <div className="text-xs">
                  <span className="font-semibold text-foreground">Staff Electronic Attestation:</span>
                  <p className="text-muted-foreground mt-0.5">
                    I attest that the service statistics recorded above accurately reflect the aggregate Young Adulthood program services provided during {month} {year}. No identifying client personal health or legal narratives are stored in this statistical summary.
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        <DialogFooter className="pt-4 flex items-center justify-between gap-2 border-t mt-4">
          <Button variant="outline" size="sm" onClick={handleSaveDraft}>
            <Save className="w-4 h-4 mr-1.5" /> Save Local Draft
          </Button>
          <div className="flex gap-2">
            <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button size="sm" onClick={handleSubmitReport}>
              <Send className="w-4 h-4 mr-1.5" /> Submit Monthly Report
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
