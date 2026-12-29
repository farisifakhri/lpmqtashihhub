import 'dotenv/config';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { access, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { prisma } from '../../src/config/database.js';
import { assertIsolatedTestDatabase } from '../../src/utils/test-database.js';

assertIsolatedTestDatabase(process.env.DATABASE_URL);
const run = (script, ...args) => new Promise((resolve) => {
  execFile(process.execPath, [script, ...args], (error, stdout, stderr) => resolve({ code: error?.code ?? 0, output: stdout + stderr }));
});
const clean = (...args) => run('scripts/clean-launch-data.js', ...args);
const folder = await mkdtemp(path.join(os.tmpdir(), 'lpmq-bersih-'));
const uploaded = path.resolve('storage/private', randomUUID());
const complaintFile = path.resolve('storage/private/complaints', `${randomUUID()}.pdf`);
const avatar = path.resolve('storage/private', randomUUID());
const credentials = path.resolve('storage/credentials', `core-team-${new URL(process.env.DATABASE_URL).pathname.slice(1)}.json`);
try {
  const roleId = async (code) => (await prisma.role.findUnique({ where: { code } })).id;
  const makeUser = async (name, code) => prisma.user.create({ data: { name, email: `${randomUUID()}@contoh.test`, password_hash: 'x', roles: { create: { role_id: await roleId(code) } } } });
  const admin = await makeUser('Super Admin Asli', 'SUPERADMIN');
  const staff = await makeUser('Petugas Uji', 'VERIFIKATOR');
  const owner = await makeUser('Penerbit Uji', 'PENERBIT');
  for (const file of [uploaded, complaintFile, avatar]) {
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, 'uji');
  }
  const storedFile = (file, user) => ({ id: path.basename(file), owner_id: user.id, mime_type: 'application/pdf', file_size: 3, checksum: 'x' });
  await prisma.storedFile.createMany({ data: [storedFile(uploaded, staff), storedFile(avatar, admin)] });
  await prisma.user.update({ where: { id: admin.id }, data: { profile_image_file_id: path.basename(avatar) } });

  const publisher = await prisma.publisher.create({ data: { user_id: owner.id, legal_name: 'Penerbit Uji', entity_type: 'PT' } });
  const service = await prisma.serviceType.findFirst();
  const survey = await prisma.survey.findFirst() || await prisma.survey.create({ data: { name: 'Survei Uji' } });
  const registration = await prisma.registration.create({ data: { title: 'Naskah Uji', publisher_id: publisher.id, service_type_id: service.id, status: 'STT_ISSUED' } });
  await prisma.registration.create({ data: { title: 'Perpanjangan', publisher_id: publisher.id, service_type_id: service.id, previous_registration_id: registration.id } });
  const stt = await prisma.officialDocument.create({ data: { registration_id: registration.id, document_type: 'SURAT_TANDA_TASHIH', document_no: 'UJI-BERSIH', status: 'ISSUED' } });
  await prisma.surveyResponse.create({ data: { survey_id: survey.id, registration_id: registration.id } });
  const region = Object.fromEntries(['province', 'regency', 'district'].flatMap((name) => [[`${name}_code`, '1'], [`${name}_name`, 'Uji']]));
  const complaint = await prisma.complaint.create({ data: {
    complaint_code: 'ADU-UJI-BERSIH', type: 'KESALAHAN_CETAK', ...region,
    attachments: { create: { attachment_type: 'HALAMAN_SALAH', storage_path: path.relative(process.cwd(), complaintFile), original_filename: 'uji.pdf', file_size: 3, file_hash: 'x', mime_type: 'application/pdf' } },
  } });
  const instrument = await prisma.inspectionInstrument.create({ data: { name: 'Instrumen Uji', created_by_id: staff.id, items: { create: { position: 1, question: 'Sesuai?', answer_type: 'YA_TIDAK' } } }, include: { items: true } });
  const material = await prisma.coachingMaterial.create({ data: { title: 'Materi Uji', file_id: path.basename(uploaded), valid_from: new Date(), created_by_id: staff.id } });
  const activity = await prisma.supervisionActivity.create({ data: {
    activity_no: 'UJI-1', kind: 'PENGAWASAN', title: 'Uji', scale: 'NASIONAL', starts_on: new Date(), ends_on: new Date(), created_by_id: staff.id, instrument_id: instrument.id,
    members: { create: { user_id: staff.id, role: 'KETUA' } }, materials: { create: { material_id: material.id } }, files: { create: { file_id: path.basename(uploaded) } },
  } });
  const mushaf = await prisma.mushafInventory.create({ data: { title: 'Mushaf Uji', publisher_name: 'Penerbit Uji', publisher_id: publisher.id, stt_document_id: stt.id, origin: 'DALAM_NEGERI' } });
  const inspection = await prisma.inspection.create({ data: { activity_id: activity.id, mushaf_id: mushaf.id, inspector_id: staff.id, client_key: randomUUID(), inspected_at: new Date(), place: 'Uji', answers: { create: { item_id: instrument.items[0].id, answer: 'YA' } } } });
  await prisma.finding.create({ data: {
    finding_no: 'TM-UJI-1', inspection_id: inspection.id, mushaf_id: mushaf.id, error_type: 'Uji', severity: 'MINOR', description: 'Uji', recorded_by_id: staff.id,
    complaints: { create: { complaint_id: complaint.id } }, responses: { create: { content: 'Uji', sent_by_id: owner.id } },
  } });
  await prisma.auditLog.create({ data: { actor_id: staff.id, action: 'LOGIN', subject_type: 'User', subject_id: staff.id } });
  await prisma.regulationDocument.create({ data: { title: 'Regulasi Uji', category: 'UMUM', document_number: '1', file_name: 'a.pdf', storage_path: 'storage/regulations/a.pdf', file_size: 1, mime_type: 'application/pdf', created_by_id: staff.id } });

  const count = async () => [await prisma.user.count(), await prisma.publisher.count(), await prisma.registration.count(), await prisma.complaint.count(), await prisma.finding.count()];
  const kept = async () => [await prisma.auditLog.count(), await prisma.regulationDocument.count(), await prisma.landingPageFaq.count(), await prisma.surveyQuestion.count(), await prisma.distributionTeam.count(), await prisma.serviceType.count()];
  const before = await count();
  const keptBefore = await kept();

  const preview = await clean();
  assert.equal(preview.code, 0, preview.output);
  assert.match(preview.output, /INI BARU PRATINJAU/);
  assert.match(preview.output, /- Super Admin Asli </);
  const expected = preview.output.match(/--expected=\d+/)[0];

  assert.equal((await clean(expected, '--execute')).code, 1, 'Tanpa cadangan harus ditolak');
  const url = new URL(process.env.DATABASE_URL);
  const backup = path.join(folder, 'cadangan.sql');
  await writeFile(backup, 'isi cadangan');
  const metadata = { database: url.pathname.slice(1), host: url.hostname, sha256: createHash('sha256').update('isi cadangan').digest('hex'), completed_at: new Date().toISOString() };
  await writeFile(`${backup}.json`, JSON.stringify({ ...metadata, sha256: 'salah' }));
  assert.equal((await clean(expected, `--backup=${backup}`, '--execute')).code, 1, 'Checksum salah harus ditolak');
  await writeFile(`${backup}.json`, JSON.stringify(metadata));
  assert.equal((await clean('--expected=1', `--backup=${backup}`, '--execute')).code, 1, 'Jumlah berbeda harus ditolak');
  assert.deepEqual(await count(), before, 'Percobaan yang ditolak tidak boleh mengubah data');

  const done = await clean(expected, '--nomor-stt-terakhir=1234', `--backup=${backup}`, '--execute');
  assert.equal(done.code, 0, done.output);
  assert.deepEqual((await count()).slice(1), [0, 0, 0, 0]);
  const left = await prisma.user.findMany({ include: { roles: { include: { role: true } } } });
  assert.ok(left.some((item) => item.id === admin.id));
  assert.ok(left.every((item) => item.roles.some(({ role }) => role.code === 'SUPERADMIN')), 'Hanya Super Admin yang boleh tersisa');
  assert.deepEqual(await kept(), keptBefore, 'Landing page, tata kelola, dan catatan audit tidak boleh berkurang');
  assert.equal((await prisma.documentNumberSequence.findUnique({ where: { sequence_key: 'SURAT_TANDA_TASHIH' } })).last_number, 1234);
  await assert.rejects(access(uploaded), 'Berkas uji harus ikut terhapus');
  await assert.rejects(access(complaintFile), 'Lampiran pengaduan harus ikut terhapus');
  await access(avatar);

  const seeded = await run('scripts/seed-core-team-roster.js');
  assert.equal(seeded.code, 0, `Petugas dan tim inti harus bisa ditambahkan lagi: ${seeded.output}`);
  assert.equal(await prisma.coreTeamRoster.count(), 9);
  console.log('Pembersihan data uji: lolos.');
} finally {
  await rm(folder, { recursive: true, force: true });
  for (const file of [uploaded, complaintFile, avatar, credentials]) await rm(file, { force: true });
  await prisma.$disconnect();
}
