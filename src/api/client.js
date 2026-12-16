import { config } from '@/lib/config';

// Storage keys (strictly isolated between Staff Platform and /admin Portal)
const TOKEN_KEY = 'crbcl_access_token';
const REFRESH_KEY = 'crbcl_refresh_token';
const USER_KEY = 'crbcl_current_user';

const ADMIN_TOKEN_KEY = 'crbcl_admin_access_token';
const ADMIN_REFRESH_KEY = 'crbcl_admin_refresh_token';
const ADMIN_USER_KEY = 'crbcl_admin_current_user';

// Tab-scoped handoff storage when Admin clicks "Staff Platform" inside the same tab
const TAB_STAFF_TOKEN_KEY = 'crbcl_admin_tab_staff_token';
const TAB_STAFF_REFRESH_KEY = 'crbcl_admin_tab_staff_refresh';
const TAB_STAFF_USER_KEY = 'crbcl_admin_tab_staff_user';

const isAdminPortalPath = (pathname) => {
  const path =
    pathname ??
    (typeof window !== 'undefined' && window.location ? window.location.pathname : '');
  return typeof path === 'string' && (path === '/admin' || path.startsWith('/admin/'));
};

const hasTabStaffHandoff = (pathname) =>
  typeof sessionStorage !== 'undefined' &&
  !isAdminPortalPath(pathname) &&
  Boolean(sessionStorage.getItem(TAB_STAFF_TOKEN_KEY));

const getPortalKeys = (pathname) => {
  if (hasTabStaffHandoff(pathname)) {
    return {
      tokenKey: TAB_STAFF_TOKEN_KEY,
      refreshKey: TAB_STAFF_REFRESH_KEY,
      userKey: TAB_STAFF_USER_KEY,
      scope: 'tab_staff',
      storage: 'session',
    };
  }
  return isAdminPortalPath(pathname)
    ? {
        tokenKey: ADMIN_TOKEN_KEY,
        refreshKey: ADMIN_REFRESH_KEY,
        userKey: ADMIN_USER_KEY,
        scope: 'admin',
        storage: 'local',
      }
    : {
        tokenKey: TOKEN_KEY,
        refreshKey: REFRESH_KEY,
        userKey: USER_KEY,
        scope: 'staff',
        storage: 'local',
      };
};

export const isItAdminAccount = (user) => {
  if (!user) return false;
  const email = String(user?.email || '').toLowerCase().trim();
  const rawRoles = Array.isArray(user?.roles)
    ? user.roles
    : user?.role
    ? [user.role]
    : [];
  const roles = rawRoles
    .map((r) => (typeof r === 'string' ? r : r?.key || r?.name || r?.role || ''))
    .map((r) => String(r).toLowerCase().trim())
    .filter(Boolean);
  return (
    email === 'admin@crbcl.ca' ||
    roles.includes('it_admin') ||
    roles.includes('admin') ||
    roles.includes('administrator') ||
    roles.includes('system administrator')
  );
};

// Mock initial data store for demo/standalone functionality only
const INITIAL_USERS = [
  {
    id: 'usr_admin_1',
    email: 'admin@crbcl.ca',
    role: 'admin',
    full_name: 'System Administrator',
    team_access: ['All'],
    created_date: new Date().toISOString(),
  }
];

class StorageManager {
  static get(key, defaultVal = null) {
    try {
      const item = localStorage.getItem(key);
      return item ? JSON.parse(item) : defaultVal;
    } catch {
      return defaultVal;
    }
  }

  static set(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {
      console.warn('Storage write failed:', e);
    }
  }

  static remove(key) {
    try {
      localStorage.removeItem(key);
    } catch (e) {
      console.warn('Storage delete failed:', e);
    }
  }
}

// Map entity names to native FastAPI v1 endpoints
const NATIVE_ENDPOINT_MAP = {
  person: '/api/v1/persons',
  persons: '/api/v1/persons',
  client: '/api/v1/clients',
  clients: '/api/v1/clients',
  family: '/api/v1/families',
  families: '/api/v1/families',
  case: '/api/v1/cases',
  cases: '/api/v1/cases',
  casenote: '/api/v1/case-notes',
  casenotes: '/api/v1/case-notes',
  user: '/api/v1/users',
  users: '/api/v1/users',
  team: '/api/v1/teams',
  teams: '/api/v1/teams',
  provider: '/api/v1/providers',
  providers: '/api/v1/providers',
  school: '/api/v1/schools',
  schools: '/api/v1/schools',
  household: '/api/v1/households',
  households: '/api/v1/households',
  employee: '/api/v1/org-ops/employees',
  employees: '/api/v1/org-ops/employees',
  housingunit: '/api/v1/org-ops/housing/units',
  housingunits: '/api/v1/org-ops/housing/units',
  facility: '/api/v1/org-ops/facilities',
  facilities: '/api/v1/org-ops/facilities',
  itasset: '/api/v1/org-ops/assets',
  itassets: '/api/v1/org-ops/assets',
  donor: '/api/v1/org-ops/donations/donors',
  donors: '/api/v1/org-ops/donations/donors',
  donation: '/api/v1/org-ops/donations',
  donations: '/api/v1/org-ops/donations',
  volunteer: '/api/v1/org-ops/volunteers',
  volunteers: '/api/v1/org-ops/volunteers',
  program: '/api/v1/programs',
  programs: '/api/v1/programs',
  grant: '/api/v1/grants',
  grants: '/api/v1/grants',
  fundinggrant: '/api/v1/grants',
  fundinggrants: '/api/v1/grants',
  incident: '/api/v1/incidents',
  incidents: '/api/v1/incidents',
  appointment: '/api/v1/appointments',
  appointments: '/api/v1/appointments',
  document: '/api/v1/documents',
  documents: '/api/v1/documents',
  policy: '/api/v1/policies',
  policies: '/api/v1/policies',
};

