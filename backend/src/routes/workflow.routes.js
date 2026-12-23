import express, { Router } from 'express';
import { authenticate } from '../middlewares/auth.middleware.js';
import { authorize } from '../middlewares/rbac.middleware.js';
import { validate } from '../middlewares/validate.middleware.js';
import { emptyAction, confirmPaymentSchema, returnPaymentSchema, paymentQuerySchema, myTasksQuerySchema, assignmentSchema, juzChecklistSchema, reviewSchema, distributorReviewSchema, outgoingDispatchSchema, documentSchema, calendarSchema, revokePentashihAssignmentSchema, submitToTuSchema, parafDocumentSchema, overrideParafSchema, returnDistributionSchema, reassignPemarafSchema, revokeDocumentSchema, sttLabelSchema } from '../validators/workflow.validator.js';
import { updateCalendar, syncNationalHolidays } from '../services/calendar.service.js';
import * as documents from '../services/official-document.service.js';
import * as documentation from '../services/documentation.service.js';
import * as distribution from '../services/distribution.service.js';
import * as payment from '../services/payment.service.js';
import * as notifications from '../services/notification.service.js';
import { getSidebarBadges } from '../services/sidebar-badge.service.js';
import { listPemaraf } from '../services/paraf.service.js';
import { listMyParafQueue } from '../services/paraf-queue.service.js';
import { replyAfterUploadBody } from '../middlewares/upload-reply.middleware.js';
import { upload, MAX_UPLOAD_BYTES, MAX_DOC_BYTES, MAX_APK_BYTES, fieldMaxBytes } from '../services/storage.service.js';
import { readPrivateFile } from '../services/private-file.service.js';
import { uploadRateLimiter } from '../middlewares/rateLimiter.middleware.js';
import { documentationArchiveSchema, printingReportSchema, exemplarReceiptSchema } from '../validators/workflow.validator.js';

const router = Router();
const action = (fn, status = 200) => async (req, res, next) => {
  try { res.status(status).json({ success: true, data: await fn(req) }); } catch (error) { next(error); }
};
router.put('/master/working-days', authenticate, authorize('SUPERADMIN'), validate(calendarSchema), action(req => updateCalendar(req.body.days, req.user)));
router.post('/master/working-days/sync-holidays', authenticate, authorize('SUPERADMIN', 'ADMIN_INTERNAL'), action(req => syncNationalHolidays(req.user, req.body?.year ? Number(req.body.year) : undefined)));
router.get('/notifications', authenticate, authorize('ADMIN_INTERNAL', 'PENERBIT', 'VERIFIKATOR', 'DISTRIBUTOR', 'PENTASHIH', 'DOKUMENTATOR', 'KEPALA_LPMQ', 'SUPERADMIN'), action(req => notifications.listMyNotifications(req.user)));
router.get('/notifications/unread-count', authenticate, authorize('ADMIN_INTERNAL', 'PENERBIT', 'VERIFIKATOR', 'DISTRIBUTOR', 'PENTASHIH', 'DOKUMENTATOR', 'KEPALA_LPMQ', 'SUPERADMIN'), action(req => notifications.countMyUnreadNotifications(req.user)));
// Badge sidebar: jumlah pekerjaan menunggu per menu, dicakup otomatis oleh peran user (semua peran).
router.get('/sidebar-badges', authenticate, action(req => getSidebarBadges(req.user)));
router.patch('/notifications/read-all', authenticate, authorize('ADMIN_INTERNAL', 'PENERBIT', 'VERIFIKATOR', 'DISTRIBUTOR', 'PENTASHIH', 'DOKUMENTATOR', 'KEPALA_LPMQ', 'SUPERADMIN'), action(req => notifications.markAllNotificationsRead(req.user)));
router.patch('/notifications/:id/read', authenticate, authorize('ADMIN_INTERNAL', 'PENERBIT', 'VERIFIKATOR', 'DISTRIBUTOR', 'PENTASHIH', 'DOKUMENTATOR', 'KEPALA_LPMQ', 'SUPERADMIN'), validate(emptyAction), action(req => notifications.markNotificationRead(req.params.id, req.user)));

