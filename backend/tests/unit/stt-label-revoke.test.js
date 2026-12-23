import test from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument } from 'pdf-lib';
import { prisma } from '../../src/config/database.js';
import { revokeDocument, signDocument, sttLabelPdf } from '../../src/services/official-document.service.js';
import { rejectExtensionOfRevokedStt, rejectRevokedStt } from '../../src/services/workflow-utils.js';
import { verifyDocumentByQrToken, getPublicCover } from '../../src/controllers/public.controller.js';

const KEPALA = { id: 'u-kepala', name: 'Kepala LPMQ', roles: ['KEPALA_LPMQ'] };
const PEMARAF = { id: 'u-pemaraf', name: 'Pemaraf', roles: ['PENTASHIH', 'KEPALA_LPMQ'], isPemaraf: true };
const ALASAN = { reason: 'Hasil cetak berbeda dari master yang ditashih.' };

const stt = (extra = {}) => ({
  id: 'doc-1', registration_id: 'reg-1', document_type: 'SURAT_TANDA_TASHIH', document_no: 'STT/LPMQ/2026/ABC123',
  status: 'ISSUED', qr_token: '12345678-1234-1234-1234-123456789abc', valid_until: new Date(Date.now() + 86_400_000),
  content_snapshot: { stt_volumes: [{ kode: 'I1IA42026001', ukuran: 'A4' }, { kode: 'I2IA52026001', ukuran: 'A5' }] },
  ...extra,
});

const withTx = async (doc, run) => {
  const state = { doc, notifications: [], audits: [] };
  const original = prisma.$transaction;
  prisma.$transaction = async (fn) => fn({
    $queryRaw: async () => [],
    registration: { findUnique: async () => ({ id: 'reg-1', title: 'Mushaf Uji', publisher_id: 'pub-1', status: 'COMPLETED' }) },
    officialDocument: {
      findUnique: async () => state.doc && { ...state.doc, signatories: [], registration: {} },
      update: async ({ data }) => { state.doc = { ...state.doc, ...data }; return state.doc; },
    },
    publisher: { findUnique: async () => ({ user_id: 'u-penerbit' }) },
    notification: { create: async ({ data }) => state.notifications.push(data) },
    auditLog: { create: async ({ data }) => state.audits.push(data) },
  });
  try { await run(state); } finally { prisma.$transaction = original; }
};

const publicCall = async (handler, doc) => {
  const original = prisma.officialDocument.findUnique;
  prisma.officialDocument.findUnique = async () => ({
    signatories: [], issued_at: new Date(), file_id: null, ...doc,
    registration: { title: 'Mushaf Uji', publisher: { legal_name: 'PT A' }, service_type: { name: 'Cetak', service_kind: 'CETAK' }, ...doc.registration },
  });
  const res = { statusCode: 200, status(code) { res.statusCode = code; return res; }, json(body) { res.body = body; return res; }, set() { return res; }, send(body) { res.sent = body; return res; } };
  try { await handler({ params: { token: 't' } }, res, (error) => { throw error; }); } finally { prisma.officialDocument.findUnique = original; }
  return res;
};

const withSurveys = async (surveys, run) => {
  const original = prisma.survey.findMany;
  prisma.survey.findMany = async () => surveys.map((responses, i) => ({ id: `s${i}`, name: `Survei ${i}`, status: 'AKTIF', items: [], responses }));
  try { await run(); } finally { prisma.survey.findMany = original; }
};

test('label tashih baru ada setelah STT terbit DAN semua survei penerbit terisi, untuk peran apa pun', async () => {
  const terisi = [{ id: 'r1' }];
  await withSurveys([terisi, []], () => assert.rejects(sttLabelPdf(stt(), 'portrait'), { statusCode: 409, code: 'SURVEY_REQUIRED' }));
  await withSurveys([terisi, terisi], async () => {
    assert.equal((await sttLabelPdf(stt(), 'portrait')).subarray(0, 5).toString(), '%PDF-');
    await assert.rejects(sttLabelPdf(stt({ status: 'SIGNED' }), 'portrait'), { statusCode: 409 });
  });
});

test('label tashih: satu halaman per ukuran, tepat seukuran label', () => withSurveys([], async () => {
  for (const [bentuk, lebar, tinggi] of [['portrait', 22, 32], ['landscape', 42, 22]]) {
    const pdf = await PDFDocument.load(await sttLabelPdf(stt(), bentuk));
    assert.equal(pdf.getPageCount(), 2);
    const { width, height } = pdf.getPage(0).getSize();
    assert.ok(Math.abs(width / 72 * 25.4 - lebar) < 0.05 && Math.abs(height / 72 * 25.4 - tinggi) < 0.05, `${bentuk} ${width}x${height}`);
  }
}));

test('label tashih: STT format lama tanpa kode memakai nomor STT', () => withSurveys([], async () => {
  const pdf = await PDFDocument.load(await sttLabelPdf(stt({ content_snapshot: {} }), 'portrait'));
  assert.equal(pdf.getPageCount(), 1);
}));

test('label tashih ditolak untuk draf, STT dicabut, STT lewat masa berlaku, dan dokumen lain', async () => {
  for (const extra of [{ status: 'DRAFT' }, { status: 'REVOKED' }, { valid_until: new Date(Date.now() - 1000) }, { document_type: 'BERITA_ACARA_TASHIH' }]) {
    await assert.rejects(sttLabelPdf(stt(extra), 'portrait'), { statusCode: 409 });
  }
});

