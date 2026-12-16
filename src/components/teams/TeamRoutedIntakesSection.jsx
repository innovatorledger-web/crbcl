import React, { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  CheckCircle2,
  CornerUpLeft,
  Eye,
  Inbox,
  Loader2,
  PlusCircle,
  RefreshCw,
} from "lucide-react";
import { api } from "@/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "@/components/ui/use-toast";

const STATUS_BADGE = {
  ROUTED: "bg-indigo-100 text-indigo-800 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-200 dark:border-indigo-800",
  DEPARTMENT_REVIEW: "bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-800",
  ACCEPTED: "bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-800",
  RETURNED_TO_FRONT_DESK: "bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-950/60 dark:text-rose-200 dark:border-rose-800",
};

export default function TeamRoutedIntakesSection({
  teamCode,
  primaryDepartment,
  teamName,
  onItemsLoaded,
}) {
  const navigate = useNavigate();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null);
  const [inspectOpen, setInspectOpen] = useState(false);
  const [returnTarget, setReturnTarget] = useState(null);
  const [returnReason, setReturnReason] = useState("");
  const [actingId, setActingId] = useState(null);

  const loadQueue = useCallback(async () => {
    if (!teamCode && !primaryDepartment) return;
    setLoading(true);
    try {
      const res = await api.frontDesk.getDepartmentQueue({
        team_code: teamCode,
        department: primaryDepartment,
        limit: 50,
      });
      const list = Array.isArray(res?.items) ? res.items : [];
      setItems(list);
      onItemsLoaded?.(list);
    } catch {
      setItems([]);
      onItemsLoaded?.([]);
    } finally {
      setLoading(false);
    }
  }, [teamCode, primaryDepartment, onItemsLoaded]);

  useEffect(() => {
    setItems([]);
    onItemsLoaded?.([]);
    loadQueue();
  }, [loadQueue, onItemsLoaded]);

  const handleAccept = async (sub) => {
    setActingId(sub.id);
    try {
      await api.frontDesk.departmentAction(sub.id, {
        action: "ACCEPTED",
        notes: `Accepted by ${teamName || primaryDepartment}`,
      });
      toast({
        title: "Intake Accepted",
        description: `${sub.submission_number} accepted by ${teamName || "team"}.`,
      });
      setInspectOpen(false);
      await loadQueue();
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Action Failed",
        description: err?.message || "Could not accept submission.",
      });
    } finally {
      setActingId(null);
    }
  };

  const handleConfirmReturn = async (e) => {
    e.preventDefault();
    if (!returnTarget || !returnReason.trim()) {
      toast({
        variant: "destructive",
        title: "Reason Required",
        description: "Enter a return reason.",
      });
      return;
    }
    setActingId(returnTarget.id);
    try {
      await api.frontDesk.departmentAction(returnTarget.id, {
        action: "RETURNED_TO_FRONT_DESK",
        notes: returnReason.trim(),
      });
      toast({
        title: "Returned to Intake / Contact Us",
        description: `${returnTarget.submission_number} returned.`,
      });
      setReturnTarget(null);
      setReturnReason("");
      setInspectOpen(false);
      await loadQueue();
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Return Failed",
        description: err?.message || "Could not return submission.",
      });
    } finally {
      setActingId(null);
    }
  };

  const rawPayload = selected?.payload_raw || {};

  return (
    <div className="bg-card rounded-xl border border-border p-5 mb-6">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <Inbox className="w-4 h-4 text-primary" />
          <h3 className="font-semibold text-sm">Routed Intakes</h3>
          <Badge variant="outline" className="text-xs">
            {items.length}
          </Badge>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={loadQueue}
          disabled={loading}
          className="h-7 text-xs gap-1"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      {loading ? (
        <div className="py-6 text-center text-xs text-muted-foreground flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" />
          Loading routed intakes...
        </div>
      ) : items.length === 0 ? (
        <p className="text-xs text-muted-foreground py-2">
          No routed intakes in {teamName || "this team"} queue.
        </p>
      ) : (
        <div className="space-y-2">
          {items.map((sub) => {
            const isBusy = actingId === sub.id;
            const statusClass = STATUS_BADGE[sub.status] || "bg-muted text-foreground";
            return (
              <div
                key={sub.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-lg bg-muted/40 border border-border/60"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold">{sub.submission_number}</span>
                    <Badge variant="outline" className={`text-[10px] ${statusClass}`}>
                      {sub.status}
                    </Badge>
                    <Badge variant="outline" className="text-[10px]">
                      {sub.urgency || "Medium"}
                    </Badge>
                  </div>
                  <p className="text-sm font-medium truncate">
                    {sub.submitter_name || "Applicant"}
                    {sub.summary ? ` — ${sub.summary}` : ""}
                  </p>
                  {sub.front_desk_notes && (
                    <p className="text-xs text-muted-foreground truncate">
                      Routing Note: {sub.front_desk_notes}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 flex-shrink-0">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 px-2.5 text-xs gap-1"
                    onClick={() => {
                      setSelected(sub);
                      setInspectOpen(true);
                    }}
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Inspect
                  </Button>
                  {sub.status !== "ACCEPTED" && (
                    <Button
                      type="button"
                      size="sm"
                      disabled={isBusy}
                      className="h-7 px-2.5 text-xs gap-1 bg-emerald-600 hover:bg-emerald-700 text-white"
                      onClick={() => handleAccept(sub)}
                    >
                      {isBusy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      )}
                      Accept
                    </Button>
                  )}
                  {sub.status !== "RETURNED_TO_FRONT_DESK" && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={isBusy}
                      className="h-7 px-2.5 text-xs gap-1"
                      onClick={() => {
                        setReturnTarget(sub);
                        setReturnReason("");
                      }}
                    >
                      <CornerUpLeft className="w-3.5 h-3.5" />
                      Return
                    </Button>
                  )}
                  {sub.resulting_referral_id ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      className="h-7 px-2.5 text-xs gap-1"
                      onClick={() => navigate(`/intake/${sub.resulting_referral_id}`)}
                    >
                      <Eye className="w-3.5 h-3.5" />
                      View Referral
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      className="h-7 px-2.5 text-xs gap-1"
                      onClick={() => navigate(`/intake/new?submissionId=${sub.id}`)}
                    >
                      <PlusCircle className="w-3.5 h-3.5" />
                      Open Intake Form
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Inspect Modal */}
      <Dialog open={inspectOpen} onOpenChange={setInspectOpen}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <span className="font-mono">{selected?.submission_number}</span>
              {selected?.status && <Badge variant="outline">{selected.status}</Badge>}
            </DialogTitle>
          </DialogHeader>
          {selected && (
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3 p-3 rounded-lg bg-muted/40 border">
                <div>
                  <span className="text-muted-foreground block">Applicant</span>
                  <span className="font-medium">{selected.submitter_name || "—"}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block">Phone / Email</span>
                  <span className="font-medium">
                    {[selected.submitter_phone, selected.submitter_email].filter(Boolean).join(" • ") || "—"}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block">Destination Department</span>
                  <span className="font-medium">{selected.destination_department || "—"}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block">Urgency</span>
                  <span className="font-medium">{selected.urgency || "Medium"}</span>
                </div>
              </div>
              {selected.summary && (
                <div>
                  <span className="text-muted-foreground block mb-1">Summary</span>
                  <p className="p-2.5 rounded-lg bg-muted/30 border">{selected.summary}</p>
                </div>
              )}
              {selected.details && (
                <div>
                  <span className="text-muted-foreground block mb-1">Details</span>
                  <p className="p-2.5 rounded-lg bg-muted/30 border whitespace-pre-wrap">{selected.details}</p>
                </div>
              )}
              {rawPayload.signature_data_url && (
                <div>
                  <span className="text-muted-foreground block mb-1">Applicant Signature</span>
                  <div className="inline-flex p-2 rounded-lg bg-white border">
                    <img
                      src={rawPayload.signature_data_url}
                      alt="Applicant Signature"
                      className="max-h-20 w-auto object-contain"
                    />
                  </div>
                </div>
              )}
            </div>
          )}
          <DialogFooter className="gap-2">
            {selected && selected.status !== "RETURNED_TO_FRONT_DESK" && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setReturnTarget(selected);
                  setReturnReason("");
                }}
              >
                Return
              </Button>
            )}
            {selected && (
              selected.resulting_referral_id ? (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setInspectOpen(false);
                    navigate(`/intake/${selected.resulting_referral_id}`);
                  }}
                >
                  View Referral
                </Button>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setInspectOpen(false);
                    navigate(`/intake/new?submissionId=${selected.id}`);
                  }}
                >
                  Open Intake Form
                </Button>
              )
            )}
            {selected && selected.status !== "ACCEPTED" && (
              <Button
                type="button"
                size="sm"
                disabled={actingId === selected.id}
                className="bg-emerald-600 hover:bg-emerald-700 text-white"
                onClick={() => handleAccept(selected)}
              >
                Accept
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Return Reason Modal */}
      <Dialog open={Boolean(returnTarget)} onOpenChange={(o) => !o && setReturnTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base">
              Return {returnTarget?.submission_number}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleConfirmReturn} className="space-y-3">
            <textarea
              rows={3}
              required
              value={returnReason}
              onChange={(e) => setReturnReason(e.target.value)}
              placeholder="Reason for returning..."
              className="w-full text-xs rounded-md border border-input bg-transparent px-3 py-2"
            />
            <DialogFooter>
              <Button type="button" variant="outline" size="sm" onClick={() => setReturnTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" size="sm" variant="destructive" disabled={Boolean(actingId)}>
                Confirm Return
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
