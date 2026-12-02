import React, { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "@/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  ShieldCheck,
} from "lucide-react";
import AuthLayout from "@/components/auth/AuthLayout";

export default function AcceptInvite() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token") || "";

  const [checking, setChecking] = useState(true);
  const [inviteInfo, setInviteInfo] = useState(null);
  const [tokenError, setTokenError] = useState("");

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pin, setPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [completed, setCompleted] = useState(null);

  useEffect(() => {
    let active = true;
    if (!token || token.trim().length < 16) {
      setTokenError("This onboarding invitation link is missing or incomplete.");
      setChecking(false);
      return;
    }

    setChecking(true);
    setTokenError("");
    api.auth
      .validateInvitation(token)
      .then((data) => {
        if (!active) return;
        setInviteInfo(data);
      })
      .catch((err) => {
        if (!active) return;
        setTokenError(err.message || "This invitation link is invalid, already used, or expired.");
      })
      .finally(() => {
        if (active) setChecking(false);
      });

    return () => {
      active = false;
    };
  }, [token]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitError("");

    if (password.length < 8) {
      setSubmitError("Password must be at least 8 characters long.");
      return;
    }
    if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/\d/.test(password)) {
      setSubmitError("Password must include an uppercase letter, a lowercase letter, and a number.");
      return;
    }
    if (password !== confirmPassword) {
      setSubmitError("Passwords do not match.");
      return;
    }
    if (!/^\d{6}$/.test(pin)) {
      setSubmitError("Quick-access PIN must be exactly 6 digits.");
      return;
    }
    if (pin !== confirmPin) {
      setSubmitError("Quick-access PIN entries do not match.");
      return;
    }

    setSubmitting(true);
    try {
      const result = await api.auth.acceptInvitation({ token, password, pin });
      setCompleted(result);
    } catch (err) {
      setSubmitError(err.message || "Failed to activate account.");
    } finally {
      setSubmitting(false);
    }
  };

  if (checking) {
    return (
      <AuthLayout
        icon={ShieldCheck}
        title="Verifying invitation"
        subtitle="Checking your single-use onboarding link..."
      >
        <div className="py-8 flex justify-center">
          <Loader2 className="w-7 h-7 animate-spin text-primary" />
        </div>
      </AuthLayout>
    );
  }

  if (tokenError) {
    return (
      <AuthLayout
        icon={AlertTriangle}
        title="Invitation unavailable"
        subtitle="This onboarding link cannot be used"
        footer={
          <Link to="/login" className="text-primary font-medium hover:underline">
            Return to login
          </Link>
        }
      >
        <div role="alert" className="p-3 rounded-lg bg-destructive/10 text-destructive text-sm text-center">
          {tokenError}
        </div>
        <p className="text-xs text-muted-foreground text-center mt-4">
          Contact your CRBCL IT Administrator if you need a fresh invitation link issued to your work email.
        </p>
      </AuthLayout>
    );
  }

  if (completed) {
    return (
      <AuthLayout
        icon={CheckCircle2}
        title="Account setup complete"
        subtitle="Your password and 6-digit PIN are saved"
        footer={
          <Link to="/login" className="text-primary font-medium hover:underline">
            Continue to Sign In
          </Link>
        }
      >
        <div className="space-y-4">
          <div className="p-4 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-sm text-emerald-900 dark:text-emerald-200">
            {completed.message}
          </div>
          {completed.requires_role_approval && (
            <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-200">
              <strong>Pending Role Review:</strong> Your staff profile is active and verified, and your credentials are set. Protected dashboards will remain restricted until an administrator assigns your security role.
            </div>
          )}
          <Button asChild className="w-full h-11">
            <Link to="/login">Go to Sign In</Link>
          </Button>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      icon={ShieldCheck}
      title="Set up your CRBCL account"
      subtitle="Create your own password and 6-digit quick-access PIN"
    >
      {inviteInfo && (
        <div className="mb-4 p-3 rounded-lg bg-muted/50 border border-border text-xs space-y-1">
          {inviteInfo.masked_email && (
            <p><span className="text-muted-foreground">Account:</span> <strong className="font-mono">{inviteInfo.masked_email}</strong></p>
          )}
          {inviteInfo.position && (
            <p><span className="text-muted-foreground">Position:</span> <strong>{inviteInfo.position}</strong></p>
          )}
          {inviteInfo.department && (
            <p><span className="text-muted-foreground">Department:</span> <strong>{inviteInfo.department}</strong></p>
          )}
          {inviteInfo.requires_role_approval && (
            <p className="text-amber-700 dark:text-amber-300 pt-1">
              Note: Your security role assignment is still pending administrator review after setup.
            </p>
          )}
        </div>
      )}

      {submitError && (
        <div role="alert" className="mb-4 p-3 rounded-lg bg-destructive/10 text-destructive text-sm">
          {submitError}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="invite-password">New Password</Label>
          <div className="relative">
            <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" aria-hidden="true" />
            <Input
              id="invite-password"
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              placeholder="Min. 8 chars (upper, lower, number)"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="pl-10 pr-10 h-11"
              required
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground p-1"
              aria-label={showPassword ? "Hide password" : "Show password"}
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="invite-confirm-password">Confirm Password</Label>
          <div className="relative">
            <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" aria-hidden="true" />
            <Input
              id="invite-confirm-password"
              type={showConfirmPassword ? "text" : "password"}
              autoComplete="new-password"
              placeholder="Re-enter password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="pl-10 pr-10 h-11"
              required
            />
            <button
              type="button"
              onClick={() => setShowConfirmPassword(!showConfirmPassword)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground p-1"
              aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"}
            >
              {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="invite-pin">6-Digit Quick-Access PIN</Label>
            <div className="relative">
              <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" aria-hidden="true" />
              <Input
                id="invite-pin"
                type="password"
                inputMode="numeric"
                maxLength={6}
                placeholder="6 digits"
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
                className="pl-10 h-11 font-mono tracking-widest"
                required
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="invite-confirm-pin">Confirm 6-Digit PIN</Label>
            <div className="relative">
              <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" aria-hidden="true" />
              <Input
                id="invite-confirm-pin"
                type="password"
                inputMode="numeric"
                maxLength={6}
                placeholder="6 digits"
                value={confirmPin}
                onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
                className="pl-10 h-11 font-mono tracking-widest"
                required
              />
            </div>
          </div>
        </div>

        <Button type="submit" className="w-full h-11 font-medium" disabled={submitting}>
          {submitting ? (
            <>
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              Activating Account...
            </>
          ) : (
            "Save Password & Activate Account"
          )}
        </Button>
      </form>
    </AuthLayout>
  );
}