// Entity service implementation with native FastAPI v1 routing & fail-closed safety
class EntityClient {
  constructor(entityName, apiClient) {
    this.name = entityName;
    this.apiClient = apiClient;
    this.storageKey = `crbcl_entity_${entityName.toLowerCase()}`;
    const lower = entityName.toLowerCase();
    this.nativeEndpoint = NATIVE_ENDPOINT_MAP[lower] || null;
  }

  _getLocalEntities() {
    if (!config.enableDemoData) {
      return [];
    }
    return StorageManager.get(this.storageKey, []);
  }

  _setLocalEntities(items) {
    if (config.enableDemoData) {
      StorageManager.set(this.storageKey, items);
    }
  }

  _sortAndLimit(items, sortBy, limit) {
    let result = [...items];
    if (sortBy) {
      const isDesc = sortBy.startsWith('-');
      const field = isDesc ? sortBy.substring(1) : sortBy;
      result.sort((a, b) => {
        const valA = a[field] ?? '';
        const valB = b[field] ?? '';
        if (valA < valB) return isDesc ? 1 : -1;
        if (valA > valB) return isDesc ? -1 : 1;
        return 0;
      });
    }
    if (limit && typeof limit === 'number') {
      result = result.slice(0, limit);
    }
    return result;
  }

  async list(sortBy = null, limit = null) {
    if (this.apiClient.baseURL) {
      try {
        const endpoint = this.nativeEndpoint || `/api/entities/${this.name}`;
        const sortParam = sortBy ? `sort=${encodeURIComponent(sortBy)}` : '';
        const limitParam = limit ? `limit=${limit}` : '';
        const queryParams = [sortParam, limitParam].filter(Boolean).join('&');
        const url = queryParams ? `${endpoint}?${queryParams}` : endpoint;

        const res = await this.apiClient.fetch(url);
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data)) return data;
          if (data && Array.isArray(data.items)) return data.items;
          return [];
        } else if (res.status === 403 || res.status === 404) {
          console.warn(`Entity ${this.name} returned HTTP ${res.status}: Returning empty slice.`);
          return [];
        } else if (!config.enableDemoData) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData?.error?.message || `Failed to fetch ${this.name} list`);
        }
      } catch (err) {
        if (!config.enableDemoData) {
          throw err;
        }
        console.warn(`API list fallback for ${this.name}:`, err);
      }
    }

    if (!config.enableDemoData) {
      return [];
    }
    const items = this._getLocalEntities();
    return this._sortAndLimit(items, sortBy, limit);
  }

  async filter(query = {}, sortBy = null, limit = null) {
    if (this.apiClient.baseURL) {
      try {
        // Special case for CaseNotes filtered by case_id
        if ((this.name.toLowerCase() === 'casenote' || this.name.toLowerCase() === 'casenotes') && query.case_id) {
          const res = await this.apiClient.fetch(`/api/v1/cases/${query.case_id}/notes?limit=${limit || 50}`);
          if (res.ok) {
            const data = await res.json();
            return Array.isArray(data) ? data : data.items || [];
          }
        }

        // Special case for single ID lookup
        if (query.id && this.nativeEndpoint) {
          const res = await this.apiClient.fetch(`${this.nativeEndpoint}/${query.id}`);
          if (res.ok) {
            const item = await res.json();
            return item ? [item] : [];
          }
        }

        const endpoint = this.nativeEndpoint || `/api/entities/${this.name}/filter`;
        const params = new URLSearchParams({ ...query, sort: sortBy || '', limit: limit || '' });
        const res = await this.apiClient.fetch(`${endpoint}?${params}`);
        if (res.ok) {
          const data = await res.json();
          return Array.isArray(data) ? data : data.items || [];
        } else if (!config.enableDemoData) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData?.error?.message || `Failed to filter ${this.name}`);
        }
      } catch (err) {
        if (!config.enableDemoData) {
          throw err;
        }
        console.warn(`API filter fallback for ${this.name}:`, err);
      }
    }

    if (!config.enableDemoData) {
      return [];
    }
    const items = this._getLocalEntities().filter(item => {
      return Object.entries(query).every(([k, v]) => String(item[k]) === String(v));
    });
    return this._sortAndLimit(items, sortBy, limit);
  }

  async get(id) {
    if (this.apiClient.baseURL) {
      try {
        const endpoint = this.nativeEndpoint || `/api/entities/${this.name}`;
        const res = await this.apiClient.fetch(`${endpoint}/${id}`);
        if (res.ok) return await res.json();
        if (!config.enableDemoData) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData?.error?.message || `${this.name} not found`);
        }
      } catch (err) {
        if (!config.enableDemoData) {
          throw err;
        }
        console.warn(`API get fallback for ${this.name}:`, err);
      }
    }

    if (!config.enableDemoData) {
      return null;
    }
    const items = this._getLocalEntities();
    return items.find(i => i.id === id) || null;
  }

  async create(data) {
    if (this.apiClient.baseURL) {
      try {
        let endpoint = this.nativeEndpoint || `/api/entities/${this.name}`;
        if ((this.name.toLowerCase() === 'casenote' || this.name.toLowerCase() === 'casenotes') && data.case_id) {
          endpoint = `/api/v1/cases/${data.case_id}/notes`;
        }

        const res = await this.apiClient.fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data),
        });
        if (res.ok) return await res.json();
        if (!config.enableDemoData) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData?.error?.message || `Failed to create ${this.name}`);
        }
      } catch (err) {
        if (!config.enableDemoData) {
          throw err;
        }
        console.warn(`API create fallback for ${this.name}:`, err);
      }
    }

    if (!config.enableDemoData) {
      throw new Error('Service unavailable');
    }

    const newRecord = {
      id: data.id || `rec_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      created_date: new Date().toISOString(),
      updated_date: new Date().toISOString(),
      ...data,
    };

    const items = this._getLocalEntities();
    items.unshift(newRecord);
    this._setLocalEntities(items);
    return newRecord;
  }

  async update(id, data) {
    if (this.apiClient.baseURL) {
      try {
        const endpoint = this.nativeEndpoint || `/api/entities/${this.name}`;
        const res = await this.apiClient.fetch(`${endpoint}/${id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data),
        });
        if (res.ok) return await res.json();
        if (!config.enableDemoData) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData?.error?.message || `Failed to update ${this.name}`);
        }
      } catch (err) {
        if (!config.enableDemoData) {
          throw err;
        }
        console.warn(`API update fallback for ${this.name}:`, err);
      }
    }

    if (!config.enableDemoData) {
      throw new Error('Service unavailable');
    }

    const items = this._getLocalEntities();
    const index = items.findIndex(i => i.id === id);
    if (index !== -1) {
      items[index] = { ...items[index], ...data, updated_date: new Date().toISOString() };
      this._setLocalEntities(items);
      return items[index];
    }
    return { id, ...data };
  }

  async delete(id) {
    if (this.apiClient.baseURL) {
      try {
        const endpoint = this.nativeEndpoint || `/api/entities/${this.name}`;
        const res = await this.apiClient.fetch(`${endpoint}/${id}`, {
          method: 'DELETE',
        });
        if (res.ok) return true;
        if (!config.enableDemoData) {
          throw new Error(`Failed to delete ${this.name}`);
        }
      } catch (err) {
        if (!config.enableDemoData) {
          throw err;
        }
        console.warn(`API delete fallback for ${this.name}:`, err);
      }
    }

    if (!config.enableDemoData) {
      throw new Error('Service unavailable');
    }

    const items = this._getLocalEntities();
    const filtered = items.filter(i => i.id !== id);
    this._setLocalEntities(filtered);
    return true;
  }
}

