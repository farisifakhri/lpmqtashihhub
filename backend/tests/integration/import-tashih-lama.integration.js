import 'dotenv/config';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import { PDFDocument } from 'pdf-lib';
import { prisma } from '../../src/config/database.js';
import { openIdentity } from '../../src/services/complaint-identity.service.js';
import { pendingSurveysForRegistration, registrationsWithPendingSurveys } from '../../src/services/survey.service.js';
import { getSlaDashboardFullReport } from '../../src/services/dashboard-report.service.js';
import { supervisionAlerts } from '../../src/services/supervision-reference.service.js';
import { readStoredFile } from '../../src/services/storage.service.js';
import { getPublisherCertificatePdf } from '../../src/services/publisher-registration.service.js';
import { assertIsolatedTestDatabase } from '../../src/utils/test-database.js';

// Dijalankan setelah clean-launch-data.integration.js: butuh database uji yang sudah dibersihkan.
const database = assertIsolatedTestDatabase(process.env.DATABASE_URL);
const legacy = database.replace(/_test$/, '_lama_test');
const url = new URL(process.env.DATABASE_URL);
url.pathname = `/${legacy}`;
const run = (...args) => runScript('scripts/import-tashih-lama.js', ...args);
const runScript = (script, ...args) => new Promise((resolve) => {
  execFile(process.execPath, [script, ...args], { env: { ...process.env, LEGACY_DATABASE_URL: url.toString() } }, (error, stdout, stderr) => resolve({ code: error?.code ?? 0, output: stdout + stderr }));
});
const sql = (statement) => prisma.$executeRawUnsafe(statement);
const table = async (name, columns, ...rows) => {
  await sql(`CREATE TABLE \`${legacy}\`.\`${name}\` (id INT PRIMARY KEY, ${columns.map((column) => (column.includes(' ') ? column : `${column} VARCHAR(255) NULL`)).join(', ')})`);
  for (const row of rows) await sql(`INSERT INTO \`${legacy}\`.\`${name}\` (${Object.keys(row).join(',')}) VALUES (${Object.values(row).map((value) => (value === null ? 'NULL' : `'${String(value).replace(/'/g, "''")}'`)).join(',')})`);
};
const [time, removed] = ['created_at DATETIME NULL', 'deleted_at DATETIME NULL'];
const folder = await mkdtemp(path.join(os.tmpdir(), 'lpmq-lama-'));
const created = [];
await sql(`CREATE DATABASE \`${legacy}\` CHARACTER SET utf8mb4`);
try {
  const now = '2025-05-05 20:00:00';
  await table('cms_privileges', ['name'], { id: 1, name: 'Super Administrator' }, { id: 2, name: 'Penerbit' });
  await table('cms_users', ['name', 'email', 'password', 'password_value', 'id_cms_privileges', 'status', 'id_m_jenis_lembaga', 'pic', 'pic_phone', 'phone', 'address', 'npwp_value', 'nib_value', 'nomor_induk_penerbit', 'surat_permohonan', 'akte_notaris', 'company_profile', 'npwp', 'nib', 'scan_ktp', time],
    { id: 5, name: 'PT Lama', email: 'Lama@Contoh.test', password: bcrypt.hashSync('PasswordLama1', 4).replace(/^\$2[ab]\$/, '$2y$'), password_value: 'PasswordLama1', id_cms_privileges: 2, status: 'Aktif', id_m_jenis_lembaga: 2, pic: 'Budi', phone: '0812', address: 'Jl. Lama', nomor_induk_penerbit: '33.1', surat_permohonan: 'uploads/surat.jpg', npwp: 'uploads/shell.pdf', created_at: now },
    { id: 6, name: 'PT Ditolak', email: 'tolak@contoh.test', id_cms_privileges: 2, status: 'Ditolak', created_at: now });
  await table('countries', ['name'], { id: 1, name: 'Mesir' });
  await table('proses_pentashihan', ['nomor_registrasi', 'jenis_permohonan', 'id_cms_users', 'id_m_jenis_naskah', 'id_m_jenis_mushaf', 'nama_produk', 'nama_percetakan', 'penanggung_jawab_produk', 'gambar_cover', 'nama_penerbit_asal', 'nama_lembaga_pentashih_asal', 'id_countries', 'status', time, removed],
    { id: 10, nomor_registrasi: '1/2025', id_cms_users: 5, id_m_jenis_naskah: "1. Al-Qur'an 30 Juz;3. Terjemah", nama_produk: 'Mushaf Lama', gambar_cover: 'uploads/cover.jpg', status: 'Selesai', created_at: now },
    { id: 11, nomor_registrasi: '2/2025', id_cms_users: 5, id_m_jenis_naskah: "1. Juz 'Amma", nama_produk: 'Belum Selesai', status: 'Naskah Diterima', created_at: now },
    { id: 12, nomor_registrasi: '3/2025', id_cms_users: 5, nama_produk: 'Dihapus', status: 'Selesai', created_at: now, deleted_at: now });
  const size = { id_proses_pentashihan: 10, oplah: '10.000 eks', kode: 'KODE1', tanggal_penetapan: '2025-06-01' };
  await table('proses_pentashihan_ukuran', ['id_proses_pentashihan', 'ukuran', 'oplah', 'nomor', 'kode', 'tanggal_penetapan DATE NULL', 'scan_tanda_tashih'],
    { id: 1, ...size, ukuran: '21 x 29,7', nomor: 'B-41/LPMQ.01/TL.02.1/06/2025', scan_tanda_tashih: 'uploads/stt.jpg' },
    { id: 2, ...size, ukuran: '14 x 21', nomor: 'B-41/LPMQ.01/TL.02.1/06/2025', scan_tanda_tashih: 'uploads/hilang.pdf' },
    { id: 3, ...size, ukuran: '10 x 14', nomor: null },
    { id: 4, ...size, id_proses_pentashihan: 12, ukuran: '10 x 14', nomor: 'B-99/LPMQ.01/TL.02.1/06/2025' });
  for (const name of ['province', 'city', 'district']) await table(name, ['code', 'name'], { id: 1, code: '11', name: `Wilayah ${name}` });
  await table('laporan_mushaf_bermasalah', ['status', 'code_laporan', 'nama_pelapor', 'gender_pelapor', 'age_pelapor', 'id_province', 'id_city', 'id_district', 'postal_code', 'email_pelapor', 'phone_pelapor', 'pekerjaan_pelapor', 'alamat_pelapor', 'nama_penerbit', 'judul_mushaf', 'scan_cover_mushaf', 'scan_surat_tanda_tashih', 'no_surat_tanda_tashih', 'tindak_lanjut', 'date_tindak_lanjut', time, 'updated_at DATETIME NULL', removed],
    { id: 1, nama_pelapor: 'Pelapor Rahasia', email_pelapor: 'pelapor@contoh.test', nama_penerbit: 'PT Lama', judul_mushaf: 'Mushaf Lama', tindak_lanjut: 'uploads/tindak.pdf', id_province: 1, created_at: now });
  await table('laporan_mushaf_bermasalah_detail', ['id_laporan_mushaf_bermasalah', 'halaman', 'gambar', 'desc_masalah', 'id_m_jenis_kesalahan', removed], { id: 1, id_laporan_mushaf_bermasalah: 1, halaman: '7', gambar: 'uploads/cover.jpg', desc_masalah: 'Salah harakat', id_m_jenis_kesalahan: 1 });
  await table('m_jenis_kesalahan', ['name'], { id: 1, name: 'Kesalahan Teks Ayat' });
  await table('laporan_layanan_bermasalah', ['status', 'code_laporan', 'name_pengadu', 'gender_pengadu', 'age_pengadu', 'address_pengadu', 'id_province', 'id_city', 'id_district', 'postal_code', 'phone_pengadu', 'email_pengadu', 'job_pengadu', 'name_mushaf', 'name_penerbit', 'type_complaint', 'desc_complaint', 'date_tindak_lanjut', 'desc_tindak_lanjut', time, 'updated_at DATETIME NULL'],
    { id: 1, status: 'Belum ditindaklanjut', code_laporan: 'LP-1', name_pengadu: 'A', type_complaint: 'terlambat_proses_tashih', desc_complaint: 'Lama', created_at: now });
  await table('permohonan_mushaf', ['status', 'name', 'address', 'id_province', 'id_city', 'id_district', 'code_post', 'phone', 'email', 'institution', 'permohonan_reason', 'permohonan_file', 'profile_file', time, 'updated_at DATETIME NULL'], { id: 1, status: 'Sudah ditindaklanjut', name: 'Budi', address: 'Jl.', email: 'lama@contoh.test', institution: 'PT Lama', created_at: now });
  await table('permohonan_mushaf_jenis', ['permohonan_mushaf_id', 'm_jenis_mushaf_dimohon_id'], { id: 1, permohonan_mushaf_id: 1, m_jenis_mushaf_dimohon_id: 1 });
  await table('m_jenis_mushaf_dimohon', ['name'], { id: 1, name: 'Yasin dan Tahlil' });
  await table('survey_nama', ['nama', 'date_from DATETIME NULL', 'date_to DATETIME NULL', time, removed], { id: 7, nama: 'Survei Lama', created_at: now });
  await table('survey_unsur', ['nama'], { id: 1, nama: 'Persyaratan (A)' }, { id: 2, nama: 'Khusus Lama' });
  await table('survey_pertanyaan', ['nama', 'type'], { id: 1, nama: 'Bagaimana?', type: 'Pilihan' }, { id: 2, nama: 'Saran', type: 'Essay' });
  await table('survey_opsi_pertanyaan', ['survey_pertanyaan_id', 'nama', 'point INT NULL', removed], { id: 1, survey_pertanyaan_id: 1, nama: 'Baik', point: 3 });
  await table('survey_connect', ['survey_nama_id', 'survey_unsur_id', 'survey_pertanyaan_id', removed], { id: 1, survey_nama_id: 7, survey_unsur_id: 1, survey_pertanyaan_id: 1 }, { id: 2, survey_nama_id: 7, survey_unsur_id: 2, survey_pertanyaan_id: 2 });
  const answer = { type_answer: 'Survey Download 10', users_id: 5, survey_nama_id: 7, survey_unsur_id: 1, created_at: now };
  await table('survey_answer', ['type_answer', 'users_id', 'survey_nama_id', 'survey_unsur_id', 'survey_pertanyaan_id', 'proses_pentashihan_id', 'answer', 'point INT NULL', 'gender', 'age', 'education', 'job', time, removed],
    { id: 1, ...answer, survey_pertanyaan_id: 1, point: 3, answer: 'Baik' }, { id: 2, ...answer, survey_pertanyaan_id: 2, answer: 'Bagus' }, { id: 3, ...answer, survey_pertanyaan_id: 1, point: 1, answer: 'Pilihan Dihapus' });

  const jpeg = Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=', 'base64');
  const pdf = await PDFDocument.create();
  pdf.addPage();
  await mkdir(path.join(folder, 'uploads'));
  for (const name of ['stt.jpg', 'cover.jpg', 'surat.jpg']) await writeFile(path.join(folder, 'uploads', name), jpeg);
  await writeFile(path.join(folder, 'uploads', 'tindak.pdf'), await pdf.save({ useObjectStreams: false }));
  await writeFile(path.join(folder, 'uploads', 'shell.pdf'), '<?php echo 1; ?>');

  const list = path.join(folder, 'daftar.txt');
  const preview = await run(`--daftar-berkas=${list}`);
  assert.equal(preview.code, 0, preview.output);
  assert.match(preview.output, /INI BARU PRATINJAU/);
  assert.equal(await prisma.registration.count(), 0, 'Pratinjau tidak boleh menulis');
  assert.equal((await run('--execute')).code, 1, 'Tanpa folder berkas harus ditolak');

  const done = await run(`--berkas=${folder}`, '--execute');
  assert.equal(done.code, 0, done.output);
  assert.match(done.output, /DILEWATI: NPWP PT Lama/, 'PHP yang menyamar sebagai PDF harus ditolak');
  assert.match(done.output, /DILEWATI: STT .*tidak ada di server lama/);

  const user = await prisma.user.findUnique({ where: { email: 'lama@contoh.test' }, include: { publisher: true } });
  assert.equal(user.password_hash, null, 'Password lama tidak boleh ikut');
  assert.equal(user.publisher.nomor_induk_penerbit, '33.1');
  assert.equal(await prisma.publisher.count(), 1, 'Penerbit yang ditolak tidak dipindah');
  const documents = await prisma.officialDocument.findMany({ orderBy: { document_no: 'asc' }, include: { registration: { include: { manuscripts: { include: { variants: true } } } } } });
  assert.deepEqual(documents.map((item) => item.document_no), ['B-41/LPMQ.01/TL.02.1/06/2025', 'B-41/LPMQ.01/TL.02.1/06/2025 (2)'], 'Hanya STT bernomor dari permohonan selesai');
  assert.deepEqual(documents.map((item) => item.registration.registration_no), ['1/2025', '1/2025 (2)']);
  assert.equal(documents[0].registration.manuscripts[0].variants[0].oplah, 10000);
  assert.equal(documents[0].valid_until.toISOString().slice(0, 10), '2027-06-01');
  assert.equal(documents[1].file_id, null);
  assert.equal((await readStoredFile(documents[0].file_id)).subarray(0, 5).toString(), '%PDF-', 'Scan JPG disimpan sebagai PDF agar bisa dibuka');

  const ids = documents.map((item) => item.registration_id);
  const item = await prisma.surveyItem.findFirst();
  await prisma.survey.create({ data: { name: 'Survei aktif uji', status: 'AKTIF', items: { create: { unsur_id: item.unsur_id, question_id: item.question_id, sort_order: 1 } } } });
  await prisma.registration.update({ where: { id: ids[1] }, data: { submission_source: 'WEB' } });
  assert.deepEqual([...await registrationsWithPendingSurveys(ids)], [ids[1]], 'Permohonan biasa tetap dikunci survei, STT lama tidak');
  assert.deepEqual(await pendingSurveysForRegistration(ids[0]), []);

  // Data lama tidak punya waktu kerja maupun catatan eksemplar, jadi tidak boleh mengisi laporan SLA dan peringatan pengawasan.
  const admin = { id: 'uji', roles: ['SUPERADMIN'] };
  const slaReport = await getSlaDashboardFullReport({}, admin);
  assert.equal(slaReport.summary.publisher_verification.count, 0, 'Penerbit lama tidak dihitung memenuhi SLA');
  assert.equal(slaReport.data_quality.publisher_without_sla_data, await prisma.publisherRegistration.count());
  assert.equal((await supervisionAlerts(admin)).proof_missing.total, 1, 'Hanya STT dari sistem ini yang ditagih bukti eksemplarnya');

  const complaints = await prisma.complaint.findMany({ orderBy: { type: 'asc' }, include: { reporter: true, attachments: true, error_items: true } });
  const printed = complaints.find((item) => item.type === 'KESALAHAN_CETAK');
  assert.equal(printed.status, 'SELESAI');
  assert.equal(printed.reporter_name, null, 'Identitas pengadu tidak boleh tersimpan terbuka');
  assert.equal(openIdentity(printed.reporter.data).reporter_name, 'Pelapor Rahasia');
  assert.equal(printed.attachments.length, 2);
  assert.equal(complaints.find((item) => item.type === 'PELAYANAN').complaint_code, 'LP-1');
  assert.equal((await prisma.masterMushafRequest.findFirst()).publisher_id, user.publisher.id);
  assert.equal(await prisma.surveyAnswer.count({ where: { option_id: null, essay_text: 'Pilihan Dihapus' } }), 1, 'Teks jawaban dari pilihan yang dihapus tidak boleh hilang');
  assert.equal(await prisma.surveyResponse.count(), 2, 'Pengisian kedua menjadi kiriman tersendiri');
  assert.equal(await prisma.surveyResponse.count({ where: { registration_id: ids[0] } }), 1, 'Hanya kiriman pertama yang tertaut ke permohonan');
  assert.equal((await prisma.documentNumberSequence.findUnique({ where: { sequence_key: 'SURAT_TANDA_TASHIH' } })).last_number, 1234, 'Nomor yang lebih tinggi tidak boleh diturunkan');
  assert.equal((await run(`--berkas=${folder}`, '--execute')).code, 1, 'Pemindahan kedua harus ditolak');

  // Kode hasil migrasi berurutan, jadi tidak boleh membuka sertifikat (NPWP/NIB) tanpa login.
  const legacyRegistration = await prisma.publisherRegistration.findFirst({ where: { user_id: user.id } });
  assert.match(legacyRegistration.registration_code, /^REG-PUB-LAMA-/);
  for (const code of [legacyRegistration.registration_code, legacyRegistration.registration_code.toLowerCase()]) {
    await assert.rejects(getPublisherCertificatePdf(code), { statusCode: 404 });
  }
  assert.equal((await getPublisherCertificatePdf(legacyRegistration.id)).content.subarray(0, 5).toString(), '%PDF-', 'Pemilik dan admin memakai ID, tetap bisa membuka');

  // Password penerbit: hanya hash yang disalin, dan password baru tidak ditimpa.
  const script = 'scripts/import-password-penerbit.js';
  const hashOf = async () => (await prisma.user.findUnique({ where: { id: user.id } })).password_hash;
  assert.match((await runScript(script)).output, /Yang akan disalin: 1/);
  assert.equal(await hashOf(), null, 'Pratinjau tidak boleh menulis');
  assert.match((await runScript(script, '--execute')).output, /SELESAI\. 1 password disalin/);
  assert.ok(await bcrypt.compare('PasswordLama1', await hashOf()), 'Password lama harus bisa dipakai masuk');
  await prisma.user.update({ where: { id: user.id }, data: { password_hash: 'password-baru' } });
  assert.match((await runScript(script, '--execute')).output, /SELESAI\. 0 password disalin/);
  assert.equal(await hashOf(), 'password-baru');
  console.log('Pemindahan data tashih lama: lolos.');
} finally {
  await sql(`DROP DATABASE \`${legacy}\``);
  created.push(...(await prisma.storedFile.findMany({ select: { id: true } })).map((item) => path.join('storage/private', item.id)));
  for (const model of ['publisherRegistrationDocument', 'complaintAttachment']) created.push(...(await prisma[model].findMany({ select: { storage_path: true } })).map((item) => item.storage_path));
  for (const file of created) await rm(file, { force: true });
  await rm(folder, { recursive: true, force: true });
  await prisma.$disconnect();
}
