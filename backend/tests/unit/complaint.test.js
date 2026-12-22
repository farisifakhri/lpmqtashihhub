import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { prisma } from '../../src/config/database.js';
import {
  CAPTCHA_ALPHABET,
  CAPTCHA_TTL_MS,
  createCaptcha,
  renderCaptchaSvg,
  sealCaptcha,
  verifyCaptcha,
} from '../../src/services/captcha.service.js';
import {
  acceptComplaint,
  assignComplaint,
  completeComplaint,
  complaintActionsFor,
  countAssignedComplaints,
  createComplaintFollowUp,
  createPrintErrorComplaint,
  createServiceComplaint,
  createComplaintCategory,
  deleteComplaintCategory,
  detectComplaintFileType,
  generateComplaintCode,
  getComplaintAttachment,
  getComplaintDetail,
  inspectComplaintFile,
  listComplaints,
  maskName,
  rejectComplaint,
  requestComplaintEvidence,
  submitComplaintEvidence,
  trackComplaint,
  updateComplaintStatus,
} from '../../src/services/complaint.service.js';
import { encryptLegacyReporters, openIdentity, sealIdentity } from '../../src/services/complaint-identity.service.js';
import {
  assignComplaintSchema,
  createFollowUpSchema,
  createPrintErrorComplaintSchema,
  createServiceComplaintSchema,
  rejectComplaintSchema,
  trackComplaintSchema,
  updateComplaintStatusSchema,
} from '../../src/validators/complaint.validator.js';

/** Ganti delegate Prisma sementara selama `fn` berjalan. */
async function withDelegates(delegates, fn) {
  const originals = Object.fromEntries(Object.keys(delegates).map((key) => [key, Object.getOwnPropertyDescriptor(prisma, key)]));
  try {
    for (const [key, value] of Object.entries(delegates)) Object.defineProperty(prisma, key, { configurable: true, value });
    return await fn();
  } finally {
    for (const [key, original] of Object.entries(originals)) {
      if (original) Object.defineProperty(prisma, key, original);
      else delete prisma[key];
    }
  }
}

// Kategori pengaduan di DB (tiruan) — dipakai createServiceComplaint/createPrintErrorComplaint
const CATEGORIES = {
  PELAYANAN: ['Kesalahan penetapan biaya PNBP layanan tashih', 'Pengaduan Lainnya'],
  KESALAHAN_CETAK: ['Kesalahan huruf', 'Kata atau ayat hilang'],
};
Object.defineProperty(prisma, 'complaintCategory', {
  configurable: true,
  value: { findMany: async ({ where }) => CATEGORIES[where.type].map((name) => ({ name })) },
});

const PNG = Buffer.from('89504E470D0A1A0A0000000D49484452000000010000000108060000001F15C4890000000D49444154789C6360000002000105FE02FEA7D5A00000000049454E44AE426082', 'hex');
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(32), Buffer.from([0xff, 0xd9])]);
const file = (buffer, originalname) => ({ buffer, originalname });

/** Ambil jawaban dari token (hanya dapat dilakukan pemegang JWT_SECRET, mis. pengujian). */
function answerOf(token) {
  const { ENV } = globalThis.__complaintEnv;
  const raw = Buffer.from(token, 'base64url');
  const key = crypto.createHash('sha256').update(`complaint-captcha:${ENV.JWT_SECRET}`).digest();
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, raw.subarray(0, 12));
  decipher.setAuthTag(raw.subarray(12, 28));
  return JSON.parse(Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString()).a;
}
globalThis.__complaintEnv = await import('../../src/config/env.js');

const reporter = {
  nama: 'Ahmad Fauzi',
  jenis_kelamin: 'LAKI_LAKI',
  usia: '34',
  alamat: 'Jl. Merdeka No. 1, RT 01/RW 02',
  provinsi_kode: '32',
  kabupaten_kode: '32.73',
  kecamatan_kode: '32.73.01',
  kode_pos: '40151',
  telepon: '081234567890',
  email: 'Ahmad@Example.com',
  pekerjaan: 'Guru',
};

const serviceBody = () => {
  const captcha = createCaptcha();
  return {
    ...reporter,
    nomor_pendaftaran: 'REG-2026-0001',
    penerbit_pendaftar: 'PT Mushaf Nusantara',
    jenis_pengaduan: 'Kesalahan penetapan biaya PNBP layanan tashih',
    deskripsi: 'Biaya PNBP yang ditagihkan tidak sesuai jumlah halaman.',
    captcha_token: captcha.token,
    captcha_jawaban: answerOf(captcha.token).toLowerCase(),
  };
};

// ---------------------------------------------------------------------------
// CAPTCHA
// ---------------------------------------------------------------------------

test('CAPTCHA: jawaban benar diterima sekali, tidak peka huruf besar/kecil', () => {
  const token = sealCaptcha('AB3CD');
  assert.equal(verifyCaptcha(token, ' ab3cd '), true);
  assert.throws(() => verifyCaptcha(token, 'AB3CD'), (err) => err.statusCode === 400 && /sudah dipakai/.test(err.message));
});

test('CAPTCHA: jawaban salah menghanguskan token', () => {
  const token = sealCaptcha('AB3CD');
  assert.throws(() => verifyCaptcha(token, 'XXXXX'), (err) => err.code === 'CAPTCHA_INVALID' && err.errors[0].field === 'captcha_jawaban');
  assert.throws(() => verifyCaptcha(token, 'AB3CD'), /sudah dipakai/);
});