test('cabut STT: status REVOKED, alasan tersimpan, isi STT lama utuh, penerbit diberi tahu, audit tercatat', async () => {
  await withTx(stt(), async (state) => {
    await revokeDocument('doc-1', ALASAN, KEPALA, null);
    assert.equal(state.doc.status, 'REVOKED');
    assert.equal(state.doc.content_snapshot.revocation.reason, ALASAN.reason);
    assert.equal(state.doc.content_snapshot.stt_volumes.length, 2);
    assert.equal(state.notifications[0].user_id, 'u-penerbit');
    assert.match(state.notifications[0].payload.message, /Hasil cetak berbeda/);
    assert.equal(state.audits[0].action, 'REVOKE_OFFICIAL_DOCUMENT');
    // Tidak bisa dicabut dua kali maupun disahkan ulang.
    await assert.rejects(revokeDocument('doc-1', ALASAN, KEPALA, null), { statusCode: 409 });
    await assert.rejects(signDocument('doc-1', KEPALA, null), { statusCode: 409 });
    assert.equal(state.doc.status, 'REVOKED');
  });
});

test('cabut STT hanya oleh Kepala LPMQ dan hanya untuk STT yang sudah terbit', async () => {
  for (const user of [PEMARAF, { id: 'x', roles: ['SUPERADMIN'] }, { id: 'y', roles: ['PENERBIT'] }]) {
    await assert.rejects(async () => revokeDocument('doc-1', ALASAN, user, null), { statusCode: 403 });
  }
  await withTx(stt({ status: 'DRAFT' }), () => assert.rejects(revokeDocument('doc-1', ALASAN, KEPALA, null), { statusCode: 409 }));
  await withTx(stt({ document_type: 'BERITA_ACARA_TASHIH' }), () => assert.rejects(revokeDocument('doc-1', ALASAN, KEPALA, null), { statusCode: 409 }));
  await withTx(null, () => assert.rejects(revokeDocument('doc-1', ALASAN, KEPALA, null), { statusCode: 404 }));
});

test('rejectRevokedStt menolak hanya bila STT terbaru dicabut', async () => {
  const db = (status) => ({ officialDocument: { findFirst: async () => status && { status } } });
  await assert.rejects(rejectRevokedStt(db('REVOKED'), 'reg-1', 'dicabut'), { statusCode: 409 });
  await rejectRevokedStt(db('ISSUED'), 'reg-1', 'dicabut');
  await rejectRevokedStt(db(null), 'reg-1', 'dicabut');
});

test('perpanjangan ditolak bila STT lama atau STT perpanjangan sesudahnya dicabut', async () => {
  const db = (dicabut) => ({
    officialDocument: { findFirst: async ({ where }) => (where.registration_id.in.includes(dicabut) ? { document_no: 'STT/X' } : null) },
    registration: { findMany: async ({ where }) => ({ 'reg-1': [{ id: 'reg-2' }], 'reg-2': [{ id: 'reg-3' }] })[where.previous_registration_id.in[0]] || [] },
  });
  for (const id of ['reg-1', 'reg-3']) await assert.rejects(rejectExtensionOfRevokedStt(db(id), 'reg-1'), { statusCode: 409, message: /Perpanjangan ditolak/ });
  await rejectExtensionOfRevokedStt(db('reg-lain'), 'reg-1');
  await rejectExtensionOfRevokedStt(db('reg-1'), null);
});

test('halaman scan: tiga keadaan STT, kode per ukuran, dan alasan pencabutan tidak bocor ke publik', async () => {
  const data = async (extra) => (await publicCall(verifyDocumentByQrToken, stt(extra))).body.data;
  const aktif = await data({ registration: { foreign_metadata: { cover_file_id: 'cover-1' } } });
  assert.equal(aktif.status, 'ISSUED');
  assert.deepEqual(aktif.volumes[1], { kode: 'I2IA52026001', ukuran: 'A5' });
  assert.equal(aktif.cover_available, true);
  assert.equal((await data({ valid_until: new Date(Date.now() - 1000) })).status, 'EXPIRED');
  const dicabut = await data({ status: 'REVOKED', valid_until: new Date(Date.now() - 1000), content_snapshot: { revocation: { reason: 'rahasia internal' } } });
  assert.equal(dicabut.status, 'REVOKED');
  assert.equal(dicabut.is_valid, false);
  assert.ok(!JSON.stringify(dicabut).includes('rahasia'));
});

test('cover publik: hanya berkas gambar milik STT; berkas lain dan dokumen lain dijawab 404', async () => {
  const original = prisma.storedFile.findUnique;
  prisma.storedFile.findUnique = async () => ({ id: 'cover-1', mime_type: 'application/pdf' });
  const registration = { foreign_metadata: { cover_file_id: 'cover-1' } };
  try {
    assert.equal((await publicCall(getPublicCover, stt({ registration }))).statusCode, 404);
    assert.equal((await publicCall(getPublicCover, stt({ registration, document_type: 'BERITA_ACARA_TASHIH' }))).statusCode, 404);
    assert.equal((await publicCall(getPublicCover, stt())).statusCode, 404);
  } finally { prisma.storedFile.findUnique = original; }
});
