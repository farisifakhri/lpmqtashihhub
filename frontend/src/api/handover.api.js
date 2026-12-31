import apiClient from './client';
import { getAuthToken } from './client';
import { fetchFile } from './fetch-file';

export const handoverApi = {
  /**
   * Verifikator mencatat penyerahan master fisik kepada Distributor (Langkah 7 SOP)
   * @param {string} registrationId - UUID Registrasi
   * @param {Object} payload - { to_user_id, condition, volume_count, notes }
   */
  createHandover: async (registrationId, payload) => {
    return apiClient(`/registrations/${registrationId}/physical-master/handovers`, {
      method: 'POST',
      body: payload,
    });
  },

  /**
   * Mengambil riwayat serah-terima fisik untuk satu registrasi
   * @param {string} registrationId - UUID Registrasi
   */
  getRegistrationHandovers: async (registrationId) => {
    return apiClient(`/registrations/${registrationId}/physical-master/handovers`);
  },

  /**
   * Mengambil daftar antrean serah-terima master fisik (Inbox Distributor/Verifikator)
   * @param {Object} params - { status, stage, search, my_tasks, page, limit }
   */
  listHandovers: async (params = {}, options) => {
    const query = new URLSearchParams();
    if (params.status) query.append('status', params.status);
    if (params.stage) query.append('stage', params.stage);
    if (params.registration_id) query.append('registration_id', params.registration_id);
    if (params.search && String(params.search).trim()) query.append('search', String(params.search).trim());
    if (params.my_tasks !== undefined) query.append('my_tasks', params.my_tasks);
    if (params.page) query.append('page', params.page);
    if (params.limit) query.append('limit', params.limit);

    const queryString = query.toString();
    const endpoint = queryString ? `/physical-master/handovers?${queryString}` : '/physical-master/handovers';
    return options ? apiClient(endpoint, options) : apiClient(endpoint);
  },

  /**
   * Mengambil detail satu catatan serah-terima fisik
   * @param {string} id - UUID Handover
   */
  getHandoverDetail: async (id) => {
    return apiClient(`/physical-master/handovers/${id}`);
  },
  downloadHandoverPdf: async (id, receiptNo) => {
    const base = import.meta.env.VITE_API_URL || import.meta.env.VITE_API_BASE_URL || '/api/v1';
    const response = await fetchFile(`${base}/physical-master/handovers/${encodeURIComponent(id)}/pdf`, {
      headers: { Authorization: `Bearer ${getAuthToken()}`, Accept: 'application/pdf' },
    });
    if (!response.ok) {
      const details = await response.json().catch(() => null);
      throw new Error(details?.message || 'PDF BAST belum dapat diunduh.');
    }
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement('a');
    link.href = url;
    link.download = `BAST-${receiptNo || id}.pdf`.replace(/[\\/:*?"<>|]/g, '-');
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  },

  /**
   * Distributor mengonfirmasi penerimaan fisik dan menetapkan tenggat pentashihan (Langkah 8 SOP)
   * @param {string} id - UUID Handover
   * @param {Object} payload - { condition, volume_count, tashih_due_at, notes }
   */
  receiveHandover: async (id, payload = {}) => {
    return apiClient(`/physical-master/handovers/${id}/receive`, {
      method: 'POST',
      body: payload,
    });
  },

  /**
   * Distributor menolak/mengembalikan master fisik yang cacat/tidak lengkap
   * @param {string} id - UUID Handover
   * @param {Object} payload - { reason }
   */
  returnHandover: async (id, payload) => {
    return apiClient(`/physical-master/handovers/${id}/return`, {
      method: 'POST',
      body: payload,
    });
  },

  /**
   * Mengambil daftar petugas Distributor aktif untuk dropdown pilihan Verifikator
   */
  listDistributors: async () => {
    return apiClient('/master/distributors');
  },
};

export default handoverApi;

