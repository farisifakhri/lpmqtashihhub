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
const run = (...args) => new Promise((resolve) => {
  execFile(process.execPath, ['scripts/clean-launch-data.js', ...args], (error, stdout, stderr) => resolve({ code: error?.code ?? 0, output: stdout + stderr }));
});
const folder = await mkdtemp(path.join(os.tmpdir(), 'lpmq-bersih-'));
const uploaded = path.resolve('storage/private', randomUUID());
try {
  const role = await prisma.role.findUnique({ where: { code: 'PENERBIT' } });
  const service = await prisma.serviceType.findFirst();
  const survey = await prisma.survey.findFirst() || await prisma.survey.create({ data: { name: 'Survei Uji' } });
  const make = async (name) => {
    const user = await prisma.user.create({ data: { name, email: `${randomUUID()}@contoh.test`, roles: { create: { role_id: role.id } } } });
    const publisher = await prisma.publisher.create({ data: { user_id: user.id, legal_name: name, entity_type: 'PT', verification_status: 'VERIFIED' } });
    const registration = await prisma.registration.create({ data: { title: `Naskah ${name}`, publisher_id: publisher.id, service_type_id: service.id, status: 'STT_ISSUED' } });
    await prisma.officialDocument.create({ data: { registration_id: registration.id, document_type: 'SURAT_TANDA_TASHIH', document_no: `UJI-${name}`, status: 'ISSUED' } });
    const response = await prisma.surveyResponse.create({ data: { survey_id: survey.id, registration_id: registration.id } });
    return { user, publisher, registration, response };
  };
  const test = await make('Penerbit Uji Bersih');
  const real = await make('Penerbit Asli');
  await mkdir(path.dirname(uploaded), { recursive: true });
  await writeFile(uploaded, 'uji');
  await prisma.storedFile.create({ data: { id: path.basename(uploaded), owner_id: test.user.id, mime_type: 'application/pdf', file_size: 3, checksum: 'x' } });
  await prisma.auditLog.create({ data: { actor_id: test.user.id, action: 'LOGIN', subject_type: 'User', subject_id: test.user.id } });

  const count = async () => [await prisma.publisher.count(), await prisma.registration.count(), await prisma.surveyResponse.count(), await prisma.user.count()];
  const before = await count();
  const audits = await prisma.auditLog.count();
  const staff = await prisma.user.count({ where: { roles: { some: { role: { code: { not: 'PENERBIT' } } } } } });
  const keep = '--simpan-penerbit=Penerbit Asli';

  const preview = await run(keep);
  assert.equal(preview.code, 0, preview.output);
  assert.match(preview.output, /INI BARU PRATINJAU/);
  assert.match(preview.output, /- Penerbit Uji Bersih \(1 permohonan\)/);
  assert.equal((await run('--simpan-penerbit=Salah Ketik')).code, 1);

  const expected = `--expected=${before[0] - 1}`;
  assert.equal((await run(keep, expected, '--execute')).code, 1, 'Tanpa cadangan harus ditolak');
  const url = new URL(process.env.DATABASE_URL);
  const backup = path.join(folder, 'cadangan.sql');
  await writeFile(backup, 'isi cadangan');
  const metadata = { database: url.pathname.slice(1), host: url.hostname, sha256: createHash('sha256').update('isi cadangan').digest('hex'), completed_at: new Date().toISOString() };
  await writeFile(`${backup}.json`, JSON.stringify({ ...metadata, sha256: 'salah' }));
  assert.equal((await run(keep, expected, `--backup=${backup}`, '--execute')).code, 1, 'Checksum salah harus ditolak');
  await writeFile(`${backup}.json`, JSON.stringify(metadata));
  assert.equal((await run(keep, '--expected=1000', `--backup=${backup}`, '--execute')).code, 1, 'Jumlah berbeda harus ditolak');
  assert.deepEqual(await count(), before, 'Percobaan yang ditolak tidak boleh mengubah data');

  const done = await run(keep, expected, '--nomor-stt-terakhir=1234', `--backup=${backup}`, '--execute');
  assert.equal(done.code, 0, done.output);
  assert.deepEqual((await prisma.publisher.findMany()).map((item) => item.id), [real.publisher.id]);
  assert.deepEqual((await prisma.registration.findMany()).map((item) => item.id), [real.registration.id]);
  assert.deepEqual((await prisma.surveyResponse.findMany()).map((item) => item.id), [real.response.id]);
  assert.equal(await prisma.officialDocument.count(), 1);
  assert.equal(await prisma.user.findUnique({ where: { id: test.user.id } }), null);
  assert.ok(await prisma.user.findUnique({ where: { id: real.user.id } }));
  assert.equal(await prisma.user.count({ where: { roles: { some: { role: { code: { not: 'PENERBIT' } } } } } }), staff, 'Akun petugas tidak boleh berkurang');
  assert.equal(await prisma.auditLog.count(), audits);
  assert.equal((await prisma.documentNumberSequence.findUnique({ where: { sequence_key: 'SURAT_TANDA_TASHIH' } })).last_number, 1234);
  await assert.rejects(access(uploaded), 'Berkas penerbit uji harus ikut terhapus');
  console.log('Pembersihan data uji: lolos.');
} finally {
  await rm(folder, { recursive: true, force: true });
  await rm(uploaded, { force: true });
  await prisma.$disconnect();
}
