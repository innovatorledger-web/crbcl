import { api } from './client';

export const familiesApi = {
  list: (params = {}) => api.entities.Family.list(params.sort, params.limit),
  get: (id) => api.entities.Family.get(id),
  create: (data) => api.entities.Family.create(data),
  update: (id, data) => api.entities.Family.update(id, data),
  delete: (id) => api.entities.Family.delete(id),

  // Phase 2 Sub-Resources & Interactive Genogram Endpoints
  getMembers: (familyId) =>
    api.get(`/api/v1/families/${familyId}/members`),

  addMember: (familyId, data) =>
    api.post(`/api/v1/families/${familyId}/members`, data),

  getRelationships: (familyId) =>
    api.get(`/api/v1/families/${familyId}/relationships`),

  addRelationship: (familyId, data) =>
    api.post(`/api/v1/families/${familyId}/relationships`, data),

  deleteRelationship: (familyId, relationshipId) =>
    api.delete(`/api/v1/families/${familyId}/relationships/${relationshipId}`),

  getGenogram: (familyId) =>
    api.get(`/api/v1/families/${familyId}/genogram`),

  addGenogramMember: (familyId, data) =>
    api.post(`/api/v1/families/${familyId}/genogram/members`, data),

  updateGenogramMember: (familyId, personId, data) =>
    api.patch(`/api/v1/families/${familyId}/genogram/members/${personId}`, data),

  saveGenogramLayout: (familyId, positions) =>
    api.put(`/api/v1/families/${familyId}/genogram/layout`, { positions }),

  deleteGenogramMember: (familyId, personId) =>
    api.delete(`/api/v1/families/${familyId}/genogram/members/${personId}`),

  listGenogramFiles: (familyId) =>
    api.get(`/api/v1/families/${familyId}/genogram/files`),

  uploadGenogramFile: (familyId, formData) =>
    api.post(`/api/v1/families/${familyId}/genogram/files`, formData),

  deleteGenogramFile: (familyId, documentId) =>
    api.delete(`/api/v1/families/${familyId}/genogram/files/${documentId}`),

  getMap: (familyId) =>
    api.get(`/api/v1/families/${familyId}/map`),
};
