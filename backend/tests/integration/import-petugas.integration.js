import 'dotenv/config';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { prisma } from '../../src/config/database.js';
import { assertIsolatedTestDatabase } from '../../src/utils/test-database.js';

assertIsolatedTestDatabase(process.env.DATABASE_URL);
const folder = await mkdtemp(path.join(os.tmpdir(), 'lpmq-petugas-'));
const file = path.join(folder, 'jawaban.csv');
const run = (...args) => new Promise((resolve) => {
  execFile(process.execPath, ['scripts/import-petugas.js', `--berkas=${file}`, ...args], { env: process.env }, (error, stdout, stderr) => resolve({ code: error?.code ?? 0, output: stdout + stderr }));
});
try {
  await writeFile(file, [
    'Cap waktu,Nama Lengkap dan Gelar,NIP,Email,Nomor Whatsapp,Konfirmasi Input Data',
    '1,"Budi Lama, S.Ag",199001012025051007,salah@uji.test,081234567890,ya',
    '2,"Budi A’la, S.Ag ",19900101 202505 1 007,Budi@Uji.test,081234567890,ya',
    '3,Siti,199002022025052000,siti@uji.test,081234567891,ya',
    '4,Tono,199003032025051003,bukan-email,081234567892,ya',
    '5,Ani,199004042025052004,budi@uji.test,6281234567893,ya',
  ].join('\n'));
  const where = { email: 'budi@uji.test' };
  const preview = await run();
  assert.equal(preview.code, 0, preview.output);
  assert.equal(await prisma.user.count({ where }), 0, 'Pratinjau tidak boleh menulis');

  const done = await run('--execute');
  assert.match(done.output, /Akun baru: 1, sudah ada: 0, ditolak: 3/, done.output);
  const user = await prisma.user.findUnique({ where, include: { roles: { include: { role: true } } } });
  assert.deepEqual([user.name, user.nip, user.whatsapp_number], ["Budi A'la, S.Ag", '199001012025051007', '+6281234567890']);
  assert.deepEqual(user.roles.map((item) => item.role.code), ['PENTASHIH']);
  assert.match((await run('--execute')).output, /Akun baru: 0, sudah ada: 1/, 'Dijalankan ulang tidak membuat akun ganda');
  console.log('Pembuatan akun petugas dari formulir: lolos.');
} finally {
  await prisma.user.deleteMany({ where: { email: 'budi@uji.test' } });
  await rm(folder, { recursive: true, force: true });
  await prisma.$disconnect();
}
