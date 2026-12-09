import React, { useEffect, useRef, useState } from "react";
import { signaturesApi } from "@/api/signatures";
import { useAuth } from "@/context/AuthContext";
import { isUserAdmin } from "@/components/auth/AdminProtectedRoute";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { toast } from "@/components/ui/use-toast";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Edit3,
  Loader2,
  PenTool,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Upload,
  XCircle,
} from "lucide-react";

const AUTO_APPROVED_ROLE_KEYS = new Set([
  "ceo",
  "chief_executive_officer",
  "it_admin",
  "admin",
  "administrator",
  "system_admin",
  "super_admin",
  "system administrator",
]);

function isAutoApprovedRole(user) {
  if (!user) return false;
  if (isUserAdmin(user)) return true;
  const rawRoles = Array.isArray(user?.roles)
    ? user.roles
    : user?.role
    ? [user.role]
    : [];
  const normalized = rawRoles
    .map((r) => (typeof r === "string" ? r : r?.key || r?.name || r?.role || ""))
    .map((r) => String(r).toLowerCase().trim())
    .filter(Boolean);
  return normalized.some((r) => AUTO_APPROVED_ROLE_KEYS.has(r));
}

function isNotFoundError(err) {
  const status = err?.status ?? err?.response?.status;
  const msg = String(err?.message || "").toLowerCase();
  return status === 404 || msg.includes("not found");
}

function normalizeImageFileToPng(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read selected image file."));
    reader.onload = (ev) => {
      const img = new Image();
      img.onerror = () => reject(new Error("The selected file is not a valid image."));
      img.onload = () => {
        const targetWidth = 600;
        const targetHeight = 180;
        const padX = 24;
        const padY = 16;
        const maxW = targetWidth - padX * 2;
        const maxH = targetHeight - padY * 2;

        const scale = Math.min(maxW / (img.width || 1), maxH / (img.height || 1), 1);
        const drawW = Math.max(1, Math.round(img.width * scale));
        const drawH = Math.max(1, Math.round(img.height * scale));
        const offsetX = Math.round((targetWidth - drawW) / 2);
        const offsetY = Math.round((targetHeight - drawH) / 2);

        const canvas = document.createElement("canvas");
        canvas.width = targetWidth;
        canvas.height = targetHeight;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, targetWidth, targetHeight);
        ctx.drawImage(img, offsetX, offsetY, drawW, drawH);

        resolve(canvas.toDataURL("image/png"));
      };
      img.src = ev.target?.result;
    };
    reader.readAsDataURL(file);
  });
}

