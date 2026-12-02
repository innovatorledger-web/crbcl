import { ADMIN_ROLES as CANONICAL_ADMIN_ROLES } from "../constants/roles.js";

const APPROVED_CANONICAL_KEYS = new Set(CANONICAL_ADMIN_ROLES.map((r) => r.key));

/**
 * Validates and normalizes the `/api/v1/users/roles` payload against the
 * approved 19-role catalog contract. Rejects non-array, empty, malformed,
 * duplicate, unexpected, or incomplete responses.
 */
export function validateAdminRoleCatalog(list) {
  if (!Array.isArray(list)) {
    throw new Error(
      "Unable to load administrator role catalog: server returned a malformed response."
    );
  }
  if (list.length === 0) {
    throw new Error(
      "Unable to load administrator role catalog: server returned an empty role list."
    );
  }

  const normalized = [];
  const seenKeys = new Set();

  for (const item of list) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      throw new Error(
        "Unable to load administrator role catalog: malformed role entry encountered."
      );
    }

    const key = typeof item.key === "string" ? item.key.trim() : "";
    const label =
      typeof item.label === "string" && item.label.trim()
        ? item.label.trim()
        : typeof item.name === "string" && item.name.trim()
          ? item.name.trim()
          : "";

    if (!key || !label) {
      throw new Error(
        "Unable to load administrator role catalog: role entry is missing a valid key or label."
      );
    }
    if (seenKeys.has(key)) {
      throw new Error(
        `Unable to load administrator role catalog: duplicate role key '${key}'.`
      );
    }
    if (!APPROVED_CANONICAL_KEYS.has(key)) {
      throw new Error(
        `Unable to load administrator role catalog: unexpected role key '${key}'.`
      );
    }

    seenKeys.add(key);
    normalized.push({
      key,
      label,
      name:
        typeof item.name === "string" && item.name.trim()
          ? item.name.trim()
          : label,
      description: typeof item.description === "string" ? item.description : "",
      department_restrictions: item.department_restrictions ?? null,
    });
  }

  if (seenKeys.size !== APPROVED_CANONICAL_KEYS.size) {
    throw new Error(
      `Unable to load administrator role catalog: incomplete catalog (${seenKeys.size} of ${APPROVED_CANONICAL_KEYS.size} canonical roles returned).`
    );
  }

  return normalized;
}

/**
 * Maps catalog retrieval or validation failures into safe user-facing messages.
 */
export function formatAdminRolesError(err) {
  const status = err?.status || err?.response?.status;
  if (status === 401 || status === 403) {
    return {
      isAuthError: true,
      message:
        err?.message ||
        "You are not authorized to retrieve or assign administrator roles.",
    };
  }
  if (typeof status === "number" && status >= 500) {
    return {
      isAuthError: false,
      message: `Server error (${status}) while loading administrator roles. Role actions are disabled until the server catalog is available.`,
    };
  }
  if (typeof status === "number" && status >= 400) {
    return {
      isAuthError: false,
      message: err?.message
        ? `Unable to load administrator roles (${status}): ${err.message}`
        : `Unable to load administrator roles (HTTP ${status}).`,
    };
  }
  if (err instanceof SyntaxError) {
    return {
      isAuthError: false,
      message:
        "Unable to load administrator role catalog: server returned invalid JSON.",
    };
  }
  if (
    err?.name === "TypeError" ||
    /failed to fetch|network|load failed/i.test(err?.message || "")
  ) {
    return {
      isAuthError: false,
      message:
        "Network error while loading administrator role catalog. Role assignment is disabled until you retry successfully.",
    };
  }
  return {
    isAuthError: false,
    message:
      err?.message ||
      "Unable to load administrator role catalog. Role assignment is disabled.",
  };
}
