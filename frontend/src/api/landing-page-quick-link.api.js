import apiClient from './client';

const BASE = '/landing-page-quick-links';
const ADMIN = `/admin${BASE}`;

export const landingPageQuickLinkApi = {
  listPublic: () => apiClient(BASE, { method: 'GET', silent: true }),
  listAdmin: () => apiClient(ADMIN, { method: 'GET', silent: true }),
  create: (data) => apiClient(ADMIN, { method: 'POST', body: data }),
  update: (id, data) => apiClient(`${ADMIN}/${encodeURIComponent(id)}`, { method: 'PATCH', body: data }),
  reorder: (ids) => apiClient(`${ADMIN}/reorder`, { method: 'PUT', body: { ids } }),
  delete: (id) => apiClient(`${ADMIN}/${encodeURIComponent(id)}`, { method: 'DELETE' }),
};
