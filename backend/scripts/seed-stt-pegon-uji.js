// Naskah uji tahap "Siap Draf STT" untuk mencoba tabel draf STT Pegon (3 ukuran = 3 surat).
// Jalankan: node scripts/seed-stt-pegon-uji.js   (ulang kapan saja; data uji lama dibuang dulu)
import 'dotenv/config';
import { prisma } from '../src/config/database.js';

if (process.env.NODE_ENV === 'production') throw new Error('Skrip data contoh tidak boleh dijalankan di production.');

const REG_NO = 'REG-UJI-STT-PEGON';

async function main() {
  const old = await prisma.registration.findMany({ where: { registration_no: REG_NO }, select: { id: true } });
  const ids = old.map((r) => r.id);
  if (ids.length) {
    await prisma.documentSignatory.deleteMany({ where: { official_document: { registration_id: { in: ids } } } });
    await prisma.officialDocument.deleteMany({ where: { registration_id: { in: ids } } });
    await prisma.paymentRecord.deleteMany({ where: { registration_id: { in: ids } } });
    await prisma.manuscript.deleteMany({ where: { registration_id: { in: ids } } });
    await prisma.notification.deleteMany({ where: { registration_id: { in: ids } } });
    await prisma.statusHistory.deleteMany({ where: { registration_id: { in: ids } } });
    await prisma.registration.deleteMany({ where: { id: { in: ids } } });
  }

  const distributor = await prisma.user.findFirst({ where: { email: 'distributor@lpmq.kemenag.go.id', status: 'ACTIVE' } });
  const publisher = await prisma.publisher.findFirst({ where: { legal_name: { contains: 'Uji Coba' } } }) || await prisma.publisher.findFirst();
  const serviceType = await prisma.serviceType.findFirst({ where: { status: 'ACTIVE' } });
  if (!distributor || !publisher || !serviceType) throw new Error('Butuh akun distributor@lpmq.kemenag.go.id, satu penerbit, dan satu jenis layanan aktif.');

  const reg = await prisma.registration.create({
    data: {
      registration_no: REG_NO,
      publisher_id: publisher.id,
      service_type_id: serviceType.id,
      title: "Mushaf Al-Qur'an 30 Juz (Uji STT Pegon)",
      status: 'READY_FOR_STT',
      submission_source: 'PUBLISHER_PORTAL',
      registration_type: 'NEW',
      statement_accepted: true,
      core_team_number: 1,
      core_team_version: 1,
      core_distributor_id: distributor.id,
      stage_entered_at: new Date(),
      foreign_metadata: {
        jenis_mushaf: "Mushaf Al-Qur'an 30 Juz",
        sizes: [
          { ukuran: '14,8 x 21 cm', oplah: 3000 },
          { ukuran: '17,5 x 25 cm', oplah: 2000 },
          { ukuran: '21 x 29,7 cm', oplah: 1000 },
        ],
      },
    },
  });
  await prisma.manuscript.create({ data: { registration_id: reg.id, seq_number: 1, title: reg.title } });
  // createDocument STT mensyaratkan PNBP terverifikasi lunas
  await prisma.paymentRecord.create({
    data: { registration_id: reg.id, billing_no: 'SIMPONI-UJI-STT-PEGON', amount: 1000000, status: 'VERIFIED', paid_at: new Date(), verified_at: new Date() },
  });

  console.log(`✅ ${REG_NO} (${publisher.legal_name}) siap di tab "Siap Draf STT" untuk ${distributor.name}.`);
}

main()
  .catch((error) => { console.error(error); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
