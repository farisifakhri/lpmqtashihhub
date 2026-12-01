import apiClient, { getAuthToken } from './client';

const API_BASE = import.meta.env.VITE_API_URL || import.meta.env.VITE_API_BASE_URL || '/api/v1';

function getApiUrl(endpoint) {
  const base = API_BASE.endsWith('/') ? API_BASE.slice(0, -1) : API_BASE;
  return `${base}${endpoint}`;
}

async function fetchProtectedBlob(endpoint) {
  const token = getAuthToken();
  const response = await fetch(getApiUrl(endpoint), {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    cache: 'no-store',
  });
  if (!response.ok) {
    throw new Error('Gambar slide tidak dapat dimuat. Muat ulang halaman atau coba kembali.');
  }
  return response.blob();
}

export const landingPageSlideApi = {
  listAdmin: () => apiClient('/admin/landing-page-slides', { method: 'GET' }),
  create: (formData) => apiClient('/admin/landing-page-slides', { method: 'POST', body: formData }),
  update: (id, formData) => apiClient(`/admin/landing-page-slides/${encodeURIComponent(id)}`, { method: 'PUT', body: formData }),
  delete: (id) => apiClient(`/admin/landing-page-slides/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  fetchImageBlobUrl: async (id) => URL.createObjectURL(
    await fetchProtectedBlob(`/admin/landing-page-slides/${encodeURIComponent(id)}/image`)
  ),
};

export default landingPageSlideApi;
