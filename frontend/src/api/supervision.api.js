import { apiClient } from './client';
import { openProtectedPdf } from './master-request.api';

const enc = encodeURIComponent;
const query = (params = {}) => {
  const search = new URLSearchParams(Object.entries(params).filter(([, value]) => value !== undefined && value !== null && value !== '' && value !== false));
  return search.size ? `?${search}` : '';
};
// Galat ditampilkan oleh pemanggil (ErrorState atau toast useAction), jadi toast bawaan client dimatikan.
const get = (path, params) => apiClient(`${path}${query(params)}`, { silent: true }).then(res => res.data);
const send = (method, path, body = {}) => apiClient(path, { method, body, silent: true }).then(res => res.data);
const activityPath = id => `/kegiatan/${enc(id)}`;
const findingPath = id => `/temuan/${enc(id)}`;

/** Pembinaan pentashihan, pengawasan mushaf, dan temuan. */
export const supervisionApi = {
  listActivities: params => get('/kegiatan', params),
  getActivity: id => get(activityPath(id)),
  options: () => get('/kegiatan/pilihan'),
  summary: kind => get('/kegiatan/ringkasan', { kind }),
  suggestions: () => get('/kegiatan/saran-sasaran'),
  approvals: () => get('/kegiatan/persetujuan'),
  createActivity: data => send('POST', '/kegiatan', data),
  updateActivity: (id, data) => send('PATCH', activityPath(id), data),
  runActivity: (id, action, data) => send('POST', `${activityPath(id)}/aksi/${action}`, data),
  addParticipants: (id, data) => send('POST', `${activityPath(id)}/peserta`, data),
  removeParticipant: (id, participantId) => send('DELETE', `${activityPath(id)}/peserta/${enc(participantId)}`),
  recordAttendance: (id, items) => send('PATCH', `${activityPath(id)}/peserta`, { items }),
  setMaterials: (id, materialIds) => send('PUT', `${activityPath(id)}/materi`, { material_ids: materialIds }),
  addDocumentation: (id, fileIds) => send('POST', `${activityPath(id)}/dokumentasi`, { file_ids: fileIds }),
  removeDocumentation: (id, documentId) => send('DELETE', `${activityPath(id)}/dokumentasi/${enc(documentId)}`),
  saveReport: (id, data) => send('PUT', `${activityPath(id)}/laporan`, data),
  answerInvitation: (id, data) => send('POST', `${activityPath(id)}/undangan`, data),
  openReport: id => openProtectedPdf(`${activityPath(id)}/laporan.pdf`),
  openAssignmentLetter: id => openProtectedPdf(`${activityPath(id)}/surat-tugas.pdf`),

  sendInspection: (activityId, data) => send('POST', `/pengawasan/${enc(activityId)}/pemeriksaan`, data),
  alerts: () => get('/pengawasan/peringatan'),
  map: () => get('/pengawasan/peta'),
  listCompliance: params => get('/kepatuhan-penerbit', params),
  getCompliance: id => get(`/kepatuhan-penerbit/${enc(id)}`),
  coachingHistory: params => get('/riwayat-binaan', params),
  lookupStt: nomor => get('/stt', { nomor }),
  provinces: () => get('/regions/provinces'),

  listMaterials: params => get('/materi', params),
  createMaterial: data => send('POST', '/materi', data),
  withdrawMaterial: id => send('POST', `/materi/${enc(id)}/tarik`),
  listInstruments: () => get('/instrumen'),
  createInstrument: data => send('POST', '/instrumen', data),
  decideInstrument: (id, status) => send('POST', `/instrumen/${enc(id)}/keputusan`, { status }),
  listInventory: params => get('/inventaris-mushaf', params),

  listFindings: params => get('/temuan', params),
  getFinding: id => get(findingPath(id)),
  createFinding: data => send('POST', '/temuan', data),
  runFinding: (id, action, data) => send('POST', `${findingPath(id)}/aksi/${action}`, data),
  addEvidence: (id, fileIds) => send('POST', `${findingPath(id)}/bukti`, { file_ids: fileIds }),
  appointVerifier: (id, userId) => send('POST', `${findingPath(id)}/verifikator`, { user_id: userId }),
  attachCoaching: (id, activityId) => send('POST', `${findingPath(id)}/pembinaan`, { activity_id: activityId }),
  proposeSanction: (id, data) => send('POST', `${findingPath(id)}/sanksi`, data),
  decideSanction: (id, sanctionId, data) => send('POST', `${findingPath(id)}/sanksi/${enc(sanctionId)}/keputusan`, data),
  complaintContext: id => get(`/assigned-complaints/${enc(id)}/temuan`),
  convertComplaint: (id, data) => send('POST', `/assigned-complaints/${enc(id)}/temuan`, data),
  mergeComplaint: (id, findingId) => send('POST', `/assigned-complaints/${enc(id)}/temuan/${enc(findingId)}/gabung`),

  listInvitations: params => get('/publisher/pembinaan', params),
  listPublisherFindings: params => get('/publisher/temuan', params),
  respondFinding: (id, data) => send('POST', `/publisher/temuan/${enc(id)}/tanggapan`, data),
};

/** Rekap pelaporan milik pentashih yang sedang masuk. */
export const tashihRecapApi = {
  list: params => get('/my-tashih-recap', params),
  activities: params => get('/my-tashih-recap/activities', params),
  download: (format, params) => apiClient(`/my-tashih-recap/export${query({ ...params, format })}`, { responseType: 'blob', silent: true }),
};
