// Mengosongkan data uji sebelum peluncuran: semua akun selain Super Admin, dan semua data proses.
// Hanya isi yang dihapus, tabelnya tetap ada. Isi landing page, Tata Kelola Sistem, dan catatan audit dipertahankan.
// Jalankan SEBELUM migrasi data sistem lama, karena data hasil migrasi juga akan ikut terhapus.
import 'dotenv/config';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { Prisma, PrismaClient } from '@prisma/client';

const KEEP = [
  'Role', 'CoreTeamRotation', 'DistributionTeam', 'AuditLog',
  'MushafCategory', 'ServiceType', 'ServiceAddon', 'WorkingDay', 'JenisNaskahItem', 'ComplaintCategory', 'MasterMushafCatalogItem',
  'RegulationDocument', 'ServiceDocument', 'InformationGuide', 'InformationGuideImage',
  'LandingPageFaqCategory', 'LandingPageFaq', 'LandingPageSlide', 'LandingPageQuickLink', 'LandingPageServiceContent',
  'Survey', 'SurveyUnsur', 'SurveyQuestion', 'SurveyOption', 'SurveyItem',
];
// Urutannya mengikuti relasi: yang merujuk dihapus sebelum yang dirujuk. Tabel anak ikut terhapus lewat cascade.
const WIPE = [
  'SurveyResponse', 'ApprovalParaf', 'EmailOutbox', 'Notification', 'PasswordResetToken',
  'Finding', 'Inspection', 'SupervisionActivity', 'SupervisionFile', 'MushafInventory', 'CoachingMaterial', 'InspectionInstrument',
  'Complaint', 'Registration', 'MasterMushafRequest', 'PublisherRegistration', 'Publisher',
  'TeamMember', 'CoreTeamRoster', 'DocumentNumberSequence',
];

const arg = (name) => process.argv.find((item) => item.startsWith(`--${name}=`))?.slice(name.length + 3);
const db = new PrismaClient();
const table = (client, model) => client[model[0].toLowerCase() + model.slice(1)];

const verifyBackup = async (file, target) => {
  if (!file) throw new Error('Cadangan wajib disertakan: jalankan "npm run db:backup", lalu pakai --backup=LOKASI_BERKAS.');
  const metadata = JSON.parse(await readFile(`${file}.json`, 'utf8'));
  if (metadata.database !== decodeURIComponent(target.pathname.slice(1)) || metadata.host !== target.hostname) throw new Error('Cadangan berasal dari database lain.');
  if (Date.now() - new Date(metadata.completed_at) > 60 * 60 * 1000) throw new Error('Cadangan lebih dari 1 jam. Buat cadangan baru lebih dulu.');
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  if (hash.digest('hex') !== metadata.sha256) throw new Error('Isi cadangan tidak cocok dengan checksum-nya.');
};