// Pembayaran & Tagihan PNBP (Epic G: PR-VER-05)
router.get('/payments', authenticate, validate(paymentQuerySchema), action(req => payment.listPayments(req.query, req.user)));
router.get('/payments/:id', authenticate, action(req => payment.getPaymentDetail(req.params.id, req.user)));
router.get('/registrations/:id/payment', authenticate, action(req => payment.getRegistrationPayment(req.params.id, req.user)));
router.post('/registrations/:id/payments', authenticate, authorize('VERIFIKATOR', 'SUPERADMIN'), validate(emptyAction), action(req => payment.createPayment(req.params.id, req.user, req), 201));
router.post('/payments/:id/confirm', authenticate, authorize('PENERBIT'), validate(confirmPaymentSchema), action(req => payment.confirmPayment(req.params.id, req.body, req.user, req)));
router.post('/payments/:id/return', authenticate, authorize('VERIFIKATOR', 'SUPERADMIN'), validate(returnPaymentSchema), action(req => payment.returnPayment(req.params.id, req.body, req.user, req)));
router.patch('/payments/:id/verify', authenticate, authorize('VERIFIKATOR', 'SUPERADMIN'), validate(emptyAction), action(req => payment.verifyPayment(req.params.id, req.user, req)));

router.get('/registrations/:id/assignment-stages', authenticate, authorize('ADMIN_INTERNAL', 'DISTRIBUTOR', 'SUPERADMIN'), action(req => distribution.getAssignmentStages(req.params.id)));
router.get('/registrations/:id/assignment-sla', authenticate, authorize('ADMIN_INTERNAL', 'DISTRIBUTOR', 'SUPERADMIN'), action(req => distribution.getAssignmentSla(req.params.id, req.query, req.user)));
router.post('/registrations/:id/assignments', authenticate, authorize('ADMIN_INTERNAL', 'DISTRIBUTOR', 'SUPERADMIN'), validate(assignmentSchema), action(req => distribution.createAssignments(req.params.id, req.body, req.user), 201));
router.get('/assignments/my-tasks', authenticate, authorize('PENTASHIH', 'SUPERADMIN'), validate(myTasksQuerySchema), action(req => distribution.listMyAssignments(req.user, req.query)));
router.get('/distribution-teams/:id/workload', authenticate, authorize('ADMIN_INTERNAL', 'DISTRIBUTOR', 'SUPERADMIN'), action(req => distribution.workload(req.params.id, req.user)));
router.post('/assignments/:id/review', authenticate, authorize('PENTASHIH', 'SUPERADMIN'), validate(reviewSchema), action(req => distribution.recordReview(req.params.id, req.body, req.user), 201));
router.patch('/assignments/:id/juz/:juzNumber', authenticate, authorize('PENTASHIH', 'SUPERADMIN'), validate(juzChecklistSchema), action(req => distribution.recordJuzChecklist(req.params.id, req.params.juzNumber, req.body, req.user)));
router.post('/assignments/:id/revoke', authenticate, authorize('DISTRIBUTOR', 'SUPERADMIN'), validate(revokePentashihAssignmentSchema), action(req => distribution.revokeAssignment(req.params.id, req.body, req.user, req)));
router.post('/registrations/:id/distribution-review', authenticate, authorize('DISTRIBUTOR', 'SUPERADMIN'), validate(distributorReviewSchema), action(req => distribution.approveDistribution(req.params.id, req.body, req.user)));
// Antrean gabungan keempat alur milik pengguna yang login: Pemaraf -> menunggu parafnya, Kepala -> paraf lengkap
// dan menunggu pengesahannya (akses Pemaraf dipetakan ke KEPALA_LPMQ; peran dibedakan di dalam layanan).
router.get('/paraf/queue', authenticate, authorize('KEPALA_LPMQ'), action(req => listMyParafQueue(req.user)));
router.get('/pemaraf', authenticate, authorize('DISTRIBUTOR', 'VERIFIKATOR', 'ADMIN_INTERNAL', 'DOKUMENTATOR', 'KEPALA_LPMQ', 'SUPERADMIN'), action(() => listPemaraf()));
router.get('/registrations/:id/distribution-review/paraf', authenticate, authorize('DISTRIBUTOR', 'ADMIN_INTERNAL', 'KEPALA_LPMQ', 'SUPERADMIN'), action(req => distribution.getDistributionParaf(req.params.id)));
router.post('/registrations/:id/distribution-review/paraf', authenticate, authorize('KEPALA_LPMQ', 'SUPERADMIN'), validate(emptyAction), action(req => distribution.parafDistribution(req.params.id, req.user, req)));
// Jalur darurat operasional: penimpaan paraf keputusan sidang oleh Kepala LPMQ atau Super Admin
router.post('/registrations/:id/distribution-review/paraf-override', authenticate, authorize('KEPALA_LPMQ', 'SUPERADMIN'), validate(overrideParafSchema), action(req => distribution.overrideDistributionParaf(req.params.id, req.body, req.user, req)));
// Pengesahan Kepala LPMQ setelah seluruh Pemaraf yang ditunjuk memaraf; keputusan baru dijalankan di sini.
router.post('/registrations/:id/distribution-review/approve', authenticate, authorize('KEPALA_LPMQ'), validate(emptyAction), action(req => distribution.headApproveDistribution(req.params.id, req.user, req)));
// D1-14: Pemaraf ditunjuk / Kepala LPMQ yang tidak setuju mengembalikan keputusan ke distributor (alasan wajib).
router.post('/registrations/:id/distribution-review/return', authenticate, authorize('KEPALA_LPMQ'), validate(returnDistributionSchema), action(req => distribution.returnDistributionDecision(req.params.id, req.body, req.user, req)));
// PENERBIT dibatasi lagi di service: hanya pemilik pengajuan yang boleh mengoreksi resi keluarnya sendiri.
router.post('/registrations/:id/outgoing-dispatch', authenticate, authorize('DISTRIBUTOR', 'ADMIN_INTERNAL', 'SUPERADMIN', 'PENERBIT'), validate(outgoingDispatchSchema), action(req => distribution.recordOutgoingDispatch(req.params.id, req.body, req.user, req)));
router.post('/registrations/:id/remind-publisher', authenticate, authorize('DISTRIBUTOR', 'ADMIN_INTERNAL', 'SUPERADMIN'), action(req => distribution.sendPublisherReminder(req.params.id, req.user, req)));
router.post('/registrations/batch-remind-publishers', authenticate, authorize('ADMIN_INTERNAL', 'SUPERADMIN'), action(req => distribution.sendPeriodicReminders(req.user, req.body)));

