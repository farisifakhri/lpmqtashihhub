// Dev saja: beberapa naskah di meja Verifikator (IN_VERIFICATION, penugasan IN_PROGRESS) milik penerbit.uji@sipna.test
// untuk mencoba tab Kalkulator Tarif & SLA. Tiap skenario menguji satu aturan perhitungan; angka yang diharapkan
// dihitung dengan kalkulator resmi backend lalu dicetak. Aman diulang: naskah REG-HITUNG-UJI-* lama dihapus dulu.
// Pakai: node scripts/seed-verifikator-perhitungan.js
import 'dotenv/config';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { prisma } from '../src/config/database.js';
import { upload } from '../src/services/storage.service.js';
import { calculateItemTarifAndSla, calculateRegistrationSummary } from '../src/utils/item-calculator.js';

if (process.env.NODE_ENV === 'production') throw new Error('Skrip data contoh tidak boleh dijalankan di production.');

const PREFIX = 'REG-HITUNG-UJI-';
const SCENARIOS = [
  { no: '01', aturan: 'Item dasar saja', naskah: [['JUZ30']] },
  { no: '02', aturan: 'Dasar + beberapa item tambahan', naskah: [['JUZ30', 'TERJEMAH', 'TAJWID']] },
  { no: '03', aturan: 'Penyerapan: Tafsir menyerap Terjemah (Terjemah Rp0)', naskah: [['JUZ30', 'TAFSIR', 'TERJEMAH']] },
  { no: '04', aturan: 'Multi-naskah: tarif dijumlah, SLA ambil yang terpanjang', naskah: [['JUZ30', 'PERKATA', 'TERJEMAH'], ['AMMA', 'TRANSLITERASI'], ['YASIN']] },
  { no: '05', aturan: 'Batas SLA perdana 60 hari kerja', naskah: [['JUZ30', 'TAFSIR', 'PERKATA', 'QIRAAT', 'WAQAF']] },
  { no: '06', aturan: 'Perpanjangan STT: SLA memakai SLA dumi', naskah: [['JUZ30', 'TERJEMAH']], extension: true },
];

const verifier = await prisma.user.findUnique({ where: { email: 'verifikator@lpmq.kemenag.go.id' } });
const publisherUser = await prisma.user.findUnique({ where: { email: 'penerbit.uji@sipna.test' }, include: { publisher: true } });
const serviceType = await prisma.serviceType.findFirst({ where: { status: 'ACTIVE' } });
if (!verifier || !publisherUser?.publisher || !serviceType) throw new Error('Butuh verifikator@lpmq.kemenag.go.id, penerbit.uji@sipna.test, dan Jenis Layanan aktif.');
const publisher = publisherUser.publisher;
const itemsByCode = new Map((await prisma.jenisNaskahItem.findMany({ where: { status: 'ACTIVE' } })).map((i) => [i.code, i]));

// 1. Hapus naskah uji lama
for (const old of await prisma.registration.findMany({ where: { registration_no: { startsWith: PREFIX } }, select: { id: true } })) {
  const id = old.id;
  const docs = await prisma.verificationDocument.findMany({ where: { registration_id: id }, select: { id: true, assignment_id: true } });
  await prisma.approvalParaf.deleteMany({ where: { subject_type: 'VERIFICATION_RESULT', subject_id: { in: docs.map((d) => d.assignment_id).filter(Boolean) } } });
  await prisma.verificationDocumentSignatory.deleteMany({ where: { document_id: { in: docs.map((d) => d.id) } } });
  await prisma.verificationDocument.deleteMany({ where: { registration_id: id } });
  await prisma.verificationAssignment.deleteMany({ where: { registration_id: id } });
  await prisma.paymentRecord.deleteMany({ where: { registration_id: id } });
  await prisma.physicalMasterIntake.deleteMany({ where: { registration_id: id } });
  await prisma.manuscriptVariant.deleteMany({ where: { manuscript: { registration_id: id } } });
  await prisma.manuscriptItem.deleteMany({ where: { manuscript: { registration_id: id } } });
  await prisma.manuscriptFile.deleteMany({ where: { registration_id: id } });
  await prisma.manuscript.deleteMany({ where: { registration_id: id } });
  await prisma.notification.deleteMany({ where: { registration_id: id } });
  await prisma.statusHistory.deleteMany({ where: { registration_id: id } });
  await prisma.registration.delete({ where: { id } });
}

const pdf = async (text) => {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  doc.addPage([595, 842]).drawText(text, { x: 50, y: 780, size: 14, font });
  return upload(Buffer.from(await doc.save()), 'application/pdf', { id: publisherUser.id });
};
const rupiah = (n) => `Rp${Number(n).toLocaleString('id-ID')}`;
const now = new Date();