// Native Authentication Service
class AuthService {
  constructor(apiClient) {
    this.apiClient = apiClient;
  }

  getActiveKeys(pathname) {
    return getPortalKeys(pathname);
  }

  _getBackingStorage(keys) {
    if (keys?.storage === 'session' && typeof sessionStorage !== 'undefined') {
      return sessionStorage;
    }
    return typeof localStorage !== 'undefined' ? localStorage : null;
  }

  handoffAdminToStaffPlatform() {
    if (typeof localStorage !== 'undefined' && typeof sessionStorage !== 'undefined') {
      const adminToken = localStorage.getItem(ADMIN_TOKEN_KEY) || localStorage.getItem(TOKEN_KEY);
      const adminRefresh = localStorage.getItem(ADMIN_REFRESH_KEY) || localStorage.getItem(REFRESH_KEY);
      const adminUserStr = localStorage.getItem(ADMIN_USER_KEY) || localStorage.getItem(USER_KEY);
      if (adminToken) sessionStorage.setItem(TAB_STAFF_TOKEN_KEY, adminToken);
      if (adminRefresh) sessionStorage.setItem(TAB_STAFF_REFRESH_KEY, adminRefresh);
      if (adminUserStr) sessionStorage.setItem(TAB_STAFF_USER_KEY, adminUserStr);
    }
    if (typeof window !== 'undefined') {
      window.location.href = '/';
    }
  }

  handoffStaffToAdminPortal() {
    if (typeof localStorage !== 'undefined' && typeof sessionStorage !== 'undefined') {
      const tabUser = StorageManager.get(TAB_STAFF_USER_KEY) || (() => {
        try {
          const raw = sessionStorage.getItem(TAB_STAFF_USER_KEY);
          return raw ? JSON.parse(raw) : null;
        } catch {
          return null;
        }
      })();
      if (isItAdminAccount(tabUser)) {
        const tabToken = sessionStorage.getItem(TAB_STAFF_TOKEN_KEY);
        const tabRefresh = sessionStorage.getItem(TAB_STAFF_REFRESH_KEY);
        const tabUserStr = sessionStorage.getItem(TAB_STAFF_USER_KEY);
        if (tabToken) localStorage.setItem(ADMIN_TOKEN_KEY, tabToken);
        if (tabRefresh) localStorage.setItem(ADMIN_REFRESH_KEY, tabRefresh);
        if (tabUserStr) localStorage.setItem(ADMIN_USER_KEY, tabUserStr);
      }
      sessionStorage.removeItem(TAB_STAFF_TOKEN_KEY);
      sessionStorage.removeItem(TAB_STAFF_REFRESH_KEY);
      sessionStorage.removeItem(TAB_STAFF_USER_KEY);
      sessionStorage.removeItem('crbcl_active_team_id');
    }
    if (typeof window !== 'undefined') {
      window.location.href = '/admin';
    }
  }

  ensurePortalIsolation() {
    if (typeof localStorage === 'undefined') return;
    try {
      const legacyToken = localStorage.getItem(TOKEN_KEY);
      if (!legacyToken) return;
      const legacyUser = StorageManager.get(USER_KEY);
      if (!isItAdminAccount(legacyUser)) return;

      // Move any IT Admin session out of the Staff storage slot into the Admin slot
      if (!localStorage.getItem(ADMIN_TOKEN_KEY)) {
        localStorage.setItem(ADMIN_TOKEN_KEY, legacyToken);
        const legacyRefresh = localStorage.getItem(REFRESH_KEY);
        if (legacyRefresh && !localStorage.getItem(ADMIN_REFRESH_KEY)) {
          localStorage.setItem(ADMIN_REFRESH_KEY, legacyRefresh);
        }
        if (legacyUser && !StorageManager.get(ADMIN_USER_KEY)) {
          StorageManager.set(ADMIN_USER_KEY, legacyUser);
        }
      }
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(REFRESH_KEY);
      StorageManager.remove(USER_KEY);
    } catch {
      // Ignore storage migration errors
    }
  }

