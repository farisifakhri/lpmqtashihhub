import test from 'node:test';
import assert from 'node:assert/strict';
import { prisma } from '../../src/config/database.js';
import { searchPublicTashih, getPublicSamplePage, verifyDocumentByQrToken } from '../../src/controllers/public.controller.js';

// Pencarian publik Cek Tanda Tashih memperlihatkan contoh halaman kiriman penerbit.
// Berkas STT tidak boleh ikut terbuka dari sini, agar penerbit tetap mengunduhnya
// lewat portal sesudah mengisi survei wajib.

const mockRes = () => {
  const res = {
    statusCode: 200,
    body: null,
    headers: {},
    sent: null,
    set(value) { Object.assign(res.headers, value); return res; },
    status(code) { res.statusCode = code; return res; },
    json(payload) { res.body = payload; return res; },
    send(payload) { res.sent = payload; return res; },
  };
  return res;
};

const STT_DOC = {
  id: 'doc-1',
  document_no: 'STT/LPMQ/2026/4A943E',
  qr_token: 'token-abc',
  status: 'ISSUED',
  valid_until: null,
  content_snapshot: { jenis_mushaf: 'Mushaf Standar Usmani' },
  document_type: 'SURAT_TANDA_TASHIH',
  registration_id: 'reg-1',
  file_id: 'stt-pdf-file',
};

const withSurveys = (t, surveys) => {
  const original = prisma.survey.findMany;
  prisma.survey.findMany = async () => surveys;
  t.after(() => { prisma.survey.findMany = original; });
};

test('searchPublicTashih: token QR (isi label) ditahan sampai survei penerbit terisi', async (t) => {
  const origTransaction = prisma.$transaction;
  t.after(() => { prisma.$transaction = origTransaction; });
  prisma.$transaction = async () => [1, [{
    ...STT_DOC,
    registration: { title: 'Mushaf', publisher: { legal_name: 'PT A' }, manuscripts: [], manuscript_files: [{ id: 'sample-1' }] },
  }]];
  const cari = async () => {
    const res = mockRes();
    await searchPublicTashih({ query: { category: 'mushaf', keyword: 'x', page: 1, limit: 5 } }, res, (e) => { throw e; });
    return res.body.data[0];
  };
  withSurveys(t, [{ responses: [{ registration_id: 'reg-1' }] }, { responses: [] }]);
  const terkunci = await cari();
  assert.ok(!JSON.stringify(terkunci).includes('token-abc'));
  assert.equal(terkunci.document_no, STT_DOC.document_no, 'STT tetap ditemukan di pencarian');
  prisma.survey.findMany = async () => [{ responses: [{ registration_id: 'reg-1' }] }];
  assert.equal((await cari()).verify_path, '/verify-documents/token-abc');
});

test('searchPublicTashih: preview menunjuk contoh halaman, bukan berkas STT', async (t) => {
  withSurveys(t, []);
  const origTransaction = prisma.$transaction;
  prisma.$transaction = async () => [1, [{
    ...STT_DOC,
    registration: {
      title: "Al-Qur'an Kamil Tajwid Warna",
      publisher: { legal_name: 'Yayasan Permata Hati' },
      manuscripts: [{ title: "Al-Qur'an Kamil Tajwid Warna", variants: [{ ukuran: '29,7x20' }] }],
      manuscript_files: [{ id: 'sample-1' }],
    },
  }]];

  try {
    const res = mockRes();
    await searchPublicTashih({ query: { category: 'mushaf', keyword: 'warna', page: 1, limit: 5 } }, res, (e) => { throw e; });

    const row = res.body.data[0];
    assert.equal(row.preview_url, '/api/v1/public/verify-document/token-abc/sample-page');
    assert.ok(!row.preview_url.endsWith('/file'), 'pratinjau publik tidak boleh menunjuk berkas STT');
    assert.equal(row.verify_path, '/verify-documents/token-abc');
  } finally {
    prisma.$transaction = origTransaction;
  }
});

test('searchPublicTashih: tanpa contoh halaman, pratinjau kosong meski berkas STT ada', async (t) => {
  withSurveys(t, []);
  const origTransaction = prisma.$transaction;
  prisma.$transaction = async () => [1, [{
    ...STT_DOC,
    registration: {
      title: 'Mushaf Tanpa Contoh',
      publisher: { legal_name: 'Penerbit B' },
      manuscripts: [],
      manuscript_files: [],
    },
  }]];

  try {
    const res = mockRes();
    await searchPublicTashih({ query: { category: 'mushaf', keyword: 'x', page: 1, limit: 5 } }, res, (e) => { throw e; });
    assert.equal(res.body.data[0].preview_url, null);
  } finally {
    prisma.$transaction = origTransaction;
  }
});

test('getPublicSamplePage: mencari berkas contoh halaman milik registrasi, bukan file_id STT', async () => {
  const origFindUniqueDoc = prisma.officialDocument.findUnique;
  const origFindFirst = prisma.manuscriptFile?.findFirst;
  const origFindUniqueFile = prisma.storedFile.findUnique;
  let capturedWhere = null;

  prisma.officialDocument.findUnique = async () => ({
    ...STT_DOC,
    registration: { publisher: { legal_name: 'Yayasan Permata Hati' }, service_type: { name: 'Cetak', service_kind: 'CETAK' } },
    signatories: [],
  });
  prisma.manuscriptFile = prisma.manuscriptFile || {};
  prisma.manuscriptFile.findFirst = async ({ where }) => { capturedWhere = where; return null; };
  prisma.storedFile.findUnique = async () => null;

  try {
    const res = mockRes();
    await getPublicSamplePage({ params: { token: 'token-abc' } }, res, (e) => { throw e; });

    assert.equal(capturedWhere.registration_id, 'reg-1');
    assert.deepEqual(capturedWhere.type.in, ['SAMPLE_PAGE_1_5', 'SAMPLE_PAGE']);
    // Tanpa contoh halaman: tidak jatuh kembali ke berkas STT.
    assert.equal(res.statusCode, 409);
    assert.equal(res.sent, null);
    assert.match(res.body.message, /Contoh halaman/);
  } finally {
    prisma.officialDocument.findUnique = origFindUniqueDoc;
    if (origFindFirst) prisma.manuscriptFile.findFirst = origFindFirst;
    prisma.storedFile.findUnique = origFindUniqueFile;
  }
});

test('verifyDocumentByQrToken: penetap STT adalah Kepala LPMQ walau Pemaraf tercatat lebih dulu', async (t) => {
  const original = prisma.officialDocument.findUnique;
  t.after(() => { prisma.officialDocument.findUnique = original; });
  const verify = async (overrides) => {
    prisma.officialDocument.findUnique = async () => ({
      ...STT_DOC,
      registration: { title: 'Mushaf', publisher: { legal_name: 'PT Jaya' }, service_type: { name: 'Mushaf', service_kind: 'BARU' } },
      signatories: [{ name_position_snapshot: 'Budi (Pemaraf)' }, { name_position_snapshot: "Siti (Kepala Lajnah Pentashihan Mushaf Al-Qur'an)" }],
      ...overrides,
    });
    const res = mockRes();
    await verifyDocumentByQrToken({ params: { token: 'token-abc' } }, res, (error) => { throw error; });
    return res.body.data.signed_by;
  };
  assert.equal(await verify({ content_snapshot: { final_signature: { signed_by: { name: 'Siti', nip: '1' } } } }), 'Siti');
  assert.equal(await verify({}), 'Dr. H. Abdul Aziz Sidqi, M.Ag.');
  assert.equal(await verify({ document_type: 'REVISION_RETURN_LETTER' }), null);
});
