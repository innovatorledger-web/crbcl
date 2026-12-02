import apiClient from './client';

export const notificationsApi = {
  listNotifications: async (params = {}) => {
    const query = new URLSearchParams();
    if (params.is_read !== undefined && params.is_read !== null) query.append('is_read', params.is_read);
    if (params.type) query.append('type', params.type);
    if (params.page) query.append('page', params.page);
    if (params.page_size) query.append('page_size', params.page_size);
    const qs = query.toString();
    return apiClient.get(qs ? `/notifications?${qs}` : '/notifications');
  },

  getUnreadCount: () => apiClient.get('/notifications/unread-count'),

  markAsRead: (id) => apiClient.post(`/notifications/${id}/read`),

  markAllAsRead: () => apiClient.post('/notifications/read-all'),

  getPreferences: () => apiClient.get('/notification-preferences'),

  updatePreference: (payload) => apiClient.patch('/notification-preferences', payload),

  listDeliveries: async (params = {}) => {
    const query = new URLSearchParams();
    if (params.status) query.append('status', params.status);
    if (params.channel) query.append('channel', params.channel);
    if (params.page) query.append('page', params.page);
    if (params.page_size) query.append('page_size', params.page_size);
    const qs = query.toString();
    return apiClient.get(qs ? `/notifications/deliveries?${qs}` : '/notifications/deliveries');
  },

  retryDelivery: (id) => apiClient.post(`/notifications/deliveries/${id}/retry`),
};

export default notificationsApi;
