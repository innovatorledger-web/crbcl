import React, { useState, useEffect, useCallback } from "react";
import { Link } from "react-router-dom";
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
} from "lucide-react";

function metricSummaryText(metric) {
  if (!metric || typeof metric !== "object") return "Not Reported";
  if (metric.status === "reported" && metric.value !== null && metric.value !== undefined) return String(metric.value);
  if (metric.status === "unknown") return "Unknown";
  if (metric.status === "not_applicable") return "N/A";
  return "Not Reported";
}

export default function PostMajorityMonthlyReports() {
  const { user } = useAuth();
  const { toast } = useToast();

  const [reports, setReports] = useState([]);
  const [canReview, setCanReview] = useState(false);
  const [loading, setLoading] = useState(true);
  const [accessDenied, setAccessDenied] = useState(false);

  const [yearFilter, setYearFilter] = useState("all");
  const [monthFilter, setMonthFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

  // Editor state: null -> list view, "new" -> new form, "<uuid>" -> edit report
  const [editingReportId, setEditingReportId] = useState(null);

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

  const handleReturnForRevision = async (rep) => {
    const notes = window.prompt("Enter revision note for the staff member:", "Please review flagged consistency items.");
    if (notes === null) return;
    try {
      await postMajorityReportsApi.review(rep.id, { status: "NEEDS_REVISION", review_notes: notes });
      toast({ title: "Returned for revision", description: "Report status updated to NEEDS_REVISION." });
      loadReports();
    } catch (err) {
      toast({ title: "Action failed", description: err.message || "Could not update status.", variant: "destructive" });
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
              <Link to="/teams/22">
                <ChevronLeft className="w-4 h-4" /> Post-Majority Team
              </Link>
            </Button>
            {editingReportId ? (
              <Button variant="secondary" size="sm" onClick={() => { setEditingReportId(null); loadReports(); }}>
                Back to Reports Register
              </Button>
            ) : (
              <Button size="sm" onClick={() => setEditingReportId("new")} className="gap-1.5">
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
              {editingReportId === "new" ? "New Monthly Statistical Report" : "Edit Monthly Statistical Report"}
            </CardTitle>
            <CardDescription>
              All counts distinguish 0 from Blank (Not Reported), Unknown, and N/A. Submissions preserve audited correction history.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <PostMajorityMonthlyReportForm
              reportId={editingReportId === "new" ? null : editingReportId}
              staffName={user?.full_name || ""}
              staffPosition={Array.isArray(user?.roles) ? String(user.roles[0] || "") : String(user?.role || "")}
              onSaved={() => {
                loadReports();
              }}
              onClose={() => {
                setEditingReportId(null);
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
            <div className="w-44">
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="h-9 text-xs"><SelectValue placeholder="All Statuses" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Statuses</SelectItem>
                  <SelectItem value="DRAFT">Draft</SelectItem>
                  <SelectItem value="SUBMITTED">Submitted</SelectItem>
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
                <Button onClick={() => setEditingReportId("new")} className="gap-1.5">
                  <Plus className="w-4 h-4" /> Create Monthly Report
                </Button>
              }
            />
          ) : (
            <div className="grid grid-cols-1 gap-3">
              {reports.map((rep) => {
                const mLabel = MONTH_OPTIONS.find((m) => m.value === rep.reporting_month)?.label || `Month ${rep.reporting_month}`;
                const flagsCount = (rep.consistency_flags || []).length;
                return (
                  <Card key={rep.id} className="hover:border-primary/40 transition-colors">
                    <CardContent className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-foreground text-sm">{rep.name}</span>
                          <Badge variant={rep.status === "SUBMITTED" ? "default" : rep.status === "NEEDS_REVISION" ? "destructive" : "secondary"}>
                            {rep.status}
                          </Badge>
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
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <Button size="sm" variant="outline" onClick={() => setEditingReportId(rep.id)} className="h-8 text-xs gap-1">
                          <Pencil className="w-3.5 h-3.5" /> {rep.status === "SUBMITTED" ? "View / Correct" : "Edit Draft"}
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
                          <Button size="sm" variant="ghost" onClick={() => handleReturnForRevision(rep)} className="h-8 text-xs gap-1 text-amber-600">
                            <RotateCcw className="w-3.5 h-3.5" /> Request Revision
                          </Button>
                        )}
                        {rep.status !== "SUBMITTED" && (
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