function StatusBadge({ status }) {
  const s = String(status || "NONE").toUpperCase();
  if (s === "APPROVED") {
    return (
      <Badge className="bg-emerald-100 text-emerald-800 border-emerald-200 hover:bg-emerald-100 gap-1.5">
        <CheckCircle2 className="w-3.5 h-3.5" /> Approved for Use
      </Badge>
    );
  }
  if (s === "PENDING") {
    return (
      <Badge className="bg-amber-100 text-amber-800 border-amber-200 hover:bg-amber-100 gap-1.5">
        <Clock className="w-3.5 h-3.5" /> Pending Admin Approval
      </Badge>
    );
  }
  if (s === "DECLINED") {
    return (
      <Badge className="bg-red-100 text-red-800 border-red-200 hover:bg-red-100 gap-1.5">
        <XCircle className="w-3.5 h-3.5" /> Declined
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className="text-muted-foreground gap-1.5">
      Not Set
    </Badge>
  );
}

export default function ProfileSignatureManager() {
  const { user } = useAuth();
  const [signatureInfo, setSignatureInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isEditing, setIsEditing] = useState(false);
  const [mode, setMode] = useState("DRAW"); // 'DRAW' | 'UPLOAD'
  const [drawnDataUrl, setDrawnDataUrl] = useState("");
  const [uploadedDataUrl, setUploadedDataUrl] = useState("");
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [backendNotDeployed, setBackendNotDeployed] = useState(false);

  const canvasRef = useRef(null);
  const uploadInputRef = useRef(null);
  const drawingRef = useRef(false);
  const hasStrokesRef = useRef(false);

  const loadSignature = async () => {
    try {
      setLoading(true);
      const data = await signaturesApi.getMySignature();
      setBackendNotDeployed(false);
      setSignatureInfo(data);
      setIsEditing(!data?.has_signature);
    } catch (err) {
      if (isNotFoundError(err)) {
        setBackendNotDeployed(true);
        setIsEditing(true);
      } else {
        toast({
          variant: "destructive",
          title: "Failed to load signature",
          description: err?.message || "Could not load your saved signature.",
        });
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSignature();
  }, []);

  useEffect(() => {
    if (!isEditing || mode !== "DRAW") return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    hasStrokesRef.current = false;
    setDrawnDataUrl("");
  }, [isEditing, mode]);

  const getCoords = (e) => {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handlePointerDown = (e) => {
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture?.(e.pointerId);
    const ctx = canvas.getContext("2d");
    const { x, y } = getCoords(e);
    drawingRef.current = true;
    hasStrokesRef.current = true;
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 2.6;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(x, y);
  };

  const handlePointerMove = (e) => {
    if (!drawingRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const { x, y } = getCoords(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const finishStroke = (e) => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      canvas.releasePointerCapture?.(e.pointerId);
    } catch {}
    if (hasStrokesRef.current) {
      setDrawnDataUrl(canvas.toDataURL("image/png"));
    }
  };

  const handleClearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    hasStrokesRef.current = false;
    setDrawnDataUrl("");
  };

  const handleUploadFileChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast({
        variant: "destructive",
        title: "Invalid file type",
        description: "Please upload a PNG, JPG, or WebP signature image.",
      });
      return;
    }
    try {
      const normalizedPng = await normalizeImageFileToPng(file);
      setUploadedDataUrl(normalizedPng);
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Upload failed",
        description: err?.message || "Could not process the uploaded signature image.",
      });
    }
  };

  const activeDraftUrl =
    mode === "DRAW"
      ? drawnDataUrl ||
        (hasStrokesRef.current && canvasRef.current
          ? canvasRef.current.toDataURL("image/png")
          : "")
      : uploadedDataUrl;

  const handleSave = async () => {
    const urlToSave =
      mode === "DRAW"
        ? drawnDataUrl ||
          (hasStrokesRef.current && canvasRef.current
            ? canvasRef.current.toDataURL("image/png")
            : "")
        : uploadedDataUrl;

    if (!urlToSave) {
      toast({
        variant: "destructive",
        title: "Signature required",
        description:
          mode === "DRAW"
            ? "Please draw your signature on the pad before saving."
            : "Please select a signature image to upload.",
      });
      return;
    }

    setSaving(true);
    try {
      const saved = await signaturesApi.saveMySignature({
        data_url: urlToSave,
        method: mode,
      });
      setBackendNotDeployed(false);
      setSignatureInfo(saved);
      setIsEditing(false);
      setDrawnDataUrl("");
      setUploadedDataUrl("");
      window.dispatchEvent(new Event("crbcl:signature-updated"));
      toast({
        title: saved?.status === "APPROVED" ? "Signature Saved & Approved" : "Signature Submitted for Approval",
        description:
          saved?.status === "APPROVED"
            ? "Your signature is ready for one-click reuse across forms and plans."
            : "Your signature is pending IT Administrator review. You will be notified once approved.",
      });
    } catch (err) {
      if (isNotFoundError(err)) {
        setBackendNotDeployed(true);
        toast({
          variant: "destructive",
          title: "Backend Signature API Not Live Yet",
          description:
            "The Railway backend server needs to be redeployed from branch 'release-board-testing' so /api/v1/users/me/signature is available.",
        });
      } else {
        toast({
          variant: "destructive",
          title: "Failed to save signature",
          description: err?.message || "Could not save your signature.",
        });
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!window.confirm("Remove your saved signature from your profile?")) return;
    setDeleting(true);
    try {
      await signaturesApi.deleteMySignature();
      const fresh = await signaturesApi.getMySignature();
      setSignatureInfo(fresh);
      setIsEditing(true);
      window.dispatchEvent(new Event("crbcl:signature-updated"));
      toast({
        title: "Signature Removed",
        description: "Your saved profile signature has been removed.",
      });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Failed to remove signature",
        description: err?.message || "Could not delete signature.",
      });
    } finally {
      setDeleting(false);
    }
  };

  if (loading) {
    return (
      <Card className="border-border shadow-sm">
        <CardContent className="p-10 flex items-center justify-center text-muted-foreground gap-2">
          <Loader2 className="w-5 h-5 animate-spin" /> Loading signature settings...
        </CardContent>
      </Card>
    );
  }

  const isAutoApproved =
    isAutoApprovedRole(user) || signatureInfo?.requires_admin_approval === false;
  const requiresApproval = !isAutoApproved;
  const saveButtonLabel =
    mode === "DRAW"
      ? requiresApproval
        ? "Submit Drawn Signature for Approval"
        : "Save Drawn Signature"
      : requiresApproval
      ? "Submit Uploaded Signature for Approval"
      : "Save Uploaded Signature";

  return (
    <Card className="border-border shadow-sm">
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2">
              <PenTool className="w-5 h-5 text-primary" /> Saved Digital Signature
            </CardTitle>
            <CardDescription className="mt-1">
              Choose <strong>ONE</strong> option below: either draw your signature manually <strong>OR</strong> upload a signature image (you do not need both). Once saved, click <strong>Use My Saved Signature</strong> anywhere signing is required.
            </CardDescription>
          </div>
          <StatusBadge status={signatureInfo?.status} />
        </div>
      </CardHeader>

      <CardContent className="space-y-5">
        {backendNotDeployed && (
          <div className="p-3.5 rounded-xl border border-amber-300 bg-amber-50 text-amber-950 text-xs flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <strong>Backend Update Pending on Railway:</strong> The live backend server returned <code>404 Not Found</code> for <code>/api/v1/users/me/signature</code>. Please redeploy your Railway backend from the <code>release-board-testing</code> branch (or merge <code>release-board-testing</code> into <code>main</code>) to enable saving signatures.
            </div>
          </div>
        )}
        {/* Role & Approval Banner */}
        {!requiresApproval ? (
          <div className="p-3 rounded-xl border border-emerald-200 bg-emerald-50/70 text-emerald-900 text-xs flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <div>
              <strong>Immediate Activation:</strong> CEO and IT Administrator signatures do not require separate approval and activate immediately upon saving.
            </div>
          </div>
        ) : signatureInfo?.status === "PENDING" ? (
          <div className="p-3.5 rounded-xl border border-amber-200 bg-amber-50/80 text-amber-900 text-xs flex items-start gap-2.5">
            <Clock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <strong>Pending IT Admin Approval:</strong> An IT Administrator has been notified to preview and approve your signature. Until approved, one-click reuse is disabled and forms require manual signing.
            </div>
          </div>
        ) : signatureInfo?.status === "DECLINED" ? (
          <div className="p-3.5 rounded-xl border border-red-200 bg-red-50/80 text-red-900 text-xs flex items-start gap-2.5">
            <XCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            <div>
              <strong>Signature Declined{signatureInfo?.reviewed_by_name ? ` by ${signatureInfo.reviewed_by_name}` : ""}:</strong>{" "}
              {signatureInfo?.decline_reason || "Please draw or upload a clearer signature and submit again."}
            </div>
          </div>
        ) : signatureInfo?.status === "APPROVED" ? (
          <div className="p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/70 text-emerald-900 text-xs flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <div>
              <strong>Ready Across Platform:</strong> Your saved signature is approved and can be applied with one click in signing dialogs and monthly reports. Editing it will require re-approval.
            </div>
          </div>
        ) : (
          <div className="p-3.5 rounded-xl border border-border bg-muted/40 text-muted-foreground text-xs">
            Staff signatures require IT Administrator approval before one-click reuse becomes available.
          </div>
        )}

        {/* Saved Preview Mode */}
        {signatureInfo?.has_signature && !isEditing ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-border bg-white p-6 flex items-center justify-center min-h-[160px] shadow-inner">
              <img
                src={signatureInfo.data_url}
                alt="Your saved signature"
                className="max-h-36 w-auto object-contain"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
              <div className="flex flex-wrap items-center gap-3">
                <span>
                  Method: <strong>{signatureInfo.method === "UPLOAD" ? "Uploaded Image" : "Drawn Signature"}</strong>
                </span>
                {signatureInfo.submitted_at && (
                  <span>
                    Submitted: <strong>{new Date(signatureInfo.submitted_at).toLocaleString()}</strong>
                  </span>
                )}
                {signatureInfo.reviewed_by_name && signatureInfo.status !== "PENDING" && (
                  <span>
                    Reviewed by: <strong>{signatureInfo.reviewed_by_name}</strong>
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setMode(signatureInfo.method === "UPLOAD" ? "UPLOAD" : "DRAW");
                    setUploadedDataUrl("");
                    setDrawnDataUrl("");
                    setIsEditing(true);
                  }}
                  className="gap-1.5"
                >
                  <Edit3 className="w-4 h-4" /> Edit Signature
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleDelete}
                  disabled={deleting}
                  className="text-destructive border-destructive/30 hover:bg-destructive/10 gap-1.5"
                >
                  {deleting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                  Remove
                </Button>
              </div>
            </div>
          </div>
        ) : (
          /* Draw / Upload Editor Mode */
          <div className="space-y-4">
            <div className="flex items-center gap-2 border-b border-border pb-3">
              <Button
                type="button"
                variant={mode === "DRAW" ? "default" : "outline"}
                size="sm"
                onClick={() => setMode("DRAW")}
                className="gap-1.5"
              >
                <PenTool className="w-4 h-4" /> Draw Signature
              </Button>
              <Button
                type="button"
                variant={mode === "UPLOAD" ? "default" : "outline"}
                size="sm"
                onClick={() => setMode("UPLOAD")}
                className="gap-1.5"
              >
                <Upload className="w-4 h-4" /> Upload Signature Image
              </Button>
            </div>

            {mode === "DRAW" ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>Use your mouse, trackpad, stylus, or finger to draw your signature below.</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={handleClearCanvas}
                    className="h-7 px-2 text-xs gap-1"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Clear
                  </Button>
                </div>
                <div className="relative rounded-xl border-2 border-dashed border-border overflow-hidden bg-white">
                  <canvas
                    ref={canvasRef}
                    width={600}
                    height={180}
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={finishStroke}
                    onPointerCancel={finishStroke}
                    className="w-full h-[170px] block cursor-crosshair select-none"
                    style={{ touchAction: "none" }}
                  />
                  <div className="pointer-events-none absolute left-6 right-6 bottom-8 border-b border-dashed border-slate-300" />
                  {!drawnDataUrl && (
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs text-slate-400">
                      Draw your signature above the line
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <input
                  ref={uploadInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleUploadFileChange}
                  className="hidden"
                />
                {uploadedDataUrl ? (
                  <div className="space-y-2.5">
                    <div className="rounded-xl border border-emerald-500/40 bg-white p-3 flex items-center justify-center min-h-[120px]">
                      <img
                        src={uploadedDataUrl}
                        alt="Uploaded signature preview"
                        className="max-h-28 w-auto object-contain"
                      />
                    </div>
                    <div className="flex justify-end">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => uploadInputRef.current?.click()}
                        className="gap-1.5"
                      >
                        <Upload className="w-3.5 h-3.5" /> Choose Different Image
                      </Button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => uploadInputRef.current?.click()}
                    className="w-full rounded-xl border-2 border-dashed border-border hover:border-primary/60 bg-muted/20 hover:bg-muted/40 transition-colors p-8 flex flex-col items-center justify-center text-center gap-2 cursor-pointer"
                  >
                    <Upload className="w-7 h-7 text-primary" />
                    <span className="text-sm font-medium text-foreground">
                      Click to upload a signature image
                    </span>
                    <span className="text-xs text-muted-foreground">
                      PNG, JPG, or WebP (automatically formatted onto a clean white background)
                    </span>
                  </button>
                )}
              </div>
            )}

            <div className="pt-2 flex flex-wrap items-center justify-end gap-2">
              {signatureInfo?.has_signature && (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setIsEditing(false)}
                  disabled={saving}
                >
                  Cancel
                </Button>
              )}
              <Button
                type="button"
                onClick={handleSave}
                disabled={saving || !activeDraftUrl}
                className="min-w-[180px] gap-2"
              >
                {saving ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Saving...
                  </>
                ) : (
                  saveButtonLabel
                )}
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