// Alur Penerbitan STT & Dokumen Resmi
router.post('/registrations/:id/official-documents', authenticate, authorize('ADMIN_INTERNAL', 'DISTRIBUTOR', 'DOKUMENTATOR', 'SUPERADMIN'), validate(documentSchema), action(req => documents.createDocument(req.params.id, req.body, req.user, req), 201));
router.post('/official-documents/:id/submit-to-tu', authenticate, authorize('DISTRIBUTOR', 'DOKUMENTATOR'), validate(submitToTuSchema), action(req => documents.submitToTu(req.params.id, req.body, req.user, req)));
// Penunjukan ulang Pemaraf untuk draf STT (misal bila ada Pemaraf berhalangan sebelum selesai memaraf)
router.post('/official-documents/:id/reassign-pemaraf', authenticate, authorize('DISTRIBUTOR', 'DOKUMENTATOR'), validate(reassignPemarafSchema), action(req => documents.reassignSttPemaraf(req.params.id, req.body, req.user, req)));
// Paraf draf STT: satu paraf oleh akun berperan Pemaraf (akses Pemaraf dipetakan ke KEPALA_LPMQ; layanan menolak selain Pemaraf).
router.post('/official-documents/:id/paraf', authenticate, authorize('KEPALA_LPMQ'), validate(parafDocumentSchema), action(req => documents.parafDocument(req.params.id, req.body, req.user, req)));
// Jalur darurat operasional: penimpaan paraf draf STT oleh Kepala LPMQ (Super Admin hanya memantau)
router.post('/official-documents/:id/paraf-override', authenticate, authorize('KEPALA_LPMQ'), validate(overrideParafSchema), action(req => documents.overrideSttParaf(req.params.id, req.body, req.user, req)));
router.post('/official-documents/:id/sign', authenticate, authorize('KEPALA_LPMQ'), validate(emptyAction), action(req => documents.signDocument(req.params.id, req.user, req)));
router.post('/official-documents/:id/revoke', authenticate, authorize('KEPALA_LPMQ'), validate(revokeDocumentSchema), action(req => documents.revokeDocument(req.params.id, req.body, req.user, req)));

