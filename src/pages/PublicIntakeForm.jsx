import React, { useState } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import { api } from "@/api";
import crbclEmblem from "@/assets/crbcl-emblem.png";
import CrbclIntakeFormBody, {
  buildCrBclIntakePayload,
  createEmptyCrBclIntakeState,
  validateCrBclIntakeState,
} from "@/components/intake/CrbclIntakeFormBody";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useToast } from "@/components/ui/use-toast";

export default function PublicIntakeForm() {
  const { toast } = useToast();
  const [formState, setFormState] = useState(() => createEmptyCrBclIntakeState());
  const [submitting, setSubmitting] = useState(false);
  const [submittedRecord, setSubmittedRecord] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const errMsg = validateCrBclIntakeState(formState, { requireSignature: true });
    if (errMsg) {
      toast({ variant: "destructive", title: "Required", description: errMsg });
      return;
    }

    setSubmitting(true);
    try {
      const payload = buildCrBclIntakePayload(formState);
      const res = await api.frontDesk.submitPublicIntake(payload);
      setSubmittedRecord(res);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Submission failed",
        description: err?.message || "Could not submit your intake form. Please try again.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (submittedRecord) {
    return (
      <div className="intake-light-surface min-h-screen bg-[#FAF8F5] text-[#1A1512] py-12 px-4">
        <div className="max-w-xl mx-auto">
          <Card className="border shadow-md">
            <CardContent className="p-8 text-center space-y-4">
              <div className="w-14 h-14 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <h1 className="text-2xl font-bold font-heading text-foreground">
                CRBCL Intake Form Submitted
              </h1>
              <p className="text-sm text-muted-foreground">
                Reference #: <strong className="font-mono text-foreground">{submittedRecord.submission_number}</strong>
              </p>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setSubmittedRecord(null);
                  setFormState(createEmptyCrBclIntakeState());
                }}
              >
                Submit Another Form
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  return (
    <div className="intake-light-surface min-h-screen bg-[#FAF8F5] text-[#1A1512]">
      <header className="bg-[#7A1C1C] text-white py-5 px-4 border-b border-black/10 shadow-sm">
        <div className="max-w-3xl mx-auto flex items-center gap-3">
          <img
            src={crbclEmblem}
            alt="Chief Red Bear Children's Lodge"
            className="w-11 h-11 object-contain"
          />
          <div>
            <div className="text-lg font-bold tracking-tight">Chief Red Bear</div>
            <div className="text-[11px] uppercase tracking-widest opacity-90">
              Children&apos;s Lodge
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-3xl mx-auto py-8 px-4 space-y-6">
        <div className="bg-white rounded-xl border shadow-sm p-6 sm:p-8 space-y-6">
          <div className="border-b pb-4">
            <h1 className="text-2xl font-bold font-heading text-foreground">CRBCL Intake Form</h1>
            <p className="text-xs text-muted-foreground mt-1">
              <span className="text-destructive font-semibold">&quot;*&quot;</span> indicates required fields
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-6">
            <CrbclIntakeFormBody value={formState} onChange={setFormState} required />

            <div className="flex justify-end pt-2">
              <Button
                type="submit"
                disabled={submitting}
                className="min-w-[190px] bg-[#7A1C1C] hover:bg-[#611515] text-white gap-2"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Submitting...
                  </>
                ) : (
                  "Submit Intake Form"
                )}
              </Button>
            </div>
          </form>
        </div>
      </main>
    </div>
  );
}