test('CAPTCHA: token kedaluwarsa atau dipalsukan ditolak', () => {
  const old = sealCaptcha('AB3CD', Date.now() - CAPTCHA_TTL_MS - 1000);
  assert.throws(() => verifyCaptcha(old, 'AB3CD'), /kedaluwarsa/);
  const forged = Buffer.from(sealCaptcha('AB3CD'), 'base64url');
  forged[forged.length - 1] ^= 0xff;
  assert.throws(() => verifyCaptcha(forged.toString('base64url'), 'AB3CD'), /tidak valid/);
  assert.throws(() => verifyCaptcha('bukan-token', 'AB3CD'), /tidak valid/);
});

test('CAPTCHA: gambar SVG tidak memuat jawaban sebagai teks dan token tidak membocorkan jawaban', () => {
  const svg = renderCaptchaSvg('AC3EF');
  assert.match(svg, /^<svg /);
  assert.doesNotMatch(svg, /<text|AC3EF/);
  const captcha = createCaptcha();
  const answer = answerOf(captcha.token);
  assert.equal(answer.length, 5);
  assert.ok([...answer].every((char) => CAPTCHA_ALPHABET.includes(char)));
  assert.ok(!Buffer.from(captcha.token, 'base64url').toString('latin1').includes(answer));
  assert.match(captcha.image, /^data:image\/svg\+xml;base64,/);
});

// ---------------------------------------------------------------------------
// Kode, privasi, berkas
// ---------------------------------------------------------------------------

test('kode pengaduan unik per jenis dan sulit ditebak', () => {
  const date = new Date('2026-11-11T03:00:00Z');
  assert.match(generateComplaintCode('KESALAHAN_CETAK', date), /^ADU-KC-20261111-[A-Z2-9]{8}$/);
  assert.match(generateComplaintCode('PELAYANAN', date), /^ADU-PL-20261111-[A-Z2-9]{8}$/);
  const codes = new Set(Array.from({ length: 500 }, () => generateComplaintCode('PELAYANAN', date)));
  assert.equal(codes.size, 500);
});

test('nama pengadu disamarkan untuk pelacakan publik', () => {
  assert.equal(maskName('Ahmad Fauzi'), 'Ah*** Fa***');
  assert.equal(maskName('Al'), 'A***');
  assert.equal(maskName('  Siti  '), 'Si***');
});

test('jenis berkas dikenali dari isinya, bukan dari nama', async () => {
  assert.equal(detectComplaintFileType(PNG), 'image/png');
  assert.equal(detectComplaintFileType(JPG), 'image/jpeg');
  assert.equal(detectComplaintFileType(Buffer.from('%PDF-1.4\n%%EOF')), 'application/pdf');
  assert.equal(detectComplaintFileType(Buffer.from('<html><script>alert(1)</script></html>')), null);

  await assert.rejects(inspectComplaintFile(file(Buffer.from('<svg onload=alert(1)>xxxxxxxx'), 'gambar.png'), 'Cover', 'gambar_cover'),
    (err) => err.statusCode === 400 && /JPG, JPEG, PNG, atau PDF/.test(err.message));
  await assert.rejects(inspectComplaintFile(file(PNG, 'gambar.pdf'), 'Cover', 'gambar_cover'), /ekstensi berkas tidak sesuai/);
  await assert.rejects(inspectComplaintFile(file(Buffer.concat([PNG, Buffer.alloc(2 * 1024 * 1024)]), 'besar.png'), 'Cover', 'gambar_cover'), /melebihi 2 MB/);
  await assert.rejects(inspectComplaintFile(file(Buffer.alloc(0), 'kosong.png'), 'Cover', 'gambar_cover'), /wajib diunggah/);
  const ok = await inspectComplaintFile(file(JPG, 'foto.JPEG'), 'Cover', 'gambar_cover');
  assert.equal(ok.mimeType, 'image/jpeg');
  assert.match(ok.fileHash, /^[a-f0-9]{64}$/);
});

// ---------------------------------------------------------------------------
// Validasi
// ---------------------------------------------------------------------------

test('validasi formulir kesalahan cetak: minimal satu kesalahan, jenis kesalahan dari daftar', () => {
  const base = {
    ...reporter,
    nama_penerbit: 'PT Mushaf',
    nama_mushaf: 'Mushaf 30 Juz',
    nomor_surat_tashih: 'STT-1/2025',
    captcha_token: 'x'.repeat(20),
    captcha_jawaban: 'AB3CD',
  };
  const parsed = createPrintErrorComplaintSchema.body.parse({
    ...base,
    kesalahan: JSON.stringify([{ surah_ayat: 'Al-Fatihah: 1', jenis_kesalahan: 'Kesalahan huruf', deskripsi: 'Huruf ba tertulis ta.' }]),
  });
  assert.equal(parsed.kesalahan.length, 1);
  assert.equal(parsed.usia, 34);
  assert.equal(parsed.email, 'ahmad@example.com');
  assert.throws(() => createPrintErrorComplaintSchema.body.parse({ ...base, kesalahan: '[]' }), /Minimal satu informasi kesalahan/);
  assert.throws(() => createPrintErrorComplaintSchema.body.parse({
    ...base, kesalahan: JSON.stringify([{ surah_ayat: 'X1', jenis_kesalahan: '', deskripsi: 'Deskripsi panjang.' }]),
  }), /Kategori kesalahan wajib dipilih/);
  // Honeypot terisi -> ditolak
  assert.throws(() => createPrintErrorComplaintSchema.body.parse({ ...base, website: 'http://spam', kesalahan: '[]' }));
});