// Halaman Dokumentator & Pengarsipan Fisik (5 Eksemplar & Lokasi Arsip)
router.get('/registrations/:id/documentation', authenticate, authorize('DOKUMENTATOR', 'ADMIN_INTERNAL', 'DISTRIBUTOR', 'KEPALA_LPMQ', 'SUPERADMIN'), action(req => documentation.getDocumentationDetail(req.params.id, req.user)));
router.post('/registrations/:id/documentation', authenticate, authorize('DOKUMENTATOR', 'ADMIN_INTERNAL', 'SUPERADMIN'), validate(documentationArchiveSchema), action(req => documentation.recordDocumentationArchive(req.params.id, req.body, req.user, req)));
router.post('/registrations/:id/exemplar-receipt', authenticate, authorize('DOKUMENTATOR', 'ADMIN_INTERNAL', 'SUPERADMIN'), validate(exemplarReceiptSchema), action(req => documentation.receiveExemplars(req.params.id, req.body, req.user, req)));

// Laporan Realisasi Pencetakan Al-Qur'an oleh Penerbit (U-16 / B-10)
router.get('/registrations/:id/printing-reports', authenticate, authorize('PENERBIT', 'ADMIN_INTERNAL', 'DOKUMENTATOR', 'KEPALA_LPMQ', 'SUPERADMIN'), action(req => documentation.getPrintingReports(req.params.id, req.user)));
router.post('/registrations/:id/printing-reports', authenticate, authorize('PENERBIT', 'ADMIN_INTERNAL', 'SUPERADMIN'), validate(printingReportSchema), action(req => documentation.createPrintingReport(req.params.id, req.body, req.user, req), 201));
router.get('/official-documents/:id/pdf', authenticate, authorize('PENERBIT', 'ADMIN_INTERNAL', 'DISTRIBUTOR', 'DOKUMENTATOR', 'KEPALA_LPMQ', 'SUPERADMIN', 'VERIFIKATOR'), async (req, res, next) => {
  try {
    const document = await documents.getDocument(req.params.id, req.user);
    const bytes = await documents.documentPdf(document, req.user, { forDownload: req.query.download === '1' });
    res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${String(document.document_no || document.document_type || 'dokumen').replace(/[^A-Za-z0-9._-]/g, '-')}.pdf"`, 'Cache-Control': 'private, no-store' });
    res.send(bytes);
  } catch (error) { next(error); }
});

