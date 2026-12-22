import * as complaintService from '../services/complaint.service.js';
import { createCaptcha } from '../services/captcha.service.js';

const handle = (fn) => async (req, res, next) => {
  try { return await fn(req, res); } catch (error) { return next(error); }
};

const noStore = (res) => res.set('Cache-Control', 'no-store');

// ---- Publik ----
export const getReference = handle(async (req, res) => {
  // Kategori dapat diubah admin kapan saja; jangan disimpan lama di cache peramban.
  res.set('Cache-Control', 'no-cache');
  return res.json({ success: true, data: await complaintService.getComplaintReference() });
});

export const getCaptcha = handle((req, res) => {
  noStore(res);
  return res.json({ success: true, data: createCaptcha() });
});

export const createPrintError = handle(async (req, res) => {
  const data = await complaintService.createPrintErrorComplaint(req.body, req.files);
  return res.status(201).json({ success: true, message: 'Pengaduan berhasil dikirim dan diterima oleh sistem.', data });
});

export const createService = handle(async (req, res) => {
  const data = await complaintService.createServiceComplaint(req.body);
  return res.status(201).json({ success: true, message: 'Pengaduan berhasil dikirim dan diterima oleh sistem.', data });
});

export const track = handle(async (req, res) => {
  noStore(res);
  return res.json({ success: true, data: await complaintService.trackComplaint(req.body.kode, req.body.kontak) });
});

export const submitEvidence = handle(async (req, res) => {
  noStore(res);
  const data = await complaintService.submitComplaintEvidence(req.body, req.files);
  return res.status(201).json({ success: true, message: 'Bukti tambahan berhasil dikirim.', data });
});

// ---- Pengelolaan ----
const sendAttachment = (req, res, file) => {
  res.setHeader('Content-Type', file.mime_type);
  res.setHeader('Content-Disposition', `${req.query.download ? 'attachment' : 'inline'}; filename="${encodeURIComponent(file.filename)}"`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.send(file.content);
};

/** Handler yang sama untuk admin (semua data) dan penindaklanjut (hanya yang ditugaskan kepadanya). */
const managementHandlers = (assigneeOf) => ({
  list: handle(async (req, res) => {
    const result = await complaintService.listComplaints(req.query, assigneeOf(req));
    return res.json({ success: true, data: result.data, counts: result.counts, pagination: result.pagination });
  }),
  detail: handle(async (req, res) =>
    res.json({ success: true, data: await complaintService.getComplaintDetail(req.params.id, assigneeOf(req)) })),
  attachment: handle(async (req, res) =>
    sendAttachment(req, res, await complaintService.getComplaintAttachment(req.params.id, req.params.attachmentId, req.user, req, assigneeOf(req)))),
  followUp: handle(async (req, res) => res.status(201).json({
    success: true,
    message: 'Tindak lanjut berhasil disimpan.',
    data: await complaintService.createComplaintFollowUp(req.params.id, req.body, req.file, req.user, req, assigneeOf(req)),
  })),
  requestEvidence: handle(async (req, res) => res.json({
    success: true,
    message: 'Permintaan bukti dikirim kepada pengadu.',
    data: await complaintService.requestComplaintEvidence(req.params.id, req.body, req.user, req, assigneeOf(req)),
  })),
  complete: handle(async (req, res) => res.json({
    success: true,
    message: 'Tindak lanjut aduan diselesaikan.',
    data: await complaintService.completeComplaint(req.params.id, req.body, req.user, req, assigneeOf(req)),
  })),
});

export const admin = managementHandlers(() => null);
export const assigned = managementHandlers((req) => req.user);

export const accept = handle(async (req, res) => res.json({
  success: true,
  message: 'Pengaduan diterima dan masuk ke tab Tindak Lanjut.',
  data: await complaintService.acceptComplaint(req.params.id, req.body, req.user, req),
}));

export const reject = handle(async (req, res) => res.json({
  success: true,
  message: 'Pengaduan ditolak.',
  data: await complaintService.rejectComplaint(req.params.id, req.body, req.user, req),
}));

export const updateStatus = handle(async (req, res) => res.json({
  success: true,
  message: 'Status pengaduan diperbarui.',
  data: await complaintService.updateComplaintStatus(req.params.id, req.body, req.user, req),
}));

export const listCandidates = handle(async (req, res) =>
  res.json({ success: true, data: await complaintService.listAssigneeCandidates(req.params.id) }));

export const assign = handle(async (req, res) => res.json({
  success: true,
  message: 'Penindaklanjut berhasil ditetapkan.',
  data: await complaintService.assignComplaint(req.params.id, req.body, req.user, req),
}));

// ---- Kategori pengaduan (admin) ----
export const listCategories = handle(async (req, res) =>
  res.json({ success: true, data: await complaintService.listComplaintCategories(req.query.type) }));

export const createCategory = handle(async (req, res) => res.status(201).json({
  success: true, message: 'Kategori pengaduan berhasil ditambahkan.',
  data: await complaintService.createComplaintCategory(req.body, req.user, req),
}));

export const updateCategory = handle(async (req, res) => res.json({
  success: true, message: 'Kategori pengaduan berhasil diperbarui.',
  data: await complaintService.updateComplaintCategory(req.params.id, req.body, req.user, req),
}));

export const deleteCategory = handle(async (req, res) => {
  await complaintService.deleteComplaintCategory(req.params.id, req.user, req);
  return res.json({ success: true, message: 'Kategori pengaduan berhasil dihapus.' });
});