test('validasi formulir pelayanan, pelacakan, dan keputusan', () => {
  const body = serviceBody();
  assert.equal(createServiceComplaintSchema.body.parse(body).jenis_pengaduan, 'Kesalahan penetapan biaya PNBP layanan tashih');
  assert.throws(() => createServiceComplaintSchema.body.parse({ ...body, jenis_pengaduan: ' ' }), /Kategori pengaduan wajib dipilih/);
  assert.throws(() => createServiceComplaintSchema.body.parse({ ...body, usia: '5' }), /minimal 10 tahun/);
  assert.equal(trackComplaintSchema.body.parse({ kode: ' adu-pl-1 ', kontak: '081234567890' }).kode, 'ADU-PL-1');
  assert.throws(() => trackComplaintSchema.body.parse({ kode: 'ADU-PL-1' }), /Email atau nomor telepon wajib diisi/);
  assert.throws(() => rejectComplaintSchema.body.parse({ alasan: 'pendek' }), /minimal 10 karakter/);
  assert.throws(() => updateComplaintStatusSchema.body.parse({ status: 'SELESAI', keterangan: 'langsung selesai' }), /Status tujuan tidak valid/);
});

// ---------------------------------------------------------------------------
// Pengiriman pengaduan
// ---------------------------------------------------------------------------

test('pengaduan pelayanan tersimpan dengan kode unik, status awal, dan riwayat pertama', async () => {
  let saved;
  const sent = [];
  const { emailProvider } = await import('../../src/services/email-provider.service.js');
  const originalSend = emailProvider.sendEmail;
  emailProvider.sendEmail = async (mail) => { sent.push(mail); return { messageId: 'm-1' }; };
  try {
    await withDelegates({
      complaint: {
        create: async ({ data }) => {
          saved = data;
          return { ...data, id: 'c-1', status: 'MENUNGGU_VERIFIKASI', created_at: new Date('2026-11-11T03:00:00Z') };
        },
      },
    }, async () => {
      const result = await createServiceComplaint(serviceBody());
      assert.match(result.kode_pengaduan, /^ADU-PL-\d{8}-[A-Z2-9]{8}$/);
      assert.equal(result.status, 'MENUNGGU_VERIFIKASI');
      assert.equal(result.jenis_pengaduan_label, 'Pengaduan Pelayanan Surat Tanda Tashih/Izin Edar');
    });
  } finally {
    emailProvider.sendEmail = originalSend;
  }
  assert.equal(saved.type, 'PELAYANAN');
  assert.equal(saved.regency_name, 'Kota Bandung');
  // Identitas hanya tersimpan dalam bentuk terenkripsi
  for (const secret of ['Ahmad Fauzi', 'ahmad@example.com', '081234567890', 'Jl. Merdeka']) assert.ok(!JSON.stringify(saved).includes(secret), secret);
  const identity = openIdentity(saved.reporter.create.data);
  assert.deepEqual([identity.reporter_name, identity.email, identity.phone], ['Ahmad Fauzi', 'ahmad@example.com', '081234567890']);
  assert.equal(saved.histories.create.status, 'MENUNGGU_VERIFIKASI');
  assert.equal(sent[0].to, 'ahmad@example.com');
  assert.match(sent[0].payload.message, new RegExp(saved.complaint_code));
});

test('kategori yang tidak ada di daftar admin ditolak sebelum pengaduan disimpan', async () => {
  let called = false;
  await withDelegates({ complaint: { create: async () => { called = true; } } }, async () => {
    await assert.rejects(createServiceComplaint({ ...serviceBody(), jenis_pengaduan: 'Kategori dihapus' }),
      (err) => err.statusCode === 400 && /Kategori pengaduan tidak tersedia/.test(err.message));
  });
  assert.equal(called, false);
});

test('CAPTCHA salah: pengaduan tidak disimpan', async () => {
  let called = false;
  await withDelegates({ complaint: { create: async () => { called = true; } } }, async () => {
    await assert.rejects(createServiceComplaint({ ...serviceBody(), captcha_jawaban: 'ZZZZZ' }), (err) => err.code === 'CAPTCHA_INVALID');
  });
  assert.equal(called, false);
});

