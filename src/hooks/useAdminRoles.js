import { useState, useEffect, useCallback } from "react";
import { usersApi } from "@/api/users";
import {
  validateAdminRoleCatalog,
  formatAdminRolesError,
} from "@/lib/adminRoleCatalog";

export { validateAdminRoleCatalog, formatAdminRolesError };

/**
 * Fetches the authoritative canonical role catalog from `/api/v1/users/roles`.
 * Never falls back to a client-side list; fails visibly and safely on auth,
 * server, network, or malformed-response failures, and exposes a retry callback.
 */
export function useAdminRoles(enabled = true) {
  const [roles, setRoles] = useState([]);
  const [rolesLoading, setRolesLoading] = useState(false);
  const [rolesError, setRolesError] = useState("");
  const [rolesAuthError, setRolesAuthError] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);

  const retry = useCallback(() => {
    setReloadToken((prev) => prev + 1);
  }, []);

  useEffect(() => {
    if (!enabled) {
      setRolesLoading(false);
      return;
    }

    let active = true;
    setRoles([]);
    setRolesLoading(true);
    setRolesError("");
    setRolesAuthError(false);

    usersApi
      .listRoles()
      .then((list) => {
        if (!active) return;
        const validated = validateAdminRoleCatalog(list);
        setRoles(validated);
      })
      .catch((err) => {
        if (!active) return;
        setRoles([]);
        const formatted = formatAdminRolesError(err);
        setRolesAuthError(formatted.isAuthError);
        setRolesError(formatted.message);
      })
      .finally(() => {
        if (active) setRolesLoading(false);
      });

    return () => {
      active = false;
    };
  }, [enabled, reloadToken]);

  return { roles, rolesLoading, rolesError, rolesAuthError, retry };
}
