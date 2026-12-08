import React, { useState, useEffect, useCallback } from "react";
import { api } from "@/api";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Plus, Shield, Trash2, Edit3, CheckCircle2, Lock, Users } from "lucide-react";

export const CEO_SECTION_OPTIONS = [
  { key: "overview", label: "Department Health" },
  { key: "initiatives", label: "Strategic Initiatives" },
  { key: "board", label: "Board Attention" },
  { key: "updates", label: "Periodic Updates" },
  { key: "service", label: "Service Delivery" },
  { key: "workforce", label: "Workforce & HR" },
  { key: "finance", label: "Finance & Funding" },
  { key: "compliance", label: "Compliance & Risk" },
];

export const CEO_ACTION_OPTIONS = [
  { key: "create_initiative", label: "Create Strategic Initiatives" },
  { key: "update_initiative", label: "Update Strategic Initiatives" },
  { key: "create_board_action", label: "Create / Update Board Actions" },
  { key: "record_board_decision", label: "Record Board Decisions" },
  { key: "submit_department_update", label: "Submit Department Updates" },
];

const EMPTY_FORM = {
  email: "",
  full_name: "",
  password: "",
  role_key: "executive_assistant",
  full_access: false,
  sections: ["overview", "initiatives", "updates"],
  actions: ["submit_department_update"],
};