try {
  const target = new URL(process.env.DATABASE_URL);
  const lastNumber = arg('nomor-stt-terakhir') === undefined ? null : Number(arg('nomor-stt-terakhir'));
  if (lastNumber !== null && (!Number.isSafeInteger(lastNumber) || lastNumber < 0)) throw new Error('--nomor-stt-terakhir harus berupa angka.');

  // Hanya Super Admin yang benar-benar bisa login; tanpa satu pun, situs tidak bisa dikelola lagi.
  const admins = await db.user.findMany({
    where: { status: 'ACTIVE', deleted_at: null, password_hash: { not: null }, roles: { some: { role: { code: 'SUPERADMIN' } } } },
    select: { id: true, name: true, email: true, profile_image_file_id: true },
    orderBy: { name: 'asc' },
  });
  if (!admins.length) throw new Error('Tidak ada Super Admin aktif yang bisa login.');
  const keptIds = admins.map((item) => item.id);
  const users = { id: { notIn: keptIds } };
  const files = { id: { notIn: admins.map((item) => item.profile_image_file_id).filter(Boolean) } };
  const partial = { User: users, UserRole: { user_id: { notIn: keptIds } }, StoredFile: files };

  const models = Prisma.dmmf.datamodel.models.map((item) => item.name);
  const count = async (client) => Object.fromEntries(await Promise.all(models.map(async (model) => [model, await table(client, model).count({ where: partial[model] })])));
  const before = await count(db);
  const removed = models.filter((model) => !KEEP.includes(model) && before[model]);
  const total = removed.reduce((sum, model) => sum + before[model], 0);

  console.log(`Database: ${target.pathname.slice(1)}`);
  console.log(`\nAkun yang DISIMPAN (${admins.length} Super Admin):`);
  for (const item of admins) console.log(`  - ${item.name} <${item.email}>`);
  console.log('\nYang akan DIHAPUS:');
  for (const model of removed) console.log(`  - ${model}: ${before[model]}`);
  console.log('\nYang TETAP ADA:');
  for (const model of KEEP) console.log(`  - ${model}: ${before[model]}`);
  console.log(`\nNomor STT terakhir: ${lastNumber === null ? 'belum diisi, STT pertama akan bernomor 1' : `diisi ${lastNumber}, surat berikutnya bernomor ${lastNumber + 1}`}`);

  if (!process.argv.includes('--execute')) {
    console.log(`\nINI BARU PRATINJAU, belum ada yang dihapus. Untuk menjalankan: --expected=${total} --backup=LOKASI_BERKAS --execute`);
  } else {
    if (Number(arg('expected')) !== total) throw new Error(`--expected harus ${total}, sama dengan jumlah baris yang dihapus pada pratinjau.`);
    await verifyBackup(arg('backup') && path.resolve(arg('backup')), target);

    const paths = await db.$transaction(async (tx) => {
      const stored = await tx.storedFile.findMany({ where: files, select: { id: true } });
      const attached = (await Promise.all(['PublisherRegistrationDocument', 'MasterMushafRequestDocument', 'ComplaintAttachment']
        .map((model) => table(tx, model).findMany({ select: { storage_path: true } })))).flat();

      for (const model of WIPE) await table(tx, model).deleteMany();
      await tx.storedFile.deleteMany({ where: files });
      await tx.user.deleteMany({ where: users });

      const after = await count(tx);
      const left = models.filter((model) => !KEEP.includes(model) && after[model]);
      if (left.length) throw new Error(`Masih ada isi di ${left.join(', ')}. Semua perubahan dibatalkan.`);
      const changed = KEEP.filter((model) => after[model] !== before[model]);
      if (changed.length) throw new Error(`Data yang harus dipertahankan ikut berubah: ${changed.join(', ')}. Semua perubahan dibatalkan.`);

      if (lastNumber !== null) {
        await tx.documentNumberSequence.create({ data: { sequence_key: 'SURAT_TANDA_TASHIH', document_type: 'SURAT_TANDA_TASHIH', year: new Date().getFullYear(), last_number: lastNumber } });
      }
      return [...stored.map((item) => path.join('storage/private', item.id)), ...attached.map((item) => item.storage_path)];
    }, { timeout: 120000 });

    // Berkas dihapus setelah database berhasil disimpan, agar kegagalan database tidak menghilangkan berkas.
    const root = path.resolve('storage/private') + path.sep;
    const targets = paths.map((item) => path.resolve(item)).filter((item) => item.startsWith(root));
    for (const file of targets) await rm(file, { force: true });
    if (targets.length !== paths.length) console.warn(`PERHATIAN: ${paths.length - targets.length} berkas berada di luar storage/private dan tidak dihapus.`);
    console.log(`\nSELESAI. ${total} baris dan ${targets.length} berkas dihapus. ${admins.length} akun Super Admin tetap ada.`);
  }
} catch (error) {
  console.error(`DIBATALKAN: ${error.message}`);
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
