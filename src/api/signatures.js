import apiClient from './client';

export const signaturesApi = {
  getMySignature: () => apiClient.get('/users/me/signature'),

  saveMySignature: ({ data_url, method = 'DRAW' }) =>
    apiClient.put('/users/me/signature', { data_url, method }),

  deleteMySignature: () => apiClient.delete('/users/me/signature'),

  listPendingSignatures: () => apiClient.get('/users/signatures/pending'),

  approveUserSignature: (userId) =>
    apiClient.post(`/users/${userId}/signature/approve`, {}),

  declineUserSignature: (userId, reason = '') =>
    apiClient.post(`/users/${userId}/signature/decline`, { reason: reason || null }),
};

export default signaturesApi;
