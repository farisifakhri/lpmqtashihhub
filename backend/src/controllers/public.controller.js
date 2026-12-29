import { createHash } from 'node:crypto';
import { prisma } from '../config/database.js';
import { COVER_IMAGE_MIMES, readStoredFile } from '../services/storage.service.js';
import { pendingSurveysForRegistration, registrationsWithPendingSurveys } from '../services/survey.service.js';
import { getPublicLandingStatistics } from '../services/landing-statistics.service.js';
import { kepalaSigner } from '../utils/officials.js';

export const getLandingStatistics = async (req, res, next) => {
  try {
    const stats = await getPublicLandingStatistics();
    res.set('Cache-Control', 'no-cache');
    return res.status(200).json({
      success: true,
      data: stats,
    });
  } catch (error) {
    return next(error);
  }
};

export const searchPublicTashih = async (req, res, next) => {
  try {
    const { category, keyword, page = 1, limit = 5 } = req.query;
    // Kolom teks mengikuti collation case-insensitive yang dipakai skema MySQL aplikasi.
    const contains = { contains: keyword };
    const where = {
      document_type: 'SURAT_TANDA_TASHIH',
      // Hanya STT yang benar-benar sudah diterbitkan. Dokumen revoked/expired tidak
      // memenuhi syarat hasil pencarian publik sebagai STT sah.
      status: 'ISSUED',
      ...(category === 'publisher'
        ? { registration: { publisher: { legal_name: contains } } }
        : category === 'mushaf'
          ? { registration: { OR: [{ title: contains }, { manuscripts: { some: { title: contains } } }] } }
          : { document_no: contains }),
    };
    const [total, documents] = await prisma.$transaction([
      prisma.officialDocument.count({ where }),
      prisma.officialDocument.findMany({
        where,
        orderBy: [{ issued_at: 'desc' }, { document_no: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true, registration_id: true, document_no: true, qr_token: true, status: true, valid_until: true, content_snapshot: true,
          registration: { select: {
            title: true,
            publisher: { select: { legal_name: true } },
            manuscripts: { select: { title: true, variants: { select: { ukuran: true } } } },
            // Pratinjau publik: contoh halaman kiriman penerbit, bukan berkas STT.
            manuscript_files: { where: { type: { in: ['SAMPLE_PAGE_1_5', 'SAMPLE_PAGE'] } }, select: { id: true }, take: 1 },
          } },
        },
      }),
    ]);
    // Token QR = isi label tashih, jadi tautannya ditahan sampai survei penerbit terisi. Pindai QR yang sudah beredar tetap jalan.
    const locked = await registrationsWithPendingSurveys(documents.map((doc) => doc.registration_id));
    res.set('Cache-Control', 'no-store');
    return res.json({ success: true, data: documents.map((doc) => ({
      publisher_name: doc.registration.publisher.legal_name,
      mushaf_name: doc.registration.manuscripts.map((item) => item.title).join(', ') || doc.registration.title,
      description: doc.content_snapshot?.jenis_mushaf || '',
      status: doc.status === 'ISSUED' && doc.valid_until && new Date() > doc.valid_until ? 'EXPIRED' : doc.status,
      document_no: doc.document_no,
      // Halaman yang sama dengan hasil scan QR surat.
      verify_path: locked.has(doc.registration_id) ? null : `/verify-documents/${encodeURIComponent(doc.qr_token)}`,
      tashih_code: null,
      ukuran: [...new Set([
        ...doc.registration.manuscripts.flatMap((item) => item.variants.map((variant) => variant.ukuran)),
        ...(doc.content_snapshot?.sizes_formatted ? [doc.content_snapshot.sizes_formatted] : []),
      ])].join(', '),
      preview_url: doc.registration.manuscript_files.length && !locked.has(doc.registration_id)
        ? `/api/v1/public/verify-document/${encodeURIComponent(doc.qr_token)}/sample-page`
        : null,
    })), pagination: { page, limit, total, total_pages: Math.ceil(total / limit) } });
  } catch (error) { return next(error); }
};

const findPublicDocument = async (token) => {
  const doc = await prisma.officialDocument.findUnique({
    where: { qr_token: token },
    include: {
      registration: {
        include: {
          publisher: { select: { legal_name: true } },
          service_type: { select: { name: true, service_kind: true } },
          manuscript_files: { where: { type: 'COVER' }, orderBy: [{ version: 'desc' }, { created_at: 'desc' }], select: { file_id: true }, take: 1 },
        },
      },
      signatories: {
        select: {
          name_position_snapshot: true,
          signing_status: true,
          signed_at: true,
        },
      },
    },
  });
  return !doc || doc.status === 'DRAFT' || doc.status === 'SIGNED' ? null : doc;
};

const parsed = (json) => (typeof json === 'string' ? JSON.parse(json) : json) || {};
const coverFileId = (doc) => doc.registration.manuscript_files?.[0]?.file_id || parsed(doc.registration.foreign_metadata).cover_file_id || null;

const toPublicData = (doc) => {
  const isExpired = doc.valid_until ? new Date() > new Date(doc.valid_until) : false;
  return {
    document_type: doc.document_type,
    document_no: doc.document_no,
    title: doc.registration.title,
    publisher_name: doc.registration.publisher.legal_name,
    service_name: doc.registration.service_type.name,
    service_kind: doc.registration.service_type.service_kind,
    status: doc.status === 'REVOKED' ? 'REVOKED' : isExpired ? 'EXPIRED' : doc.status,
    issued_at: doc.issued_at,
    valid_until: doc.valid_until,
    is_valid: doc.status === 'ISSUED' && !isExpired,
    signatories: doc.signatories,
    // Daftar signatories juga memuat Pemaraf; yang menetapkan STT hanya Kepala LPMQ.
    // STT dari sistem lama tidak mencatat penandatangannya, bisa jadi pejabat sebelumnya.
    signed_by: isStt(doc) && !parsed(doc.content_snapshot).legacy ? kepalaSigner(parsed(doc.content_snapshot).final_signature?.signed_by).name : null,
    original_file_available: doc.document_type === 'SURAT_TANDA_TASHIH' && Boolean(doc.file_id),
    // Pembanding mushaf di tangan pembaca dengan mushaf yang ditashih: QR di cover bisa saja disalin.
    volumes: (parsed(doc.content_snapshot).stt_volumes || []).map(({ kode, ukuran }) => ({ kode, ukuran })),
    cover_available: isStt(doc) && Boolean(coverFileId(doc)),
  };
};

const notFound = (res, message = 'Dokumen tanda tashih tidak ditemukan atau QR Token tidak valid.') =>
  res.status(404).json({ success: false, message });

// STT terdaftar tetapi arsipnya tidak dapat dipakai: dibedakan dari 404 agar STT asli tidak dicap palsu.
const unavailable = (res, message = 'STT ini terdaftar di LPMQ, tetapi berkas aslinya belum tersedia untuk dicocokkan. Hubungi LPMQ untuk konfirmasi.') =>
  res.status(409).json({ success: false, code: 'STT_ORIGINAL_UNAVAILABLE', message });

const isStt = (doc) => doc?.document_type === 'SURAT_TANDA_TASHIH';

const SAMPLE_UNAVAILABLE_MESSAGE = 'Contoh halaman naskah untuk mushaf ini belum tersedia.';

// Arsip PDF final STT (issue log #40); hanya STT yang dibuka ke publik, dokumen lain tetap metadata saja.
const readOriginalStt = async (doc) => {
  if (!doc.file_id) return null;
  const file = await prisma.storedFile.findUnique({ where: { id: doc.file_id } });
  if (!file || file.mime_type !== 'application/pdf') return null;
  let bytes;
  try { bytes = await readStoredFile(file.id); }
  catch (error) { if (error.statusCode === 404) return null; throw error; }
  if (createHash('sha256').update(bytes).digest('hex') !== file.checksum) {
    console.error(`[STT ${doc.document_no}] Checksum arsip ${file.id} tidak cocok: berkas arsip rusak atau diubah.`);
    return null;
  }
  return { bytes, checksum: file.checksum };
};

export const getOriginalSttFile = async (req, res, next) => {
  try {
    const doc = await findPublicDocument(req.params.token);
    if (!isStt(doc)) return notFound(res);
    // Sama dengan documentPdf: salinan resmi belum boleh beredar sebelum survei wajib penerbit terisi.
    if ((await pendingSurveysForRegistration(doc.registration_id)).length) {
      return unavailable(res, 'Berkas asli STT ini belum dibuka untuk publik.');
    }
    const original = await readOriginalStt(doc);
    if (!original) return unavailable(res);
    const filename = `${(doc.document_no || 'STT').replace(/[^a-zA-Z0-9._-]/g, '_')}.pdf`;
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${filename}"`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    return res.send(original.bytes);
  } catch (error) {
    return next(error);
  }
};

// Pencarian publik menampilkan contoh halaman 1-5 yang diunggah penerbit, bukan STT-nya.
// STT hanya boleh diunduh penerbit lewat portalnya (setelah survei wajib), sehingga
// halaman publik ini tidak menjadi jalan pintas yang melewati survei.
export const getPublicSamplePage = async (req, res, next) => {
  try {
    const doc = await findPublicDocument(req.params.token);
    if (!isStt(doc)) return notFound(res);

    const sample = await prisma.manuscriptFile.findFirst({
      where: { registration_id: doc.registration_id, type: { in: ['SAMPLE_PAGE_1_5', 'SAMPLE_PAGE'] } },
      orderBy: [{ version: 'desc' }, { created_at: 'desc' }],
    });
    if (!sample) return unavailable(res, SAMPLE_UNAVAILABLE_MESSAGE);

    const file = await prisma.storedFile.findUnique({ where: { id: sample.file_id } });
    if (!file || file.mime_type !== 'application/pdf') return unavailable(res, SAMPLE_UNAVAILABLE_MESSAGE);

    let bytes;
    try { bytes = await readStoredFile(file.id); }
    catch (error) {
      if (error.statusCode === 404) return unavailable(res, SAMPLE_UNAVAILABLE_MESSAGE);
      throw error;
    }

    const filename = `Contoh-Halaman-${(doc.document_no || 'Naskah').replace(/[^a-zA-Z0-9._-]/g, '_')}.pdf`;
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${filename}"`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    return res.send(bytes);
  } catch (error) {
    return next(error);
  }
};

// Cover kiriman penerbit, agar pemindai QR dapat mencocokkannya dengan mushaf fisik.
export const getPublicCover = async (req, res, next) => {
  try {
    const doc = await findPublicDocument(req.params.token);
    const fileId = isStt(doc) && coverFileId(doc);
    const file = fileId && await prisma.storedFile.findUnique({ where: { id: fileId } });
    if (!file || !COVER_IMAGE_MIMES.includes(file.mime_type)) return notFound(res, 'Gambar cover mushaf ini belum tersedia.');
    const bytes = await readStoredFile(file.id);
    res.set({ 'Content-Type': file.mime_type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    return res.send(bytes);
  } catch (error) {
    return next(error);
  }
};

export const checkSttFile = async (req, res, next) => {
  try {
    if (!Buffer.isBuffer(req.body) || req.body.length < 5 || req.body.subarray(0, 5).toString() !== '%PDF-') {
      return res.status(400).json({ success: false, message: 'Unggah berkas PDF untuk dibandingkan dengan arsip.' });
    }
    const doc = await findPublicDocument(req.params.token);
    if (!isStt(doc)) return notFound(res);
    const original = await readOriginalStt(doc);
    if (!original) return unavailable(res);
    const matches = createHash('sha256').update(req.body).digest('hex') === original.checksum;
    return res.json({ success: true, data: { ...toPublicData(doc), checked_file_integrity: matches ? 'MATCH' : 'MISMATCH' } });
  } catch (error) {
    return next(error);
  }
};

export const verifyDocumentByQrToken = async (req, res, next) => {
  try {
    const doc = await findPublicDocument(req.params.token);
    if (!doc) return notFound(res);
    // Metadata terbatas yang aman untuk publik (tanpa mengekspos link file privat)
    const publicData = toPublicData(doc);
    return res.status(200).json({
      success: true,
      message: publicData.is_valid ? 'Dokumen aktif dan terdaftar di LPMQ.' : 'Dokumen terdaftar tetapi tidak berlaku.',
      data: publicData,
    });
  } catch (error) {
    return next(error);
  }
};

export default { verifyDocumentByQrToken, getOriginalSttFile, getPublicSamplePage, getPublicCover, checkSttFile, getLandingStatistics, searchPublicTashih };