test('pengaduan kesalahan cetak: setiap kesalahan wajib bergambar; berkas dibersihkan bila penyimpanan gagal', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'lpmq-complaints-'));
  process.env.COMPLAINT_FILES_DIR = dir;
  const captcha = createCaptcha();
  const body = {
    ...reporter,
    nama_penerbit: 'PT Mushaf',
    nama_mushaf: 'Mushaf 30 Juz',
    nomor_surat_tashih: 'STT-1/2025',
    kesalahan: JSON.stringify([
      { surah_ayat: 'Al-Fatihah: 1', jenis_kesalahan: 'Kesalahan huruf', deskripsi: 'Huruf ba tertulis ta.' },
      { surah_ayat: 'Yasin: 3', jenis_kesalahan: 'Kata atau ayat hilang', deskripsi: 'Ayat ketiga tidak tercetak.' },
    ]),
    captcha_token: captcha.token,
    captcha_jawaban: answerOf(captcha.token),
  };
  const files = {
    gambar_surat_tashih: [file(PNG, 'stt.png')],
    gambar_cover: [file(JPG, 'cover.jpg')],
    gambar_kesalahan: [file(PNG, 'hal1.png')],
  };
  try {
    await assert.rejects(createPrintErrorComplaint(body, files), /setiap informasi kesalahan wajib dilampiri gambar/);

    const captcha2 = createCaptcha();
    const body2 = { ...body, captcha_token: captcha2.token, captcha_jawaban: answerOf(captcha2.token) };
    files.gambar_kesalahan.push(file(PNG, 'hal2.png'));
    await withDelegates({
      $transaction: async () => { throw Object.assign(new Error('DB down'), { statusCode: 503 }); },
    }, () => assert.rejects(createPrintErrorComplaint(body2, files), /DB down/));
    assert.deepEqual(await readdir(dir), []);

    // Berhasil: lampiran sampul + STT di tingkat pengaduan, gambar halaman salah di tiap item
    const captcha3 = createCaptcha();
    const body3 = { ...body, captcha_token: captcha3.token, captcha_jawaban: answerOf(captcha3.token) };
    const created = { complaint: null, items: [] };
    const tx = {
      complaint: { create: async ({ data }) => { created.complaint = data; return { ...data, id: 'c-1', status: 'MENUNGGU_VERIFIKASI', created_at: new Date() }; } },
      complaintErrorItem: { create: async ({ data }) => { created.items.push(data); return data; } },
    };
    const result = await withDelegates({ $transaction: async (fn) => fn(tx) }, () => createPrintErrorComplaint(body3, files));
    assert.match(result.kode_pengaduan, /^ADU-KC-/);
    assert.deepEqual(created.complaint.attachments.create.map((a) => [a.attachment_type, a.mime_type]), [
      ['SURAT_TANDA_TASHIH', 'image/png'], ['COVER_MUSHAF', 'image/jpeg'],
    ]);
    assert.deepEqual(created.items.map((item) => [item.position, item.error_type, item.attachments.create.attachment_type]), [
      [1, 'Kesalahan huruf', 'HALAMAN_SALAH'], [2, 'Kata atau ayat hilang', 'HALAMAN_SALAH'],
    ]);
    // Nama berkas di disk acak (bukan nama asli pengguna)
    const stored = await readdir(dir);
    assert.equal(stored.length, 4);
    assert.ok(stored.every((name) => /^[0-9a-f-]{36}\.(png|jpg)$/.test(name)));
  } finally {
    delete process.env.COMPLAINT_FILES_DIR;
    await rm(dir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// Pelacakan publik
// ---------------------------------------------------------------------------

test('pelacakan tidak membocorkan data pribadi dan hanya menampilkan hasil sesuai status', async () => {
  let query;
  const row = {
    complaint_code: 'ADU-KC-20261111-ABCD2345',
    type: 'KESALAHAN_CETAK',
    status: 'DITOLAK',
    reporter: { data: sealIdentity({ reporter_name: 'Ahmad Fauzi', email: 'ahmad@example.com', phone: '081234567890' }) },
    created_at: new Date('2026-11-11T03:00:00Z'),
    rejection_reason: 'Mushaf bukan terbitan penerbit terdaftar.',
    final_result: null,
    final_explanation: null,
    resolved_on: null,
    histories: [{ status: 'MENUNGGU_VERIFIKASI', note: 'Dikirim', created_at: new Date('2026-11-11T03:00:00Z') }],
  };
  await withDelegates({ complaint: { findUnique: async (args) => { query = args; return row; } } }, async () => {
    const result = await trackComplaint('adu-kc-20261111-abcd2345', ' Ahmad@Example.com ');
    assert.equal(query.where.complaint_code, 'ADU-KC-20261111-ABCD2345');
    assert.equal(result.nama_pengadu, 'Ah*** Fa***');
    assert.equal(result.alasan_penolakan, row.rejection_reason);
    assert.equal(result.hasil_penanganan, null);
    const json = JSON.stringify(result);
    for (const secret of ['Ahmad Fauzi', 'email', 'phone', 'address', 'changed_by']) assert.ok(!json.includes(secret), secret);
  });
  for (const field of ['attachments', 'decided_by', 'assignees']) assert.equal(query.select[field], undefined);
  assert.deepEqual(Object.keys(query.select.histories.select), ['status', 'note', 'created_at']);

  // Kontak salah dan kode salah memberi jawaban yang sama persis
  const messages = [];
  const attempt = (found, contact) => withDelegates({ complaint: { findUnique: async () => found } }, () =>
    assert.rejects(trackComplaint(row.complaint_code, contact), (err) => { messages.push(err.message); return err.statusCode === 404; }));
  await attempt(null, 'ahmad@example.com');
  for (const contact of ['orang@lain.com', '081299999999', '', undefined]) await attempt(row, contact);
  assert.equal(new Set(messages).size, 1);
  for (const contact of ['+62 812-3456-7890', '0812 3456 7890']) {
    await withDelegates({ complaint: { findUnique: async () => row } }, () => trackComplaint(row.complaint_code, contact));
  }
});

// ---------------------------------------------------------------------------
// Admin: alur status
// ---------------------------------------------------------------------------

test('aksi mengikuti status, peran, dan adanya tindak lanjut', () => {
  assert.deepEqual(complaintActionsFor('MENUNGGU_VERIFIKASI'), ['TERIMA', 'TOLAK']);
  assert.deepEqual(complaintActionsFor('MENUNGGU_TINDAK_LANJUT'), ['PILIH_PENINDAKLANJUT', 'TINDAK_LANJUT', 'DALAM_PROSES']);
  assert.deepEqual(complaintActionsFor('DALAM_PROSES', { followUpCount: 1 }), ['PILIH_PENINDAKLANJUT', 'TINDAK_LANJUT', 'SELESAIKAN', 'MENUNGGU_TINDAK_LANJUT']);
  assert.deepEqual(complaintActionsFor('MENUNGGU_TINDAK_LANJUT', { assigned: true }), ['TINDAK_LANJUT']);
  assert.deepEqual(complaintActionsFor('MENUNGGU_TINDAK_LANJUT', { assigned: true, followUpCount: 2 }), ['TINDAK_LANJUT', 'SELESAIKAN']);
  assert.deepEqual(complaintActionsFor('MENUNGGU_VERIFIKASI', { assigned: true }), []);
  for (const status of ['DITOLAK', 'SELESAI']) assert.deepEqual(complaintActionsFor(status), []);
  const print = { type: 'KESALAHAN_CETAK' };
  assert.deepEqual(complaintActionsFor('MENUNGGU_VERIFIKASI', print), ['TERIMA', 'TOLAK', 'MINTA_BUKTI']);
  assert.deepEqual(complaintActionsFor('DALAM_PROSES', { ...print, assigned: true }), ['TINDAK_LANJUT', 'MINTA_BUKTI']);
  assert.deepEqual(complaintActionsFor('BUTUH_BUKTI', print), ['TERIMA', 'TOLAK']);
  assert.deepEqual(complaintActionsFor('BUTUH_BUKTI', { ...print, accepted: true }), ['MENUNGGU_TINDAK_LANJUT']);
  assert.deepEqual(complaintActionsFor('BUTUH_BUKTI', { ...print, accepted: true, assigned: true }), []);
});

/** Delegate Prisma tiruan untuk satu pengaduan yang statusnya bisa berubah. */
function fakeStore(initial) {
  const state = { row: { ...initial }, histories: [], audits: [], followUps: [], attachments: [], assignees: [] };
  const detail = () => ({
    ...state.row, attachments: state.attachments, error_items: [], histories: state.histories, follow_ups: state.followUps,
    assignees: state.assignees.map((id) => ({ user: { id, name: id } })),
  });
  const complaint = {
    findUnique: async () => detail(),
    // Menerapkan cakupan penindaklanjut seperti database
    findFirst: async ({ where }) => (!where.assignees || state.assignees.includes(where.assignees.some.user_id) ? detail() : null),
    updateMany: async ({ where, data }) => {
      if (!where.status.in.includes(state.row.status)) return { count: 0 };
      Object.assign(state.row, data);
      return { count: 1 };
    },
  };
  const complaintFollowUp = {
    count: async () => state.followUps.length,
    create: async ({ data }) => { const row = { id: `f-${state.followUps.length + 1}`, ...data }; state.followUps.push(row); return row; },
  };
  const tx = {
    complaint,
    complaintFollowUp,
    complaintStatusHistory: { create: async ({ data }) => state.histories.push(data) },
    complaintAttachment: {
      create: async ({ data }) => { state.attachments.push(data); return data; },
      createMany: async ({ data }) => { state.attachments.push(...data); },
    },
    notification: { createMany: async ({ data }) => { state.notified = data.map((item) => item.user_id); } },
    complaintAssignee: {
      deleteMany: async ({ where }) => { state.assignees = state.assignees.filter((id) => where.user_id.notIn.includes(id)); },
      createMany: async ({ data }) => { state.assignees = [...new Set([...state.assignees, ...data.map((item) => item.user_id)])]; },
    },
    auditLog: { create: async ({ data }) => state.audits.push(data) },
  };
  return { state, tx, delegates: { complaint, complaintFollowUp, $transaction: async (fn) => fn(tx) } };
}

const admin = { id: 'admin-1', roles: ['ADMIN_INTERNAL'] };
const pending = {
  id: 'c-1',
  complaint_code: 'ADU-PL-20261111-ABCD2345',
  type: 'PELAYANAN',
  status: 'MENUNGGU_VERIFIKASI',
  reporter_name: 'Ahmad',
  email: 'ahmad@example.com',
  phone: '081234567890',
  decided_at: null,
  created_at: new Date('2026-11-01T03:00:00Z'),
};

const officer = { id: 'ver-1', roles: ['VERIFIKATOR'] };
const followUp = { tindak_lanjut: 'Biaya PNBP sudah dikoreksi.' };

test('alur lengkap: terima -> pilih penindaklanjut -> tindak lanjut -> selesai', async () => {
  const { state, delegates } = fakeStore(pending);
  let candidateWhere;
  delegates.user = { count: async ({ where }) => { candidateWhere = where; return where.id.in.filter((id) => id !== 'penerbit-1').length; } };
  await withDelegates(delegates, async () => {
    await assert.rejects(assignComplaint('c-1', { user_ids: ['ver-1'] }, admin), (err) => err.statusCode === 409);
    const accepted = await acceptComplaint('c-1', { catatan: '' }, admin);
    assert.equal(accepted.status, 'MENUNGGU_TINDAK_LANJUT');
    assert.equal(state.row.decided_by_id, 'admin-1');
    await assert.rejects(rejectComplaint('c-1', { alasan: 'Sudah terlanjur diterima' }, admin), (err) => err.statusCode === 409);

    // Belum ditugaskan: tidak dapat melihat maupun menindaklanjuti
    for (const call of [
      () => getComplaintDetail('c-1', officer),
      () => getComplaintAttachment('c-1', 'a-1', officer, undefined, officer),
      () => createComplaintFollowUp('c-1', followUp, undefined, officer, undefined, officer),
      () => completeComplaint('c-1', {}, officer, undefined, officer),
    ]) await assert.rejects(call(), (err) => err.statusCode === 404);

    await assert.rejects(assignComplaint('c-1', { user_ids: ['ver-1', 'penerbit-1'] }, admin), (err) => err.statusCode === 400);
    await assignComplaint('c-1', { user_ids: ['dok-1'] }, admin);
    const assigned = await assignComplaint('c-1', { user_ids: ['ver-1'] }, admin);
    assert.deepEqual(assigned.assignees.map((user) => user.id), ['ver-1']);
    assert.deepEqual(candidateWhere.roles.some.role.code.in, ['VERIFIKATOR', 'DISTRIBUTOR', 'DOKUMENTATOR']);

    await assert.rejects(completeComplaint('c-1', {}, officer, undefined, officer), /Isi tindak lanjut terlebih dahulu/);
    const followed = await createComplaintFollowUp('c-1', followUp, undefined, officer, undefined, officer);
    assert.equal(followed.status, 'MENUNGGU_TINDAK_LANJUT');
    assert.deepEqual(followed.allowed_actions, ['TINDAK_LANJUT', 'SELESAIKAN']);
    const done = await completeComplaint('c-1', {}, officer, undefined, officer);
    assert.equal(done.status, 'SELESAI');
    assert.deepEqual(done.allowed_actions, []);
    await assert.rejects(createComplaintFollowUp('c-1', followUp, undefined, admin), (err) => err.statusCode === 409);
  });
  assert.equal(state.row.final_report_by_id, 'ver-1');
  assert.deepEqual(state.histories.map((h) => h.status), ['DITERIMA', 'MENUNGGU_TINDAK_LANJUT', 'SELESAI']);
  // Isi tindak lanjut tidak masuk ke data yang dapat dilacak publik
  assert.ok(!JSON.stringify([state.histories, state.row.final_explanation]).includes(followUp.tindak_lanjut));
  assert.deepEqual(state.audits.map((a) => a.action), [
    'COMPLAINT_ACCEPTED', 'COMPLAINT_ASSIGNED', 'COMPLAINT_ASSIGNED', 'COMPLAINT_FOLLOW_UP_SUBMITTED', 'COMPLAINT_COMPLETED',
  ]);
});

test('admin dapat memindahkan aduan antara Tindak Lanjut dan Dalam Proses', async () => {
  const { state, delegates } = fakeStore({ ...pending, status: 'MENUNGGU_TINDAK_LANJUT' });
  await withDelegates(delegates, async () => {
    await updateComplaintStatus('c-1', { status: 'DALAM_PROSES', keterangan: 'Sedang diproses.' }, admin);
    await updateComplaintStatus('c-1', { status: 'MENUNGGU_TINDAK_LANJUT', keterangan: 'Perlu tindak lanjut.' }, admin);
  });
  assert.deepEqual(state.histories.map((h) => h.status), ['DALAM_PROSES', 'MENUNGGU_TINDAK_LANJUT']);
});

test('penolakan menyimpan alasan, admin, waktu, dan riwayat', async () => {
  const { state, delegates } = fakeStore(pending);
  await withDelegates(delegates, async () => {
    const rejected = await rejectComplaint('c-1', { alasan: 'Nomor pendaftaran tidak ditemukan.' }, admin);
    assert.equal(rejected.status, 'DITOLAK');
    assert.deepEqual(rejected.allowed_actions, []);
    await assert.rejects(acceptComplaint('c-1', {}, admin), (err) => err.statusCode === 409);
  });
  assert.equal(state.row.rejection_reason, 'Nomor pendaftaran tidak ditemukan.');
  assert.equal(state.row.decided_by_id, 'admin-1');
  assert.deepEqual(state.histories, [{ complaint_id: 'c-1', status: 'DITOLAK', note: 'Nomor pendaftaran tidak ditemukan.', changed_by_id: 'admin-1' }]);
});

test('daftar admin difilter per jenis dan menghitung jumlah per status', async () => {
  await withDelegates({
    complaint: {
      count: async ({ where }) => {
        assert.equal(where.type, 'KESALAHAN_CETAK');
        assert.equal(where.status, 'DITERIMA');
        assert.ok(where.OR.some((clause) => clause.mushaf_name));
        assert.deepEqual(where.OR.find((clause) => clause.id).id.in, ['c-9']);
        return 1;
      },
      findMany: async ({ skip, take, select }) => {
        // Pencarian pada identitas terenkripsi: dibaca tanpa halaman, lalu dicocokkan
        if (!select.complaint_code) return [{ id: 'c-9', reporter: { data: sealIdentity({ reporter_name: 'Siti Mushaf' }) } }, { id: 'c-8', reporter_name: 'Budi' }];
        assert.equal(skip, 25);
        assert.equal(take, 25);
        return [{ id: 'c-1', status: 'DITERIMA' }];
      },
      groupBy: async ({ where }) => {
        assert.deepEqual(where, { type: 'KESALAHAN_CETAK' });
        return [{ status: 'MENUNGGU_VERIFIKASI', _count: { _all: 4 } }, { status: 'DITERIMA', _count: { _all: 1 } }];
      },
    },
  }, async () => {
    const result = await listComplaints({ type: 'KESALAHAN_CETAK', page: 2, limit: 25, status: 'DITERIMA', search: 'Mushaf' });
    assert.equal(result.counts.MENUNGGU_VERIFIKASI, 4);
    assert.equal(result.counts.SELESAI, 0);
    assert.deepEqual(result.data[0].allowed_actions, ['MENUNGGU_TINDAK_LANJUT']);
    assert.deepEqual(result.pagination, { page: 2, limit: 25, total: 1, totalPages: 1 });
  });
});

// ---------------------------------------------------------------------------
// Penindaklanjut
// ---------------------------------------------------------------------------

const pentashih = { id: 'tashih-1', roles: ['PENTASHIH'] };
const printOpen = { ...pending, complaint_code: 'ADU-KC-20261111-ABCD2345', type: 'KESALAHAN_CETAK', status: 'MENUNGGU_TINDAK_LANJUT' };
const PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF');

test('penindaklanjut kesalahan cetak hanya dari pentashih', async () => {
  const { delegates } = fakeStore(printOpen);
  let where;
  delegates.user = { count: async (args) => { where = args.where; return 1; } };
  await withDelegates(delegates, () => assignComplaint('c-1', { user_ids: ['tashih-1'] }, admin));
  assert.deepEqual(where.roles.some.role.code.in, ['PENTASHIH']);
  assert.equal(where.status, 'ACTIVE');
});

test('lampiran tindak lanjut: hanya PDF, hanya kesalahan cetak, dibersihkan bila penyimpanan gagal', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'lpmq-follow-ups-'));
  process.env.COMPLAINT_FILES_DIR = dir;
  const { state, delegates, tx } = fakeStore(printOpen);
  state.assignees = ['tashih-1'];
  const send = (upload) => createComplaintFollowUp('c-1', followUp, upload, pentashih, undefined, pentashih);
  try {
    await withDelegates(delegates, async () => {
      await assert.rejects(send(file(PNG, 'hasil.pdf')), (err) => err.statusCode === 400 && /harus PDF/.test(err.message));
      const create = tx.complaintFollowUp.create;
      tx.complaintFollowUp.create = async () => { throw new Error('DB down'); };
      await assert.rejects(send(file(PDF, 'hasil.pdf')), /DB down/);
      assert.deepEqual(await readdir(dir), []);
      tx.complaintFollowUp.create = create;
      await send(file(PDF, 'hasil.pdf'));
      await send(undefined);
    });
    assert.equal(state.followUps.length, 2);
    assert.deepEqual(state.attachments.map((a) => [a.attachment_type, a.follow_up_id]), [['TINDAK_LANJUT', 'f-1']]);
    const service = fakeStore({ ...pending, status: 'MENUNGGU_TINDAK_LANJUT' });
    await withDelegates(service.delegates, () => assert.rejects(createComplaintFollowUp('c-1', followUp, file(PDF, 'a.pdf'), admin), /hanya menerima tindak lanjut berupa teks/));
    assert.equal((await readdir(dir)).length, 1);
  } finally {
    delete process.env.COMPLAINT_FILES_DIR;
    await rm(dir, { recursive: true, force: true });
  }
});

