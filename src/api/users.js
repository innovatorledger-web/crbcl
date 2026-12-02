import { api } from './client';

export const usersApi = {
  list: (params = {}) => api.entities.User.list(params.sort, params.limit),
  listRoles: () => api.get('/api/v1/users/roles'),
  listPositions: () => api.get('/api/v1/users/positions'),
  invite: (data) => api.post('/api/v1/users/invitations', data),
  get: (id) => api.entities.User.get(id),
  create: (data) => api.entities.User.create(data),
  update: (id, data) => api.entities.User.update(id, data),
  exportUserExcel: (params = {}) =>
    api.get('/api/v1/users/export', { params, responseType: 'blob' }),
  getPreferences: () => api.get('/api/v1/users/me/preferences'),
  updatePreferences: (payload) => api.put('/api/v1/users/me/preferences', payload),
};