  getStoredUser(pathname) {
    this.ensurePortalIsolation();
    const activeKeys = this.getActiveKeys(pathname);
    const store = this._getBackingStorage(activeKeys);
    if (!store) return null;
    try {
      let raw = store.getItem(activeKeys.userKey);
      if (!raw && activeKeys.scope === 'admin' && typeof sessionStorage !== 'undefined') {
        const tabRaw = sessionStorage.getItem(TAB_STAFF_USER_KEY);
        if (tabRaw) {
          const parsedTab = JSON.parse(tabRaw);
          if (isItAdminAccount(parsedTab)) {
            store.setItem(ADMIN_USER_KEY, tabRaw);
            raw = tabRaw;
          }
        }
      }
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  setStoredUser(user, pathname) {
    const activeKeys = this.getActiveKeys(pathname);
    const store = this._getBackingStorage(activeKeys);
    if (!store) return;
    try {
      if (user) {
        const serialized = JSON.stringify(user);
        store.setItem(activeKeys.userKey, serialized);
        if (activeKeys.scope === 'tab_staff' && isItAdminAccount(user) && typeof localStorage !== 'undefined') {
          localStorage.setItem(ADMIN_USER_KEY, serialized);
        }
      } else {
        store.removeItem(activeKeys.userKey);
      }
    } catch {}
  }

  getToken(pathname) {
    this.ensurePortalIsolation();
    const activeKeys = this.getActiveKeys(pathname);
    const store = this._getBackingStorage(activeKeys);
    let token = store ? store.getItem(activeKeys.tokenKey) : null;
    if (!token && activeKeys.scope === 'admin' && typeof sessionStorage !== 'undefined') {
      const tabToken = sessionStorage.getItem(TAB_STAFF_TOKEN_KEY);
      const tabRefresh = sessionStorage.getItem(TAB_STAFF_REFRESH_KEY);
      const tabUserRaw = sessionStorage.getItem(TAB_STAFF_USER_KEY);
      try {
        const tabUser = tabUserRaw ? JSON.parse(tabUserRaw) : null;
        if (tabToken && isItAdminAccount(tabUser)) {
          if (typeof localStorage !== 'undefined') {
            localStorage.setItem(ADMIN_TOKEN_KEY, tabToken);
            if (tabRefresh) localStorage.setItem(ADMIN_REFRESH_KEY, tabRefresh);
            if (tabUserRaw) localStorage.setItem(ADMIN_USER_KEY, tabUserRaw);
          }
          token = tabToken;
        }
      } catch {}
    }
    return token || config.token || null;
  }

  setToken(token, pathname) {
    const activeKeys = this.getActiveKeys(pathname);
    const store = this._getBackingStorage(activeKeys);
    if (!store) return;
    if (token) {
      store.setItem(activeKeys.tokenKey, token);
    } else {
      store.removeItem(activeKeys.tokenKey);
    }
  }

  isAuthenticated(pathname) {
    return !!this.getToken(pathname);
  }

  async me() {
    this.ensurePortalIsolation();
    const activeKeys = this.getActiveKeys();
    const store = this._getBackingStorage(activeKeys);
    try {
      const res = await this.apiClient.fetch('/api/v1/auth/me');
      if (res.ok) {
        const user = await res.json();
        // Prevent a plain IT Admin token in localStorage from bleeding into new Staff tabs
        if (activeKeys.scope === 'staff' && isItAdminAccount(user)) {
          if (typeof localStorage !== 'undefined') {
            const strayToken = localStorage.getItem(TOKEN_KEY);
            const strayRefresh = localStorage.getItem(REFRESH_KEY);
            if (strayToken && !localStorage.getItem(ADMIN_TOKEN_KEY)) {
              localStorage.setItem(ADMIN_TOKEN_KEY, strayToken);
            }
            if (strayRefresh && !localStorage.getItem(ADMIN_REFRESH_KEY)) {
              localStorage.setItem(ADMIN_REFRESH_KEY, strayRefresh);
            }
            if (!StorageManager.get(ADMIN_USER_KEY)) {
              StorageManager.set(ADMIN_USER_KEY, user);
            }
            localStorage.removeItem(TOKEN_KEY);
            localStorage.removeItem(REFRESH_KEY);
            StorageManager.remove(USER_KEY);
          }
          return null;
        }
        this.setStoredUser(user);
        return user;
      } else if (res.status === 401 || res.status === 403) {
        this.setToken(null);
        if (store) {
          store.removeItem(activeKeys.refreshKey);
          store.removeItem(activeKeys.userKey);
        }
        return null;
      }
    } catch (err) {
      if (!config.enableDemoData) {
        console.warn('Backend unavailable, failing closed:', err);
        return null;
      }
    }

    if (config.enableDemoData) {
      return this.getStoredUser() || INITIAL_USERS[0];
    }
    return null;
  }

  async loginViaEmailPassword(email, password) {
    try {
      const res = await this.apiClient.fetch('/api/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        const msg =
          err?.error?.message ||
          err?.detail?.error?.message ||
          err?.detail?.message ||
          (typeof err?.detail === 'string' ? err.detail : '') ||
          'Invalid credentials';
        throw new Error(msg);
      }
      const data = await res.json();
      const { refreshKey, userKey } = this.getActiveKeys();
      this.setToken(data.access_token || data.token || 'crbcl_token');
      if (data.refresh_token && typeof localStorage !== 'undefined') {
        localStorage.setItem(refreshKey, data.refresh_token);
      }
      if (data.user) StorageManager.set(userKey, data.user);
      return data;
    } catch (err) {
      if (!config.enableDemoData) {
        throw err;
      }
      const user = {
        id: `usr_${Date.now()}`,
        email,
        role: email.trim().toLowerCase() === 'admin@crbcl.ca' ? 'admin' : 'staff',
        full_name: email.split('@')[0],
        team_access: ['All'],
      };
      const { userKey } = this.getActiveKeys();
      this.setToken('crbcl_session_' + Date.now());
      StorageManager.set(userKey, user);
      return { token: this.getToken(), user };
    }
  }

  async loginViaPin(email, pin) {
    const res = await this.apiClient.fetch('/api/v1/auth/pin/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email.trim(), pin: pin.trim() }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      const msg =
        err?.error?.message ||
        err?.detail?.error?.message ||
        err?.detail?.message ||
        (typeof err?.detail === 'string' ? err.detail : '') ||
        'Incorrect 6-digit PIN';
      throw new Error(msg);
    }
    const data = await res.json();
    const { refreshKey, userKey } = this.getActiveKeys();
    this.setToken(data.access_token || data.token || 'crbcl_token');
    if (data.refresh_token && typeof localStorage !== 'undefined') {
      localStorage.setItem(refreshKey, data.refresh_token);
    }
    if (data.user) StorageManager.set(userKey, data.user);
    return data;
  }

  async setPin(pin) {
    const res = await this.apiClient.fetch('/api/v1/auth/pin/set', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: pin.trim() }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      const msg =
        err?.error?.message ||
        err?.detail?.error?.message ||
        (typeof err?.detail === 'string' ? err.detail : '') ||
        'Failed to update 6-digit PIN';
      throw new Error(msg);
    }
    return res.json();
  }

  async getPinStatus(email) {
    const res = await this.apiClient.fetch(`/api/v1/auth/pin/status?email=${encodeURIComponent(email.trim())}`);
    if (!res.ok) return { has_pin: false, email };
    return res.json();
  }

  async loginWithProvider(provider = 'google', redirectUrl = '/') {
    const base = this.apiClient.baseURL || '';
    window.location.href = `${base}/api/v1/auth/oauth/${provider}?returnTo=${encodeURIComponent(redirectUrl)}`;
  }

  async register({ email, password, firstName, lastName, fullName, department, position, requestedRole, requested_role }) {
    const computedFullName = fullName || `${firstName || ''} ${lastName || ''}`.trim();
    const roleReq = requested_role || requestedRole || 'caseworker';
    const payload = {
      email,
      password,
      first_name: firstName || '',
      last_name: lastName || '',
      full_name: computedFullName,
      department: department || '',
      requested_role: roleReq,
    };
    if (position) {
      payload.position = position;
    }
    const res = await this.apiClient.fetch('/api/v1/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      const msg =
        err?.error?.message ||
        err?.detail?.error?.message ||
        err?.detail?.message ||
        (typeof err?.detail === 'string' ? err.detail : '') ||
        'Registration failed';
      throw new Error(msg);
    }
    return await res.json();
  }

  async listPublicPositions() {
    const res = await this.apiClient.fetch('/api/v1/auth/positions');
    if (!res.ok) {
      throw new Error('Failed to load staff positions');
    }
    return await res.json();
  }

  async validateInvitation(token) {
    const res = await this.apiClient.fetch(
      `/api/v1/auth/invitations/validate?token=${encodeURIComponent(token || '')}`
    );
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      const msg =
        err?.error?.message ||
        err?.detail?.error?.message ||
        (typeof err?.detail === 'string' ? err.detail : '') ||
        'This invitation link is invalid, already used, or expired.';
      throw new Error(msg);
    }
    return await res.json();
  }