test('minta bukti: pengadu melengkapi, aduan kembali ke tahap semula, dan penindaklanjut diberi tahu', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'lpmq-evidence-'));
  process.env.COMPLAINT_FILES_DIR = dir;
  const ask = { catatan: 'Kirim foto halaman 12.' };
  const send = (files, kontak = '081234567890') => submitComplaintEvidence({ kode: printOpen.complaint_code, kontak, keterangan: 'Foto ulang.' }, files);
  try {
    const { state, delegates, tx } = fakeStore({ ...printOpen, decided_at: new Date() });
    state.assignees = ['tashih-1'];
    delegates.complaint.findUnique = async () => ({ ...state.row, histories: state.histories, assignees: [{ user_id: 'tashih-1' }] });
    await withDelegates(delegates, async () => {
      await assert.rejects(send([file(PNG, 'a.png')]), (err) => err.statusCode === 409);
      const asked = await requestComplaintEvidence('c-1', ask, pentashih, undefined, pentashih);
      assert.equal(asked.status, 'BUTUH_BUKTI');
      assert.deepEqual(asked.allowed_actions, []);
      await assert.rejects(send([file(PNG, 'a.png')], 'orang@lain.com'), (err) => err.statusCode === 404);
      await assert.rejects(send([]), /wajib diunggah/);
      await assert.rejects(send([file(Buffer.from('bukan gambar sama sekali'), 'a.png')]), /format berkas/);
      const createMany = tx.complaintAttachment.createMany;
      tx.complaintAttachment.createMany = async () => { throw new Error('DB down'); };
      await assert.rejects(send([file(PNG, 'a.png')]), /DB down/);
      assert.deepEqual(await readdir(dir), []);
      tx.complaintAttachment.createMany = createMany;
      state.row.status = 'BUTUH_BUKTI'; // tiruan transaksi tidak membatalkan perubahan
      const tracked = await send([file(PNG, 'a.png'), file(JPG, 'b.jpg')]);
      assert.equal(tracked.status, 'MENUNGGU_TINDAK_LANJUT');
    });
    assert.deepEqual(state.attachments.map((item) => item.attachment_type), ['BUKTI_TAMBAHAN', 'BUKTI_TAMBAHAN']);
    assert.deepEqual(state.notified, ['tashih-1']);
    assert.match(state.histories.at(-1).note, /2 bukti tambahan.*Foto ulang/);

    // Diminta sebelum diterima: kembali menunggu verifikasi
    const early = fakeStore({ ...printOpen, status: 'MENUNGGU_VERIFIKASI' });
    await withDelegates(early.delegates, async () => {
      await requestComplaintEvidence('c-1', ask, admin);
      assert.equal((await send([file(PNG, 'a.png')])).status, 'MENUNGGU_VERIFIKASI');
    });
    const service = fakeStore(pending);
    await withDelegates(service.delegates, () => assert.rejects(requestComplaintEvidence('c-1', ask, admin), (err) => err.statusCode === 400));
  } finally {
    delete process.env.COMPLAINT_FILES_DIR;
    await rm(dir, { recursive: true, force: true });
  }
});

