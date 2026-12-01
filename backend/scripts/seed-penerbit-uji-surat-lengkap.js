// Dev saja: pengajuan contoh milik penerbit.uji@sipna.test dengan SELURUH surat sudah terbit
// (Disposisi, Surat Hasil & BA Verifikasi, STT) + survei terisi, untuk mengecek QR surat.
// Data disalin dari pengajuan acuan yang suratnya terbit lewat alur asli, lalu setiap PDF
// dirender ulang dengan renderer resmi dan qr_token baru. Aman diulang (pengajuan lama dihapus dulu).
// Pakai: node scripts/seed-penerbit-uji-surat-lengkap.js [REG-NO-ACUAN]
import 'dotenv/config';
import { randomUUID, createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { prisma } from '../src/config/database.js';
import { renderVerificationPdf } from '../src/services/verification-document-pdf.service.js';
import { renderSttPdf } from '../src/services/official-document.service.js';
import { submitSurveyResponse } from '../src/services/survey.service.js';

if (process.env.NODE_ENV === 'production') throw new Error('Skrip data contoh tidak boleh dijalankan di production.');

const EMAIL = 'penerbit.uji@sipna.test';
const SOURCE_NO = process.argv[2] || 'REG-202611-0008';
const REG_NO = 'REG-UJI-SURAT-LENGKAP';
const TITLE = "Mushaf Al-Qur'an Uji QR Surat Lengkap";
const SUFFIX = '-UJIQR';
const storageRoot = fileURLToPath(new URL('../storage/private/', import.meta.url));

// Salin baris tanpa id & kolom `drop` (relasi/FK); nilai null dibuang agar default & JSON null Prisma tidak bermasalah.
const strip = (row, drop = []) => Object.fromEntries(Object.entries(row)
  .filter(([k, v]) => v !== null && !['id', 'created_at', 'updated_at', ...drop].includes(k)));

async function storePdf(bytes, ownerId) {
  const id = randomUUID();
  await mkdir(storageRoot, { recursive: true });
  await writeFile(path.join(storageRoot, id), bytes, { flag: 'wx' });
  await prisma.storedFile.create({ data: { id, owner_id: ownerId, mime_type: 'application/pdf', file_size: bytes.length, checksum: createHash('sha256').update(bytes).digest('hex') } });
  return id;
}

const user = await prisma.user.findUnique({ where: { email: EMAIL }, include: { publisher: true } });
if (!user?.publisher) throw new Error(`Akun penerbit ${EMAIL} belum ada.`);
const src = await prisma.registration.findUnique({
  where: { registration_no: SOURCE_NO },
  include: {
    publisher: true, physical_master_intake: true, payment_records: true, physical_handovers: true, verification_assignments: true,
    verification_documents: { include: { signatories: true } },
    official_documents: { where: { document_type: 'SURAT_TANDA_TASHIH', status: 'ISSUED' }, include: { signatories: true } },
  },
});
if (!src) throw new Error(`Pengajuan acuan ${SOURCE_NO} tidak ditemukan.`);

// 1. Hapus pengajuan contoh lama (anak-anaknya dulu)
const old = await prisma.registration.findUnique({ where: { registration_no: REG_NO }, select: { id: true } });
if (old) {
  const where = { registration_id: old.id };
  await prisma.surveyAnswer.deleteMany({ where: { response: where } });
  await prisma.surveyResponse.deleteMany({ where });
  await prisma.documentSignatory.deleteMany({ where: { official_document: where } });
  await prisma.officialDocument.deleteMany({ where });
  await prisma.verificationDocument.deleteMany({ where }); // signatory ikut terhapus (cascade)
  await prisma.verificationAssignment.deleteMany({ where });
  await prisma.paymentRecord.deleteMany({ where });
  await prisma.physicalManuscriptHandover.deleteMany({ where });
  await prisma.physicalMasterIntake.deleteMany({ where });
  await prisma.emailOutbox.deleteMany({ where });
  await prisma.notification.deleteMany({ where });
  await prisma.statusHistory.deleteMany({ where });
  await prisma.registration.delete({ where: { id: old.id } });
  console.log('Pengajuan contoh lama dihapus.');
}

// Ganti identitas pengajuan acuan di snapshot surat dengan identitas penerbit uji
const swap = (json) => json && JSON.parse(JSON.stringify(json)
  .split(src.registration_no).join(REG_NO)
  .split(src.title).join(TITLE)
  .split(src.publisher.legal_name).join(user.publisher.legal_name));

// 2. Pengajuan baru
const reg = await prisma.registration.create({ data: {
  ...strip(src, ['registration_no', 'publisher_id', 'title', 'publisher', 'physical_master_intake', 'payment_records', 'physical_handovers', 'verification_assignments', 'verification_documents', 'official_documents', 'previous_registration_id', 'external_sync_id']),
  registration_no: REG_NO, title: TITLE, publisher_id: user.publisher.id,
} });
const rid = reg.id;

if (src.physical_master_intake) {
  await prisma.physicalMasterIntake.create({ data: { ...strip(src.physical_master_intake, ['registration_id']), registration_id: rid, ...(src.physical_master_intake.receipt_no ? { receipt_no: src.physical_master_intake.receipt_no + SUFFIX } : {}) } });
}
const paymentMap = new Map();
for (const p of src.payment_records) {
  const np = await prisma.paymentRecord.create({ data: { ...strip(p, ['registration_id']), registration_id: rid, ...(p.billing_no ? { billing_no: p.billing_no + SUFFIX } : {}) } });
  paymentMap.set(p.billing_no, np.billing_no);
}
for (const h of src.physical_handovers) {
  await prisma.physicalManuscriptHandover.create({ data: { ...strip(h, ['registration_id']), registration_id: rid, ...(h.receipt_no ? { receipt_no: h.receipt_no + SUFFIX } : {}) } });
}
const assignmentMap = new Map();
for (const a of src.verification_assignments) {
  const na = await prisma.verificationAssignment.create({ data: { ...strip(a, ['registration_id']), registration_id: rid } });
  assignmentMap.set(a.id, na.id);
}

// 3. Dokumen verifikasi: salin, beri nomor & qr_token baru, render ulang PDF resmi
const swapBilling = (json) => {
  let s = JSON.stringify(swap(json) ?? null);
  for (const [from, to] of paymentMap) if (from) s = s.split(from).join(to);
  return JSON.parse(s);
};
for (const d of src.verification_documents) {
  const created = await prisma.verificationDocument.create({ data: {
    ...strip(d, ['registration_id', 'assignment_id', 'signatories', 'file_id', 'qr_token', 'document_no', 'dispatch_error']),
    registration_id: rid,
    assignment_id: assignmentMap.get(d.assignment_id) || null,
    document_no: d.document_no ? d.document_no + SUFFIX : null,
    qr_token: randomUUID(),
    content_snapshot: swapBilling(d.content_snapshot),
    signatories: { create: d.signatories.map((s) => strip(s, ['document_id'])) },
  } });
  const full = await prisma.verificationDocument.findUnique({ where: { id: created.id }, include: {
    registration: { include: { publisher: true, service_type: true, payment_records: true } },
    created_by: true, approved_by: true, signatories: { include: { signer: true }, orderBy: { sign_order: 'asc' } },
  } });
  const bytes = await renderVerificationPdf(full, { approver: full.approved_by, approvedAt: full.approved_at });
  const fileId = await storePdf(bytes, full.approved_by_id || full.created_by_id);
  await prisma.verificationDocument.update({ where: { id: created.id }, data: { file_id: fileId } });
  console.log(`✔ ${d.document_type} (${d.status}) → /verify-internal/${created.qr_token}`);
}

// 4. STT resmi
for (const d of src.official_documents) {
  const created = await prisma.officialDocument.create({ data: {
    ...strip(d, ['registration_id', 'signatories', 'file_id', 'qr_token', 'document_no']),
    registration_id: rid,
    document_no: d.document_no ? d.document_no + SUFFIX : null,
    qr_token: randomUUID(),
    content_snapshot: swap(d.content_snapshot),
    signatories: { create: d.signatories.map((s) => strip(s, ['official_document_id'])) },
  }, include: { signatories: true } });
  const bytes = await renderSttPdf(created, { draft: false });
  const fileId = await storePdf(bytes, user.id);
  await prisma.officialDocument.update({ where: { id: created.id }, data: { file_id: fileId } });
  console.log(`✔ SURAT_TANDA_TASHIH (ISSUED) → /verify-documents/${created.qr_token}`);
}

// 5. Isi semua survei AKTIF agar STT bisa dibuka penerbit
const surveys = await prisma.survey.findMany({
  where: { status: 'AKTIF', items: { some: {} } },
  orderBy: { sort_order: 'asc' },
  include: { items: { orderBy: { sort_order: 'asc' }, include: { question: { include: { options: { orderBy: { value: 'desc' } } } } } } },
});
const actor = { id: user.id, roles: ['PENERBIT'], publisherId: user.publisher.id };
const req = { headers: {}, ip: '127.0.0.1', get: () => undefined };
for (const [index, survey] of surveys.entries()) {
  const answers = survey.items.map((item) => (item.question.type === 'ESAI'
    ? { question_id: item.question_id, essay_text: 'Pelayanan sudah baik.' }
    : { question_id: item.question_id, option_id: item.question.options[0].id }));
  await submitSurveyResponse(survey.id, rid, {
    answers, respondent_name: 'Penanggung Jawab Uji', gender: 'L', age: 35, education: 'S1', occupation: 'SWASTA',
    ...(index === surveys.length - 1 ? { overall_satisfaction: 5, nps_score: 9, ak_transparency: 5, ak_no_extortion: 5, ak_no_broker: 5, ak_no_gratification: 5 } : {}),
  }, actor, req);
  console.log(`✔ Survei ${survey.name} terisi`);
}

console.log(`\nSelesai: ${REG_NO} (status ${reg.status}) milik ${EMAIL} — salinan surat dari ${SOURCE_NO}.`);
await prisma.$disconnect();
