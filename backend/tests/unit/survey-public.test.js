import 'dotenv/config';
import test from 'node:test';
import assert from 'node:assert/strict';
import { prisma } from '../../src/config/database.js';
import { getPublicSurveyReport, getSurveyReport, listPublicSurveys, listResponses, updateQuestion } from '../../src/services/survey.service.js';
import { publicSurveyReportSchema, surveyReportSchema } from '../../src/validators/survey.validator.js';

const ID = '11111111-1111-4111-8111-111111111111';
const unsurA = { id: 'ua', code: 'A', name: 'Persyaratan', definition: 'Definisi unsur A', sort_order: 1 };
const unsurB = { id: 'ub', code: 'B', name: 'Prosedur', definition: null, sort_order: 2 };
const survey = (status) => ({
  id: ID, name: 'Indeks Persepsi Kualitas Pelayanan', kind: 'IKM', description: null, status, starts_at: null, ends_at: null,
  items: [
    { question_id: 'q1', unsur_id: 'ua', unsur: unsurA, question: { type: 'PILIHAN', text: 'Q1' } },
    { question_id: 'q2', unsur_id: 'ub', unsur: unsurB, question: { type: 'PILIHAN', text: 'Q2' } },
    { question_id: 'q3', unsur_id: 'ub', unsur: unsurB, question: { type: 'ESAI', text: 'Saran' } },
  ],
});

function mockPrisma(status) {
  const originals = { s: prisma.survey.findUnique, a: prisma.surveyAnswer.findMany, r: prisma.surveyResponse.findMany };
  const calls = {};
  prisma.survey.findUnique = async () => survey(status);
  prisma.surveyAnswer.findMany = async (args) => {
    calls.answers = args;
    const resp = { respondent_name: 'Budi Rahasia', submitted_at: new Date() };
    return [
      { response_id: 'r1', question_id: 'q1', value: 4, response: resp },
      { response_id: 'r2', question_id: 'q1', value: 3, response: resp },
      { response_id: 'r1', question_id: 'q2', value: 4, response: resp },
      { response_id: 'r2', question_id: 'q2', value: 2, response: resp },
      { response_id: 'r1', question_id: 'q3', value: null, essay_text: 'esai pribadi', response: resp },
    ];
  };
  prisma.surveyResponse.findMany = async (args) => {
    calls.responses = args;
    return [
      { id: 'r1', respondent_name: 'Budi Rahasia', gender: 'L', age: 35, education: 'S1', occupation: 'SWASTA', is_disabled: true, feedback: 'kritik pribadi' },
      { id: 'r2', respondent_name: 'Siti', gender: 'P', age: 52, education: 'S2', occupation: 'PNS', is_disabled: false, feedback: null },
    ];
  };
  return { calls, restore: () => { prisma.survey.findUnique = originals.s; prisma.surveyAnswer.findMany = originals.a; prisma.surveyResponse.findMany = originals.r; } };
}

test('laporan publik: NRR, jumlah nilai, responden per unsur, IKM terkonversi dan mutu', async () => {
  const { calls, restore } = mockPrisma('AKTIF');
  try {
    const report = await getPublicSurveyReport(ID, { from: '2026-01-01', to: '2026-01-31' });
    assert.equal(report.respondents, 2);
    assert.deepEqual(report.unsur.map((u) => [u.code, u.sum, u.respondents, u.average, u.converted, u.mutu.grade]), [
      ['A', 7, 2, 3.5, 87.5, 'B'],
      ['B', 6, 2, 3, 75, 'C'],
    ]);
    assert.equal(report.average, 3.25);
    assert.equal(report.index, 81.25);
    assert.equal(report.mutu.label, 'Baik');
    assert.equal(report.unsur[0].definition, 'Definisi unsur A'); // definisi unsur tampil di halaman publik
    // rentang tanggal inklusif sampai akhir hari `to`
    assert.equal(calls.responses.where.submitted_at.gte.getDate(), 1);
    assert.equal(calls.responses.where.submitted_at.lte.getHours(), 23);
    assert.deepEqual(calls.answers.where.response, calls.responses.where);
    // kritik & saran hanya untuk SUPERADMIN, tidak ikut ke halaman publik
    assert.equal(report.suggestions, undefined);
    // tidak membocorkan data pribadi maupun isi kritik/saran
    const json = JSON.stringify(report);
    for (const secret of ['Budi Rahasia', 'Siti', 'respondent_name', 'disability', 'kritik pribadi', 'esai pribadi']) assert.ok(!json.includes(secret), secret);
    assert.deepEqual(Object.keys(report.demographics).sort(), ['age', 'education', 'gender', 'occupation']);
    // usia per tahun seperti situs lama, urut naik
    assert.deepEqual(report.demographics.age.map((r) => r.label), ['35 Tahun', '52 Tahun']);
  } finally { restore(); }
});

