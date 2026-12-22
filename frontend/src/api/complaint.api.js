import apiClient from './client';
import { masterRequestApi, openProtectedPdf } from './master-request.api';

const enc = encodeURIComponent;

/** Aksi pengelolaan yang sama untuk admin (semua pengaduan) dan penindaklanjut (yang ditugaskan kepadanya). */
const managementApi = (base) => ({
  list: (params = {}, options) => {
    const query = new URLSearchParams({ type: params.type });
    if (params.page) query.append('page', params.page);
    if (params.limit) query.append('limit', params.limit);
    if (params.status && params.status !== 'SEMUA') query.append('status', params.status);
    if (params.search && String(params.search).trim()) query.append('search', String(params.search).trim());
    const endpoint = `${base}?${query.toString()}`;
    return options ? apiClient(endpoint, options) : apiClient(endpoint);
  },
  getDetail: (id) => apiClient(`${base}/${enc(id)}`),
  submitFollowUp: (id, tindakLanjut, berkas = null) => {
    const formData = new FormData();
    formData.append('tindak_lanjut', tindakLanjut);
    if (berkas) formData.append('berkas', berkas);
    return apiClient(`${base}/${enc(id)}/follow-ups`, { method: 'POST', body: formData });
  },
  requestEvidence: (id, catatan) => apiClient(`${base}/${enc(id)}/request-evidence`, { method: 'POST', body: { catatan } }),
  complete: (id, keterangan = '') => apiClient(`${base}/${enc(id)}/complete`, { method: 'POST', body: { keterangan } }),
  openAttachment: (complaintId, attachmentId) => openProtectedPdf(`${base}/${enc(complaintId)}/attachments/${enc(attachmentId)}`),
});

/** Sistem Pengaduan: formulir publik, pelacakan dengan kode dan kontak, dan pengelolaan oleh admin. */
export const complaintApi = {
  // ---- Publik ----
  getProvinces: masterRequestApi.getProvinces,
  getRegencies: masterRequestApi.getRegencies,
  getDistricts: masterRequestApi.getDistricts,
  getReference: () => apiClient('/complaints/reference', { silent: true }),
  getCaptcha: () => apiClient('/complaints/captcha', { silent: true }),
  submitPrintError: (formData) => apiClient('/complaints/print-errors', { method: 'POST', body: formData, silent: true }),
  submitService: (formData) => apiClient('/complaints/services', { method: 'POST', body: formData, silent: true }),
  track: (kode, kontak) => apiClient('/complaints/track', { method: 'POST', body: { kode, kontak }, silent: true }),
  submitEvidence: (formData) => apiClient('/complaints/evidence', { method: 'POST', body: formData, silent: true }),

  // ---- Admin (Helper Admin & Super Admin) ----
  ...managementApi('/admin/complaints'),
  accept: (id, catatan = '') => apiClient(`/admin/complaints/${enc(id)}/accept`, { method: 'POST', body: { catatan } }),
  reject: (id, alasan) => apiClient(`/admin/complaints/${enc(id)}/reject`, { method: 'POST', body: { alasan } }),
  updateStatus: (id, status, keterangan) =>
    apiClient(`/admin/complaints/${enc(id)}/status`, { method: 'POST', body: { status, keterangan } }),
  listCandidates: (id) => apiClient(`/admin/complaints/${enc(id)}/assignee-candidates`),
  assign: (id, userIds) => apiClient(`/admin/complaints/${enc(id)}/assignees`, { method: 'POST', body: { user_ids: userIds } }),
  listCategories: (type) => apiClient(`/admin/complaint-categories?type=${enc(type)}`),
  createCategory: (body) => apiClient('/admin/complaint-categories', { method: 'POST', body }),
  updateCategory: (id, body) => apiClient(`/admin/complaint-categories/${enc(id)}`, { method: 'PATCH', body }),
  deleteCategory: (id) => apiClient(`/admin/complaint-categories/${enc(id)}`, { method: 'DELETE' }),
};

/** Menu Pengaduan penindaklanjut (verifikator, distributor, dokumentator, pentashih). */
export const assignedComplaintApi = managementApi('/assigned-complaints');

export default complaintApi;
