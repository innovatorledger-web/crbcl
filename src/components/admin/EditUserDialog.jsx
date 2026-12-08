import React, { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2, RefreshCw } from "lucide-react";
import { api } from "@/api";
import TeamAccessPicker from "@/components/admin/TeamAccessPicker";
import { CEO_SECTION_OPTIONS, CEO_ACTION_OPTIONS } from "@/components/ceo/ExecutiveOfficePanel";

import { toast } from "@/components/ui/use-toast";
import { POSITION_CATALOG } from "@/constants/positions";
import { useAdminRoles } from "@/hooks/useAdminRoles";

const EXEC_OFFICE_ROLES = new Set(["executive_officer", "executive_assistant"]);

export default function EditUserDialog({ user, open, onOpenChange, onSaved }) {
  const { roles: availableRoles, rolesLoading, rolesError, rolesAuthError, retry: retryRoles } = useAdminRoles(open);
  const [role, setRole] = useState("caseworker");
  const [position, setPosition] = useState("");
  const [teamAccess, setTeamAccess] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // Executive Office specific state (when user is Associate CEO or Executive Assistant)
  const [execLoading, setExecLoading] = useState(false);
  const [execRoleKey, setExecRoleKey] = useState("executive_assistant");
  const [execIsActive, setExecIsActive] = useState(true);
  const [execFullAccess, setExecFullAccess] = useState(false);
  const [execSections, setExecSections] = useState([]);
  const [execActions, setExecActions] = useState([]);

  const initialNormalizedRole = String((user?.roles && user.roles[0]) || user?.role || "")
    .toLowerCase()
    .trim();
  const isExecOfficeUser = EXEC_OFFICE_ROLES.has(initialNormalizedRole);

  useEffect(() => {
    if (user) {
      const rawRole = (user.roles && user.roles[0]) || user.role || "caseworker";
      const normalizedRole = String(rawRole).toLowerCase().trim();
      setRole(normalizedRole === "admin" ? "it_admin" : normalizedRole);
      setPosition(user.position || "");
      setTeamAccess(user.team_access || []);
      setExecRoleKey(EXEC_OFFICE_ROLES.has(normalizedRole) ? normalizedRole : "executive_assistant");
      setExecIsActive(user.is_active !== false);
      setExecFullAccess(normalizedRole === "executive_officer");
      setExecSections(
        normalizedRole === "executive_officer"
          ? CEO_SECTION_OPTIONS.map((s) => s.key)
          : ["overview", "initiatives", "updates"]
      );
      setExecActions(
        normalizedRole === "executive_officer"
          ? CEO_ACTION_OPTIONS.map((a) => a.key)
          : ["submit_department_update"]
      );
      setError("");
    }
  }, [user]);

  useEffect(() => {
    if (!open || !user?.id || !isExecOfficeUser) return;
    let active = true;
    setExecLoading(true);
    api.ceoDashboard
      .listExecutiveOfficeAccounts()
      .then((list) => {
        if (!active || !Array.isArray(list)) return;
        const match = list.find((acc) => acc.id === user.id);
        if (match) {
          setExecRoleKey(match.role_key || "executive_assistant");
          setExecIsActive(match.is_active !== false);
          setExecFullAccess(Boolean(match.full_access));
          setExecSections(Array.isArray(match.sections) ? match.sections : []);
          setExecActions(Array.isArray(match.actions) ? match.actions : []);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setExecLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, user?.id, isExecOfficeUser]);

  const toggleExecItem = (list, key) =>
    list.includes(key) ? list.filter((item) => item !== key) : [...list, key];

  const handleSave = async () => {
    if (isExecOfficeUser) {
      setLoading(true);
      setError("");
      try {
        await api.ceoDashboard.updateExecutiveOfficeAccount(user.id, {
          full_name: user.full_name,
          role_key: execRoleKey,
          is_active: execIsActive,
          full_access: execFullAccess,
          sections: execFullAccess ? CEO_SECTION_OPTIONS.map((s) => s.key) : execSections,
          actions: execFullAccess ? CEO_ACTION_OPTIONS.map((a) => a.key) : execActions,
        });
        toast({
          title: "Executive Office Access Updated",
          description: `CEO Dashboard role and permissions updated for ${user.full_name || user.email}.`,
        });
        if (onSaved) onSaved();
        onOpenChange(false);
      } catch (err) {
        const detailMsg = err.data?.error?.message || err.response?.data?.detail?.error?.message || err.message;
        setError(typeof detailMsg === "string" ? detailMsg : "Failed to update Executive Office access.");
      } finally {
        setLoading(false);
      }
      return;
    }

    if (rolesLoading || rolesError || availableRoles.length === 0 || !availableRoles.some((r) => r.key === role)) {
      setError(rolesError || "Administrator role catalog is unavailable. Please retry before saving changes.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      await api.patch(`/api/v1/users/${user.id}`, {
        role,
        role_keys: [role],
        team_access: teamAccess,
        position: position || null,
      });
      try {
        const stored = localStorage.getItem("crbcl_current_user");
        if (stored) {
          const parsed = JSON.parse(stored);
          if (parsed && (parsed.id === user.id || parsed.email === user.email)) {
            parsed.role = role;
            parsed.roles = [role];
            parsed.team_access = teamAccess;
            localStorage.setItem("crbcl_current_user", JSON.stringify(parsed));
          }
        }
      } catch (e) {}

      toast({
        title: "Role & Teams Updated",
        description: `User role and team access have been successfully updated.`,
      });
      if (onSaved) onSaved();
      onOpenChange(false);
    } catch (err) {
      const detailMsg = err.response?.data?.detail?.error?.message || err.response?.data?.detail || err.message;
      if (err.response?.status === 401 || (typeof detailMsg === "string" && detailMsg.toLowerCase().includes("token"))) {
        setError("Your session has expired. Please refresh the page or sign in again to save role changes.");
      } else {
        setError(typeof detailMsg === "string" ? detailMsg : "Failed to update user role.");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {isExecOfficeUser ? "Edit CEO Office Role & Access" : "Edit User Roles & Access"}
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1">
            <Label className="text-muted-foreground">User</Label>
            <p className="text-sm font-medium">{user?.full_name || user?.email}</p>
            <p className="text-xs text-muted-foreground font-mono">{user?.email}</p>
          </div>

          {isExecOfficeUser ? (
            execLoading ? (
              <div className="p-4 text-xs text-muted-foreground flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Loading CEO Executive Office scope...</span>
              </div>
            ) : (
              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                  <div className="space-y-1">
                    <Label htmlFor="exec-edit-role" className="text-xs">Executive Office Role</Label>
                    <select
                      id="exec-edit-role"
                      value={execRoleKey}
                      onChange={(e) => {
                        const nextRole = e.target.value;
                        setExecRoleKey(nextRole);
                        if (nextRole === "executive_officer") {
                          setExecFullAccess(true);
                          setExecSections(CEO_SECTION_OPTIONS.map((s) => s.key));
                          setExecActions(CEO_ACTION_OPTIONS.map((a) => a.key));
                        }
                      }}
                      className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-xs"
                    >
                      <option value="executive_officer">Associate Executive Officer</option>
                      <option value="executive_assistant">CEO Assistant (Executive Assistant)</option>
                    </select>
                  </div>

                  <label className="flex items-center gap-2 cursor-pointer font-medium pb-2">
                    <input
                      type="checkbox"
                      checked={execIsActive}
                      onChange={(e) => setExecIsActive(e.target.checked)}
                    />
                    <span>Account Active</span>
                  </label>
                </div>

                <div className="space-y-3 border rounded-md p-3 bg-muted/20">
                  <label className="flex items-center justify-between gap-2 cursor-pointer">
                    <div>
                      <p className="text-xs font-semibold">Full CEO Dashboard Access &amp; Authority</p>
                      <p className="text-[11px] text-muted-foreground">
                        Increase or limit what this account can view and control inside the CEO Dashboard.
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      checked={execFullAccess}
                      onChange={(e) => setExecFullAccess(e.target.checked)}
                      className="h-4 w-4"
                    />
                  </label>

                  {!execFullAccess && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t">
                      <div className="space-y-1.5">
                        <p className="text-[11px] font-semibold uppercase text-muted-foreground">Visible Sections</p>
                        {CEO_SECTION_OPTIONS.map((sec) => (
                          <label key={sec.key} className="flex items-center gap-2 text-xs cursor-pointer">
                            <input
                              type="checkbox"
                              checked={execSections.includes(sec.key)}
                              onChange={() => setExecSections(toggleExecItem(execSections, sec.key))}
                            />
                            <span>{sec.label}</span>
                          </label>
                        ))}
                      </div>
                      <div className="space-y-1.5">
                        <p className="text-[11px] font-semibold uppercase text-muted-foreground">Allowed Controls</p>
                        {CEO_ACTION_OPTIONS.map((act) => (
                          <label key={act.key} className="flex items-center gap-2 text-xs cursor-pointer">
                            <input
                              type="checkbox"
                              checked={execActions.includes(act.key)}
                              onChange={() => setExecActions(toggleExecItem(execActions, act.key))}
                            />
                            <span>{act.label}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )
          ) : (
            <>
              <div className="space-y-2">
                <Label htmlFor="edit-position">Staff Position / Job Title</Label>
                <select
                  id="edit-position"
                  aria-label="Staff Position / Job Title"
                  value={position}
                  onChange={(e) => setPosition(e.target.value)}
                  disabled={loading}
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <option value="">Unassigned</option>
                  {POSITION_CATALOG.map((p) => (
                    <option key={p.title} value={p.title}>
                      {p.title}{p.isPolicyOnly ? " (Policy)" : ""}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-muted-foreground">
                  HR position metadata only; does not change assigned security permissions.
                </p>
              </div>
              <div className="space-y-2">
                <Label>Assigned Role</Label>
                {rolesError ? (
                  <div
                    role="alert"
                    data-testid="edit-roles-error"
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
                    value={role}
                    onValueChange={setRole}
                    disabled={loading}
                  >
                    <SelectTrigger><SelectValue placeholder="Select role..." /></SelectTrigger>
                    <SelectContent>
                      {availableRoles.map((r) => (
                        <SelectItem key={r.key} value={r.key}>
                          {r.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </div>
              <TeamAccessPicker value={teamAccess} onChange={setTeamAccess} disabled={loading} />
            </>
          )}
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={loading}>
            Cancel
          </Button>
          <Button
            onClick={handleSave}
            disabled={
              loading ||
              (!isExecOfficeUser &&
                (rolesLoading ||
                  Boolean(rolesError) ||
                  availableRoles.length === 0 ||
                  !availableRoles.some((r) => r.key === role))) ||
              (isExecOfficeUser && execLoading)
            }
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : "Save Changes"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}