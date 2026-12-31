import apiClient, { getAuthToken } from './client';
import { fetchFile } from './fetch-file';

const API_BASE = import.meta.env.VITE_API_URL || import.meta.env.VITE_API_BASE_URL || '/api/v1';
const enc = encodeURIComponent;

/**
 * Buka PDF terproteksi (JWT) di tab baru. Tab dibuka lebih dulu secara sinkron dengan klik
 * agar tidak diblokir popup blocker, lalu diarahkan ke blob PDF setelah selesai diunduh.
 */
export async function openProtectedPdf(path) {
  const cleanBase = API_BASE.endsWith('/') ? API_BASE.slice(0, -1) : API_BASE;
  const tab = window.open('', '_blank');
  const headers = { Authorization: `Bearer ${getAuthToken()}` };
  try {
    const activeRole = localStorage.getItem('lpmq_active_role');
    if (activeRole) headers['X-Active-Role'] = activeRole;
  } catch { /* localStorage tidak tersedia */ }
  const response = await fetchFile(`${cleanBase}${path}`, { headers });
  if (!response.ok) {
    tab?.close();
    let message = 'Dokumen belum dapat dibuka.';
    try { message = (await response.json())?.message || message; } catch { /* bukan JSON */ }
    throw new Error(message);
  }
  const blobUrl = URL.createObjectURL(await response.blob());
  if (tab) tab.location.href = blobUrl;
  else window.location.assign(blobUrl);
  setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
}

/** Permohonan Master Mushaf Al-Qur'an: penerbit -> admin -> Kepala (TTE) -> admin -> penerbit */
export const masterRequestApi = {
  // ---- Referensi ----
  getProvinces: () => apiClient('/regions/provinces', { silent: true }),
  getRegencies: (provinceCode) => apiClient(`/regions/provinces/${enc(provinceCode)}/regencies`, { silent: true }),
  getDistricts: (regencyCode) => apiClient(`/regions/regencies/${enc(regencyCode)}/districts`, { silent: true }),
  getMushafTypes: () => apiClient('/master-requests/mushaf-types', { silent: true }),

  // ---- Penerbit ----
  submit: (formData) => apiClient('/publisher/master-requests', { method: 'POST', body: formData }),
  listMine: (params = {}) => {
    const query = new URLSearchParams();
    if (params?.search && String(params.search).trim()) {
      query.append('search', String(params.search).trim());
    }
    const qs = query.toString();
    return apiClient(`/publisher/master-requests${qs ? `?${qs}` : ''}`);
  },
  getMine: (id) => apiClient(`/publisher/master-requests/${enc(id)}`),
  openMyLetter: (id) => openProtectedPdf(`/publisher/master-requests/${enc(id)}/letter`),

  // ---- Admin ----
  listAdmin: (params = {}, options) => {
    const query = new URLSearchParams();
    if (params.page) query.append('page', params.page);
    if (params.limit) query.append('limit', params.limit);
    if (params.status && params.status !== 'SEMUA') query.append('status', params.status);
    if (params.search && String(params.search).trim()) query.append('search', String(params.search).trim());
    const qs = query.toString();
    const endpoint = `/admin/master-requests${qs ? `?${qs}` : ''}`;
    return options ? apiClient(endpoint, options) : apiClient(endpoint);
  },
  getAdminDetail: (id) => apiClient(`/admin/master-requests/${enc(id)}`),
  reject: (id, alasan) => apiClient(`/admin/master-requests/${enc(id)}/reject`, { method: 'POST', body: { alasan } }),
  submitLetter: (id, { perihal, isi, pemaraf_ids }) =>
    apiClient(`/admin/master-requests/${enc(id)}/letter`, { method: 'POST', body: { perihal, isi, pemaraf_ids } }),
  sendToPublisher: (id) => apiClient(`/admin/master-requests/${enc(id)}/send`, { method: 'POST' }),
  openDocument: (requestId, documentId) =>
    openProtectedPdf(`/admin/master-requests/${enc(requestId)}/documents/${enc(documentId)}`),
  openAdminLetter: (id) => openProtectedPdf(`/admin/master-requests/${enc(id)}/letter`),

  // ---- Admin: katalog master (tab "Kelola Master") ----
  listCatalog: () => apiClient('/admin/master-catalog'),
  createCatalogItem: (data) => apiClient('/admin/master-catalog', { method: 'POST', body: data }),
  updateCatalogItem: (id, data) => apiClient(`/admin/master-catalog/${enc(id)}`, { method: 'PATCH', body: data }),
  deleteCatalogItem: (id) => apiClient(`/admin/master-catalog/${enc(id)}`, { method: 'DELETE' }),

  // ---- Kepala LPMQ (Pusat Tanda Tangan) ----
  listForSignature: () => apiClient('/signatures/master-letters'),
  sign: (id) => apiClient(`/signatures/master-letters/${enc(id)}/sign`, { method: 'POST' }),
  openSignatureLetter: (id) => openProtectedPdf(`/signatures/master-letters/${enc(id)}/pdf`),
};

export default masterRequestApi;