// Label tashih untuk cover mushaf (portrait: punggung, landscape: pojok cover depan)
router.get('/official-documents/:id/label', authenticate, authorize('PENERBIT', 'ADMIN_INTERNAL', 'DISTRIBUTOR', 'DOKUMENTATOR', 'KEPALA_LPMQ', 'SUPERADMIN'), validate(sttLabelSchema), async (req, res, next) => {
  try {
    const document = await documents.getDocument(req.params.id, req.user);
    const bytes = await documents.sttLabelPdf(document, req.user, req.query.bentuk);
    res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="Label-Tashih-${req.query.bentuk}.pdf"`, 'Cache-Control': 'private, no-store' });
    res.send(bytes);
  } catch (error) { next(error); }
});

router.post('/uploads', replyAfterUploadBody, uploadRateLimiter, authenticate, authorize('PENERBIT', 'VERIFIKATOR', 'DOKUMENTATOR', 'PENTASHIH', 'DISTRIBUTOR', 'KEPALA_LPMQ', 'ADMIN_INTERNAL', 'SUPERADMIN'),
  (req, res, next) => {
    const ctype = req.get('content-type')?.split(';')[0]?.toLowerCase();
    const clen = Number(req.get('content-length'));
    let fileLabel = req.get('x-file-label');
    try { fileLabel = fileLabel ? decodeURIComponent(fileLabel) : fileLabel; } catch { /* keep raw value */ }
    const fieldLimit = fieldMaxBytes(fileLabel);
    if (fieldLimit && clen && clen > fieldLimit) {
      return res.status(400).json({
        success: false,
        message: `Berkas '${fileLabel}' melebihi batas ukuran ${fieldLimit / (1024 * 1024)} MB. Harap perkecil ukuran berkas, lalu unggah kembali.`,
      });
    }
    // Pisahkan batas per tipe di parser sebelum ditampung di memori
    if ([
      'application/pdf',
      'application/x-pdf',
      'image/png',
      'image/x-png',
      'image/jpeg',
      'image/jpg',
      'image/pjpeg',
      'image/webp',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ].includes(ctype) || ctype?.startsWith('image/')) {
      if (clen && clen > MAX_DOC_BYTES) {
        return res.status(400).json({
          success: false,
          message: 'Berkas dokumen/gambar melebihi batas ukuran 10 MB. Harap perkecil ukuran berkas, lalu unggah kembali.',
        });
      }
    } else if (['application/vnd.android.package-archive', 'application/octet-stream', 'application/zip', 'application/x-zip-compressed'].includes(ctype)) {
      if (clen && clen > MAX_APK_BYTES) {
        return res.status(400).json({
          success: false,
          message: 'Berkas APK Android melebihi batas ukuran 10 MB. Harap kompres atau gunakan versi yang lebih kecil.',
        });
      }
    }
    next();
  },
  express.raw({
    type: [
      'application/pdf',
      'application/x-pdf',
      'image/png',
      'image/x-png',
      'image/jpeg',
      'image/jpg',
      'image/pjpeg',
      'image/webp',
      'image/*',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.android.package-archive',
      'application/octet-stream',
      'application/zip',
      'application/x-zip-compressed',
    ],
    limit: MAX_UPLOAD_BYTES,
  }),
  action(req => upload(
    req.body,
    req.get('content-type')?.split(';')[0],
    req.user,
    req.get('x-file-name'),
    req.get('x-file-label')
  ), 201));

router.get('/uploads/:id', authenticate, authorize('PENERBIT', 'VERIFIKATOR', 'PENTASHIH', 'DISTRIBUTOR', 'DOKUMENTATOR', 'ADMIN_INTERNAL', 'KEPALA_LPMQ', 'SUPERADMIN'), async (req, res, next) => {
  try {
    const { file, bytes } = await readPrivateFile(req.params.id, req.user);
    const disposition = (req.query.inline === 'true' || req.query.disposition === 'inline') ? 'inline' : 'attachment';
    res.set({
      'Content-Type': file.mime_type,
      'Content-Disposition': `${disposition}; filename="${file.id}"`,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store',
    });
    res.send(bytes);
  } catch (error) { next(error); }
});

export default router;
