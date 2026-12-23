import { Router } from 'express';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import publicController from '../controllers/public.controller.js';
import { publicVerification, publicVerifiedPdf } from '../services/verification-document-pdf.service.js';
import { openOriginalLetter } from '../services/letter-original.service.js';
import { listPublisherMapPoints, verifyPublisherCertificate } from '../services/publisher-registration.service.js';
import { certificateVerifyUrl } from '../services/publisher-certificate-pdf.service.js';
import QRCode from 'qrcode';
import { getPublicPublisherDirectory } from '../services/publisher.service.js';
import { validate } from '../middlewares/validate.middleware.js';
import { publisherDirectorySchema } from '../validators/publisher.validator.js';
import { listPublicSurveys, getPublicSurveyReport } from '../services/survey.service.js';
import { publicSurveyReportSchema } from '../validators/survey.validator.js';
import { z } from 'zod';

const router = Router();

const qrLimit = rateLimit({ windowMs: 60_000, limit: 30, standardHeaders: 'draft-8', legacyHeaders: false });

// Endpoint verifikasi publik sertifikat penerbit via nomor induk (QR Code)
router.get('/verify-certificate/:nomorInduk', qrLimit, async (req, res, next) => {
  try {
    const { nomorInduk } = req.params;
    const result = await verifyPublisherCertificate(decodeURIComponent(nomorInduk));
    return res.status(200).json({ success: true, ...result });
  } catch (error) {
    return next(error);
  }
});

// Gambar QR sertifikat penerbit (PNG) — hanya untuk sertifikat yang SAH, isinya sama dengan QR di PDF.
router.get('/verify-certificate/:nomorInduk/qr', qrLimit, async (req, res, next) => {
  try {
    const nomor = decodeURIComponent(req.params.nomorInduk).trim();
    const result = await verifyPublisherCertificate(nomor);
    if (!result.valid) return res.status(404).json({ success: false, message: 'QR hanya tersedia untuk sertifikat yang sah.' });
    const png = await QRCode.toBuffer(certificateVerifyUrl(nomor), { margin: 1, width: 240, errorCorrectionLevel: 'M' });
    res.set('Cache-Control', 'no-store').type('png').send(png);
  } catch (error) {
    next(error);
  }
});

// Titik penerbit terverifikasi untuk peta persebaran di landing page (tanpa otentikasi).
const mapLimit = rateLimit({ windowMs: 60_000, limit: 60, standardHeaders: 'draft-8', legacyHeaders: false });
router.get('/publisher-map', mapLimit, async (req, res, next) => {
  try {
    res.set('Cache-Control', 'public, max-age=300');
    res.json({ success: true, data: await listPublisherMapPoints() });
  } catch (error) {
    next(error);
  }
});

// Direktori penerbit terverifikasi untuk halaman Informasi publik (tanpa NPWP/NIB).
router.get('/publisher-directory', mapLimit, validate(publisherDirectorySchema), async (req, res, next) => {
  try {
    const result = await getPublicPublisherDirectory(req.query);
    res.set('Cache-Control', 'public, max-age=300');
    res.json({ success: true, data: result.items, pagination: result.pagination, summary: result.summary });
  } catch (error) {
    next(error);
  }
});

// Hasil survei IKM/IPAK (agregat) untuk halaman Informasi publik.
router.get('/surveys', mapLimit, async (req, res, next) => {
  try {
    res.set('Cache-Control', 'public, max-age=300');
    res.json({ success: true, data: await listPublicSurveys() });
  } catch (error) {
    next(error);
  }
});
router.get('/surveys/:id/report', mapLimit, validate(publicSurveyReportSchema), async (req, res, next) => {
  try {
    res.set('Cache-Control', 'public, max-age=300');
    res.json({ success: true, data: await getPublicSurveyReport(req.params.id, req.query) });
  } catch (error) {
    next(error);
  }
});
// Endpoint agregat statistik publik untuk Tiga Kartu Statistik Landing Page (STT Terbit, Penerbit, Pentashih)
// Hanya mengirimkan angka agregat tanpa mengekspos data pengguna atau detail internal
router.get('/statistics', mapLimit, publicController.getLandingStatistics);
const publicTashihSearchSchema = { query: z.object({
  category: z.enum(['publisher', 'mushaf', 'number']),
  keyword: z.string().trim().min(1).max(120),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(5),
}) };
router.get('/tashih-search', mapLimit, validate(publicTashihSearchSchema), publicController.searchPublicTashih);

// Endpoint verifikasi publik tanpa otentikasi
router.get('/verify-document/:token', qrLimit, publicController.verifyDocumentByQrToken);
// Issue #40: pratinjau/unduh STT asli dan pembandingan PDF kiriman dengan arsip final.
router.get('/verify-document/:token/file', qrLimit, publicController.getOriginalSttFile);
// Pratinjau publik Cek Tanda Tashih: contoh halaman kiriman penerbit, bukan STT.
router.get('/verify-document/:token/sample-page', qrLimit, publicController.getPublicSamplePage);
router.get('/verify-document/:token/cover', qrLimit, publicController.getPublicCover);
router.post('/verify-document/:token/check-file', qrLimit, express.raw({ type: 'application/pdf', limit: '10mb' }), publicController.checkSttFile);
router.get('/verify-internal/:token', qrLimit, async (req, res, next) => {
  try { res.json({ success: true, data: await publicVerification(req.params.token) }); }
  catch (error) { next(error); }
});
const sendPdf = (res, { bytes, filename }) => {
  res.set({
    'Content-Type': 'application/pdf',
    'Content-Disposition': `inline; filename="${filename}"`,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.send(bytes);
};
// QR pada setiap surat membuka surat asli dari sistem.
router.get('/surat/:token', qrLimit, async (req, res, next) => {
  try { sendPdf(res, await openOriginalLetter(req.params.token)); }
  catch (error) { next(error); }
});
router.get('/verify-internal/:token/file', qrLimit, async (req, res, next) => {
  try { sendPdf(res, await publicVerifiedPdf(req.params.token)); }
  catch (error) { next(error); }
});
router.post('/verify-internal/:token/check-file', qrLimit, express.raw({ type: 'application/pdf', limit: '10mb' }), async (req, res, next) => {
  try {
    if (!Buffer.isBuffer(req.body) || req.body.length < 5 || req.body.subarray(0, 5).toString() !== '%PDF-') {
      return res.status(400).json({ success: false, message: 'Unggah berkas PDF untuk dibandingkan dengan arsip.' });
    }
    return res.json({ success: true, data: await publicVerification(req.params.token, req.body) });
  } catch (error) { return next(error); }
});

export default router;
