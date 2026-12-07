import React, { useState, useEffect, useCallback } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { postMajorityReportsApi } from "@/api/postMajorityReports";
import { useAuth } from "@/context/AuthContext";
import PostMajorityMonthlyReportForm, { MONTH_OPTIONS } from "@/components/post_majority/PostMajorityMonthlyReportForm";
import PageHeader from "@/components/shared/PageHeader";
import EmptyState from "@/components/shared/EmptyState";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/components/ui/use-toast";
import {
  FileText,
  Plus,
  ChevronLeft,
  Download,
  Trash2,
  Pencil,
  AlertTriangle,
  Paperclip,
  RotateCcw,
  Lock,
  LockOpen,
  CheckCircle2,
  Eye,
  XCircle,
} from "lucide-react";

function metricSummaryText(metric) {
  if (!metric || typeof metric !== "object") return "Not Reported";
  if (metric.status === "reported" && metric.value !== null && metric.value !== undefined) return String(metric.value);
  if (metric.status === "unknown") return "Unknown";
  if (metric.status === "not_applicable") return "N/A";
  return "Not Reported";
}

function StatusPill({ status }) {
  switch (status) {
    case "APPROVED":
      return <Badge className="bg-emerald-600 hover:bg-emerald-600 text-white">APPROVED (FINAL)</Badge>;
    case "CORRECTION_REQUESTED":
      return <Badge variant="outline" className="border-amber-500 text-amber-600 dark:text-amber-400">CORRECTION REQUESTED</Badge>;
    case "CORRECTION_APPROVED":
      return <Badge variant="outline" className="border-emerald-500 text-emerald-600 dark:text-emerald-400">CORRECTION APPROVED</Badge>;
    case "NEEDS_REVISION":
      return <Badge variant="destructive">NEEDS REVISION</Badge>;
    case "SUBMITTED":
      return <Badge>SUBMITTED</Badge>;
    default:
      return <Badge variant="secondary">DRAFT</Badge>;
  }
}

