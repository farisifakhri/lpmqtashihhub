import apiClient from './client';

const BASE = '/landing-page-service-content';
const ADMIN = `/admin${BASE}`;

export const landingPageServiceContentApi = {
  getAdmin: () => apiClient(ADMIN, { method: 'GET', silent: true }),
  update: (data) => apiClient(ADMIN, { method: 'PATCH', body: data }),
};
