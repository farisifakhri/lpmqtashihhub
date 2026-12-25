import 'dotenv/config';
import assert from 'node:assert/strict';
import { prisma } from '../../src/config/database.js';
import { assertIsolatedTestDatabase } from '../../src/utils/test-database.js';
import { listRegistrations } from '../../src/services/registration.service.js';
import { listVerificationAssignments } from '../../src/services/verification-intake.service.js';
import { listHandovers } from '../../src/services/handover.service.js';
import { listPayments } from '../../src/services/payment.service.js';
import { QUEUE_CONFIG } from '../../src/services/queue.config.js';
import { move } from '../../src/services/workflow-utils.js';
assertIsolatedTestDatabase(process.env.DATABASE_URL);
try {
  const publisher = await prisma.publisher.findFirst();
  const service = await prisma.serviceType.findFirst();
  const verifier = await prisma.user.findUnique({ where: { email: 'verifikator@lpmq.kemenag.go.id' } });
  const distributor = await prisma.user.findUnique({ where: { email: 'distributor@lpmq.kemenag.go.id' } });
  const head = await prisma.user.findUnique({ where: { email: 'kepala@lpmq.kemenag.go.id' } });
  const admin = { id: head.id, roles: ['SUPERADMIN', 'KEPALA_LPMQ'] };
  const headCounts = await Promise.all(QUEUE_CONFIG.KEPALA_LPMQ.map(async queue => {
    if (queue.count) return queue.count(prisma, { id: head.id, roles: ['KEPALA_LPMQ'] });
    return prisma[queue.model].count({ where: queue.buildWhere({ id: head.id, roles: ['KEPALA_LPMQ'] }) });
  }));
  assert.ok(headCounts.every(Number.isInteger), 'Head queue count queries should execute successfully.');
  const distributorUser = { id: distributor.id, roles: ['DISTRIBUTOR'] };
  const distributorCounts = await Promise.all(QUEUE_CONFIG.DISTRIBUTOR.map(queue =>
    prisma[queue.model].count({ where: queue.buildWhere(distributorUser) })
  ));
  assert.ok(distributorCounts.every(Number.isInteger), 'Distributor queue count queries should execute successfully.');
  const old = new Date('2026-09-01T00:00:00Z'), newer = new Date('2026-09-02T00:00:00Z');
  const a = await prisma.registration.create({ data: { registration_no: 'FIFO-PROBE-A', title: 'FIFO probe A', publisher_id: publisher.id, service_type_id: service.id, status: 'WAITING_VERIFICATION_APPROVAL', created_at: old, stage_entered_at: newer } });
  const b = await prisma.registration.create({ data: { registration_no: 'FIFO-PROBE-B', title: 'FIFO probe B', publisher_id: publisher.id, service_type_id: service.id, status: 'WAITING_VERIFICATION_APPROVAL', created_at: newer, stage_entered_at: old } });
  const page = await listRegistrations({ user: admin, search: 'FIFO probe', queueOnly: true, page: 1, limit: 1 });
  assert.equal(page.items[0].id, b.id, 'Stage entry wins over draft creation');
  assert.equal(page.pagination.total, 2);
  assert.equal(page.items[0].queue_position, 1);
  assert.equal((await listRegistrations({ user: admin, search: 'FIFO probe', page: 2, limit: 1 })).items[0].id, a.id);
  assert.equal((await listRegistrations({ user: { roles: ['PENERBIT'], publisherId: 'other' }, search: 'FIFO probe' })).pagination.total, 0);
  const va = await prisma.verificationAssignment.create({ data: { registration_id: a.id, verifier_id: verifier.id, assigned_at: old, due_at: newer } });
  const vb = await prisma.verificationAssignment.create({ data: { registration_id: b.id, verifier_id: verifier.id, assigned_at: newer } });
  assert.equal((await listVerificationAssignments({ registration_status: 'WAITING_VERIFICATION_APPROVAL', page: 1, limit: 20 }, admin)).items[0].id, vb.id);
  // Draf yang diajukan sebelum akun Pemaraf ada: begitu Pemaraf aktif, daftar tidak boleh menyebutnya siap disahkan.
  await prisma.verificationAssignment.update({ where: { id: vb.id }, data: { status: 'WAITING_APPROVAL' } });
  const draft = async () => (await listVerificationAssignments({ registration_status: 'WAITING_VERIFICATION_APPROVAL', page: 1, limit: 20 }, admin)).items.find(item => item.id === vb.id);
  assert.equal((await draft()).paraf, null);
  const pemaraf = await prisma.user.create({ data: { name: 'Pemaraf Uji', email: 'pemaraf-fifo@example.test', password_hash: '-', status: 'ACTIVE', roles: { create: { role: { connect: { code: 'PEMARAF' } } } } } });
  assert.equal((await draft()).paraf?.complete, false);
  await prisma.user.delete({ where: { id: pemaraf.id } });
  await prisma.verificationAssignment.update({ where: { id: vb.id }, data: { status: 'ASSIGNED' } });
  const verifierInbox = await listVerificationAssignments({ status: 'ASSIGNED', page: 1, limit: 20 }, { id: verifier.id, roles: ['VERIFIKATOR'] });
  assert.equal(verifierInbox.items[0].id, va.id);
  // Kartu inbox butuh kalender libur & target agar sisa SLA tidak menghitung hari libur.
  assert.equal(verifierInbox.items[0].sla?.target_minutes, 900);
  assert.ok(Array.isArray(verifierInbox.items[0].sla.holidays));
  for (const [reg, created] of [[a, newer], [b, old]]) {
    await prisma.physicalManuscriptHandover.create({ data: { registration_id: reg.id, from_user_id: verifier.id, to_user_id: distributor.id, created_at: created } });
    await prisma.paymentRecord.create({ data: { registration_id: reg.id, billing_no: `FIFO-${reg.id}`, amount: 100, status: 'PAID', created_at: reg.created_at } });
  }
  assert.equal((await listHandovers({ status: 'PENDING' }, admin)).items[0].registration_id, b.id);
  assert.equal((await listPayments({ status: 'PAID' }, admin)).items[0].registration_id, b.id);
  await prisma.$transaction(tx => move(tx, b, 'IN_VERIFICATION', { id: verifier.id }, 'FIFO stage entry probe'));
  const updated = await prisma.registration.findUnique({ where: { id: b.id } });
  assert.ok(updated.stage_entered_at > newer, 'Entering a new stage resets queue age');
  const history = await prisma.statusHistory.findFirst({ where: { registration_id: b.id } });
  assert.equal(updated.stage_entered_at.getTime(), history.changed_at.getTime());
  console.log('FIFO integration probes passed: stage order, pagination, ownership, verification, approval, payment, handover and re-entry.');
  await prisma.registration.deleteMany({ where: { id: { in: [a.id, b.id] } } });
} finally { await prisma.$disconnect(); }
