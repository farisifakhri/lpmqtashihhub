import { Router } from 'express';
import multer from 'multer';
import * as controller from '../controllers/complaint.controller.js';
import { authenticate } from '../middlewares/auth.middleware.js';
import { authorize } from '../middlewares/rbac.middleware.js';
import { validate } from '../middlewares/validate.middleware.js';
import {
  captchaRateLimiter,
  complaintSubmitRateLimiter,
  complaintTrackRateLimiter,
} from '../middlewares/rateLimiter.middleware.js';
import {
  COMPLAINT_MAX_ERROR_ITEMS,
  COMPLAINT_MAX_EVIDENCE,
  COMPLAINT_MAX_FILE_BYTES,
  acceptComplaintSchema,
  assignComplaintSchema,
  completeComplaintSchema,
  createFollowUpSchema,
  createComplaintCategorySchema,
  createPrintErrorComplaintSchema,
  createServiceComplaintSchema,
  listComplaintCategoriesSchema,
  listComplaintsSchema,
  rejectComplaintSchema,
  requestEvidenceSchema,
  submitEvidenceSchema,
  trackComplaintSchema,
  updateComplaintCategorySchema,
  updateComplaintStatusSchema,
} from '../validators/complaint.validator.js';

const router = Router();

// Berkas ditampung di memori lalu divalidasi berdasarkan isinya (JPG/PNG/PDF, maks. 2 MB) oleh complaint service
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: COMPLAINT_MAX_FILE_BYTES, files: COMPLAINT_MAX_ERROR_ITEMS + 2, fields: 40, fieldSize: 200 * 1024 },
});
const uploadPrintErrorFiles = upload.fields([
  { name: 'gambar_surat_tashih', maxCount: 1 },
  { name: 'gambar_cover', maxCount: 1 },
  { name: 'gambar_kesalahan', maxCount: COMPLAINT_MAX_ERROR_ITEMS },
]);

// ---------------------------------------------------------------------------
// Publik (tanpa login): referensi, CAPTCHA, kirim pengaduan, lacak pengaduan
// ---------------------------------------------------------------------------
router.get('/complaints/reference', controller.getReference);
router.get('/complaints/captcha', captchaRateLimiter, controller.getCaptcha);
router.post(
  '/complaints/print-errors',
  complaintSubmitRateLimiter,
  uploadPrintErrorFiles,
  validate(createPrintErrorComplaintSchema),
  controller.createPrintError
);
router.post(
  '/complaints/services',
  complaintSubmitRateLimiter,
  upload.none(),
  validate(createServiceComplaintSchema),
  controller.createService
);
// POST agar kode dan kontak pengadu tidak tercatat pada URL/log akses
router.post('/complaints/track', complaintTrackRateLimiter, validate(trackComplaintSchema), controller.track);
router.post(
  '/complaints/evidence',
  complaintSubmitRateLimiter,
  upload.array('bukti', COMPLAINT_MAX_EVIDENCE),
  validate(submitEvidenceSchema),
  controller.submitEvidence
);

// ---------------------------------------------------------------------------
// Admin: Helper Admin (ADMIN_INTERNAL) & SUPERADMIN — menu Kelola Landing Page > Pengaduan
// ---------------------------------------------------------------------------
const adminAuth = [authenticate, authorize('ADMIN_INTERNAL', 'SUPERADMIN')];

const managementRoutes = (base, auth, handlers) => {
  router.get(base, ...auth, validate(listComplaintsSchema), handlers.list);
  router.get(`${base}/:id`, ...auth, handlers.detail);
  router.get(`${base}/:id/attachments/:attachmentId`, ...auth, handlers.attachment);
  router.post(`${base}/:id/follow-ups`, ...auth, upload.single('berkas'), validate(createFollowUpSchema), handlers.followUp);
  router.post(`${base}/:id/request-evidence`, ...auth, validate(requestEvidenceSchema), handlers.requestEvidence);
  router.post(`${base}/:id/complete`, ...auth, validate(completeComplaintSchema), handlers.complete);
};

// Kategori pengaduan (Kelola Landing Page > Pengaduan > Kategori Pengaduan)
router.get('/admin/complaint-categories', ...adminAuth, validate(listComplaintCategoriesSchema), controller.listCategories);
router.post('/admin/complaint-categories', ...adminAuth, validate(createComplaintCategorySchema), controller.createCategory);
router.patch('/admin/complaint-categories/:id', ...adminAuth, validate(updateComplaintCategorySchema), controller.updateCategory);
router.delete('/admin/complaint-categories/:id', ...adminAuth, controller.deleteCategory);

managementRoutes('/admin/complaints', adminAuth, controller.admin);
router.post('/admin/complaints/:id/accept', ...adminAuth, validate(acceptComplaintSchema), controller.accept);
router.post('/admin/complaints/:id/reject', ...adminAuth, validate(rejectComplaintSchema), controller.reject);
router.post('/admin/complaints/:id/status', ...adminAuth, validate(updateComplaintStatusSchema), controller.updateStatus);
router.get('/admin/complaints/:id/assignee-candidates', ...adminAuth, controller.listCandidates);
router.post('/admin/complaints/:id/assignees', ...adminAuth, validate(assignComplaintSchema), controller.assign);

// ---------------------------------------------------------------------------
// Penindaklanjut: menu Pengaduan, hanya pengaduan yang ditugaskan kepada pengguna
// ---------------------------------------------------------------------------
managementRoutes(
  '/assigned-complaints',
  [authenticate, authorize('VERIFIKATOR', 'DISTRIBUTOR', 'DOKUMENTATOR', 'PENTASHIH')],
  controller.assigned,
);

export default router;
