import { isUserAdmin } from "@/components/auth/AdminProtectedRoute";

/**
 * Resolve the target application route for an actionable notification.
 * Returns null for purely informational notifications (e.g. WELCOME, ACCOUNT_RESTRICTED).
 */
export function getNotificationTargetRoute(notif, currentUser = null) {
  if (!notif) return null;

  const type = String(notif.type || notif.event_type || "").toUpperCase();
  const entityType = String(notif.related_entity_type || "").toLowerCase();
  const entityId = notif.related_entity_id;

  // Staff sign-up / approval requests
  if (type === "STAFF_REGISTRATION_REQUEST" || entityType === "user") {
    return isUserAdmin(currentUser) ? "/admin?tab=pending" : "/hr";
  }

  if (entityType === "case" && entityId) {
    return `/cases/${entityId}`;
  }
  if (entityType === "case_note" || type === "CASE_NOTE_ADDED") {
    return "/cases";
  }
  if (entityType === "client" && entityId) {
    return `/clients/${entityId}`;
  }
  if (entityType === "staffing_session") {
    return entityId ? `/staffing/${entityId}` : "/staffing";
  }
  if (entityType === "court_event" || entityType === "calendar_event" || type === "COURT_REMINDER" || type === "APPOINTMENT_REMINDER") {
    return "/schedule";
  }
  if (entityType === "plan_activity" || type === "GOAL_DUE") {
    return "/cases";
  }
  if (entityType === "placement_home_license" || type === "LICENSE_EXPIRY") {
    return "/placement-homes";
  }
  if (entityType === "background_check" || type === "BACKGROUND_CHECK_EXPIRY") {
    return "/resource-team";
  }
  if (entityType === "intake") {
    return entityId ? `/intake/${entityId}` : "/intake/approvals";
  }
  if (entityType === "team" || type === "TEAM_ACCESS_READY" || type === "ROLE_UPDATED") {
    return "/teams";
  }
  const isAdminPath =
    typeof window !== "undefined" &&
    (window.location.pathname === "/admin" || window.location.pathname.startsWith("/admin/"));

  if (type === "SECURITY_NEW_DEVICE_LOGIN") {
    return isAdminPath ? "/admin/profile" : "/profile";
  }
  if (type === "SIGNATURE_APPROVAL_REQUEST") {
    return isAdminPath ? "/admin/notifications?tab=signatures" : "/notifications?tab=signatures";
  }
  if (type === "SIGNATURE_APPROVED" || type === "SIGNATURE_DECLINED") {
    return isAdminPath ? "/admin/profile?tab=signature" : "/profile?tab=signature";
  }
  if (entityType === "post_majority_report" || type.startsWith("POST_MAJORITY_")) {
    return entityId ? `/post-majority/monthly-reports?reportId=${entityId}` : "/post-majority/monthly-reports";
  }

  return null;
}
