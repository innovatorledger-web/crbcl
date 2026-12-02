import React, { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2, RefreshCw } from "lucide-react";
import { api } from "@/api";
import TeamAccessPicker from "@/components/admin/TeamAccessPicker";

import { toast } from "@/components/ui/use-toast";
import { POSITION_CATALOG } from "@/constants/positions";
import { useAdminRoles } from "@/hooks/useAdminRoles";

const NO_POSITION_VALUE = "__none__";

export default function EditUserDialog({ user, open, onOpenChange, onSaved }) {
  const { roles: availableRoles, rolesLoading, rolesError, rolesAuthError, retry: retryRoles } = useAdminRoles(open);
  const [role, setRole] = useState("caseworker");
  const [position, setPosition] = useState("");
  const [teamAccess, setTeamAccess] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (user) {
      const rawRole = (user.roles && user.roles[0]) || user.role || "caseworker";
      const normalizedRole = String(rawRole).toLowerCase().trim();
      setRole(normalizedRole === "admin" ? "it_admin" : normalizedRole);
      setPosition(user.position || "");
      setTeamAccess(user.team_access || []);
      setError("");
    }
  }, [user]);

  const handleSave = async () => {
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
      <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Edit User Roles & Access</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1">
            <Label className="text-muted-foreground">User</Label>
            <p className="text-sm font-medium">{user?.full_name || user?.email}</p>
            <p className="text-xs text-muted-foreground font-mono">{user?.email}</p>
          </div>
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
              rolesLoading ||
              Boolean(rolesError) ||
              availableRoles.length === 0 ||
              !availableRoles.some((r) => r.key === role)
            }
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : "Save Changes"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}