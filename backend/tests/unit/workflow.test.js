import test from 'node:test';
import assert from 'node:assert/strict';
import { detectMime, MAX_UPLOAD_BYTES } from '../../src/services/storage.service.js';
import { assertManuscriptAccess } from '../../src/services/file-access.service.js';
import { calculateDueAt, jakartaDate } from '../../src/services/sla.service.js';
import { transitionStatus, TRANSITION_POLICY } from '../../src/services/registration.service.js';
import { signDocument, renderDraft } from '../../src/services/official-document.service.js';
import { confirmPaymentSchema } from '../../src/validators/workflow.validator.js';

test('upload rejects executable content, empty files and excessive size', () => {
  for (const bytes of [Buffer.from('MZ executable'), Buffer.alloc(0), Buffer.alloc(MAX_UPLOAD_BYTES + 1)]) {
    assert.throws(() => detectMime(bytes), error => error.statusCode === 400);
  }
  assert.equal(detectMime(Buffer.from('%PDF-1.4\n%%EOF')), 'application/pdf');
  assert.equal(detectMime(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0])), 'image/png');
  assert.equal(detectMime(Buffer.from([255, 216, 255, 0, 255, 217])), 'image/jpeg');
  assert.equal(detectMime(Buffer.from([0x50, 0x4B, 0x03, 0x04, 0, 0, 0, 0])), 'application/vnd.android.package-archive');
});

test('unassigned internal users and other publishers cannot access manuscripts', async () => {
  const db = { assignment: { findFirst: async () => null }, verificationAssignment: { findFirst: async () => null } };
  const reg = { id: 'r', publisher_id: 'p', status: 'DRAFT' };
  for (const user of [{ id: 'u', roles: ['PENTASHIH'] }, { id: 'u', roles: ['DOKUMENTATOR'] }, { id: 'u', publisherId: 'other', roles: ['PENERBIT'] }]) {
    await assert.rejects(assertManuscriptAccess(reg, user, false, db), error => error.statusCode === 403);
  }
  await assertManuscriptAccess(reg, { id: 'u', publisherId: 'p', roles: ['PENERBIT'] }, true, db);
  await assert.rejects(assertManuscriptAccess({ ...reg, status: 'TASHIH_IN_PROGRESS' }, { id: 'u', publisherId: 'p', roles: ['PENERBIT'] }, true, db), error => error.statusCode === 409);
});

test('distributor dan dokumentator hanya membaca naskah tim intinya, tanpa hak tulis', async () => {
  const db = { assignment: { findFirst: async () => null }, verificationAssignment: { findFirst: async () => null } };
  const reg = { id: 'r', core_distributor_id: 'dist', core_documenter_id: 'dok' };
  for (const [id, role] of [['dist', 'DISTRIBUTOR'], ['dok', 'DOKUMENTATOR']]) {
    await assertManuscriptAccess(reg, { id, roles: [role] }, false, db);
    await assert.rejects(assertManuscriptAccess(reg, { id, roles: [role] }, true, db), { statusCode: 403 });
    await assert.rejects(assertManuscriptAccess(reg, { id: 'lain', roles: [role] }, false, db), { statusCode: 403 });
  }
  await assert.rejects(assertManuscriptAccess(reg, { id: 'dist', roles: ['PENTASHIH'] }, false, db), { statusCode: 403 });
});

test('active pentashih assignment grants read access but not manuscript writes', async () => {
  const db = { assignment: { findFirst: async () => ({ id: 'a' }) } };
  const user = { id: 'u', roles: ['PENTASHIH'] };
  await assertManuscriptAccess({ id: 'r' }, user, false, db);
  await assert.rejects(assertManuscriptAccess({ id: 'r' }, user, true, db), error => error.statusCode === 403);
});