test('identitas pengadu: tetap terbaca setelah kunci khusus dipasang, tidak terbaca dengan kunci lain', async () => {
  const { ENV } = globalThis.__complaintEnv;
  const original = { jwt: ENV.JWT_SECRET, key: ENV.COMPLAINT_IDENTITY_KEY };
  try {
    ENV.COMPLAINT_IDENTITY_KEY = null;
    await assert.rejects(encryptLegacyReporters(), /COMPLAINT_IDENTITY_KEY/);
    const old = sealIdentity({ reporter_name: 'Ahmad' });
    ENV.COMPLAINT_IDENTITY_KEY = 'kunci-khusus-identitas-pengadu-uji';
    const fresh = sealIdentity({ reporter_name: 'Siti' });
    assert.equal(openIdentity(old).reporter_name, 'Ahmad');
    ENV.JWT_SECRET = 'jwt-secret-sudah-diganti';
    assert.equal(openIdentity(fresh).reporter_name, 'Siti');
    assert.deepEqual(openIdentity(old), {});
  } finally {
    Object.assign(ENV, { JWT_SECRET: original.jwt, COMPLAINT_IDENTITY_KEY: original.key });
  }
});

test('daftar dan badge penindaklanjut dibatasi pada aduan yang ditugaskan kepadanya', async () => {
  const wheres = [];
  await withDelegates({
    complaint: {
      count: async ({ where }) => { wheres.push(where); return 1; },
      findMany: async ({ where }) => {
        wheres.push(where);
        return [{ id: 'c-1', status: 'MENUNGGU_TINDAK_LANJUT', assignees: [{ user: { id: 'ver-1', name: 'V' } }], _count: { follow_ups: 1 } }];
      },
      groupBy: async ({ where }) => { wheres.push(where); return []; },
    },
  }, async () => {
    const result = await listComplaints({ type: 'PELAYANAN' }, officer);
    assert.deepEqual(result.data[0].assignees, [{ id: 'ver-1', name: 'V' }]);
    assert.deepEqual(result.data[0].allowed_actions, ['TINDAK_LANJUT', 'SELESAIKAN']);
    await countAssignedComplaints(officer);
    await countAssignedComplaints({ ...officer, roles: ['VERIFIKATOR', 'PENTASHIH'], activeRole: 'PENTASHIH' });
  });
  assert.ok(wheres.every((where) => where.assignees.some.user_id === 'ver-1'));
  assert.deepEqual(wheres.slice(-2).map((where) => where.type), ['PELAYANAN', 'KESALAHAN_CETAK']);
});