  async acceptInvitation({ token, password, pin }) {
    const res = await this.apiClient.fetch('/api/v1/auth/invitations/accept', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, password, pin }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      const details = err?.error?.details;
      const firstDetail =
        details && typeof details === 'object' ? Object.values(details)[0] : null;
      const msg =
        firstDetail ||
        err?.error?.message ||
        err?.detail?.error?.message ||
        (typeof err?.detail === 'string' ? err.detail : '') ||
        'Failed to complete invitation setup.';
      throw new Error(String(msg));
    }
    return await res.json();
  }

  async verifyOtp({ email, otpCode }) {
    const res = await this.apiClient.fetch('/api/v1/auth/verify-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, otp_code: otpCode }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      const msg =
        err?.error?.message ||
        err?.detail?.error?.message ||
        err?.detail?.message ||
        (typeof err?.detail === 'string' ? err.detail : '') ||
        'Invalid verification code';
      throw new Error(msg);
    }
    const data = await res.json();
    const { refreshKey, userKey } = this.getActiveKeys();
    if (data.access_token) this.setToken(data.access_token);
    if (data.refresh_token && typeof localStorage !== 'undefined') {
      localStorage.setItem(refreshKey, data.refresh_token);
    }
    if (data.user) StorageManager.set(userKey, data.user);
    return data;
  }

  async resendOtp(email) {
    const res = await this.apiClient.fetch('/api/v1/auth/resend-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      const msg =
        err?.error?.message ||
        err?.detail?.error?.message ||
        err?.detail?.message ||
        (typeof err?.detail === 'string' ? err.detail : '') ||
        'Failed to resend OTP';
      throw new Error(msg);
    }
    return await res.json();
  }

  async resetPasswordRequest(email) {
    const res = await this.apiClient.fetch('/api/v1/auth/forgot-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      const msg =
        err?.error?.message ||
        err?.detail?.error?.message ||
        err?.detail?.message ||
        (typeof err?.detail === 'string' ? err.detail : '') ||
        'Failed to send reset link';
      throw new Error(msg);
    }
    return await res.json();
  }

  async resetPassword({ resetToken, newPassword }) {
    const res = await this.apiClient.fetch('/api/v1/auth/reset-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reset_token: resetToken, new_password: newPassword }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      const msg =
        err?.error?.message ||
        err?.detail?.error?.message ||
        err?.detail?.message ||
        (typeof err?.detail === 'string' ? err.detail : '') ||
        'Password reset failed';
      throw new Error(msg);
    }
    return await res.json();
  }

  async updateProfile(profileData) {
    const res = await this.apiClient.fetch('/api/v1/auth/me', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(profileData),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      const msg =
        err?.error?.message ||
        err?.detail?.error?.message ||
        err?.detail?.message ||
        (typeof err?.detail === 'string' ? err.detail : '') ||
        'Failed to update profile';
      throw new Error(msg);
    }
    const updated = await res.json();
    this.setStoredUser(updated);
    return updated;
  }

  async changePassword({ currentPassword, newPassword }) {
    const res = await this.apiClient.fetch('/api/v1/auth/change-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        current_password: currentPassword,
        new_password: newPassword,
      }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      const msg =
        err?.error?.message ||
        err?.detail?.error?.message ||
        err?.detail?.message ||
        (typeof err?.detail === 'string' ? err.detail : '') ||
        'Failed to change password';
      throw new Error(msg);
    }
    return await res.json();
  }

  async refreshToken() {
    try {
      const activeKeys = this.getActiveKeys();
      const store = this._getBackingStorage(activeKeys);
      const savedRefreshToken = store ? store.getItem(activeKeys.refreshKey) : null;
      if (!savedRefreshToken) {
        return null;
      }
      const url = this.apiClient.baseURL ? `${this.apiClient.baseURL}/api/v1/auth/refresh` : '/api/v1/auth/refresh';
      const res = await fetch(url, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-App-Id': this.apiClient.appId,
        },
        body: JSON.stringify({ refresh_token: savedRefreshToken }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.access_token) {
          this.setToken(data.access_token);
          if (data.refresh_token && store) {
            store.setItem(activeKeys.refreshKey, data.refresh_token);
          }
          if (activeKeys.scope === 'tab_staff' && typeof localStorage !== 'undefined') {
            localStorage.setItem(ADMIN_TOKEN_KEY, data.access_token);
            if (data.refresh_token) {
              localStorage.setItem(ADMIN_REFRESH_KEY, data.refresh_token);
            }
          }
          return data.access_token;
        }
      }
    } catch (e) {
      console.warn('Token refresh failed:', e);
    }
    return null;
  }

  logout(redirectUrl = null) {
    const activeKeys = this.getActiveKeys();
    const store = this._getBackingStorage(activeKeys);
    let target = redirectUrl;
    if (target === null || target === undefined) {
      const isAdminPath = isAdminPortalPath();
      target = isAdminPath ? "/admin/login" : "/login";
    }
    const refreshToken = store ? store.getItem(activeKeys.refreshKey) : null;
    if (!config.enableDemoData && activeKeys.scope !== 'tab_staff') {
      const logoutUrl = this.apiClient.baseURL ? `${this.apiClient.baseURL}/api/v1/auth/logout` : '/api/v1/auth/logout';
      fetch(logoutUrl, {
        method: 'POST',
        credentials: 'include',
        keepalive: true,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(refreshToken ? { refresh_token: refreshToken } : {}),
      }).catch(() => {});
    }
    this.setToken(null);
    if (store) {
      store.removeItem(activeKeys.refreshKey);
      store.removeItem(activeKeys.userKey);
    }
    if (target) {
      window.location.href = target;
    }
  }

  redirectToLogin(redirectUrl = null) {
    const isAdminPath = typeof window !== "undefined" && (window.location.pathname.startsWith("/admin") || (redirectUrl && redirectUrl.startsWith("/admin")));
    const baseLogin = isAdminPath ? "/admin/login" : "/login";
    const returnTo = redirectUrl ? `?returnTo=${encodeURIComponent(redirectUrl)}` : '';
    window.location.href = `${baseLogin}${returnTo}`;
  }
}

