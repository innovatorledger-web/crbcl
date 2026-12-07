import React from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { FileText } from "lucide-react";
import PostMajorityMonthlyReportForm from "@/components/post_majority/PostMajorityMonthlyReportForm";

export default function PostMajorityMonthlyReportDialog({
  open,
  onOpenChange,
  staffName = "",
  staffPosition = "",
  canReview = false,
  reportId = null,
  onSaved,
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[95vw] sm:max-w-4xl max-h-[92vh] overflow-y-auto overflow-x-hidden">
        <DialogHeader className="pr-8">
          <DialogTitle className="flex items-center gap-2 text-lg font-bold">
            <FileText className="w-5 h-5 text-primary shrink-0" />
            Young Adulthood / Post-Majority Monthly Service Statistics
          </DialogTitle>
          <DialogDescription>
            Native CRBCL web form for Team 22 staff. Save drafts directly, run consistency checks, attach supporting files, and submit monthly statistics without Excel.
          </DialogDescription>
        </DialogHeader>

        <div className="min-w-0 w-full">
          <PostMajorityMonthlyReportForm
            reportId={reportId}
            staffName={staffName}
            staffPosition={staffPosition}
            canReview={canReview}
            onSaved={(saved) => {
              if (onSaved) onSaved(saved);
            }}
            onClose={() => onOpenChange && onOpenChange(false)}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}
