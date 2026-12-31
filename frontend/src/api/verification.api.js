import apiClient from './client';
import { getAuthToken } from './client';
import { fetchFile } from './fetch-file';

export const verificationApi = {
  getPhysicalReceiptPdf: async (registrationId) => {
    const base = import.meta.env.VITE_API_URL || import.meta.env.VITE_API_BASE_URL || '/api/v1';
    const response = await fetchFile(`${base}/registrations/${registrationId}/physical-master/receipt-pdf`, {
      headers: { Authorization: `Bearer ${getAuthToken()}`, Accept: 'application/pdf' },
    });
    if (!response.ok) {
      const details = await response.json().catch(() => null);
      throw new Error(details?.message || 'PDF tanda terima belum dapat dibuka.');
    }
    return response.blob();
  },
  /**
   * Mengambil daftar penugasan verifikasi
   * @param {Object} params - { status, my_tasks, search, page, limit }
   */
  listAssignments: async (params = {}, options) => {
    const query = new URLSearchParams();
    if (params.status) query.append('status', params.status);
    if (params.registration_status) query.append('registration_status', params.registration_status);
    if (params.handover_ready) query.append('handover_ready', 'true');
    if (params.history) query.append('history', 'true');
    if (params.my_tasks !== undefined) query.append('my_tasks', params.my_tasks);
    if (params.search && String(params.search).trim()) query.append('search', String(params.search).trim());
    if (params.page) query.append('page', params.page);
    if (params.limit) query.append('limit', params.limit);

    const queryString = query.toString();
    const endpoint = queryString ? `/verification-assignments?${queryString}` : '/verification-assignments';
    return options ? apiClient(endpoint, options) : apiClient(endpoint);
  },

  /**
   * Mengambil detail penugasan verifikasi beserta naskah, berkas digital, master fisik, dan draf hasil
   * @param {string} id - Assignment ID
   */
  getAssignmentDetail: async (id) => {
    return apiClient(`/verification-assignments/${id}`);
  },

  /**
   * Memulai pemeriksaan berkas & naskah (ASSIGNED -> IN_PROGRESS)
   * @param {string} id - Assignment ID
   */
  startVerification: async (id) => {
    return apiClient(`/verification-assignments/${id}/start`, {
      method: 'PATCH',
    });
  },

  /**
   * Menyimpan draf checklist dan catatan verifikasi (status SURAT_HASIL_VERIFIKASI = DRAFT)
   * @param {string} id - Assignment ID
   * @param {Object} payload - { checklist, decision, notes, letter_text, attachment_file_ids }
   */
  saveDraft: async (id, payload) => {
    return apiClient(`/verification-assignments/${id}/checklist`, {
      method: 'PUT',
      body: payload,
    });
  },

  /**
   * B-22: Menyimpan hasil kalkulasi tarif PNBP & SLA ke fee_sla_snapshot
   * @param {string} id - Assignment ID
   * @param {Object} payload - { manuscripts, is_extension }
   */
  saveFeeCalculation: async (id, payload) => {
    return apiClient(`/verification-assignments/${id}/fee-calculation`, {
      method: 'PUT',
      body: payload,
    });
  },

  /**
   * Mengajukan draf surat hasil verifikasi ke Kepala LPMQ (status SURAT_HASIL_VERIFIKASI = SUBMITTED)
   * @param {string} id - Assignment ID
   * @param {Object} payload - { checklist, decision, notes, letter_text, attachment_file_ids }
   */
  submitDraft: async (id, payload) => {
    return apiClient(`/verification-assignments/${id}/result-drafts`, {
      method: 'POST',
      body: payload,
    });
  },

  /**
   * Menyetujui draf hasil verifikasi oleh Kepala LPMQ (melanjutkan ke proses penandatanganan)
   * @param {string} documentId - Verification Document ID
   */
  approveDocument: async (documentId, payload = {}) => {
    return apiClient(`/verification-documents/${documentId}/approve`, {
      method: 'POST',
      body: payload,
    });
  },

  /**
   * Mengembalikan draf surat hasil verifikasi ke verifikator dengan alasan perbaikan
   * @param {string} documentId - Verification Document ID
   * @param {Object} payload - { reason }
   */
  returnDocument: async (documentId, payload) => {
    return apiClient(`/verification-documents/${documentId}/return`, {
      method: 'POST',
      body: payload,
    });
  },

  /**
   * Mengirimkan surat hasil verifikasi ke akun penerbit oleh verifikator
   * @param {string} documentId - Verification Document ID
   * @param {Object} payload - { channel, notes }
   */
  sendDocument: async (documentId, payload = {}) => {
    return apiClient(`/verification-documents/${documentId}/send`, {
      method: 'POST',
      body: payload,
    });
  },

  /**
   * Mengambil detail dokumen verifikasi
   * @param {string} documentId - Verification Document ID
   */
  getDocumentDetail: async (documentId) => {
    return apiClient(`/verification-documents/${documentId}`);
  },
  /**
   * Menandatangani dokumen verifikasi resmi (P0-02 / §4.3)
   * @param {string} documentId - Verification Document ID
   */
  signDocument: async (documentId) => {
    return apiClient(`/verification-documents/${documentId}/sign`, {
      method: 'POST',
    });
  },

  /**
   * Mengirim ulang email hasil verifikasi yang gagal (KB-07 / P0-03)
   * @param {string} documentId - Verification Document ID
   */
  retryEmail: async (documentId) => {
    return apiClient(`/verification-documents/${documentId}/retry-email`, {
      method: 'POST',
    });
  },

  /**
   * Menerima atau mengembalikan master fisik mushaf (Admin Penerimaan Naskah)
   * @param {string} registrationId
   * @param {Object} payload - { decision, volume_count, condition, receipt_no, notes }
   */
  receivePhysicalMaster: async (registrationId, payload) => {
    return apiClient(`/registrations/${registrationId}/physical-master/receive`, {
      method: 'POST',
      body: payload,
    });
  },

  /**
   * Mengambil tanda terima penerimaan master fisik
   * @param {string} registrationId
   */
  getRegistrationReceipt: async (registrationId) => {
    return apiClient(`/registrations/${registrationId}/receipt`);
  },

  /**
   * Menugaskan Verifikator dan menerbitkan Nota Dinas oleh Kepala LPMQ
   * @param {string} registrationId
   * @param {Object} payload - { verifier_id, notes }
   */
  /**
   * Menugaskan Verifikator dan menerbitkan Nota Dinas oleh Kepala LPMQ (P0-06)
   * @param {string} registrationId
   * @param {Object} payload - { verifier_id, notes }
   */
  createAssignment: async (registrationId, payload) => {
    return apiClient(`/registrations/${registrationId}/verification-assignments`, {
      method: 'POST',
      body: payload,
    });
  },

  /**
   * Mengambil direktori verifikator aktif beserta beban tugas aktif (P0-02, P0-06)
   * @param {Object} params - { search, status }
   */
  listActiveVerifiers: async (params = {}) => {
    const query = new URLSearchParams();
    if (params.search) query.append('search', params.search);
    query.append('status', params.status || 'ACTIVE');
    const queryString = query.toString();
    const endpoint = queryString ? `/verification-verifiers?${queryString}` : '/verification-verifiers';
    return apiClient(endpoint);
  },

  /**
   * Alias untuk listActiveVerifiers (kompatibilitas mundur)
   */
  getVerifiers: async (params = {}) => {
    return verificationApi.listActiveVerifiers(params);
  },

  /**
   * Mengambil antrean pendaftaran yang master fisiknya sudah diterima namun belum memiliki penugasan (P0-01, P0-06)
   * @param {Object} params - { search, page, limit }
   */
  listAssignmentCandidates: async (params = {}) => {
    const query = new URLSearchParams();
    if (params.search) query.append('search', params.search);
    if (params.page) query.append('page', params.page);
    if (params.limit) query.append('limit', params.limit);

    const queryString = query.toString();
    const endpoint = queryString ? `/verification-assignment-candidates?${queryString}` : '/verification-assignment-candidates';
    return apiClient(endpoint);
  },

  /**
   * Alias untuk listAssignmentCandidates (kompatibilitas mundur)
   */
  listUnassignedRegistrations: async (params = {}) => {
    return verificationApi.listAssignmentCandidates(params);
  },

  /**
   * Mengambil penugasan verifikasi terbaru dari sebuah registration ID
   * @param {string} registrationId
   */
  getLatestAssignment: async (registrationId) => {
    return apiClient(`/registrations/${registrationId}/latest-verification-assignment`);
  },

  /** Nomor disposisi berikutnya untuk pratinjau; tidak mencadangkan nomor resmi. */
  /** Verifikator/tim inti berikutnya sesuai urutan rotasi (null bila roster belum lengkap). */
  getNextCoreTeamSuggestion: async () => {
    return apiClient('/core-teams/next-suggestion');
  },

  getDispositionNumberPreview: async () => {
    return apiClient('/verification-disposition-number-preview');
  },

  /**
   * Mencabut penugasan verifikasi aktif (Kepala LPMQ / Superadmin)
   * @param {string} assignmentId
   * @param {Object} payload - { reason }
   */
  revokeAssignment: async (assignmentId, payload) => {
    return apiClient(`/verification-assignments/${assignmentId}/revoke`, {
      method: 'POST',
      body: payload,
    });
  },

  /**
   * Mengalihkan penugasan verifikasi ke verifikator baru dan menerbitkan Nota Dinas baru
   * @param {string} assignmentId
   * @param {Object} payload - { verifier_id, reason, notes }
   */
  reassignAssignment: async (assignmentId, payload) => {
    return apiClient(`/verification-assignments/${assignmentId}/reassign`, {
      method: 'POST',
      body: payload,
    });
  },

  /**
   * Penimpaan (override) darurat paraf hasil verifikasi oleh Super Admin
   * @param {string} documentId
   * @param {string} reason
   */
  overrideParaf: async (documentId, reason) => {
    return apiClient(`/verification-documents/${encodeURIComponent(documentId)}/paraf-override`, {
      method: 'POST',
      body: { reason },
    });
  },
};

export default verificationApi;
