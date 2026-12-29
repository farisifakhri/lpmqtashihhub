import 'dotenv/config';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { prisma } from '../../src/config/database.js';
import { assertIsolatedTestDatabase } from '../../src/utils/test-database.js';

assertIsolatedTestDatabase(process.env.DATABASE_URL);
const run = (...args) => new Promise((resolve) => {
  execFile(process.execPath, ['scripts/isi-titik-penerbit.js', ...args], { env: process.env }, (error, stdout, stderr) => resolve({ code: error?.code ?? 0, output: stdout + stderr }));
});
const points = JSON.parse(await readFile('scripts/titik-penerbit.json', 'utf8'));
for (const [id, [lat, lng]] of Object.entries(points)) assert.ok(lat > -11.5 && lat < 6.5 && lng > 94 && lng < 142, `Titik ${id} di luar Indonesia`);
const [kosong, sudahAda] = Object.keys(points);
const ids = [kosong, sudahAda, 'uji-tak-dikenal'];
const titik = async (id) => { const p = await prisma.publisher.findUnique({ where: { id } }); return [p.latitude, p.longitude]; };
try {
  await prisma.publisher.createMany({ data: ids.map((id) => ({ id, legal_name: `Uji Titik ${id}`, entity_type: 'PT', address: 'Alamat uji', ...(id === sudahAda && { latitude: -1, longitude: 100 }) })) });
  const preview = await run();
  assert.equal(preview.code, 0, preview.output);
  assert.match(preview.output, /TANPA TITIK: Uji Titik uji-tak-dikenal/);
  assert.deepEqual(await titik(kosong), [null, null], 'Pratinjau tidak boleh menulis');

  assert.match((await run('--execute')).output, /SELESAI\. 1 titik diisi/);
  assert.deepEqual(await titik(kosong), points[kosong]);
  assert.deepEqual(await titik(sudahAda), [-1, 100], 'Titik yang sudah ada tidak boleh ditimpa');
  assert.deepEqual(await titik('uji-tak-dikenal'), [null, null]);
  assert.match((await run('--execute')).output, /SELESAI\. 0 titik diisi/, 'Aman dijalankan ulang');
  console.log('Pengisian titik peta penerbit: lolos.');
} finally {
  await prisma.publisher.deleteMany({ where: { id: { in: ids } } });
  await prisma.$disconnect();
}
