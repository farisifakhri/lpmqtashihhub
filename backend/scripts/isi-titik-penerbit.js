// Mengisi titik peta penerbit hasil migrasi, yang alamatnya ada tetapi titik kantornya belum pernah ditandai.
//   node scripts/isi-titik-penerbit.js [--execute]
// Titik di titik-penerbit.json adalah PERKIRAAN (pusat kelurahan/kecamatan/kota pada alamat), bukan letak kantor persis.
// Sumber koordinat wilayah: GeoNames (https://www.geonames.org), lisensi CC BY 4.0.
import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import { PrismaClient } from '@prisma/client';

const execute = process.argv.includes('--execute');
const db = new PrismaClient();
try {
  const points = JSON.parse(await readFile(new URL('./titik-penerbit.json', import.meta.url), 'utf8'));
  const empty = await db.publisher.findMany({ where: { latitude: null, longitude: null }, select: { id: true, legal_name: true, address: true }, orderBy: { legal_name: 'asc' } });
  const ready = empty.filter(({ id }) => points[id]);
  for (const { id, legal_name, address } of empty) if (!points[id]) console.log(`TANPA TITIK: ${legal_name}: ${(address || '-').replace(/\s+/g, ' ')}`);
  let written = 0;
  if (execute) {
    await db.$transaction(async (tx) => {
      // latitude: null di where mencegah menimpa titik yang ditandai sendiri saat skrip ini berjalan.
      for (const { id } of ready) written += (await tx.publisher.updateMany({ where: { id, latitude: null, longitude: null }, data: { latitude: points[id][0], longitude: points[id][1] } })).count;
      await tx.auditLog.create({ data: { action: 'PUBLISHER_MAP_POINT_IMPORT', subject_type: 'Publisher', subject_id: 'LEGACY_IMPORT', after_json: { publishers: written } } });
    }, { timeout: 60_000 });
  }
  console.log(`\nPenerbit tanpa titik: ${empty.length}. Tidak bisa ditempatkan: ${empty.length - ready.length}.`);
  console.log(execute ? `SELESAI. ${written} titik diisi.` : `INI BARU PRATINJAU, belum ada yang ditulis. Yang akan diisi: ${ready.length}.`);
} catch (error) {
  console.error(`DIBATALKAN: ${error.message}`);
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
