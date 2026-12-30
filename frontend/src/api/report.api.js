import apiClient from './client';

const dashboardReportEndpoints = {
  'publisher-registrations': '/reports/publisher-registrations',
  registrations: '/reports/registrations',
  'verification-assignments': '/reports/verification-assignments',
  payments: '/reports/payments',
  'assignments-initial': '/reports/assignments/initial',
  'assignments-revision': '/reports/assignments/revision',
  'assignments-dummy': '/reports/assignments/dummy',
  'pentashih-performance': '/reports/pentashih-performance',
  'pentashih-assignments': '/reports/pentashih-assignments',
  'official-documents': '/reports/official-documents',
  'stt-recap': '/reports/stt-recap',
  'physical-exemplar-receipts': '/reports/physical-exemplar-receipts',
  'coaching-activities': '/reports/coaching-activities',
  'coaching-participants': '/reports/coaching-participants',
  'coaching-materials': '/reports/coaching-materials',
  'supervision-activities': '/reports/supervision-activities',
  'supervision-inspections': '/reports/supervision-inspections',
  'supervision-findings': '/reports/supervision-findings',
  'supervision-sanctions': '/reports/supervision-sanctions',
  'supervision-inventory': '/reports/supervision-inventory',
};

const queryString = (params = {}) => {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') query.set(key, String(value));
  }
  return query.toString();
};

export const reportApi = {
  getUserActivityRoles: async () => apiClient('/reports/user-activity/roles'),

  getUserActivityUsers: async (params = {}, options) => {
    const qs = queryString(params);
    const endpoint = qs ? `/reports/user-activity/users?${qs}` : '/reports/user-activity/users';
    return options ? apiClient(endpoint, options) : apiClient(endpoint);
  },

  getUserActivitySummary: async (params = {}, options) => {
    const qs = queryString(params);
    const endpoint = qs ? `/reports/user-activity/summary?${qs}` : '/reports/user-activity/summary';
    return options ? apiClient(endpoint, options) : apiClient(endpoint);
  },

  getUserActivityDetails: async (params = {}, options) => {
    const qs = queryString(params);
    const endpoint = qs ? `/reports/user-activity/details?${qs}` : '/reports/user-activity/details';
    return options ? apiClient(endpoint, options) : apiClient(endpoint);
  },

  downloadUserActivityReport: async (format, filters = {}) => {
    if (!['xlsx', 'pdf'].includes(format)) throw new Error('Format ekspor tidak didukung.');
    const mimeType = format === 'xlsx'
      ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      : 'application/pdf';
    const qs = queryString({ ...filters, format });
    const response = await apiClient(`/reports/user-activity/export?${qs}`, {
      responseType: 'blob',
      silent: true,
      headers: { Accept: mimeType },
    });
    if (response.type !== mimeType) throw new Error('Server tidak mengembalikan berkas ekspor yang valid.');
    return response;
  },

  /**
   * Mengambil Laporan Kinerja dan Kepatuhan SLA Verifikasi (VER-I06)
   * @param {Object} params
   */
  getVerificationPerformance: async (params = {}) => {
    const query = new URLSearchParams();
    if (params.from) query.append('from', params.from);
    if (params.to) query.append('to', params.to);
    const qs = query.toString();
    const endpoint = qs ? `/reports/verification-performance?${qs}` : '/reports/verification-performance';
    return apiClient(endpoint);
  },

  getDashboardSummary: async (params = {}, options) => {
    const qs = queryString(params);
    const endpoint = qs ? `/reports/dashboard-summary?${qs}` : '/reports/dashboard-summary';
    return options ? apiClient(endpoint, options) : apiClient(endpoint);
  },

  getCoachingDashboardSummary: async (params = {}, options) => {
    const qs = queryString(params);
    const endpoint = qs ? `/reports/coaching-summary?${qs}` : '/reports/coaching-summary';
    return options ? apiClient(endpoint, options) : apiClient(endpoint);
  },

  getSupervisionDashboardSummary: async (params = {}, options) => {
    const qs = queryString(params);
    const endpoint = qs ? `/reports/supervision-summary?${qs}` : '/reports/supervision-summary';
    return options ? apiClient(endpoint, options) : apiClient(endpoint);
  },

  getSlaDashboardSummary: async (params = {}, options) => {
    const qs = queryString(params);
    const endpoint = qs ? `/reports/sla-summary?${qs}` : '/reports/sla-summary';
    return options ? apiClient(endpoint, options) : apiClient(endpoint);
  },

  downloadSlaDashboardReport: async (format, filters = {}) => {
    if (!['xlsx', 'pdf'].includes(format)) throw new Error('Format ekspor tidak didukung.');
    const mimeType = format === 'xlsx'
      ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      : 'application/pdf';
    const qs = queryString({ format, from: filters.from, to: filters.to });
    const response = await apiClient(`/reports/sla-summary/export?${qs}`, {
      responseType: 'blob',
      silent: true,
      headers: { Accept: mimeType },
    });
    if (response.type !== mimeType) throw new Error('Server tidak mengembalikan berkas ekspor yang valid.');
    return response;
  },

  getDashboardReport: async (reportId, params = {}, options) => {
    const endpoint = dashboardReportEndpoints[reportId];
    if (!endpoint) throw new Error('Jenis laporan tidak dikenal.');
    const qs = queryString(params);
    const url = qs ? `${endpoint}?${qs}` : endpoint;
    return options ? apiClient(url, options) : apiClient(url);
  },

  downloadDashboardReport: async (reportId, format, filters = {}) => {
    if (!dashboardReportEndpoints[reportId] || reportId === 'pentashih-assignments') {
      throw new Error('Jenis laporan tidak dikenal.');
    }
    if (!['xlsx', 'pdf'].includes(format)) throw new Error('Format ekspor tidak didukung.');

    const mimeType = format === 'xlsx'
      ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      : 'application/pdf';
    const query = queryString({
      format,
      from: filters.from,
      to: filters.to,
      search: filters.search,
      status: filters.status,
    });
    const response = await apiClient(`/reports/${encodeURIComponent(reportId)}/export?${query}`, {
      responseType: 'blob',
      silent: true,
      headers: { Accept: mimeType },
    });
    if (response.type !== mimeType) throw new Error('Server tidak mengembalikan berkas ekspor yang valid.');
    return response;
  },

  /**
   * Mengambil Timeline Status Naskah Lintas Peran dengan Sanitasi (VER-I05)
   * @param {string} registrationId
   */
  getRegistrationTimeline: async (registrationId) => {
    return apiClient(`/registrations/${registrationId}/timeline`);
  },
};