test('survei DRAFT tidak bisa dibuka publik', async () => {
  const { restore } = mockPrisma('DRAFT');
  try {
    await assert.rejects(getPublicSurveyReport(ID), (err) => err.statusCode === 404 || err.status === 404);
  } finally { restore(); }
});

test('daftar survei publik hanya AKTIF/NONAKTIF', async () => {
  const original = prisma.survey.findMany;
  let captured;
  prisma.survey.findMany = async (args) => { captured = args; return []; };
  try {
    await listPublicSurveys();
    assert.deepEqual(captured.where, { status: { in: ['AKTIF', 'NONAKTIF'] } });
  } finally { prisma.survey.findMany = original; }
});

test('query rentang tanggal divalidasi', () => {
  for (const schema of [publicSurveyReportSchema, surveyReportSchema]) {
    const q = schema.query;
    assert.equal(q.safeParse({ from: '2026-01-01', to: '2026-02-01' }).success, true);
    assert.equal(q.safeParse({ from: '', to: '' }).success, true);
    assert.equal(q.safeParse({ from: '2026-02-01', to: '2026-01-01' }).success, false);
    assert.equal(q.safeParse({ from: '01-01-2026' }).success, false);
    assert.equal(q.safeParse({}).success, true);
  }
});

test('unsur baku: 9 unsur IKM (A–I) dan 12 unsur IPAK (1–10 sistem lama + 2 anti-korupsi)', async () => {
  const { STANDARD_UNSUR } = await import('../../src/services/survey.service.js');
  const ikm = STANDARD_UNSUR.filter((u) => u.kind === 'IKM');
  const ipak = STANDARD_UNSUR.filter((u) => u.kind === 'IPAK');
  assert.deepEqual(ikm.map((u) => u.code), ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I']);
  assert.equal(ikm[0].name, 'Persyaratan Pelayanan Pentashihan');
  assert.equal(ikm[7].name, 'Penanganan Pengaduan, Saran dan Masukan');
  assert.deepEqual(ipak.map((u) => `${u.code} ${u.name}`), [
    '1 Manipulasi Peraturan', '2 Penyalahgunaan Jabatan', '3 Menjual Pengaruh', '4 Transparansi Biaya', '5 Biaya Tambahan',
    '6 Hadiah', '7 Transparansi Pembayaran', '8 Percaloan', '9 Perbuatan Curang', '10 Transaksi Rahasia',
    '11 Transparansi Pelayanan', '12 Integritas Petugas Pelayanan',
  ]);
  assert.equal(new Set(STANDARD_UNSUR.map((u) => u.code)).size, 21); // kode unik (kolom code @unique)
});

test('mutu IPAK memakai label anti korupsi dengan rentang yang sama', async () => {
  const { mutuFor } = await import('../../src/services/survey.service.js');
  // Label IPAK kini disimpan di SurveyKind.mutu_labels (seed migrasi 20261207100000_add_survey_kinds).
  const ipak = { A: 'Bersih dari korupsi', B: 'Cukup bersih dari korupsi', C: 'Kurang bersih dari korupsi', D: 'Tidak bersih dari korupsi' };
  assert.equal(mutuFor(98.48, 'IPAK', null, ipak).label, 'Bersih dari korupsi');
  assert.equal(mutuFor(98.48, 'IPAK', null, ipak).grade, 'A');
  assert.equal(mutuFor(80, 'IPAK', null, ipak).label, 'Cukup bersih dari korupsi');
  assert.equal(mutuFor(91.27).label, 'Sangat Baik');
});

test('survei IPAK baru langsung memuat 10 unsur baku IPAK dengan pertanyaan pertamanya', async () => {
  const { createSurvey } = await import('../../src/services/survey.service.js');
  const original = prisma.$transaction;
  let created;
  const tx = {
    survey: {
      create: async ({ data }) => ({ id: 'sv', ...data, _count: { items: 0, responses: 0 } }),
      findUnique: async () => ({ id: 'sv', kind: 'IPAK', _count: { items: created.length, responses: 0 } }),
    },
    surveyUnsur: {
      findMany: async (args) => {
        assert.deepEqual(args.where, { kind: 'IPAK', is_standard: true, is_archived: false });
        return [
          { id: 'u1', questions: [{ id: 'q1' }] },
          { id: 'u2', questions: [] }, // unsur tanpa pertanyaan dilewati
          { id: 'u3', questions: [{ id: 'q3' }] },
        ];
      },
    },
    surveyItem: { createMany: async ({ data }) => { created = data; } },
    auditLog: { create: async () => ({}) },
  };
  prisma.$transaction = async (fn) => fn(tx);
  try {
    const result = await createSurvey({ name: 'IPAK 2027', kind: 'IPAK' }, { id: 'admin' }, { headers: {}, ip: '127.0.0.1' });
    assert.deepEqual(created, [
      { survey_id: 'sv', unsur_id: 'u1', question_id: 'q1', sort_order: 0 },
      { survey_id: 'sv', unsur_id: 'u3', question_id: 'q3', sort_order: 1 },
    ]);
    assert.equal(result._count.items, 2);
  } finally { prisma.$transaction = original; }
});

test('jawaban Likert 1–5 dikonversi ke 25–100 setara skala 1–4', async () => {
  const opts = (max) => Array.from({ length: max }, (_, i) => ({ value: i + 1 }));
  const u4 = { id: 'u4', code: '1', name: 'Percaloan', definition: null, sort_order: 1 };
  const u5 = { id: 'u5', code: '12', name: 'Integritas Petugas Pelayanan', definition: null, sort_order: 2 };
  const originals = { s: prisma.survey.findUnique, a: prisma.surveyAnswer.findMany, r: prisma.surveyResponse.findMany };
  prisma.survey.findUnique = async () => ({
    id: ID, name: 'IPAK', kind: 'IPAK', status: 'AKTIF',
    items: [
      { question_id: 'q4', unsur_id: 'u4', unsur: u4, question: { type: 'PILIHAN', text: 'Q4', options: opts(4) } },
      { question_id: 'q5', unsur_id: 'u5', unsur: u5, question: { type: 'PILIHAN', text: 'Q5', options: opts(5) } },
    ],
  });
  prisma.surveyAnswer.findMany = async () => [
    { response_id: 'r1', question_id: 'q4', value: 4, response: {} },
    { response_id: 'r1', question_id: 'q5', value: 5, response: {} }, // 5/5 → 100
    { response_id: 'r2', question_id: 'q5', value: 3, response: {} }, // 3/5 → setara 2,5 → 62,5
  ];
  prisma.surveyResponse.findMany = async () => [{ id: 'r1' }, { id: 'r2' }];
  try {
    const report = await getPublicSurveyReport(ID);
    const integritas = report.unsur.find((u) => u.code === '12');
    assert.equal(integritas.scale, 5);
    assert.equal(integritas.average, 4); // NRR pada skala aslinya
    assert.equal(integritas.converted, 81.25); // (100 + 62,5) / 2
    assert.equal(integritas.mutu.label, 'Cukup bersih dari korupsi');
    assert.equal(report.unsur.find((u) => u.code === '1').converted, 100);
    assert.equal(report.index, 90.63);
    assert.equal(report.mutu.label, 'Bersih dari korupsi');
  } finally {
    prisma.survey.findUnique = originals.s; prisma.surveyAnswer.findMany = originals.a; prisma.surveyResponse.findMany = originals.r;
  }
});

test('label mutu kustom dari Super Admin menggantikan label bawaan', async () => {
  const { mutuFor } = await import('../../src/services/survey.service.js');
  const { updateSurveySchema } = await import('../../src/validators/survey.validator.js');
  assert.equal(mutuFor(95, 'IKM', { A: 'Sangat Memuaskan' }).label, 'Sangat Memuaskan');
  assert.equal(mutuFor(80, 'IKM', { A: 'Sangat Memuaskan' }).label, 'Baik'); // huruf lain tetap bawaan
  assert.equal(mutuFor(95, 'IPAK', { A: 'Bebas Korupsi' }).label, 'Bebas Korupsi');
  const parse = (mutu_labels) => updateSurveySchema.body.parse({ mutu_labels }).mutu_labels;
  assert.deepEqual(parse({ A: ' Sangat Memuaskan ', B: '' }), { A: 'Sangat Memuaskan' });
  assert.equal(parse({ A: '', B: '' }), null); // semua kosong = kembali ke bawaan
  assert.equal(updateSurveySchema.body.safeParse({ mutu_labels: { E: 'x' } }).success, false);
  assert.equal(updateSurveySchema.body.safeParse({ mutu_labels: { A: 'x'.repeat(61) } }).success, false);
});

test('laporan Super Admin menyaring responden sesuai rentang tanggal', async () => {
  const { calls, restore } = mockPrisma('AKTIF');
  try {
    const report = await getSurveyReport(ID, { from: '2026-03-02', to: '2026-03-05' });
    assert.equal(calls.responses.where.submitted_at.gte.getDate(), 2);
    assert.equal(calls.responses.where.submitted_at.lte.getDate(), 5);
    assert.equal(calls.responses.where.submitted_at.lte.getHours(), 23);
    assert.deepEqual(calls.answers.where.response, calls.responses.where);
    // kritik & saran tetap tersedia untuk Super Admin (tidak seperti laporan publik)
    assert.deepEqual(report.essays.map((e) => e.text).sort(), ['esai pribadi', 'kritik pribadi']);
  } finally { restore(); }
});

test('tanpa rentang, laporan Super Admin mengambil seluruh periode', async () => {
  const { calls, restore } = mockPrisma('AKTIF');
  try {
    await getSurveyReport(ID);
    assert.equal(calls.responses.where.submitted_at, undefined);
  } finally { restore(); }
});

test('rentang laporan admin divalidasi sama dengan laporan publik', () => {
  assert.equal(publicSurveyReportSchema.query.safeParse({ from: '2026-03-05', to: '2026-03-02' }).success, false);
  assert.equal(publicSurveyReportSchema.query.safeParse({ from: '05-03-2026' }).success, false);
  assert.equal(publicSurveyReportSchema.query.safeParse({}).success, true);
});

test('rincian responden hanya memuat jawaban pertanyaan survei terpilih, urut susunan survei', async () => {
  const originals = {
    s: prisma.survey.findUnique,
    i: prisma.surveyItem.findMany,
    c: prisma.surveyResponse.count,
    r: prisma.surveyResponse.findMany,
  };
  let answerWhere;
  prisma.survey.findUnique = async () => ({ id: ID, name: 'Indeks Kepuasan Masyarakat' });
  // Survei ini memakai q1 dan q2 saja; qX milik survei lain (bank soal dipakai bersama).
  prisma.surveyItem.findMany = async () => [{ question_id: 'q2' }, { question_id: 'q1' }];
  prisma.surveyResponse.count = async () => 1;
  prisma.surveyResponse.findMany = async (args) => {
    answerWhere = args.include.answers.where;
    const ids = args.include.answers.where.question_id.in;
    const semua = [
      { id: 'a1', question_id: 'q1', question: { text: 'Q1' } },
      { id: 'aX', question_id: 'qX', question: { text: 'Pertanyaan survei lain' } },
      { id: 'a2', question_id: 'q2', question: { text: 'Q2' } },
    ];
    return [{ id: 'r1', answers: semua.filter((a) => ids.includes(a.question_id)) }];
  };
  try {
    const res = await listResponses(ID, { page: 1, limit: 20 });
    // Kueri dibatasi ke pertanyaan milik survei ini.
    assert.deepEqual(answerWhere.question_id.in, ['q2', 'q1']);
    const answers = res.items[0].answers;
    assert.equal(answers.length, 2, 'jawaban survei lain tidak boleh ikut');
    assert.equal(answers.some((a) => a.question_id === 'qX'), false);
    // Urutan mengikuti sort_order survei (q2 lebih dulu), bukan urutan pengisian.
    assert.deepEqual(answers.map((a) => a.question_id), ['q2', 'q1']);
  } finally {
    prisma.survey.findUnique = originals.s;
    prisma.surveyItem.findMany = originals.i;
    prisma.surveyResponse.count = originals.c;
    prisma.surveyResponse.findMany = originals.r;
  }
});

test('pertanyaan yang sudah dijawab: isi terkunci, penempatan survei tetap bisa diperbaiki', async () => {
  const asli = { tx: prisma.$transaction, a: prisma.auditLog?.create };
  const soal = {
    id: 'q1', text: 'Pertanyaan asli', type: 'PILIHAN', unsur_id: null,
    options: [{ label: 'Ya', value: 4 }, { label: 'Tidak', value: 1 }],
    _count: { answers: 3 },
  };
  const opsiSama = soal.options.map(({ label, value }) => ({ label, value }));
  let itemDibuat = null;
  let unsurDisimpan;
  const tx = {
    surveyUnsur: { findUnique: async () => ({ id: 'ua' }) },
    surveyQuestion: {
      findUnique: async () => soal,
      update: async ({ data }) => { unsurDisimpan = data.unsur_id; return soal; },
    },
    surveyOption: { deleteMany: async () => { throw new Error('opsi tidak boleh disentuh saat terkunci'); } },
    survey: { findUnique: async () => ({ id: 'sv1' }) },
    surveyItem: { findFirst: async () => null, create: async ({ data }) => { itemDibuat = data; }, updateMany: async () => {} },
    auditLog: { create: async () => {} },
  };
  prisma.$transaction = async (fn) => fn(tx);
  if (prisma.auditLog) prisma.auditLog.create = async () => {};
  const user = { id: 'admin-1', roles: ['SUPERADMIN'] };
  try {
    // Mengubah teks ditolak: jawaban lama harus tetap bermakna sama.
    await assert.rejects(
      () => updateQuestion('q1', { text: 'Teks diubah', type: 'PILIHAN', unsur_id: 'ua', survey_id: null, options: opsiSama }, user, {}),
      (e) => e.statusCode === 409,
    );
    // Mengubah opsi juga ditolak.
    await assert.rejects(
      () => updateQuestion('q1', { text: soal.text, type: 'PILIHAN', unsur_id: 'ua', survey_id: null, options: [{ label: 'Baru', value: 4 }, { label: 'Lain', value: 1 }] }, user, {}),
      (e) => e.statusCode === 409,
    );
    // Memasukkan ke survei dengan isi yang sama: boleh, agar admin yang lupa memilih
    // survei dapat memperbaikinya tanpa menduplikasi pertanyaan.
    await updateQuestion('q1', { text: soal.text, type: 'PILIHAN', unsur_id: 'ua', survey_id: 'sv1', options: opsiSama }, user, {});
    assert.equal(itemDibuat?.survey_id, 'sv1');
    assert.equal(itemDibuat?.question_id, 'q1');
    assert.equal(unsurDisimpan, 'ua');
  } finally {
    prisma.$transaction = asli.tx;
    if (prisma.auditLog && asli.a) prisma.auditLog.create = asli.a;
  }
});
