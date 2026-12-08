import React, { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Loader2,
  UserPlus,
  Mail,
  Lock,
  Eye,
  EyeOff,
  Copy,
  Check,
  Sparkles,
  ShieldCheck,
  RefreshCw,
  Send,
  Briefcase,
  Crown,
  Shield,
} from "lucide-react";
import { api } from "@/api";
import TeamAccessPicker from "@/components/admin/TeamAccessPicker";
import { CEO_SECTION_OPTIONS, CEO_ACTION_OPTIONS } from "@/components/ceo/ExecutiveOfficePanel";
import { toast } from "@/components/ui/use-toast";
import { DEPARTMENTS } from "@/constants/departments";
import { POSITION_CATALOG } from "@/constants/positions";
import { getDashboardPathForRole } from "@/constants/roles";
import { useAdminRoles } from "@/hooks/useAdminRoles";

const NO_POSITION_VALUE = "__none__";
const PENDING_ROLE_VALUE = "__pending__";

export default function InviteUserDialog({ open, onOpenChange, onInvited }) {
  const { roles: availableRoles, rolesLoading, rolesError, rolesAuthError, retry: retryRoles } = useAdminRoles(open);
  const [mode, setMode] = useState("direct"); // "direct" | "invite"
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [position, setPosition] = useState("");
  const [role, setRole] = useState("");
  const [department, setDepartment] = useState("");
  const [teamAccess, setTeamAccess] = useState([]);
  const [ceoFullAccess, setCeoFullAccess] = useState(false);
  const [ceoSections, setCeoSections] = useState(["overview", "initiatives", "updates"]);
  const [ceoActions, setCeoActions] = useState(["submit_department_update"]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [createdSuccess, setCreatedSuccess] = useState(null);
  const [copied, setCopied] = useState(false);

  const isAssociateCEO = position === "Associate Executive Officer";
  const isExecAssistant = position === "Executive Assistant";
  const isCeoOfficePosition = isAssociateCEO || isExecAssistant;

  const toggleCeoItem = (list, key) =>
    list.includes(key) ? list.filter((item) => item !== key) : [...list, key];

  const generatePassword = () => {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%";
    let pwd = "CRB#";
    for (let i = 0; i < 8; i++) {
      pwd += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    setPassword(pwd);
    setShowPassword(true);
  };

  const reset = () => {
    setMode("direct");
    setFullName("");
    setEmail("");
    setPassword("");
    setPosition("");
    setRole("");
    setDepartment("");
    setTeamAccess([]);
    setCeoFullAccess(false);
    setCeoSections(["overview", "initiatives", "updates"]);
    setCeoActions(["submit_department_update"]);
    setError("");
    setCreatedSuccess(null);
    setCopied(false);
    setShowPassword(false);
  };

  useEffect(() => {
    if (!open) {
      reset();
    }
  }, [open]);

  useEffect(() => {
    if (position === "Associate Executive Officer") {
      setMode("direct");
      setCeoFullAccess(true);
      setCeoSections(CEO_SECTION_OPTIONS.map((s) => s.key));
      setCeoActions(CEO_ACTION_OPTIONS.map((a) => a.key));
    } else if (position === "Executive Assistant") {
      setMode("direct");
      setCeoFullAccess(false);
      setCeoSections(["overview", "initiatives", "updates"]);
      setCeoActions(["submit_department_update"]);
    }
  }, [position]);

  useEffect(() => {
    if (mode === "invite") {
      if (role && role !== PENDING_ROLE_VALUE && !availableRoles.some((r) => r.key === role)) {
        setRole(PENDING_ROLE_VALUE);
      }
      return;
    }
    if (availableRoles.length === 0) {
      if (!rolesLoading && role) {
        setRole("");
      }
      return;
    }
    if (!availableRoles.some((r) => r.key === role)) {
      const defaultRole = availableRoles.find((r) => r.key === "caseworker")?.key || availableRoles[0].key;
      setRole(defaultRole);
    }
  }, [availableRoles, rolesLoading, role, mode]);

  const handleModeSwitch = (nextMode) => {
    setMode(nextMode);
    setError("");
    if (nextMode === "invite") {
      setPassword("");
      setRole(PENDING_ROLE_VALUE);
    } else if (availableRoles.length > 0 && !availableRoles.some((r) => r.key === role)) {
      const defaultRole = availableRoles.find((r) => r.key === "caseworker")?.key || availableRoles[0].key;
      setRole(defaultRole);
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!email.trim()) return;

    if (isCeoOfficePosition) {
      if (!password) return;
      if (password.length < 8) {
        setError("Password must be at least 8 characters long.");
        return;
      }
      const roleKey = isAssociateCEO ? "executive_officer" : "executive_assistant";
      const assignedDept = isAssociateCEO ? "Executive" : "Executive Administration";
      const allSectionKeys = CEO_SECTION_OPTIONS.map((s) => s.key);
      const allActionKeys = CEO_ACTION_OPTIONS.map((a) => a.key);
      const finalSections = ceoFullAccess ? allSectionKeys : ceoSections;
      const finalActions = ceoFullAccess ? allActionKeys : ceoActions;

      setLoading(true);
      setError("");
      try {
        await api.ceoDashboard.createExecutiveOfficeAccount({
          email: email.trim(),
          full_name: fullName.trim() || email.split("@")[0],
          password,
          role_key: roleKey,
          full_access: ceoFullAccess,
          sections: finalSections,
          actions: finalActions,
        });

        setCreatedSuccess({
          mode: "direct",
          fullName: fullName.trim() || email.split("@")[0],
          email: email.trim(),
          password,
          role: roleKey,
          position,
          department: assignedDept,
          ceoScopeSummary: ceoFullAccess
            ? "Full CEO Authority (All Sections & Approvals)"
            : `${finalSections.length} CEO section(s) · ${finalActions.length} control(s)`,
        });

        toast({
          title: `${isAssociateCEO ? "Associate CEO" : "Executive Assistant"} Created`,
          description: `${email.trim()} is active and connected directly to the CEO Dashboard.`,
        });

        if (onInvited) onInvited();
      } catch (err) {
        const msg =
          err.data?.error?.message ||
          err.data?.detail?.error?.message ||
          err.data?.detail ||
          err.response?.data?.detail?.error?.message ||
          err.response?.data?.detail ||
          err.message ||
          "Failed to create Executive Office account.";
        setError(typeof msg === "string" ? msg : "Failed to create Executive Office account.");
      } finally {
        setLoading(false);
      }
      return;
    }

    if (mode === "direct") {
      if (!password) return;
      if (rolesLoading || rolesError || availableRoles.length === 0 || !effectiveDirectRole) {
        setError(rolesError || "Administrator role catalog is unavailable. Please retry before creating an account.");
        return;
      }
      if (password.length < 8) {
        setError("Password must be at least 8 characters long.");
        return;
      }
      setLoading(true);
      setError("");

      try {
        await api.post("/api/v1/users", {
          full_name: fullName.trim() || email.split("@")[0],
          email: email.trim(),
          password: password,
          department: department || null,
          position: position || null,
          role_keys: [effectiveDirectRole],
          team_access: teamAccess,
        });

        setCreatedSuccess({
          mode: "direct",
          fullName: fullName.trim() || email.split("@")[0],
          email: email.trim(),
          password: password,
          role: effectiveDirectRole,
          position: position,
          department: department,
        });

        toast({
          title: "Account Created & Active",
          description: `${email.trim()} is now active. You can hand over these login details.`,
        });

        if (onInvited) onInvited();
      } catch (err) {
        const msg =
          err.data?.error?.message ||
          err.data?.detail?.error?.message ||
          err.data?.detail ||
          err.response?.data?.detail?.error?.message ||
          err.response?.data?.detail ||
          err.message ||
          "Failed to create account.";
        setError(typeof msg === "string" ? msg : "Failed to create active account.");
      } finally {
        setLoading(false);
      }
      return;
    }

    // Secure Single-Use Email Invitation Mode (no admin-supplied password/PIN)
    const assigningRole = Boolean(role && role !== PENDING_ROLE_VALUE);
    if (assigningRole && (rolesLoading || rolesError || !availableRoles.some((r) => r.key === role))) {
      setError(rolesError || "Administrator role catalog is unavailable. Please retry before assigning a role.");
      return;
    }

    setLoading(true);
    setError("");
    try {
      const result = await api.post("/api/v1/users/invitations", {
        full_name: fullName.trim() || email.split("@")[0],
        email: email.trim(),
        position: position || null,
        department: department || null,
        role_keys: assigningRole ? [role] : [],
        team_access: assigningRole ? teamAccess : [],
      });

      setCreatedSuccess({
        mode: "invite",
        fullName: fullName.trim() || email.split("@")[0],
        email: email.trim(),
        position: position,
        department: department,
        role: assigningRole ? role : "",
        rolePending: Boolean(result?.role_pending ?? !assigningRole),
        expiresAt: result?.expires_at || null,
      });

      toast({
        title: "Invitation Dispatched",
        description: `Single-use onboarding link sent to ${email.trim()}. Staff will self-set password and PIN.`,
      });

      if (onInvited) onInvited();
    } catch (err) {
      const msg =
        err.data?.error?.message ||
        err.data?.detail?.error?.message ||
        err.data?.detail ||
        err.response?.data?.detail?.error?.message ||
        err.response?.data?.detail ||
        err.message ||
        "Failed to send onboarding invitation.";
      setError(typeof msg === "string" ? msg : "Failed to send onboarding invitation.");
    } finally {
      setLoading(false);
    }
  };

  const copyCredentials = () => {
    if (!createdSuccess || createdSuccess.mode !== "direct") return;
    const text = `CRBCL Platform Login Details\nEmail: ${createdSuccess.email}\nPassword: ${createdSuccess.password}\nRole: ${createdSuccess.role}\nPortal URL: ${window.location.origin}/login`;
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
    toast({
      title: "Credentials Copied",
      description: "Login details copied to clipboard.",
    });
  };

  const defaultDirectRole =
    availableRoles.find((r) => r.key === "caseworker")?.key || availableRoles[0]?.key || "";
  const effectiveDirectRole =
    availableRoles.some((r) => r.key === role) ? role : defaultDirectRole;

  const directSubmitDisabled = isCeoOfficePosition
    ? loading || !email.trim() || !password
    : loading ||
      rolesLoading ||
      Boolean(rolesError) ||
      availableRoles.length === 0 ||
      !effectiveDirectRole ||
      !email.trim() ||
      !password;

  const inviteAssigningRole = Boolean(role && role !== PENDING_ROLE_VALUE);
  const inviteSubmitDisabled =
    loading ||
    !email.trim() ||
    (inviteAssigningRole && (rolesLoading || Boolean(rolesError) || !availableRoles.some((r) => r.key === role)));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[92vh] overflow-y-auto">
        {!createdSuccess ? (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-lg">
                {mode === "invite" ? (
                  <Send className="w-5 h-5 text-primary" />
                ) : (
                  <UserPlus className="w-5 h-5 text-primary" />
                )}
                {mode === "invite" ? "Invite Staff Member via Email" : "Create Active Staff Account"}
              </DialogTitle>
              <DialogDescription>
                {mode === "invite"
                  ? "Send a single-use, expiring setup link. Staff self-set their own password and 6-digit PIN; no temporary passwords are emailed."
                  : "Create an immediately active user account with an assigned role and password. The user will be able to log in right away with zero pending approval delay."}
              </DialogDescription>
            </DialogHeader>

            {!isCeoOfficePosition && (
              <div className="grid grid-cols-2 gap-1 p-1 bg-muted rounded-lg text-xs font-medium">
                <button
                  type="button"
                  onClick={() => handleModeSwitch("direct")}
                  className={`py-1.5 px-2 rounded-md transition-colors ${
                    mode === "direct" ? "bg-background shadow-sm text-foreground" : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Direct Active Account
                </button>
                <button
                  type="button"
                  onClick={() => handleModeSwitch("invite")}
                  className={`py-1.5 px-2 rounded-md transition-colors ${
                    mode === "invite" ? "bg-background shadow-sm text-foreground" : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Send Email Invitation
                </button>
              </div>
            )}

            <form onSubmit={handleCreate} className="space-y-4 pt-1">
              {error && (
                <div role="alert" className="p-3 text-sm rounded-lg bg-destructive/10 border border-destructive/20 text-destructive">
                  {error}
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="create-name">Staff Full Name</Label>
                <Input
                  id="create-name"
                  placeholder="e.g. Mary Sinclair"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  disabled={loading}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="create-email">Work Email Address</Label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    id="create-email"
                    type="email"
                    placeholder="user@crbcl.ca"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    disabled={loading}
                    className="pl-9"
                  />
                </div>
              </div>

              {mode === "direct" && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="create-password">Initial Password</Label>
                    <button
                      type="button"
                      onClick={generatePassword}
                      className="text-xs text-primary hover:underline flex items-center gap-1 font-medium"
                    >
                      <Sparkles className="w-3 h-3" />
                      Generate Strong Password
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                    <Input
                      id="create-password"
                      type={showPassword ? "text" : "password"}
                      placeholder="Min. 8 characters"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      disabled={loading}
                      className="pl-9 pr-9 font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground focus:outline-none focus:text-foreground p-1 rounded-md transition-colors"
                      aria-label={showPassword ? "Hide password" : "Show password"}
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <Eye className="w-4 h-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="create-position" className="flex items-center gap-1.5">
                  <Briefcase className="w-3.5 h-3.5 text-muted-foreground" />
                  Staff Position / Job Title
                </Label>
                <Select
                  value={position || NO_POSITION_VALUE}
                  onValueChange={(v) => setPosition(v === NO_POSITION_VALUE ? "" : v)}
                  disabled={loading}
                >
                  <SelectTrigger id="create-position" className="w-full" aria-label="Staff Position / Job Title">
                    <SelectValue placeholder="Select Position / Job Title (Optional)..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NO_POSITION_VALUE}>No Position Selected (Optional)</SelectItem>
                    {POSITION_CATALOG.map((p) => (
                      <SelectItem key={p.title} value={p.title}>
                        {p.title}{p.isPolicyOnly ? " (Policy — Admin Provisioned)" : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-[11px] text-muted-foreground">
                  Non-authorizing HR title for directory context only. Does not grant roles, permissions, or team access.
                </p>
              </div>

              {isCeoOfficePosition ? (
                <div className="rounded-xl border border-primary/30 bg-primary/5 p-3.5 space-y-3">
                  <div className="flex items-start gap-2.5">
                    {isAssociateCEO ? (
                      <Crown className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                    ) : (
                      <Shield className="w-5 h-5 text-primary shrink-0 mt-0.5" />
                    )}
                    <div className="space-y-1">
                      <p className="text-xs font-bold text-foreground">
                        {isAssociateCEO
                          ? "Directly Connected to CEO — Full CEO Authority"
                          : "Directly Attached to CEO Office — Custom CEO Dashboard Access"}
                      </p>
                      <p className="text-[11px] text-muted-foreground leading-relaxed">
                        {isAssociateCEO
                          ? "This Associate CEO sees everything the CEO sees and can make decisions and approvals without waiting for the CEO. Account appears immediately in CEO Dashboard → Associate & CEO Assistant, where the CEO or Admin can edit role, adjust access, or delete it."
                          : "Executive Assistants work directly with the CEO. Select the exact CEO Dashboard sections and actions this assistant can access below. Account appears immediately in CEO Dashboard → Associate & CEO Assistant, where the CEO or Admin can edit role, limit/increase access, or delete it."}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 rounded-lg bg-background border p-2 text-[11px]">
                    <div>
                      <span className="text-muted-foreground block">Department</span>
                      <span className="font-semibold">{isAssociateCEO ? "Executive" : "Executive Admin"}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground block">Assigned Role</span>
                      <span className="font-semibold">{position}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground block">Landing Portal</span>
                      <span className="font-semibold text-primary">/ceo</span>
                    </div>
                  </div>

                  <div className="space-y-2.5 rounded-lg border bg-background p-3">
                    <label className="flex items-start justify-between gap-3 cursor-pointer">
                      <div>
                        <p className="text-xs font-semibold">
                          {isAssociateCEO
                            ? "Full CEO Authority (Recommended — Full CEO Visibility & Approvals)"
                            : "Full CEO Dashboard Access"}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          {isAssociateCEO
                            ? "Grants full access to all CEO Dashboard tabs, executive approvals, initiatives, and board actions."
                            : "Enable to grant access to all CEO Dashboard tabs and controls, or keep unchecked to choose specific items."}
                        </p>
                      </div>
                      <input
                        type="checkbox"
                        checked={ceoFullAccess}
                        onChange={(e) => setCeoFullAccess(e.target.checked)}
                        className="h-4 w-4 mt-0.5"
                      />
                    </label>

                    {!ceoFullAccess && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2.5 border-t">
                        <div className="space-y-1.5">
                          <p className="text-[11px] font-semibold uppercase text-muted-foreground">
                            Visible CEO Sections
                          </p>
                          {CEO_SECTION_OPTIONS.map((sec) => (
                            <label key={sec.key} className="flex items-center gap-2 text-xs cursor-pointer">
                              <input
                                type="checkbox"
                                checked={ceoSections.includes(sec.key)}
                                onChange={() => setCeoSections(toggleCeoItem(ceoSections, sec.key))}
                              />
                              <span>{sec.label}</span>
                            </label>
                          ))}
                        </div>
                        <div className="space-y-1.5">
                          <p className="text-[11px] font-semibold uppercase text-muted-foreground">
                            Allowed CEO Controls
                          </p>
                          {CEO_ACTION_OPTIONS.map((act) => (
                            <label key={act.key} className="flex items-center gap-2 text-xs cursor-pointer">
                              <input
                                type="checkbox"
                                checked={ceoActions.includes(act.key)}
                                onChange={() => setCeoActions(toggleCeoItem(ceoActions, act.key))}
                              />
                              <span>{act.label}</span>
                            </label>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <>
                  <div className="space-y-1.5">
                    <Label htmlFor="create-department">Department</Label>
                    <Select value={department} onValueChange={setDepartment} disabled={loading}>
                      <SelectTrigger id="create-department" className="w-full" aria-label="Department">
                        <SelectValue placeholder="Select Department (Optional)..." />
                      </SelectTrigger>
                      <SelectContent>
                        {DEPARTMENTS.map((d) => (
                          <SelectItem key={d} value={d}>
                            {d}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <p className="text-[11px] text-muted-foreground">
                      Operational department (e.g. Resource Team, Growing Up Well, Policy &amp; Data). Distinct from role.
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="create-role">
                      {mode === "invite" ? "Initial Security Role (Optional — Leave Pending if Unmapped)" : "Assigned Role & Responsibilities"}
                    </Label>
                    {rolesError ? (
                      <div
                        role="alert"
                        data-testid="invite-roles-error"
                        className="p-2.5 text-xs rounded-md bg-destructive/10 border border-destructive/20 text-destructive flex items-center justify-between gap-2"
                      >
                        <span>{rolesError}</span>
                        {!rolesAuthError && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={retryRoles}
                            disabled={rolesLoading}
                            className="h-7 px-2 text-xs shrink-0 border-destructive/30 text-destructive hover:bg-destructive/10"
                          >
                            <RefreshCw className={`w-3 h-3 mr-1 ${rolesLoading ? "animate-spin" : ""}`} />
                            Retry
                          </Button>
                        )}
                      </div>
                    ) : rolesLoading || availableRoles.length === 0 ? (
                      <div className="p-2.5 text-xs rounded-md bg-muted border border-border text-muted-foreground flex items-center gap-2">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Loading canonical role catalog...</span>
                      </div>
                    ) : (
                      <Select
                        value={mode === "direct" ? effectiveDirectRole : role}
                        onValueChange={setRole}
                        disabled={loading}
                      >
                        <SelectTrigger id="create-role" className="w-full" aria-label="Assigned Role & Responsibilities">
                          <SelectValue placeholder={rolesLoading ? "Loading canonical roles..." : "Select role..."} />
                        </SelectTrigger>
                        <SelectContent>
                          {mode === "invite" && (
                            <SelectItem value={PENDING_ROLE_VALUE}>
                              Leave Security Role Pending Admin Review (Zero Access)
                            </SelectItem>
                          )}
                          {availableRoles.map((r) => (
                            <SelectItem key={r.key} value={r.key}>
                              {r.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                    <p className="text-[11px] text-muted-foreground">
                      {mode === "invite" && (!role || role === PENDING_ROLE_VALUE) ? (
                        <>Account will hold <strong>zero effective permissions or dashboard access</strong> until an administrator explicitly assigns a canonical role.</>
                      ) : (mode === "direct" ? effectiveDirectRole : role) ? (
                        <>
                          User will automatically land on: <strong>{getDashboardPathForRole(mode === "direct" ? effectiveDirectRole : role)}</strong> upon login.
                        </>
                      ) : (
                        <>Role assignment requires the authorized server role catalog.</>
                      )}
                    </p>
                  </div>

                  {(mode === "direct" || inviteAssigningRole) && (
                    <TeamAccessPicker value={teamAccess} onChange={setTeamAccess} disabled={loading} />
                  )}
                </>
              )}

              <DialogFooter className="pt-2">
                <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={loading}>
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={mode === "direct" ? directSubmitDisabled : inviteSubmitDisabled}
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin mr-2" />
                      {mode === "invite" ? "Sending Invitation..." : "Creating Active Account..."}
                    </>
                  ) : mode === "invite" ? (
                    <>
                      <Send className="w-4 h-4 mr-2" />
                      Send Single-Use Invite
                    </>
                  ) : (
                    <>
                      <UserPlus className="w-4 h-4 mr-2" />
                      Create Active Account
                    </>
                  )}
                </Button>
              </DialogFooter>
            </form>
          </>
        ) : createdSuccess.mode === "invite" ? (
          <div className="space-y-5 py-2">
            <DialogHeader className="sr-only">
              <DialogTitle>Onboarding Invitation Sent</DialogTitle>
              <DialogDescription>Single-use onboarding invitation dispatched</DialogDescription>
            </DialogHeader>
            <div className="text-center space-y-2">
              <div className="w-12 h-12 rounded-full bg-emerald-100 dark:bg-emerald-950/80 text-emerald-600 flex items-center justify-center mx-auto">
                <Send className="w-6 h-6" />
              </div>
              <h3 className="text-lg font-bold text-foreground">Onboarding Invitation Sent!</h3>
              <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                A single-use setup link has been emailed to this staff member. They will choose their own password and 6-digit PIN. No temporary password was created or logged.
              </p>
            </div>

            <div className="p-4 rounded-xl border border-border bg-muted/40 space-y-2.5 text-xs">
              <div className="flex justify-between items-center">
                <span className="text-muted-foreground">Staff Member:</span>
                <span className="font-semibold text-foreground">{createdSuccess.fullName}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-muted-foreground">Work Email:</span>
                <span className="font-mono font-semibold text-foreground">{createdSuccess.email}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-muted-foreground">Position:</span>
                <span className="font-semibold text-foreground">{createdSuccess.position || "Unassigned"}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-muted-foreground">Department:</span>
                <span className="font-semibold text-foreground">{createdSuccess.department || "Unassigned"}</span>
              </div>
              <div className="flex justify-between items-center border-t border-border pt-2">
                <span className="text-muted-foreground">Security Role:</span>
                <span className="font-semibold uppercase tracking-wider text-[11px] bg-secondary px-2 py-0.5 rounded">
                  {createdSuccess.rolePending ? "Pending Admin Approval" : createdSuccess.role.replace(/_/g, " ")}
                </span>
              </div>
            </div>

            <Button onClick={() => { reset(); onOpenChange(false); }} className="w-full">
              Done &amp; Close
            </Button>
          </div>
        ) : (
          /* DIRECT CREATE SUCCESS SCREEN: CREDENTIALS READY TO COPY */
          <div className="space-y-5 py-2">
            <DialogHeader className="sr-only">
              <DialogTitle>Active Account Created</DialogTitle>
              <DialogDescription>Account credentials generated successfully</DialogDescription>
            </DialogHeader>
            <div className="text-center space-y-2">
              <div className="w-12 h-12 rounded-full bg-emerald-100 dark:bg-emerald-950/80 text-emerald-600 flex items-center justify-center mx-auto">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <h3 className="text-lg font-bold text-foreground">Active Account Created!</h3>
              <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                This account is active immediately with verified status. Provide the credentials below to the user:
              </p>
            </div>

            <div className="p-4 rounded-xl border border-border bg-muted/40 space-y-3">
              <div className="flex justify-between items-center text-xs">
                <span className="text-muted-foreground">Staff Member:</span>
                <span className="font-semibold text-foreground">{createdSuccess.fullName}</span>
              </div>
              <div className="flex justify-between items-center text-xs">
                <span className="text-muted-foreground">Login Email:</span>
                <span className="font-mono font-semibold text-foreground">{createdSuccess.email}</span>
              </div>
              <div className="flex justify-between items-center text-xs">
                <span className="text-muted-foreground">Password:</span>
                <span className="font-mono font-bold text-primary bg-primary/10 px-2 py-0.5 rounded">
                  {createdSuccess.password}
                </span>
              </div>
              {createdSuccess.position && (
                <div className="flex justify-between items-center text-xs">
                  <span className="text-muted-foreground">Position:</span>
                  <span className="font-semibold text-foreground">{createdSuccess.position}</span>
                </div>
              )}
              <div className="flex justify-between items-center text-xs">
                <span className="text-muted-foreground">Department:</span>
                <span className="font-semibold text-foreground">{createdSuccess.department || "Unassigned"}</span>
              </div>
              <div className="flex justify-between items-center text-xs">
                <span className="text-muted-foreground">Assigned Role:</span>
                <span className="font-semibold uppercase tracking-wider text-[11px] bg-secondary px-2 py-0.5 rounded">
                  {createdSuccess.role.replace(/_/g, " ")}
                </span>
              </div>
              {createdSuccess.ceoScopeSummary && (
                <div className="flex justify-between items-center text-xs">
                  <span className="text-muted-foreground">CEO Dashboard Scope:</span>
                  <span className="font-semibold text-primary">{createdSuccess.ceoScopeSummary}</span>
                </div>
              )}
              <div className="flex justify-between items-center text-xs border-t border-border pt-2">
                <span className="text-muted-foreground">Initial Destination:</span>
                <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                  {getDashboardPathForRole(createdSuccess.role)}
                </span>
              </div>
            </div>

            <div className="space-y-2">
              <Button onClick={copyCredentials} className="w-full" variant="outline">
                {copied ? (
                  <>
                    <Check className="w-4 h-4 mr-2 text-emerald-600" />
                    Copied to Clipboard!
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4 mr-2" />
                    Copy Credentials to Clipboard
                  </>
                )}
              </Button>
              <Button onClick={() => { reset(); onOpenChange(false); }} className="w-full">
                Done &amp; Close
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