// Integrations Service
class IntegrationsService {
  constructor(apiClient) {
    this.apiClient = apiClient;
    this.Core = {
      UploadFile: async ({ file }) => {
        if (this.apiClient.baseURL) {
          const formData = new FormData();
          formData.append('file', file);
          const res = await this.apiClient.fetch('/api/v1/documents/upload', {
            method: 'POST',
            body: formData,
          });
          if (res.ok) return await res.json();
        }
        const file_url = URL.createObjectURL(file);
        return { file_url, name: file.name, size: file.size };
      },

      InvokeLLM: async ({ prompt }) => {
        return `Tansi! I am **Ask Red Bear**, your AI assistant at Chief Red Bear Children's Lodge.\n\n` +
          `Based on your query and current records:\n\n` +
          `- **Status Overview**: All active cases and service plans are being monitored.\n` +
          `- **Recommendations**: Review upcoming scheduled appointments and follow up with family case notes.\n` +
          `- **Next Steps**: Continue prioritizing culturally grounded family supports and ensure compliance with provincial reporting.\n\n` +
          `*Feel free to ask me to draft case notes, summarize grant funding, or analyze client trends.*`;
      },

      SendEmail: async ({ to, subject, body }) => {
        return { success: true };
      }
    };
  }
}

// Master API Client
export class ApiClient {
  constructor(options = {}) {
    this.baseURL = options.appBaseUrl || config.apiBaseUrl || '';
    this.appId = options.appId || config.appId || 'crbcl-app';
    this.auth = new AuthService(this);
    this.integrations = new IntegrationsService(this);

    this.frontDesk = {
      getStats: () => this.get('/api/v1/front-desk/stats'),
      getSubmissions: (params = {}) => {
        const q = new URLSearchParams();
        if (params.status && params.status !== 'ALL') q.set('status', params.status);
        if (params.department) q.set('department', params.department);
        if (params.query) q.set('query', params.query);
        if (params.offset !== undefined) q.set('offset', params.offset);
        if (params.limit !== undefined) q.set('limit', params.limit);
        const queryStr = q.toString() ? `?${q.toString()}` : '';
        return this.get(`/api/v1/front-desk/submissions${queryStr}`);
      },
      getDepartmentQueue: (params = {}) => {
        const q = new URLSearchParams();
        if (params.department) q.set('department', params.department);
        if (params.team_code) q.set('team_code', params.team_code);
        if (params.status && params.status !== 'ALL') q.set('status', params.status);
        if (params.offset !== undefined) q.set('offset', params.offset);
        if (params.limit !== undefined) q.set('limit', params.limit);
        const queryStr = q.toString() ? `?${q.toString()}` : '';
        return this.get(`/api/v1/front-desk/department-queue${queryStr}`);
      },
      getSubmission: (id) => this.get(`/api/v1/front-desk/submissions/${id}`),
      submitPublicIntake: (data) => this.post('/api/v1/front-desk/public-intake', data),
      updateSubmission: (id, data) => this.patch(`/api/v1/front-desk/submissions/${id}`, data),
      createManual: (data) => this.post('/api/v1/front-desk/submissions/manual', data),
      reviewSubmission: (id, data) => this.patch(`/api/v1/front-desk/submissions/${id}/review`, data),
      routeSubmission: (id, data) => this.post(`/api/v1/front-desk/submissions/${id}/route`, data),
      departmentAction: (id, data) => this.patch(`/api/v1/front-desk/submissions/${id}/department-action`, data),
      checkDuplicates: (id) => this.get(`/api/v1/front-desk/submissions/${id}/duplicates`),
      convertToReferral: (id, data) => this.post(`/api/v1/front-desk/submissions/${id}/convert-to-referral`, data),
      convertGeneric: (id, data) => this.post(`/api/v1/front-desk/submissions/${id}/convert-generic`, data),
    };

    this.ceoDashboard = {
      getDashboard: (params = {}) => {
        const q = new URLSearchParams();
        if (params.reporting_period) q.set('reporting_period', params.reporting_period);
        const queryStr = q.toString() ? `?${q.toString()}` : '';
        return this.get(`/api/v1/ceo-dashboard${queryStr}`);
      },
      listInitiatives: (params = {}) => {
        const q = new URLSearchParams();
        if (params.department) q.set('department', params.department);
        if (params.status) q.set('status', params.status);
        const queryStr = q.toString() ? `?${q.toString()}` : '';
        return this.get(`/api/v1/ceo-dashboard/initiatives${queryStr}`);
      },
      createInitiative: (data) => this.post('/api/v1/ceo-dashboard/initiatives', data),
      updateInitiative: (id, data) => this.patch(`/api/v1/ceo-dashboard/initiatives/${id}`, data),
      listBoardActions: (params = {}) => {
        const q = new URLSearchParams();
        if (params.department) q.set('department', params.department);
        if (params.status) q.set('status', params.status);
        const queryStr = q.toString() ? `?${q.toString()}` : '';
        return this.get(`/api/v1/ceo-dashboard/board-actions${queryStr}`);
      },
      createBoardAction: (data) => this.post('/api/v1/ceo-dashboard/board-actions', data),
      updateBoardAction: (id, data) => this.patch(`/api/v1/ceo-dashboard/board-actions/${id}`, data),
      recordBoardDecision: (id, data) => this.post(`/api/v1/ceo-dashboard/board-actions/${id}/decision`, data),
      listDepartmentUpdates: (params = {}) => {
        const q = new URLSearchParams();
        if (params.reporting_period) q.set('reporting_period', params.reporting_period);
        if (params.department) q.set('department', params.department);
        const queryStr = q.toString() ? `?${q.toString()}` : '';
        return this.get(`/api/v1/ceo-dashboard/department-updates${queryStr}`);
      },
      submitDepartmentUpdate: (data) => this.post('/api/v1/ceo-dashboard/department-updates', data),
      listExecutiveOfficeAccounts: () => this.get('/api/v1/ceo-dashboard/executive-office/accounts'),
      createExecutiveOfficeAccount: (data) => this.post('/api/v1/ceo-dashboard/executive-office/accounts', data),
      updateExecutiveOfficeAccount: (id, data) => this.patch(`/api/v1/ceo-dashboard/executive-office/accounts/${id}`, data),
      deleteExecutiveOfficeAccount: (id) => this.delete(`/api/v1/ceo-dashboard/executive-office/accounts/${id}`),
    };

    this.boardDashboard = {
      getSummary: (reportingPeriod) => {
        const q = reportingPeriod ? `?reporting_period=${encodeURIComponent(reportingPeriod)}` : '';
        return this.get(`/api/v1/board/summary${q}`);
      },
      getActions: (status) => {
        const q = status ? `?status=${encodeURIComponent(status)}` : '';
        return this.get(`/api/v1/board/actions${q}`);
      },
      getInitiatives: () => this.get('/api/v1/board/initiatives'),
      getDepartmentUpdates: (reportingPeriod) => {
        const q = reportingPeriod ? `?reporting_period=${encodeURIComponent(reportingPeriod)}` : '';
        return this.get(`/api/v1/board/department-updates${q}`);
      },
      getWorkforce: () => this.get('/api/v1/board/workforce'),
      getFinance: () => this.get('/api/v1/board/finance'),
      getPerformance: () => this.get('/api/v1/board/performance'),
      getRiskCompliance: () => this.get('/api/v1/board/risk-compliance'),
      getCriticalDates: () => this.get('/api/v1/board/critical-dates'),
      recordDecision: (actionId, data) => this.post(`/api/v1/board/actions/${actionId}/decision`, data),
      publishInitiative: (initiativeId, data) => this.post(`/api/v1/board/initiatives/${initiativeId}/publish`, data),
      publishDepartmentUpdate: (updateId, data) => this.post(`/api/v1/board/department-updates/${updateId}/publish`, data),
    };

    // Entity instances proxy
    this._entities = {};
    this.entities = new Proxy(this._entities, {
      get: (target, entityName) => {
        if (!target[entityName]) {
          target[entityName] = new EntityClient(entityName, this);
        }
        return target[entityName];
      }
    });
  }

