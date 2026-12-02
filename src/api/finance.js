/**
 * CRBCL Finance & Placement Billing API Client (Phase 10)
 * All endpoints match the backend /api/v1/finance router exactly.
 */

import apiClient from './client';

export const financeApi = {
  // ── Metrics & Dashboard ──
  getDashboardMetrics: () => apiClient.get('/finance/dashboard-metrics'),

  // ── Funding Sources ──
  getFundingSources: (status = null) => {
    const params = status ? { status } : {};
    return apiClient.get('/finance/funding-sources', { params });
  },

  createFundingSource: (data) => apiClient.post('/finance/funding-sources', data),

  // ── Budget Lines ──
  getBudgetLines: (fiscalYear = null, isActive = null) => {
    const params = {};
    if (fiscalYear) params.fiscal_year = fiscalYear;
    if (isActive !== null) params.is_active = isActive;
    return apiClient.get('/finance/budget-lines', { params });
  },

  createBudgetLine: (data) => apiClient.post('/finance/budget-lines', data),

  // ── Service Requests (Purchase Orders & Reimbursements) ──
  getServiceRequests: (params = {}) => apiClient.get('/finance/requests', { params }),

  getServiceRequestById: (id) => apiClient.get(`/finance/requests/${id}`),

  createServiceRequest: (data) => apiClient.post('/finance/requests', data),

  updateServiceRequest: (id, data) => apiClient.put(`/finance/requests/${id}`, data),

  submitServiceRequest: (id) => apiClient.post(`/finance/requests/${id}/submit`),

  approveServiceRequest: (id, comments = '') =>
    apiClient.post(`/finance/requests/${id}/approve`, { comments }),

  returnServiceRequest: (id, reason) =>
    apiClient.post(`/finance/requests/${id}/return`, { reason }),

  denyServiceRequest: (id, reason) =>
    apiClient.post(`/finance/requests/${id}/deny`, { reason }),

  // ── Billing Rates ──
  getBillingRates: (homeType = null, activeOnly = true) => {
    const params = { active_only: activeOnly };
    if (homeType) params.home_type = homeType;
    return apiClient.get('/finance/rates', { params });
  },

  createBillingRate: (data) => apiClient.post('/finance/rates', data),

  // ── Invoices & Placement Billing ──
  getInvoices: (params = {}) => apiClient.get('/finance/invoices', { params }),

  getInvoiceById: (id) => apiClient.get(`/finance/invoices/${id}`),

  generateDraftInvoice: (data) => apiClient.post('/finance/invoices/generate', data),

  finalizeInvoice: (id) => apiClient.post(`/finance/invoices/${id}/finalize`),

  voidInvoice: (id, voidReason) =>
    apiClient.post(`/finance/invoices/${id}/void`, { void_reason: voidReason }),

  // ── Financial Ledger ──
  /**
   * Fetches the unified financial ledger (service requests + invoices).
   * Backend returns { items: [...], total: N }
   */
  getLedger: (params = {}) => apiClient.get('/finance/ledger', { params }),

  /**
   * Downloads ledger as XLSX. Returns a Blob for client-side file save.
   */
  exportLedger: (params = {}) =>
    apiClient.get('/finance/ledger/export', {
      params,
      responseType: 'blob',
    }),

  // ── Spending Overview ──
  getCaseSpending: (caseId) => apiClient.get(`/finance/spending/cases/${caseId}`),

  getFamilySpending: (familyId) => apiClient.get(`/finance/spending/families/${familyId}`),
};

export default financeApi;
