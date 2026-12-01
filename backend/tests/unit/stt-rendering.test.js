import test from 'node:test';
import assert from 'node:assert/strict';
import { renderSttPdf, renderDraft, sttVerifyUrl } from '../../src/services/official-document.service.js';
import { resolveHeadSigner, toPublicData, getDocumentQrPng } from '../../src/controllers/public.controller.js';
import { prisma } from '../../src/config/database.js';

test('U-15 / B-09: renderSttPdf generates valid PDF with dynamic placeholders and official clauses', async () => {
  const document = {
    id: 'stt-test-01',
    document_type: 'SURAT_TANDA_TASHIH',
    document_no: 'STT/LPMQ/2026/0001',
    status: 'ISSUED',
    qr_token: '12345678-1234-1234-1234-123456789abc',
    created_at: new Date('2026-10-21T08:00:00Z'),
    issued_at: new Date('2026-10-21T08:00:00Z'),
    valid_until: new Date('2028-10-21T08:00:00Z'),
    content_snapshot: {
      title: 'Mushaf Al-Qur\'an Al-Karim 30 Juz Standar Indonesia',
      publisher: 'PT Pustaka Litera Mulia',
      nomor_naskah: '055/PLM/X/2026',
      tanggal_naskah: '15 Oktober 2026',
      nama_pengirim: 'H. Lukman Hakim',
      ttd_pengirim: 'Direktur Utama',
      jenis_mushaf: 'Mushaf Standar Usmani',
      sizes_formatted: 'A4 (21 x 29.7 cm), B5 (17.5 x 25 cm)',
      oplah_formatted: '10.000 Eksemplar',
      total_oplah: 10000,
    },
  };

  const pdfBytes = await renderSttPdf(document, { draft: false });
  assert.ok(Buffer.isBuffer(pdfBytes));
  assert.equal(pdfBytes.subarray(0, 5).toString(), '%PDF-');
  assert.ok(pdfBytes.length > 5000);

  // Periksa apakah draft mode juga dapat dirender
  const draftBytes = await renderDraft({ ...document, status: 'DRAFT' });
  assert.ok(Buffer.isBuffer(draftBytes));
  assert.equal(draftBytes.subarray(0, 5).toString(), '%PDF-');
});

test('U-15: renderSttPdf throws 422 if unsupported Arabic characters are present in snapshot', async () => {
  const document = {
    id: 'stt-test-02',
    document_type: 'SURAT_TANDA_TASHIH',
    document_no: 'DRAFT-STT-02',
    status: 'DRAFT',
    content_snapshot: {
      title: 'القرآن الكريم',
      publisher: 'PT Penerbit Quran',
    },
  };

  await assert.rejects(
    renderSttPdf(document, { draft: true }),
    error => error.statusCode === 422
  );
});


const returnLetter = notes => ({
  document_type: 'REVISION_RETURN_LETTER',
  document_no: 'SPK/LPMQ/2026/0001',
  version: 1,
  status: 'DRAFT',
  content_snapshot: { title: 'Mushaf', registration_no: 'REG-1', publisher: 'PT A', revision_round: 1, notes },
});

test('renderDraft surat pengembalian menerima catatan multi-baris dan titik tengah', async () => {
  const bytes = await renderDraft(returnLetter('Hasil sidang:\n[Abdul Wahid, Lc · Juz 1]: mrf;g\r\n\tbaris tab'));
  assert.equal(Buffer.from(bytes).subarray(0, 5).toString(), '%PDF-');
});

test('renderDraft surat pengembalian tetap menolak huruf Arab dengan 422', async () => {
  await assert.rejects(renderDraft(returnLetter('Catatan:\nبسم')), error => error.statusCode === 422);
});

test('sttVerifyUrl dan toPublicData memprioritaskan Kepala LPMQ di atas Pemaraf', () => {
  const token = '12345678-1234-1234-1234-123456789abc';
  assert.match(sttVerifyUrl(token), new RegExp(`/verify-documents/${token}$`));

  const doc = {
    document_type: 'SURAT_TANDA_TASHIH',
    document_no: 'STT/LPMQ/2026/001',
    status: 'ISSUED',
    issued_at: new Date('2026-11-01T00:00:00Z'),
    valid_until: new Date('2028-11-01T00:00:00Z'),
    file_id: 'file-1',
    registration: {
      title: 'Mushaf Uji',
      publisher: { legal_name: 'PT Uji' },
      service_type: { name: 'Mushaf Standar Usmani', service_kind: 'REGULAR' },
    },
    signatories: [
      { name_position_snapshot: 'Pemaraf Satu (Pemaraf)', signing_status: 'SIGNED' },
      { name_position_snapshot: "H. Abdul Aziz Sidqi, M.Ag. (Kepala Lajnah Pentashihan Mushaf Al-Qur'an)", signing_status: 'SIGNED' },
    ],
  };

  assert.match(resolveHeadSigner(doc), /Kepala/i);
  const publicData = toPublicData(doc);
  assert.match(publicData.signed_by, /Kepala/i);
  assert.match(publicData.signatories[0].name_position_snapshot, /Kepala/i);
});

test('getDocumentQrPng menghasilkan PNG untuk STT sah dan menolak dokumen tidak berlaku dengan 404', async () => {
  const origFindUnique = prisma.officialDocument.findUnique;
  const makeRes = () => {
    const res = { statusCode: 200, headers: {}, body: null, typeVal: null };
    res.status = (code) => { res.statusCode = code; return res; };
    res.set = (k, v) => { res.headers[k] = v; return res; };
    res.type = (t) => { res.typeVal = t; return res; };
    res.json = (payload) => { res.body = payload; return res; };
    res.send = (payload) => { res.body = payload; return res; };
    return res;
  };

  try {
    prisma.officialDocument.findUnique = async () => ({
      document_type: 'SURAT_TANDA_TASHIH',
      status: 'ISSUED',
      qr_token: '12345678-1234-1234-1234-123456789abc',
      valid_until: new Date(Date.now() + 86400_000),
    });
    const okRes = makeRes();
    await getDocumentQrPng({ params: { token: '12345678-1234-1234-1234-123456789abc' } }, okRes, (e) => { throw e; });
    assert.equal(okRes.statusCode, 200);
    assert.equal(okRes.typeVal, 'png');
    assert.ok(Buffer.isBuffer(okRes.body));
    assert.equal(okRes.body.subarray(0, 4).toString('hex'), '89504e47');

    prisma.officialDocument.findUnique = async () => ({
      document_type: 'SURAT_TANDA_TASHIH',
      status: 'REVOKED',
      qr_token: '12345678-1234-1234-1234-123456789abc',
    });
    const revokedRes = makeRes();
    await getDocumentQrPng({ params: { token: '12345678-1234-1234-1234-123456789abc' } }, revokedRes, (e) => { throw e; });
    assert.equal(revokedRes.statusCode, 404);
  } finally {
    prisma.officialDocument.findUnique = origFindUnique;
  }
});