console.log('Login: verifikator@lpmq.kemenag.go.id / password123 → buka tab Kalkulator Tarif & SLA\n');
for (const s of SCENARIOS) {
  const regNo = `${PREFIX}${s.no}`;
  const title = `Mushaf Uji Perhitungan ${s.no}`;
  const perNaskah = s.naskah.map((codes) => calculateItemTarifAndSla(codes, { isExtensionOrTambahOplah: Boolean(s.extension) }));
  const summary = calculateRegistrationSummary(perNaskah);

  const reg = await prisma.registration.create({ data: {
    registration_no: regNo, publisher_id: publisher.id, service_type_id: serviceType.id, title,
    status: 'IN_VERIFICATION', submission_source: 'PUBLISHER_PORTAL', statement_accepted: true,
    registration_type: s.extension ? 'EXTENSION' : 'NEW', registration_category: s.extension ? 'EXTENSION' : 'NEW',
    core_verifier_id: verifier.id, stage_entered_at: now,
    // Bentuk sama dengan snapshot asli saat penerbit submit (registration.service.js): items hanya bila 1 naskah.
    fee_sla_snapshot: {
      service_name: serviceType.name,
      layanan_display: perNaskah.length === 1 ? perNaskah[0].layanan_display : `${perNaskah.length} Naskah: ${s.naskah.map((_, i) => `${title} — Naskah ${i + 1}`).join(', ')}`,
      base_service_code: perNaskah[0].dasar_code,
      base_fee: summary.total_fee, addons_fee: 0, total_fee: summary.total_fee,
      sla_initial_days: summary.sla_initial, sla_revision_days: summary.sla_revision, sla_dummy_days: summary.sla_dummy,
      items: perNaskah.length === 1 ? perNaskah[0].items : [],
      manuscripts: perNaskah.map((m, i) => ({
        seq_number: i + 1, title: `${title} — Naskah ${i + 1}`, fee: m.fee,
        sla_initial: m.sla_initial, sla_revision: m.sla_revision, sla_dummy: m.sla_dummy,
        items: m.items, variants: [{ ukuran: '21,0 x 29,7', oplah: 3000 }],
      })),
    },
  } });

  for (const [idx, codes] of s.naskah.entries()) {
    const ms = await prisma.manuscript.create({ data: { registration_id: reg.id, seq_number: idx + 1, title: `${title} — Naskah ${idx + 1}` } });
    for (const code of codes) {
      const item = itemsByCode.get(code);
      if (!item) throw new Error(`Item ${code} tidak aktif di DB.`);
      await prisma.manuscriptItem.create({ data: {
        manuscript_id: ms.id, item_id: item.id, role: item.role, fee_snapshot: item.fee_per_unit,
        initial_days_snapshot: item.duration_initial, revision_days_snapshot: item.duration_revision, dummy_days_snapshot: item.duration_dummy,
      } });
    }
    await prisma.manuscriptVariant.create({ data: { manuscript_id: ms.id, ukuran: '21,0 x 29,7', oplah: 3000 } });
    for (const [type, text] of [['SAMPLE_PAGE_1_5', `Sampel: ${title} naskah ${idx + 1}`], ['COVER', `Cover: ${title} naskah ${idx + 1}`]]) {
      const file = await pdf(text);
      await prisma.manuscriptFile.create({ data: {
        registration_id: reg.id, manuscript_id: ms.id, file_id: file.id, type, mime_type: 'application/pdf',
        file_size: file.file_size, checksum: file.checksum, version: 1,
      } });
    }
  }
  await prisma.physicalMasterIntake.create({ data: {
    registration_id: reg.id, format: 'A4', volume_count: 30, binding_method: 'JILID_LEPAS', condition: 'BAIK',
    receipt_no: `TT-${regNo}`, received_at: now, status: 'RECEIVED',
  } });
  const assignment = await prisma.verificationAssignment.create({ data: {
    registration_id: reg.id, verifier_id: verifier.id, status: 'IN_PROGRESS', assigned_at: now, started_at: now,
    due_at: new Date(now.getTime() + 2 * 864e5), notes: `Uji perhitungan: ${s.aturan}`,
  } });

  console.log(`[${s.no}] ${s.aturan}${s.extension ? ' (PERPANJANGAN)' : ''}`);
  perNaskah.forEach((m, i) => console.log(`     Naskah ${i + 1}: ${s.naskah[i].join(' + ')} → ${rupiah(m.fee)}, SLA perdana ${m.sla_initial} HK (mentah ${m.raw_sla_initial}), revisi ${m.sla_revision}, dumi ${m.sla_dummy}`));
  console.log(`     HARUSNYA: total ${rupiah(summary.total_fee)} · SLA perdana ${summary.sla_initial} · revisi ${summary.sla_revision} · dumi ${summary.sla_dummy} HK`);
  console.log(`     Buka: /internal/verifications/${assignment.id}\n`);
}
await prisma.$disconnect();