test('validasi tindak lanjut dan penindaklanjut', () => {
  assert.throws(() => createFollowUpSchema.body.parse({}), /Tindak lanjut wajib diisi/);
  assert.throws(() => createFollowUpSchema.body.parse({ tindak_lanjut: 'ok' }), /minimal 10 karakter/);
  assert.throws(() => assignComplaintSchema.body.parse({ user_ids: [] }), /Pilih minimal satu penindaklanjut/);
  assert.deepEqual(assignComplaintSchema.body.parse({ user_ids: ['a', 'a', 'b'] }).user_ids, ['a', 'b']);
});

test('kategori pengaduan: nama ganda -> 409, kategori terakhir tidak dapat dihapus', async () => {
  const user = { id: 'u-1' };
  const dup = { $transaction: async () => { throw Object.assign(new Error('dup'), { code: 'P2002' }); } };
  await withDelegates(dup, () => assert.rejects(
    createComplaintCategory({ type: 'PELAYANAN', name: 'Pengaduan Lainnya', sort_order: 0 }, user),
    (err) => err.statusCode === 409));

  let deleted = false;
  const tx = (count) => ({
    complaintCategory: {
      findUnique: async () => ({ id: 'k-1', type: 'PELAYANAN', name: 'Pengaduan Lainnya' }),
      count: async () => count,
      delete: async () => { deleted = true; },
    },
    auditLog: { create: async () => ({}) },
  });
  await withDelegates({ $transaction: async (fn) => fn(tx(1)) }, () => assert.rejects(
    deleteComplaintCategory('k-1', user), (err) => err.statusCode === 400 && /terakhir/.test(err.message)));
  assert.equal(deleted, false);
  await withDelegates({ $transaction: async (fn) => fn(tx(2)) }, () => deleteComplaintCategory('k-1', user));
  assert.equal(deleted, true);
});