export default function PostMajorityMonthlyReports() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [reports, setReports] = useState([]);
  const [canReview, setCanReview] = useState(false);
  const [loading, setLoading] = useState(true);
  const [accessDenied, setAccessDenied] = useState(false);

  const [yearFilter, setYearFilter] = useState("all");
  const [monthFilter, setMonthFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

  const reportIdParam = searchParams.get("reportId");
  const [editingReportId, setEditingReportId] = useState(reportIdParam || null);

  useEffect(() => {
    if (reportIdParam) {
      setEditingReportId(reportIdParam);
    }
  }, [reportIdParam]);

  const openEditor = (id) => {
    setEditingReportId(id);
    if (id && id !== "new") {
      setSearchParams({ reportId: id }, { replace: true });
    } else {
      setSearchParams({}, { replace: true });
    }
  };

  const closeEditor = () => {
    setEditingReportId(null);
    setSearchParams({}, { replace: true });
  };

  const loadReports = useCallback(async () => {
    setLoading(true);
    setAccessDenied(false);
    try {
      const params = {};
      if (yearFilter !== "all") params.year = Number(yearFilter);
      if (monthFilter !== "all") params.month = Number(monthFilter);
      if (statusFilter !== "all") params.status = statusFilter;

      const res = await postMajorityReportsApi.list(params);
      setReports(res.items || []);
      setCanReview(Boolean(res.can_review));
    } catch (err) {
      if (err?.status === 403 || String(err?.message || "").toLowerCase().includes("restricted")) {
        setAccessDenied(true);
      } else {
        toast({
          title: "Unable to load reports",
          description: err.message || "Error fetching Post-Majority monthly reports.",
          variant: "destructive",
        });
      }
    } finally {
      setLoading(false);
    }
  }, [yearFilter, monthFilter, statusFilter, toast]);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  const handleDeleteDraft = async (rep) => {
    if (!window.confirm(`Delete draft report "${rep.name}"?`)) return;
    try {
      await postMajorityReportsApi.remove(rep.id);
      toast({ title: "Draft deleted" });
      loadReports();
    } catch (err) {
      toast({ title: "Delete failed", description: err.message || "Could not delete draft.", variant: "destructive" });
    }
  };

  const handleReviewDecision = async (rep, decision, promptLabel) => {
    let notes = "";
    if (promptLabel) {
      const input = window.prompt(promptLabel, "");
      if (input === null) return;
      notes = input;
    }
    try {
      const updated = await postMajorityReportsApi.review(rep.id, { decision, review_notes: notes });
      toast({
        title: `Status updated: ${updated.status}`,
        description: `Version v${updated.version} recorded in audit log.`,
      });
      loadReports();
    } catch (err) {
      toast({ title: "Action failed", description: err.message || "Could not update report status.", variant: "destructive" });
    }
  };

  const handleRequestCorrection = async (rep) => {
    const reason = window.prompt("Enter the reason this final report needs correction:", "");
    if (!reason || reason.trim().length < 3) {
      if (reason !== null) {
        toast({ title: "Reason required", description: "Please enter at least 3 characters.", variant: "destructive" });
      }
      return;
    }
    try {
      await postMajorityReportsApi.requestCorrection(rep.id, reason.trim());
      toast({ title: "Correction Approval Requested", description: "Supervisors and higher leadership have been notified." });
      loadReports();
    } catch (err) {
      toast({ title: "Request failed", description: err.message || "Could not request correction approval.", variant: "destructive" });
    }
  };

  if (accessDenied) {
    return (
      <div className="flex flex-col items-center justify-center h-[60vh] gap-3 text-center">
        <div className="w-14 h-14 rounded-2xl bg-destructive/10 flex items-center justify-center">
          <Lock className="w-7 h-7 text-destructive" />
        </div>
        <h2 className="text-lg font-semibold text-foreground">Post-Majority (Team 22) Access Required</h2>
        <p className="text-sm text-muted-foreground max-w-md">
          Young Adulthood / Post-Majority monthly statistical reports are restricted to authorized Team 22 staff and reviewers.
        </p>
        <Button variant="outline" asChild className="mt-2">
          <Link to="/teams">Back to Team Dashboards</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Young Adulthood / Post-Majority Monthly Statistics"
        subtitle="Native CRBCL statistical reporting web form for Team 22 — zero Excel required"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" asChild className="gap-1.5">
              <Link to="/post-majority">
                <ChevronLeft className="w-4 h-4" /> Post-Majority Team
              </Link>
            </Button>
            {editingReportId ? (
              <Button variant="secondary" size="sm" onClick={() => { closeEditor(); loadReports(); }}>
                Back to Reports Register
              </Button>
            ) : (
              <Button size="sm" onClick={() => openEditor("new")} className="gap-1.5">
                <Plus className="w-4 h-4" /> New Monthly Report
              </Button>
            )}
          </div>
        }
      />

      {editingReportId ? (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <FileText className="w-4 h-4 text-primary" />
              {editingReportId === "new" ? "New Monthly Statistical Report" : "Monthly Statistical Report"}
            </CardTitle>
            <CardDescription>
              Final approved reports lock automatically; edits after approval require supervisor or higher correction approval and resubmission.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <PostMajorityMonthlyReportForm
              reportId={editingReportId === "new" ? null : editingReportId}
              staffName={user?.full_name || ""}
              staffPosition={Array.isArray(user?.roles) ? String(user.roles[0] || "") : String(user?.role || "")}
              canReview={canReview}
              onSaved={() => {
                loadReports();
              }}
              onClose={() => {
                closeEditor();
                loadReports();
              }}
            />
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Filters */}
          <div className="bg-card border border-border rounded-xl p-4 flex flex-wrap items-center gap-3">
            <div className="w-36">
              <Select value={yearFilter} onValueChange={setYearFilter}>
                <SelectTrigger className="h-9 text-xs"><SelectValue placeholder="All Years" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Years</SelectItem>
                  <SelectItem value="2025">2025</SelectItem>
                  <SelectItem value="2026">2026</SelectItem>
                  <SelectItem value="2027">2027</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="w-40">
              <Select value={monthFilter} onValueChange={setMonthFilter}>
                <SelectTrigger className="h-9 text-xs"><SelectValue placeholder="All Months" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Months</SelectItem>
                  {MONTH_OPTIONS.map((m) => (
                    <SelectItem key={m.value} value={String(m.value)}>{m.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="w-52">
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="h-9 text-xs"><SelectValue placeholder="All Statuses" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Statuses</SelectItem>
                  <SelectItem value="DRAFT">Draft</SelectItem>
                  <SelectItem value="SUBMITTED">Submitted (Pending Approval)</SelectItem>
                  <SelectItem value="APPROVED">Approved (Final)</SelectItem>
                  <SelectItem value="CORRECTION_REQUESTED">Correction Requested</SelectItem>
                  <SelectItem value="CORRECTION_APPROVED">Correction Approved (Unlocked)</SelectItem>
                  <SelectItem value="NEEDS_REVISION">Needs Revision</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="ml-auto text-xs text-muted-foreground">
              {reports.length} report{reports.length === 1 ? "" : "s"}
            </div>
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-20">
              <div className="w-8 h-8 border-4 border-primary/20 border-t-primary rounded-full animate-spin" />
            </div>
          ) : reports.length === 0 ? (
            <EmptyState
              icon={FileText}
              title="No monthly statistics reports yet"
              description="Create your first Young Adulthood / Post-Majority monthly report directly in CRBCL without Excel."
              action={
                <Button onClick={() => openEditor("new")} className="gap-1.5">
                  <Plus className="w-4 h-4" /> Create Monthly Report
                </Button>
              }
            />
          ) : (
            <div className="grid grid-cols-1 gap-3">
              {reports.map((rep) => {
                const mLabel = MONTH_OPTIONS.find((m) => m.value === rep.reporting_month)?.label || `Month ${rep.reporting_month}`;
                const flagsCount = (rep.consistency_flags || []).length;
                const isEditable = ["DRAFT", "NEEDS_REVISION", "CORRECTION_APPROVED"].includes(rep.status);
                return (
                  <Card key={rep.id} className="hover:border-primary/40 transition-colors">
                    <CardContent className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-foreground text-sm">{rep.name}</span>
                          <StatusPill status={rep.status} />
                          <Badge variant="outline" className="text-[11px]">v{rep.version}</Badge>
                          {flagsCount > 0 && (
                            <Badge variant="outline" className="text-[11px] border-amber-500/40 text-amber-600 dark:text-amber-400 gap-1">
                              <AlertTriangle className="w-3 h-3" /> {flagsCount} Check{flagsCount > 1 ? "s" : ""}
                            </Badge>
                          )}
                          {rep.attachment_count > 0 && (
                            <Badge variant="outline" className="text-[11px] gap-1">
                              <Paperclip className="w-3 h-3" /> {rep.attachment_count}
                            </Badge>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground">
                          Period: <strong>{mLabel} {rep.reporting_year}</strong> • Staff: {rep.staff_name || "Unassigned"} •
                          Total Caseload: <strong>{metricSummaryText(rep.total_caseload_metric)}</strong> •
                          Active Cases: <strong>{metricSummaryText(rep.active_cases_metric)}</strong> •
                          Updated {rep.updated_at ? new Date(rep.updated_at).toLocaleDateString() : "—"}
                        </p>
                        {rep.status === "CORRECTION_REQUESTED" && rep.correction_request?.reason && (
                          <p className="text-xs text-amber-600 dark:text-amber-400">
                            Correction Request by {rep.correction_request.requested_by_name}: "{rep.correction_request.reason}"
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <Button size="sm" variant="outline" onClick={() => openEditor(rep.id)} className="h-8 text-xs gap-1">
                          {isEditable ? <Pencil className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          {isEditable ? (rep.status === "CORRECTION_APPROVED" ? "Edit Correction" : "Edit Draft") : "Open"}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            postMajorityReportsApi.downloadCsv(
                              rep.id,
                              `crbcl-post-majority-${rep.reporting_year}-${rep.reporting_month}.csv`
                            )
                          }
                          className="h-8 text-xs gap-1"
                        >
                          <Download className="w-3.5 h-3.5" /> CSV
                        </Button>

                        {canReview && rep.status === "SUBMITTED" && (
                          <>
                            <Button
                              size="sm"
                              onClick={() => handleReviewDecision(rep, "APPROVE", "Optional approval notes:")}
                              className="h-8 text-xs gap-1 bg-emerald-600 hover:bg-emerald-700 text-white"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" /> Approve (Final)
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => handleReviewDecision(rep, "RETURN_FOR_REVISION", "Enter revision notes for staff:")}
                              className="h-8 text-xs gap-1 text-amber-600"
                            >
                              <RotateCcw className="w-3.5 h-3.5" /> Return
                            </Button>
                          </>
                        )}

                        {canReview && rep.status === "CORRECTION_REQUESTED" && (
                          <>
                            <Button
                              size="sm"
                              onClick={() => handleReviewDecision(rep, "APPROVE_CORRECTION", "Optional note for unlocking this report:")}
                              className="h-8 text-xs gap-1"
                            >
                              <LockOpen className="w-3.5 h-3.5" /> Approve Correction
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => handleReviewDecision(rep, "DECLINE_CORRECTION", "Reason for declining correction request:")}
                              className="h-8 text-xs gap-1 text-destructive"
                            >
                              <XCircle className="w-3.5 h-3.5" /> Decline
                            </Button>
                          </>
                        )}

                        {rep.status === "APPROVED" && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleRequestCorrection(rep)}
                            className="h-8 text-xs gap-1"
                          >
                            <LockOpen className="w-3.5 h-3.5" /> Request Correction
                          </Button>
                        )}

                        {rep.status === "DRAFT" && (
                          <Button size="icon" variant="ghost" onClick={() => handleDeleteDraft(rep)} className="h-8 w-8 text-destructive" title="Delete draft">
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}
