import { api } from './client';

async function handleResponse(res) {
  if (res.status === 204) return true;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message =
      data?.detail?.error?.message ||
      data?.error?.message ||
      (typeof data?.detail === 'string' ? data.detail : null) ||
      (Array.isArray(data?.detail)
        ? data.detail
            .map((e) => (e.loc ? `${e.loc.slice(-1)[0]}: ${e.msg}` : e.msg))
            .join('; ')
        : null) ||
      `Request failed (HTTP ${res.status})`;
    const err = new Error(message);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export const referralsApi = {
  list: (params = {}) => {
    const query = new URLSearchParams();
    if (params.page) query.append('page', params.page);
    if (params.page_size) query.append('page_size', params.page_size);
    if (params.search) query.append('search', params.search);
    if (params.status && params.status !== 'all') query.append('status', params.status);
    if (params.priority && params.priority !== 'all') query.append('priority', params.priority);
    if (params.concern_type) query.append('concern_type', params.concern_type);
    if (params.worker_id) query.append('worker_id', params.worker_id);
    if (params.team_id) query.append('team_id', params.team_id);
    if (params.date_from) query.append('date_from', params.date_from);
    if (params.date_to) query.append('date_to', params.date_to);

    const qs = query.toString();
    return api.fetch(`/api/v1/referrals${qs ? `?${qs}` : ''}`).then(handleResponse);
  },

  get: (id) =>
    api.fetch(`/api/v1/referrals/${id}`).then(handleResponse),

  create: (data) =>
    api.fetch('/api/v1/referrals', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }).then(handleResponse),

  update: (id, data) =>
    api.fetch(`/api/v1/referrals/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }).then(handleResponse),

  // Canonical Persons (for Involved Individuals section)
  listPersons: (params = {}) => {
    const q = new URLSearchParams();
    if (params.query) q.set('query', params.query);
    q.set('limit', params.limit || 200);
    return api.fetch(`/api/v1/persons?${q.toString()}`).then(handleResponse);
  },

  createPerson: (data) =>
    api.fetch('/api/v1/persons', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }).then(handleResponse),

  // Involved People
  addPerson: (referralId, data) =>
    api.fetch(`/api/v1/referrals/${referralId}/people`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }).then(handleResponse),

  removePerson: (referralId, personId) =>
    api.fetch(`/api/v1/referrals/${referralId}/people/${personId}`, {
      method: 'DELETE',
    }).then(handleResponse),

  // Reporter
  getReporter: (referralId) =>
    api.fetch(`/api/v1/referrals/${referralId}/reporter`).then(handleResponse),

  saveReporter: (referralId, data) =>
    api.fetch(`/api/v1/referrals/${referralId}/reporter`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }).then(handleResponse),

  // Incidents & Concerns
  addIncident: (referralId, data) =>
    api.fetch(`/api/v1/referrals/${referralId}/incidents`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }).then(handleResponse),

  addConcern: (referralId, data) =>
    api.fetch(`/api/v1/referrals/${referralId}/concerns`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }).then(handleResponse),

  deleteConcern: (referralId, concernId) =>
    api.fetch(`/api/v1/referrals/${referralId}/concerns/${concernId}`, {
      method: 'DELETE',
    }).then(handleResponse),

  // Prior History Discovery
  getPriorHistory: (referralId) =>
    api.fetch(`/api/v1/referrals/${referralId}/history`).then(handleResponse),

  // Cross-Referral Links
  getLinks: (referralId) =>
    api.fetch(`/api/v1/referrals/${referralId}/links`).then(handleResponse),

  createLink: (referralId, data) =>
    api.fetch(`/api/v1/referrals/${referralId}/links`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }).then(handleResponse),

  deleteLink: (referralId, linkId) =>
    api.fetch(`/api/v1/referrals/${referralId}/links/${linkId}`, {
      method: 'DELETE',
    }).then(handleResponse),

  // Decision & Dispositions
  saveDecision: (referralId, data) =>
    api.fetch(`/api/v1/referrals/${referralId}/decision`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }).then(handleResponse),

  submitForApproval: (referralId, data) =>
    api.fetch(`/api/v1/referrals/${referralId}/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }).then(handleResponse),

  approve: (referralId, data = {}) =>
    api.fetch(`/api/v1/referrals/${referralId}/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }).then(handleResponse),

  returnToWorker: (referralId, returnReason) =>
    api.fetch(`/api/v1/referrals/${referralId}/return`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ return_reason: returnReason }),
    }).then(handleResponse),

  getApprovalQueue: (params = {}) => {
    const query = new URLSearchParams();
    if (params.page) query.append('page', params.page);
    if (params.page_size) query.append('page_size', params.page_size);
    if (params.team_id) query.append('team_id', params.team_id);
    const qs = query.toString();
    return api.fetch(`/api/v1/referrals/approvals/queue${qs ? `?${qs}` : ''}`).then(handleResponse);
  },

  getStats: () =>
    api.fetch('/api/v1/referrals/stats').then(handleResponse),
};