test('SLA uses complete master calendar including holidays, counted in working minutes', async () => {
  const db = { workingDay: { findMany: async () => [
    { date: new Date('2026-09-10Z'), is_working_day: true },
    { date: new Date('2026-09-11Z'), is_working_day: false },
    { date: new Date('2026-09-12Z'), is_working_day: true },
    { date: new Date('2026-09-13Z'), is_working_day: true },
  ] } };
  const due = await calculateDueAt(db, new Date('2026-09-10T08:00:00Z'), 2);
  // Kamis 15.00–16.00 (60) + 12 Sep (450) + 13 Sep 390 menit = 15.00 WIB
  assert.equal(due.toISOString(), '2026-09-13T08:00:00.000Z');
  assert.equal(jakartaDate(new Date('2026-09-10T18:00:00Z')), '2026-09-11');
  await assert.rejects(calculateDueAt({ workingDay: { findMany: async () => [{ date: new Date('2026-09-12Z'), is_working_day: true }] } }, new Date('2026-09-10Z'), 1), error => error.statusCode === 409);
});

test('manual status endpoint cannot bypass payment, assignment, approval, handover or official signing', async () => {
  for (const status of ['PAYMENT_VERIFICATION', 'WAITING_DISTRIBUTION', 'TASHIH_IN_PROGRESS', 'READY_FOR_STT', 'STT_ISSUED', 'READY_FOR_VERIFICATION']) {
    await assert.rejects(transitionStatus('id', status, '', { roles: ['SUPERADMIN'] }), error => error.statusCode === 409);
  }
  await assert.rejects(signDocument('id', { roles: ['SUPERADMIN'] }), error => error.statusCode === 403);
});

test('SOP verification separates assignment, approval, sending and physical receipt', () => {
  const policy = TRANSITION_POLICY;
  assert.equal(policy.READY_FOR_VERIFICATION.IN_VERIFICATION, undefined);
  assert.deepEqual(policy.READY_FOR_VERIFICATION.VERIFICATION_ASSIGNED.allowedRoles, ['ADMIN_INTERNAL', 'SUPERADMIN']);
  assert.equal(policy.READY_FOR_VERIFICATION.VERIFICATION_ASSIGNED.domainAction, true);
  assert.deepEqual(policy.VERIFICATION_ASSIGNED.IN_VERIFICATION.allowedRoles, ['VERIFIKATOR']);
  assert.equal(policy.WAITING_VERIFICATION_APPROVAL.AWAITING_PAYMENT, undefined);
  assert.deepEqual(policy.WAITING_VERIFICATION_APPROVAL.VERIFICATION_APPROVED.allowedRoles, ['KEPALA_LPMQ']);
  assert.deepEqual(policy.VERIFICATION_APPROVED.AWAITING_PAYMENT.allowedRoles, ['VERIFIKATOR']);
  assert.deepEqual(policy.VERIFICATION_APPROVED.REJECTED.allowedRoles, ['VERIFIKATOR']);
  assert.deepEqual(policy.REJECTED, {});
  assert.equal(policy.PAYMENT_VERIFICATION.WAITING_DISTRIBUTION, undefined);
  assert.deepEqual(policy.PAYMENT_VERIFICATION.WAITING_DISTRIBUTOR_RECEIPT.allowedRoles, ['VERIFIKATOR']);
  assert.deepEqual(policy.WAITING_DISTRIBUTOR_RECEIPT.WAITING_DISTRIBUTION.allowedRoles, ['DISTRIBUTOR']);
  assert.equal(policy.WAITING_VERIFICATION_APPROVAL.VERIFICATION_APPROVED.allowedRoles.includes('SUPERADMIN'), false);
});

test('payment confirmation rejects client-controlled amount and free-form file path', () => {
  assert.equal(confirmPaymentSchema.body.safeParse({ receipt_file_id: '../../receipt.pdf' }).success, false);
  assert.equal(confirmPaymentSchema.body.safeParse({ receipt_file_id: '00000000-0000-4000-8000-000000000001', amount: 1 }).success, false);
});

test('draft PDF is generated on the server and unsupported text fails explicitly', async () => {
  const draft = { status: 'DRAFT', document_type: 'BERITA_ACARA_TASHIH', document_no: 'DRAFT-1', version: 1, content_snapshot: { title: 'Naskah Uji' } };
  assert.equal((await renderDraft(draft)).subarray(0, 5).toString(), '%PDF-');
  await assert.rejects(renderDraft({ ...draft, content_snapshot: { title: 'القرآن' } }), error => error.statusCode === 422);
});
