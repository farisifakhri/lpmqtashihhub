// Membersihkan data uji sebelum peluncuran: penerbit, permohonan beserta suratnya, dan jawaban survei.
// Tetap ada: akun petugas, tanya jawab, SOP, regulasi, siaran pers, catatan audit, dan penerbit pada --simpan-penerbit.
import 'dotenv/config';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';
import { getPublisherDocsDirectory } from '../src/services/secure-document.service.js';

const arg = (name) => process.argv.find((item) => item.startsWith(`--${name}=`))?.slice(name.length + 3);
const db = new PrismaClient();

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
  const keepNames = (arg('simpan-penerbit') || '').split(';').map((name) => name.trim()).filter(Boolean);
  const lastNumber = arg('nomor-stt-terakhir') === undefined ? null : Number(arg('nomor-stt-terakhir'));
  if (lastNumber !== null && (!Number.isSafeInteger(lastNumber) || lastNumber < 0)) throw new Error('--nomor-stt-terakhir harus berupa angka.');

  const all = await db.publisher.findMany({
    select: { id: true, legal_name: true, user_id: true, user: { select: { roles: { select: { role: { select: { code: true } } } } } }, _count: { select: { registrations: true } } },
    orderBy: { legal_name: 'asc' },
  });
  const unknown = keepNames.filter((name) => !all.some((item) => item.legal_name === name));
  if (unknown.length) throw new Error(`Nama penerbit tidak ditemukan, periksa ejaannya: ${unknown.join('; ')}`);
  const removed = all.filter((item) => !keepNames.includes(item.legal_name));
  const publisherIds = removed.map((item) => item.id);
  // Akun yang juga petugas tetap disimpan; hanya data penerbitnya yang dihapus.
  const userIds = removed.filter((item) => item.user && item.user.roles.every(({ role }) => role.code === 'PENERBIT')).map((item) => item.user_id);
  const registrationIds = (await db.registration.findMany({ where: { publisher_id: { in: publisherIds } }, select: { id: true } })).map((item) => item.id);
  // Jawaban survei yang tidak terhubung ke permohonan penerbit yang disimpan dianggap jawaban uji.
  const surveyWhere = { OR: [{ registration_id: null }, { registration_id: { in: registrationIds } }] };

  console.log(`Database: ${target.pathname.slice(1)}`);
  console.log(`Penerbit yang akan DIHAPUS (${removed.length}):`);
  for (const item of removed) console.log(`  - ${item.legal_name} (${item._count.registrations} permohonan)`);
  console.log(`Penerbit yang DISIMPAN (${keepNames.length}): ${keepNames.join('; ') || 'tidak ada'}`);
  console.log(`Permohonan beserta surat dan berkasnya yang dihapus: ${registrationIds.length}`);
  console.log(`Akun penerbit yang dihapus: ${userIds.length}`);
  console.log(`Jawaban survei yang dihapus: ${await db.surveyResponse.count({ where: surveyWhere })} dari ${await db.surveyResponse.count()}`);
  console.log(`Nomor STT terakhir: ${lastNumber === null ? 'tidak diubah' : `diisi ${lastNumber}, surat berikutnya bernomor ${lastNumber + 1}`}`);

  if (!process.argv.includes('--execute')) {
    console.log(`\nINI BARU PRATINJAU, belum ada yang dihapus. Untuk menjalankan: --expected=${removed.length} --backup=LOKASI_BERKAS --execute`);
  } else {
    if (Number(arg('expected')) !== removed.length) throw new Error(`--expected harus ${removed.length}, sama dengan jumlah penerbit yang dihapus pada pratinjau.`);
    await verifyBackup(arg('backup') && path.resolve(arg('backup')), target);

    const files = await db.$transaction(async (tx) => {
      const audits = await tx.auditLog.count();
      const accountWhere = { OR: [{ publisher_id: { in: publisherIds } }, { user_id: { in: userIds } }] };
      const accounts = await tx.publisherRegistration.findMany({ where: accountWhere, select: { documents: { select: { storage_path: true } } } });
      const masters = (await tx.masterMushafRequest.findMany({ where: { publisher_id: { in: publisherIds } }, select: { id: true, documents: { select: { storage_path: true } } } }));
      const documents = await tx.verificationDocument.findMany({ where: { registration_id: { in: registrationIds } }, select: { id: true } });

      await tx.surveyResponse.deleteMany({ where: surveyWhere });
      await tx.approvalParaf.deleteMany({ where: { subject_id: { in: [...registrationIds, ...documents.map((item) => item.id), ...masters.map((item) => item.id)] } } });
      await tx.emailOutbox.deleteMany({ where: { registration_id: { in: registrationIds } } });
      await tx.registration.deleteMany({ where: { id: { in: registrationIds } } });
      await tx.findingResponse.deleteMany({ where: { sent_by_id: { in: userIds } } });
      // Berkas yang masih dipakai modul pembinaan dan pengawasan dipertahankan.
      const stored = await tx.storedFile.findMany({ where: { owner_id: { in: userIds }, supervision_files: { none: {} }, coaching_materials: { none: {} }, publisher_revision_recaps: { none: {} } }, select: { id: true } });
      await tx.masterMushafRequest.deleteMany({ where: { id: { in: masters.map((item) => item.id) } } });
      await tx.publisherRegistration.deleteMany({ where: accountWhere });
      await tx.publisher.deleteMany({ where: { id: { in: publisherIds } } });
      await tx.storedFile.deleteMany({ where: { id: { in: stored.map((item) => item.id) } } });
      await tx.user.deleteMany({ where: { id: { in: userIds } } });
      if (lastNumber !== null) {
        await tx.documentNumberSequence.upsert({
          where: { sequence_key: 'SURAT_TANDA_TASHIH' },
          create: { sequence_key: 'SURAT_TANDA_TASHIH', document_type: 'SURAT_TANDA_TASHIH', year: new Date().getFullYear(), last_number: lastNumber },
          update: { last_number: lastNumber },
        });
      }
      if (await tx.publisher.count() !== all.length - removed.length) throw new Error('Jumlah penerbit berubah saat pembersihan. Semua perubahan dibatalkan.');
      if (await tx.auditLog.count() !== audits) throw new Error('Catatan audit ikut berubah. Semua perubahan dibatalkan.');
      return [
        ...stored.map((item) => path.resolve('storage/private', item.id)),
        ...[...accounts, ...masters].flatMap((item) => item.documents).map((item) => path.join(getPublisherDocsDirectory(), path.basename(item.storage_path))),
      ];
    }, { timeout: 120000 });

    // Berkas dihapus setelah database berhasil disimpan, agar kegagalan database tidak menghilangkan berkas.
    // shortcut: berkas yang diunggah petugas untuk permohonan uji tetap di server, bersihkan lewat tabel stored_files bila perlu.
    for (const file of files) await rm(file, { force: true });
    console.log(`\nSELESAI. ${removed.length} penerbit, ${registrationIds.length} permohonan, dan ${files.length} berkas dihapus. Catatan audit tetap utuh.`);
  }
} catch (error) {
  console.error(`DIBATALKAN: ${error.message}`);
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