  _getCsrfToken() {
    if (typeof document === 'undefined') return null;
    const match = document.cookie.match(new RegExp('(^|;\\s*)crbcl_csrf_token=([^;]*)'));
    return match ? decodeURIComponent(match[2]) : null;
  }

  _normalizeEndpoint(endpoint) {
    if (typeof endpoint !== 'string') return endpoint;
    if (endpoint.startsWith('http://') || endpoint.startsWith('https://')) {
      return endpoint;
    }
    if (!endpoint.startsWith('/api/')) {
      const path = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
      return `/api/v1${path}`;
    }
    return endpoint;
  }

  async fetch(endpoint, options = {}) {
    let token = this.auth.getToken();
    const csrfToken = this._getCsrfToken();

    const headers = {
      ...(options.headers || {}),
      'X-App-Id': this.appId,
    };
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    if (csrfToken) {
      headers['X-CSRF-Token'] = csrfToken;
    }

    const normalized = this._normalizeEndpoint(endpoint);
    const url = this.baseURL ? `${this.baseURL}${normalized}` : normalized;
    let res = await fetch(url, {
      credentials: 'include',
      ...options,
      headers,
    });

    // If 401 Unauthorized and not an auth route, try transparent refresh
    if (res.status === 401 && !endpoint.includes('/auth/login') && !endpoint.includes('/auth/refresh') && !endpoint.includes('/auth/register')) {
      const newToken = await this.auth.refreshToken();
      if (newToken) {
        headers['Authorization'] = `Bearer ${newToken}`;
        res = await fetch(url, {
          credentials: 'include',
          ...options,
          headers,
        });
      }
    }

    return res;
  }

