// Menyalin password penerbit dari sistem tashih lama, supaya mereka bisa masuk tanpa membuat password baru.
//   LEGACY_DATABASE_URL=mysql://... node scripts/import-password-penerbit.js [--execute]
// Yang disalin hanya hash bcrypt, bukan kolom password_value yang berisi password asli. Password yang sudah dibuat di sistem ini tidak ditimpa.
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

const execute = process.argv.includes('--execute');
const db = new PrismaClient();
let old;
try {
  if (!process.env.LEGACY_DATABASE_URL) throw new Error('Isi LEGACY_DATABASE_URL dengan alamat database lama.');
  old = new PrismaClient({ datasources: { db: { url: process.env.LEGACY_DATABASE_URL } } });
  const legacy = new Map((await old.$queryRawUnsafe('SELECT id, email, password FROM cms_users')).map((row) => [`REG-PUB-LAMA-${row.id}`, row]));
  const users = await db.user.findMany({
    where: { publisher_registration: { registration_code: { startsWith: 'REG-PUB-LAMA-' } } },
    select: { id: true, name: true, email: true, password_hash: true, publisher_registration: { select: { registration_code: true } } },
  });
  const ready = [];
  let own = 0;
  for (const user of users) {
    const source = legacy.get(user.publisher_registration.registration_code);
    if (user.password_hash) own += 1;
    else if (source?.email.trim().toLowerCase() !== user.email) console.log(`DILEWATI: ${user.name}: email berbeda dengan sistem lama`);
    else if (!/^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(source.password || '')) console.log(`DILEWATI: ${user.name}: password lama tidak bisa dipakai`);
    else ready.push({ id: user.id, hash: source.password });
  }
  let written = 0;
  if (execute) {
    await db.$transaction(async (tx) => {
      // password_hash: null di where mencegah menimpa password yang dibuat penerbit saat skrip ini berjalan.
      for (const { id, hash } of ready) written += (await tx.user.updateMany({ where: { id, password_hash: null }, data: { password_hash: hash } })).count;
      await tx.auditLog.create({ data: { action: 'LEGACY_PASSWORD_IMPORT', subject_type: 'User', subject_id: 'LEGACY_IMPORT', after_json: { users: written } } });
    }, { timeout: 60_000 });
  }
  console.log(`\nPenerbit dari sistem lama: ${users.length}. Sudah punya password sendiri: ${own}.`);
  console.log(execute ? `SELESAI. ${written} password disalin.` : `INI BARU PRATINJAU, belum ada yang ditulis. Yang akan disalin: ${ready.length}.`);
} catch (error) {
  console.error(`DIBATALKAN: ${error.message}`);
  process.exitCode = 1;
} finally {
  await old?.$disconnect();
  await db.$disconnect();
}