export default function ExecutiveOfficePanel() {
  const [accounts, setAccounts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const [editTarget, setEditTarget] = useState(null);
  const [editForm, setEditForm] = useState({
    full_name: "",
    role_key: "executive_assistant",
    is_active: true,
    full_access: false,
    sections: [],
    actions: [],
  });

  const loadAccounts = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await api.ceoDashboard.listExecutiveOfficeAccounts();
      setAccounts(Array.isArray(res) ? res : []);
    } catch (err) {
      setError(err?.message || "Failed to load Executive Office accounts.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAccounts();
  }, [loadAccounts]);

  const toggleItem = (list, key) =>
    list.includes(key) ? list.filter((item) => item !== key) : [...list, key];

  async function handleCreate(e) {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      await api.ceoDashboard.createExecutiveOfficeAccount({
        ...createForm,
        sections: createForm.full_access ? CEO_SECTION_OPTIONS.map((s) => s.key) : createForm.sections,
        actions: createForm.full_access ? CEO_ACTION_OPTIONS.map((a) => a.key) : createForm.actions,
      });
      setCreateOpen(false);
      setCreateForm(EMPTY_FORM);
      await loadAccounts();
    } catch (err) {
      setError(err?.message || "Failed to create Executive Office account.");
    } finally {
      setSaving(false);
    }
  }

  function openEdit(account) {
    setEditTarget(account);
    setEditForm({
      full_name: account.full_name,
      role_key: account.role_key || "executive_assistant",
      is_active: account.is_active,
      full_access: Boolean(account.full_access),
      sections: Array.isArray(account.sections) ? [...account.sections] : [],
      actions: Array.isArray(account.actions) ? [...account.actions] : [],
    });
  }

  async function handleUpdate(e) {
    e.preventDefault();
    if (!editTarget) return;
    setSaving(true);
    setError("");
    try {
      await api.ceoDashboard.updateExecutiveOfficeAccount(editTarget.id, {
        ...editForm,
        sections: editForm.full_access ? CEO_SECTION_OPTIONS.map((s) => s.key) : editForm.sections,
        actions: editForm.full_access ? CEO_ACTION_OPTIONS.map((a) => a.key) : editForm.actions,
      });
      setEditTarget(null);
      await loadAccounts();
    } catch (err) {
      setError(err?.message || "Failed to update Executive Office access.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(account) {
    if (!window.confirm(`Delete account for ${account.full_name} (${account.email})?`)) return;
    setError("");
    try {
      await api.ceoDashboard.deleteExecutiveOfficeAccount(account.id);
      await loadAccounts();
    } catch (err) {
      setError(err?.message || "Failed to delete Executive Office account.");
    }
  }

  function renderScopeControls(formState, setFormState) {
    return (
      <div className="space-y-3 border rounded-md p-3 bg-muted/20">
        <label className="flex items-center justify-between gap-2 cursor-pointer">
          <div>
            <p className="text-xs font-semibold">Full CEO Dashboard Access</p>
            <p className="text-[11px] text-muted-foreground">
              Grants visibility and control over all CEO Dashboard tabs and governance actions (excluding creating/deleting AEO &amp; EA accounts).
            </p>
          </div>
          <input
            type="checkbox"
            checked={formState.full_access}
            onChange={(e) => setFormState({ ...formState, full_access: e.target.checked })}
            className="h-4 w-4"
          />
        </label>

        {!formState.full_access && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t">
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold uppercase text-muted-foreground">Visible Sections</p>
              {CEO_SECTION_OPTIONS.map((sec) => (
                <label key={sec.key} className="flex items-center gap-2 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formState.sections.includes(sec.key)}
                    onChange={() =>
                      setFormState({ ...formState, sections: toggleItem(formState.sections, sec.key) })
                    }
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
                    checked={formState.actions.includes(act.key)}
                    onChange={() =>
                      setFormState({ ...formState, actions: toggleItem(formState.actions, act.key) })
                    }
                  />
                  <span>{act.label}</span>
                </label>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h3 className="font-semibold text-base flex items-center gap-2">
            <Shield className="w-4 h-4 text-primary" />
            CEO Executive Office Accounts &amp; Delegation
          </h3>
          <p className="text-xs text-muted-foreground">
            Create, configure visibility/controls for, edit, or delete Associate Executive Officer and CEO Assistant (Executive Assistant) accounts.
          </p>
        </div>
        <Button size="sm" onClick={() => setCreateOpen(true)} data-testid="create-exec-office-btn">
          <Plus className="w-4 h-4 mr-1.5" />
          Create Associate / CEO Assistant
        </Button>
      </div>

      {error && (
        <div className="p-3 rounded-md bg-destructive/10 border border-destructive/30 text-xs text-destructive">
          {error}
        </div>
      )}

      {loading ? (
        <Card>
          <CardContent className="p-6 text-center text-xs text-muted-foreground">
            Loading Executive Office accounts...
          </CardContent>
        </Card>
      ) : accounts.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center text-xs text-muted-foreground space-y-2">
            <Users className="w-8 h-8 mx-auto opacity-40" />
            <p className="font-medium text-foreground">No AEO or Executive Assistant accounts created yet.</p>
            <p>Use &ldquo;Create AEO / Executive Assistant&rdquo; above to provision an account and assign CEO Dashboard access.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {accounts.map((acc) => (
            <Card key={acc.id} className="shadow-sm">
              <CardHeader className="pb-2 flex flex-row items-start justify-between gap-3">
                <div>
                  <CardTitle className="text-sm flex items-center gap-2">
                    {acc.full_name}
                    <Badge variant="outline" className="text-[10px]">
                      {acc.position || acc.role_key}
                    </Badge>
                    {acc.is_active ? (
                      <Badge className="bg-emerald-100 text-emerald-800 border-emerald-200 text-[10px]">
                        Active
                      </Badge>
                    ) : (
                      <Badge variant="secondary" className="text-[10px]">
                        Disabled
                      </Badge>
                    )}
                  </CardTitle>
                  <CardDescription className="text-xs">
                    {acc.email} &middot; {acc.department}
                  </CardDescription>
                </div>
                <div className="flex items-center gap-2">
                  <Button size="sm" variant="outline" className="h-7 text-xs gap-1" onClick={() => openEdit(acc)}>
                    <Edit3 className="w-3.5 h-3.5" />
                    Edit Access
                  </Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    className="h-7 text-xs gap-1"
                    onClick={() => handleDelete(acc)}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="pt-1 text-xs">
                {acc.full_access ? (
                  <div className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Full CEO Dashboard Access (all {CEO_SECTION_OPTIONS.length} sections &amp; all {CEO_ACTION_OPTIONS.length} controls)
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-amber-600" />
                    <span className="font-medium text-muted-foreground">Scoped:</span>
                    <span>{acc.sections?.length || 0} sections</span>
                    <span>&middot;</span>
                    <span>{acc.actions?.length || 0} controls</span>
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Create AEO / Executive Assistant Modal */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Create Executive Office Account</DialogTitle>
            <DialogDescription>
              Provision an Associate Executive Officer or Executive Assistant and choose what they can see and control in the CEO Dashboard.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreate} className="space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="font-medium block mb-1">Role / Position *</label>
                <select
                  value={createForm.role_key}
                  onChange={(e) => {
                    const nextRole = e.target.value;
                    if (nextRole === "executive_officer") {
                      setCreateForm({
                        ...createForm,
                        role_key: nextRole,
                        full_access: true,
                        sections: CEO_SECTION_OPTIONS.map((s) => s.key),
                        actions: CEO_ACTION_OPTIONS.map((a) => a.key),
                      });
                    } else {
                      setCreateForm({
                        ...createForm,
                        role_key: nextRole,
                        full_access: false,
                        sections: ["overview", "initiatives", "updates"],
                        actions: ["submit_department_update"],
                      });
                    }
                  }}
                  className="w-full border rounded px-2.5 py-2 bg-background"
                >
                  <option value="executive_officer">Associate Executive Officer</option>
                  <option value="executive_assistant">CEO Assistant (Executive Assistant)</option>
                </select>
              </div>
              <div>
                <label className="font-medium block mb-1">Full Name *</label>
                <Input
                  required
                  value={createForm.full_name}
                  onChange={(e) => setCreateForm({ ...createForm, full_name: e.target.value })}
                  placeholder="Full name"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="font-medium block mb-1">Work Email *</label>
                <Input
                  type="email"
                  required
                  value={createForm.email}
                  onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })}
                  placeholder="name@redbearlodge.ca"
                />
              </div>
              <div>
                <label className="font-medium block mb-1">Initial Password (min 8 chars) *</label>
                <Input
                  type="password"
                  required
                  minLength={8}
                  value={createForm.password}
                  onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })}
                  placeholder="Minimum 8 characters"
                />
              </div>
            </div>
            {renderScopeControls(createForm, setCreateForm)}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Creating..." : "Create Account"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Access Modal */}
      <Dialog open={Boolean(editTarget)} onOpenChange={(open) => !open && setEditTarget(null)}>
        <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Edit Executive Office Access</DialogTitle>
            <DialogDescription>
              Increase, limit, or disable CEO Dashboard sections and controls for {editTarget?.full_name}.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleUpdate} className="space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="font-medium block mb-1">Role / Position *</label>
                <select
                  value={editForm.role_key}
                  onChange={(e) => {
                    const nextRole = e.target.value;
                    if (nextRole === "executive_officer") {
                      setEditForm({
                        ...editForm,
                        role_key: nextRole,
                        full_access: true,
                        sections: CEO_SECTION_OPTIONS.map((s) => s.key),
                        actions: CEO_ACTION_OPTIONS.map((a) => a.key),
                      });
                    } else {
                      setEditForm({
                        ...editForm,
                        role_key: nextRole,
                      });
                    }
                  }}
                  className="w-full border rounded px-2.5 py-2 bg-background"
                >
                  <option value="executive_officer">Associate Executive Officer</option>
                  <option value="executive_assistant">CEO Assistant (Executive Assistant)</option>
                </select>
              </div>
              <div>
                <label className="font-medium block mb-1">Full Name</label>
                <Input
                  required
                  value={editForm.full_name}
                  onChange={(e) => setEditForm({ ...editForm, full_name: e.target.value })}
                />
              </div>
            </div>
            <div className="flex items-center pb-1">
              <label className="flex items-center gap-2 cursor-pointer font-medium">
                <input
                  type="checkbox"
                  checked={editForm.is_active}
                  onChange={(e) => setEditForm({ ...editForm, is_active: e.target.checked })}
                />
                <span>Account Active</span>
              </label>
            </div>
            {renderScopeControls(editForm, setEditForm)}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Saving..." : "Save Access"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
