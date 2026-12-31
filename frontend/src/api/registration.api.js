import apiClient, { getAuthToken } from './client';
import { fetchFile } from './fetch-file';

export const registrationApi = {
  listRegistrations: async (params = {}, options) => {
    const query = new URLSearchParams();
    if (params.my_tasks !== undefined) query.append('my_tasks', params.my_tasks);
    if (params.status) query.append('status', params.status);
    if (params.search && String(params.search).trim()) query.append('search', String(params.search).trim());
    if (params.page) query.append('page', params.page);
    if (params.limit) query.append('limit', params.limit);
    if (params.segment) query.append('segment', params.segment);
    if (params.queue_only !== undefined) query.append('queue_only', params.queue_only);
    if (params.stage) query.append('stage', params.stage);
    if (params.archive_stage) query.append('archive_stage', params.archive_stage);
    if (params.sort) query.append('sort', params.sort);
    if (params.year && params.year !== 'ALL') query.append('year', params.year);
    if (params.month && params.month !== 'ALL') query.append('month', params.month);
    if (params.standard && params.standard !== 'ALL') query.append('standard', params.standard);
    if (params.category && params.category !== 'ALL') query.append('category', params.category);
    if (params.jenis && params.jenis !== 'ALL') query.append('jenis', params.jenis);
    if (params.date_from) query.append('date_from', params.date_from);
    if (params.date_to) query.append('date_to', params.date_to);
    if (params.include_stage_counts !== undefined) query.append('include_stage_counts', params.include_stage_counts);

    const queryString = query.toString();
    const endpoint = queryString ? `/registrations?${queryString}` : '/registrations';
    return options ? apiClient(endpoint, options) : apiClient(endpoint);
  },

  getDetail: async (id) => {
    return apiClient(`/registrations/${id}`);
  },
  getDocumentArchive: async (id) => apiClient(`/registrations/${id}/document-archive`),

  createDraft: async (payload) => {
    return apiClient('/registrations', {
      method: 'POST',
      body: payload,
    });
  },

  updateDraft: async (id, payload) => apiClient(`/registrations/${id}/draft`, { method: 'PUT', body: payload }),

  submitRegistration: async (id) => {
    return apiClient(`/registrations/${id}/submit`, {
      method: 'POST',
    });
  },

  transitionStatus: async (id, to_status, notes = '') => {
    return apiClient(`/registrations/${id}/transition`, {
      method: 'POST',
      body: { to_status, notes },
    });
  },
  addManuscript: async (id, payload) => apiClient(`/registrations/${id}/manuscripts`, { method: 'POST', body: payload }),
  declarePhysicalMaster: async (id, payload) => apiClient(`/registrations/${id}/physical-master`, { method: 'PUT', body: payload }),
  dispatchPhysical: async (id, payload) => apiClient(`/registrations/${id}/dispatch-physical`, { method: 'POST', body: payload }),
  uploadPublisherRevisionRecap: async (id, payload) => apiClient(`/registrations/${id}/publisher-revision-recap`, { method: 'POST', body: payload }),
  remindPublisher: async (id) => apiClient(`/registrations/${id}/remind-publisher`, { method: 'POST' }),
  batchRemindPublishers: async (thresholdDays = 7) =>
    apiClient('/registrations/batch-remind-publishers', {
      method: 'POST',
      body: { thresholdDays },
    }),
  getAssignmentStages: async (id) => apiClient(`/registrations/${id}/assignment-stages`),
  getAssignmentSla: async (id, stage) => apiClient(`/registrations/${id}/assignment-sla${stage ? `?stage=${stage}` : ''}`),
  createAssignments: async (id, payload) => apiClient(`/registrations/${id}/assignments`, { method: 'POST', body: payload }),
  deleteRegistration: async (id) => apiClient(`/registrations/${id}`, { method: 'DELETE' }),
    getReceiptPdf: async (id) => {
      const base = import.meta.env.VITE_API_URL || import.meta.env.VITE_API_BASE_URL || '/api/v1';
      const response = await fetchFile(`${base}/registrations/${encodeURIComponent(id)}/receipt-pdf`, {
        headers: { Authorization: `Bearer ${getAuthToken()}` },
      });
      if (!response.ok) {
        throw new Error('Gagal mengunduh tanda terima PDF.');
      }
      return response.blob();
    },
    downloadReceiptPdf: async (id, filename = 'Tanda-Terima.pdf') => {
      const blob = await registrationApi.getReceiptPdf(id);
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename.replace(/[\\/:*?"<>|]/g, '-');
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  },
  getShippingLabelPdf: async (id, variant, publisherAddress) => {
    const base = import.meta.env.VITE_API_URL || import.meta.env.VITE_API_BASE_URL || '/api/v1';
    const params = new URLSearchParams();
    if (variant) params.set('variant', variant);
    if (publisherAddress) params.set('publisher_address', publisherAddress);
    const qs = params.toString() ? `?${params}` : '';
    const response = await fetchFile(`${base}/registrations/${encodeURIComponent(id)}/shipping-label-pdf${qs}`, {
      headers: { Authorization: `Bearer ${getAuthToken()}` },
    });
    if (!response.ok) {
      // Server menolak bila alamat tujuan belum ada; pesannya harus sampai ke petugas.
      const detail = await response.json().catch(() => null);
      throw new Error(detail?.message || detail?.error?.message || 'Gagal mengunduh label pengiriman PDF.');
    }
    return response.blob();
  },
  downloadShippingLabelPdf: async (id, filename = 'Label-Pengiriman.pdf', variant, publisherAddress) => {
    const blob = await registrationApi.getShippingLabelPdf(id, variant, publisherAddress);
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename.replace(/[\\/:*?"<>|]/g, '-');
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  },
  quickSearchRegistrations: async (q, activeRole, options = {}) => {
    const query = new URLSearchParams();
    if (q && String(q).trim()) query.set('q', String(q).trim());
    query.set('limit', String(options.limit || 8));
    const headers = {
      ...(options.headers || {}),
      ...(activeRole ? { 'X-Active-Role': activeRole } : {}),
    };
    return apiClient(`/search/registrations?${query.toString()}`, {
      ...options,
      silent: true,
      headers,
    });
  },
};

export default registrationApi;