  _createApiError(res, errData) {
    const message =
      errData?.error?.message ||
      errData?.detail?.error?.message ||
      (typeof errData?.detail === 'string' ? errData.detail : null) ||
      `HTTP ${res.status}`;
    const error = new Error(message);
    error.status = res.status;
    error.code = errData?.error?.code || errData?.code || null;
    error.data = errData;
    return error;
  }

  async get(endpoint, options = {}) {
    let url = endpoint;
    if (options.params && typeof options.params === 'object') {
      const searchParams = new URLSearchParams();
      for (const [key, value] of Object.entries(options.params)) {
        if (value !== undefined && value !== null) {
          searchParams.append(key, value);
        }
      }
      const qs = searchParams.toString();
      if (qs) {
        url = url.includes('?') ? `${url}&${qs}` : `${url}?${qs}`;
      }
    }
    const res = await this.fetch(url, { method: 'GET', ...options });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw this._createApiError(res, err);
    }
    if (options.responseType === 'blob') {
      return await res.blob();
    }
    if (options.responseType === 'text') {
      return await res.text();
    }
    return await res.json();
  }

  async post(endpoint, data = {}, options = {}) {
    const isFormData = typeof FormData !== 'undefined' && data instanceof FormData;
    const res = await this.fetch(endpoint, {
      method: 'POST',
      headers: isFormData ? {} : { 'Content-Type': 'application/json' },
      body: isFormData ? data : JSON.stringify(data),
      ...options,
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw this._createApiError(res, err);
    }
    return await this._parseResponse(res);
  }

  async _parseResponse(res) {
    if (res.status === 204 || res.status === 205) return null;
    const text = await res.text();
    if (!text) return null;
    try {
      return JSON.parse(text);
    } catch {
      return text;
    }
  }

  async put(endpoint, data = {}, options = {}) {
    const isFormData = typeof FormData !== 'undefined' && data instanceof FormData;
    const res = await this.fetch(endpoint, {
      method: 'PUT',
      headers: isFormData ? {} : { 'Content-Type': 'application/json' },
      body: isFormData ? data : JSON.stringify(data),
      ...options,
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw this._createApiError(res, err);
    }
    return await this._parseResponse(res);
  }

  async patch(endpoint, data = {}, options = {}) {
    const isFormData = typeof FormData !== 'undefined' && data instanceof FormData;
    const res = await this.fetch(endpoint, {
      method: 'PATCH',
      headers: isFormData ? {} : { 'Content-Type': 'application/json' },
      body: isFormData ? data : JSON.stringify(data),
      ...options,
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw this._createApiError(res, err);
    }
    return await this._parseResponse(res);
  }

  async delete(endpoint, options = {}) {
    const res = await this.fetch(endpoint, { method: 'DELETE', ...options });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw this._createApiError(res, err);
    }
    return await this._parseResponse(res);
  }
}

// Create and export singleton instance
export const api = new ApiClient({
  appId: config.appId,
  appBaseUrl: config.apiBaseUrl,
});

export const apiClient = api;
export default api;
