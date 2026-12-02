import { useEffect } from 'react';
import { Outlet } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import UserNotRegisteredError from '@/components/auth/UserNotRegisteredError';

const DefaultFallback = () => (
  <div className="fixed inset-0 flex items-center justify-center">
    <div className="w-8 h-8 border-4 border-slate-200 border-t-slate-800 rounded-full animate-spin"></div>
  </div>
);

const extractRoleKeys = (user) => {
  const rawRoles = Array.isArray(user?.roles) ? user.roles : (user?.role ? [user.role] : []);
  return rawRoles
    .map((r) => (typeof r === 'string' ? r : (r?.key || r?.name || r?.role || '')))
    .map((r) => String(r).toLowerCase().trim())
    .filter(Boolean);
};

export const isPendingOrUnassignedUser = (user) => {
  if (!user) return false;
  if (user?.is_verified === false) return true;
  const email = String(user?.email || '').toLowerCase().trim();
  const isVerifiedSystemAdmin =
    email === 'admin@crbcl.ca' && user?.is_verified !== false && Boolean(user?.is_system);
  const roleKeys = extractRoleKeys(user);
  return roleKeys.length === 0 && !isVerifiedSystemAdmin;
};

export default function ProtectedRoute({ fallback = <DefaultFallback />, unauthenticatedElement }) {
  const { user, isAuthenticated, isLoadingAuth, authChecked, authError, checkUserAuth, logout } = useAuth();

  useEffect(() => {
    if (!authChecked && !isLoadingAuth) {
      checkUserAuth();
    }
  }, [authChecked, isLoadingAuth, checkUserAuth]);

  if (isLoadingAuth || !authChecked) {
    return fallback;
  }

  if (authError) {
    if (authError.type === 'user_not_registered') {
      return <UserNotRegisteredError />;
    }
    return unauthenticatedElement;
  }

  if (!isAuthenticated) {
    return unauthenticatedElement;
  }

  if (isPendingOrUnassignedUser(user)) {
    const requestedRoleLabel = user?.requested_role
      ? String(user.requested_role).replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
      : null;

    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-gradient-to-b from-white to-slate-50 p-4">
        <div className="max-w-md w-full p-8 bg-white rounded-lg shadow-lg border border-slate-200 text-center">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-full bg-amber-100 text-amber-700 mb-5">
            <span className="text-xl font-bold" aria-hidden="true">!</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900 mb-3">Pending Administrator Approval</h1>
          <p className="text-sm text-slate-600 mb-5">
            Your CRBCL account registration is waiting for IT Administrator review and explicit role assignment before protected staff dashboards can be accessed.
          </p>
          {requestedRoleLabel && (
            <div className="mb-5 px-3 py-2 rounded-md bg-amber-50 border border-amber-200 text-xs text-amber-800">
              <span className="font-medium">Requested Role:</span> {requestedRoleLabel}
              <p className="mt-1 text-amber-700/80">
                This selection is recorded as a request only and does not grant permissions until approved.
              </p>
            </div>
          )}
          {typeof logout === 'function' && (
            <button
              type="button"
              onClick={() => logout()}
              className="inline-flex items-center justify-center px-4 py-2 rounded-md text-sm font-medium bg-slate-900 text-white hover:bg-slate-800 transition-colors"
            >
              Sign Out
            </button>
          )}
        </div>
      </div>
    );
  }

  return <Outlet />;
}
