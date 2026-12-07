import { api } from './client';

export const postMajorityReportsApi = {
  list: (params = {}) => {
    const qs = new URLSearchParams();
    if (params.year) qs.set('year', String(params.year));
    if (params.month) qs.set('month', String(params.month));
    if (params.status) qs.set('status', params.status);
    const query = qs.toString();
    return api.get(`/api/v1/post-majority/monthly-reports${query ? `?${query}` : ''}`);
  },

  get: (reportId) =>
    api.get(`/api/v1/post-majority/monthly-reports/${reportId}`),

  create: (payload) =>
    api.post('/api/v1/post-majority/monthly-reports', payload),

  update: (reportId, payload) =>
    api.patch(`/api/v1/post-majority/monthly-reports/${reportId}`, payload),

  requestCorrection: (reportId, reason) =>
    api.post(`/api/v1/post-majority/monthly-reports/${reportId}/request-correction`, { reason }),

  review: (reportId, payload) =>
    api.post(`/api/v1/post-majority/monthly-reports/${reportId}/review`, payload),

  remove: (reportId) =>
    api.delete(`/api/v1/post-majority/monthly-reports/${reportId}`),

  uploadAttachment: (reportId, formData) =>
    api.post(`/api/v1/post-majority/monthly-reports/${reportId}/attachments`, formData),

  deleteAttachment: (reportId, documentId) =>
    api.delete(`/api/v1/post-majority/monthly-reports/${reportId}/attachments/${documentId}`),

  downloadCsv: async (reportId, filenameHint = 'crbcl-post-majority-monthly.csv') => {
    const res = await api.fetch(`/api/v1/post-majority/monthly-reports/${reportId}/export.csv`);
    if (!res.ok) {
      throw new Error('Failed to export CSV report.');
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filenameHint;
    a.click();
    URL.revokeObjectURL(url);
  },
};
