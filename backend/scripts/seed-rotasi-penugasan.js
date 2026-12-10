// Dev saja: 10 naskah READY_FOR_VERIFICATION, master fisik sudah RECEIVED, tinggal ditugaskan verifikator.
// Tim inti dialokasikan lewat allocateCoreTeam asli (urut pointer rotasi), untuk uji pilih verifikator runtut/acak.
// Aman diulang: naskah REG-ROTASI-UJI-* lama dihapus dulu. Pakai: node scripts/seed-rotasi-penugasan.js
import 'dotenv/config';
import { prisma } from '../src/config/database.js';
import { allocateCoreTeam } from '../src/services/core-team.service.js';

if (process.env.NODE_ENV === 'production') throw new Error('Skrip data contoh tidak boleh dijalankan di production.');

const PREFIX = 'REG-ROTASI-UJI-';
const admin = await prisma.user.findFirst({ where: { roles: { some: { role: { code: 'SUPERADMIN' } } } }, include: { roles: { include: { role: true } } } });
const publisher = await prisma.publisher.findFirst({ where: { user_id: { not: null } } });
const serviceType = await prisma.serviceType.findFirst({ where: { status: 'ACTIVE' } });
const item = await prisma.jenisNaskahItem.findFirst({ where: { role: 'DASAR', status: 'ACTIVE' } });
if (!admin || !publisher || !serviceType) throw new Error('Butuh Super Admin, Penerbit, dan Jenis Layanan. Jalankan seed utama dulu.');
const user = { ...admin, roles: admin.roles.map(r => r.role.code) };

for (const old of await prisma.registration.findMany({ where: { registration_no: { startsWith: PREFIX } }, select: { id: true } })) {
  const id = old.id;
  const docs = await prisma.verificationDocument.findMany({ where: { registration_id: id }, select: { id: true, assignment_id: true } });
  await prisma.approvalParaf.deleteMany({ where: { subject_type: 'VERIFICATION_RESULT', subject_id: { in: docs.map(d => d.assignment_id).filter(Boolean) } } });
  await prisma.verificationDocumentSignatory.deleteMany({ where: { document_id: { in: docs.map(d => d.id) } } });
  await prisma.verificationDocument.deleteMany({ where: { registration_id: id } });
  await prisma.verificationAssignment.deleteMany({ where: { registration_id: id } });
  await prisma.physicalMasterIntake.deleteMany({ where: { registration_id: id } });
  await prisma.manuscriptVariant.deleteMany({ where: { manuscript: { registration_id: id } } });
  await prisma.manuscriptItem.deleteMany({ where: { manuscript: { registration_id: id } } });
  await prisma.manuscriptFile.deleteMany({ where: { registration_id: id } });
  await prisma.manuscript.deleteMany({ where: { registration_id: id } });
  await prisma.notification.deleteMany({ where: { registration_id: id } });
  await prisma.statusHistory.deleteMany({ where: { registration_id: id } });
  await prisma.registration.delete({ where: { id } });
}

const rotation = await prisma.coreTeamRotation.findUnique({ where: { id: 1 } });
console.log(`Pointer rotasi sebelum seed: tim ${rotation?.next_team_number ?? '-'}`);

for (let i = 1; i <= 10; i += 1) {
  const no = `${PREFIX}${String(i).padStart(4, '0')}`;
  const title = `Mushaf Uji Rotasi Tim Inti #${i}`;
  const now = new Date(Date.now() + i * 1000); // beda detik agar urutan antrean jelas
  const team = await prisma.$transaction(async tx => {
    const reg = await tx.registration.create({ data: {
      registration_no: no, publisher_id: publisher.id, service_type_id: serviceType.id, title,
      status: 'READY_FOR_VERIFICATION', submission_source: 'PUBLISHER_PORTAL', registration_type: 'NEW', statement_accepted: true,
      stage_entered_at: now, created_at: now,
      fee_sla_snapshot: { service_name: serviceType.name, total_fee: 1000000, sla_initial_days: serviceType.duration_initial || 15, sla_revision_days: serviceType.duration_revision || 7, sla_dummy_days: serviceType.duration_dummy || 3 },
    } });
    const ms = await tx.manuscript.create({ data: { registration_id: reg.id, seq_number: 1, title } });
    if (item) await tx.manuscriptItem.create({ data: {
      manuscript_id: ms.id, item_id: item.id, role: item.role, fee_snapshot: item.fee_per_unit,
      initial_days_snapshot: item.duration_initial, revision_days_snapshot: item.duration_revision, dummy_days_snapshot: item.duration_dummy,
    } });
    await tx.manuscriptVariant.create({ data: { manuscript_id: ms.id, ukuran: '21,0 x 29,7', oplah: 3000 } });
    await tx.physicalMasterIntake.create({ data: {
      registration_id: reg.id, format: 'A4', volume_count: 30, binding_method: 'JILID_LEPAS', condition: 'BAIK',
      receipt_no: `TT-LPMQ-ROTASI-UJI-${String(i).padStart(4, '0')}`, received_at: now, received_by_id: admin.id, status: 'RECEIVED',
    } });
    return allocateCoreTeam(tx, reg.id, user, null);
  });
  console.log(`${no} -> tim ${team?.core_team_number ?? '(tidak dialokasikan)'}`);
}

const after = await prisma.coreTeamRotation.findUnique({ where: { id: 1 } });
console.log(`Pointer rotasi sesudah seed: tim ${after?.next_team_number ?? '-'}`);
console.log('Buka: /internal/verifications?tab=NEED_ASSIGNMENT');
await prisma.$disconnect();
