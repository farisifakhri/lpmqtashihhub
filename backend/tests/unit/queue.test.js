import test from 'node:test';
import assert from 'node:assert/strict';
import { Prisma } from '@prisma/client';
import { queueItems, queuePagination, ACTIVE_REGISTRATION_STATUSES, REGISTRATION_SEGMENTS } from '../../src/services/queue-utils.js';
import { move } from '../../src/services/workflow-utils.js';
import { assertIsolatedTestDatabase } from '../../src/utils/test-database.js';
import { QUEUE_CONFIG } from '../../src/services/queue.config.js';
import {
  buildAdminPublisherRegistrationWhere,
  buildMasterIntakeQueueWhere,
  buildUnassignedVerificationWhere,
  buildVerificationAssignmentsWhere,
  buildMyAssignmentsWhere,
  buildHeadVerificationSignatureWhere,
  buildHeadSttSignatureWhere,
} from '../../src/services/queue-filters.js';
import { buildHandoverWhere } from '../../src/services/handover.service.js';
import { buildRegistrationScopeWhere } from '../../src/services/registration.service.js';
import { buildVerificationAssignmentWhere } from '../../src/services/verification-intake.service.js';
import { requireActiveRole } from '../../src/middlewares/active-role.middleware.js';
import { authenticate } from '../../src/middlewares/auth.middleware.js';


test('queue pagination rejects invalid offsets and bounds page size', () => {
  assert.deepEqual(queuePagination({ page: '-3', limit: '1000' }), { page: 1, limit: 100, skip: 0 });
  assert.deepEqual(queuePagination({ page: '2', limit: '20' }), { page: 2, limit: 20, skip: 20 });
  for (const value of ['NaN', '0', 'Infinity', '1.5']) assert.equal(queuePagination({ page: value }).page, 1);
  for (const status of ['DRAFT', 'COMPLETED', 'CANCELLED']) assert.equal(ACTIVE_REGISTRATION_STATUSES.includes(status), false);
  assert.equal(ACTIVE_REGISTRATION_STATUSES.includes('REJECTED'), false);
  assert.equal(REGISTRATION_SEGMENTS.PUBLISHER_ACTIONS.includes('REJECTED'), true);
});

test('queue positions are scoped to the filtered page and archives have no queue ticket', () => {
  const item = { id: 'r', entered: new Date() };
  const [result] = queueItems([item], record => record.entered, 20);
  assert.equal(result.queue_position, 21);
  assert.equal(result.queue_entered_at, item.entered);
  assert.equal(queueItems([item], record => record.entered, 0, false)[0].queue_position, null);
  assert.equal(item.queue_position, undefined);
});

test('every domain transition stamps the same stage entry and history timestamp', async () => {
  let update, history;
  const tx = {
    registration: { updateMany: async input => { update = input; return { count: 1 }; } },
    statusHistory: { create: async input => { history = input; } },
    auditLog: { create: async () => {} },
  };
  await move(tx, { id: 'r', status: 'READY_FOR_VERIFICATION' }, 'VERIFICATION_ASSIGNED', { id: 'u' }, 'Assigned');
  assert.equal(update.data.stage_entered_at, history.data.changed_at);
  assert.equal(history.data.to_status, 'VERIFICATION_ASSIGNED');
});

test('integration tests cannot use the shared application database', () => {
  for (const value of [undefined, 'mysql://root@localhost/lpmq_db', 'mysql://root@localhost/not_test_prod']) assert.throws(() => assertIsolatedTestDatabase(value));
  assert.equal(assertIsolatedTestDatabase('mysql://root@localhost/lpmq_fifo_123_test'), 'lpmq_fifo_123_test');
});

test('admin roles keep operational queues, SUPERADMIN includes payment verification, and PENANDATANGAN has no queue config', () => {
  assert.deepEqual(
    QUEUE_CONFIG.ADMIN_INTERNAL.map(({ key }) => key),
    ['publisher_registration_pending', 'master_intake_pending', 'verification_assignment_pending'],
  );
  assert.deepEqual(
    QUEUE_CONFIG.SUPERADMIN.map(({ key }) => key),
    ['publisher_registration_pending', 'master_intake_pending', 'verification_assignment_pending', 'payment_verification_pending'],
  );
  assert.equal(QUEUE_CONFIG.PENANDATANGAN, undefined);
});

test('queue list and count filters select the documented admin tabs', () => {
  const pubRegWhere = buildAdminPublisherRegistrationWhere({ status: 'DIAJUKAN', search: '  Mushaf  ' });
  assert.equal(pubRegWhere.status, 'DIAJUKAN');
  assert.ok(pubRegWhere.OR.some((c) => c.name?.contains === 'Mushaf'));
  assert.ok(pubRegWhere.OR.some((c) => c.registration_code?.contains === 'Mushaf'));
  assert.ok(pubRegWhere.OR.some((c) => c.email?.contains === 'Mushaf'));
  assert.ok(pubRegWhere.OR.some((c) => c.npwp?.contains === 'Mushaf'));
  assert.ok(pubRegWhere.OR.some((c) => c.nib?.contains === 'Mushaf'));
  assert.ok(pubRegWhere.OR.some((c) => c.pic_name?.contains === 'Mushaf'));
  assert.ok(pubRegWhere.OR.some((c) => c.pic_phone?.contains === 'Mushaf'));
  assert.ok(pubRegWhere.OR.some((c) => c.address?.contains === 'Mushaf'));

  const intakeWhere = buildMasterIntakeQueueWhere();
  assert.deepEqual(intakeWhere.OR.map(({ status, revision_source }) => [status, revision_source]), [
    ['READY_FOR_VERIFICATION', undefined],
    ['REVISION_REQUIRED', 'PHYSICAL_MASTER'],
    ['REVISION_REQUIRED', 'TASHIH_REVISION'],
  ]);
  assert.deepEqual(intakeWhere.OR[2].physical_master_intake, { status: 'PENDING' });
  // Belum dikirim penerbit (belum dispatch/resi) tidak boleh tampil di antrean Intake Admin.
  assert.equal(intakeWhere.OR[0].physical_dispatch_status, 'DISPATCHED');
  assert.equal(intakeWhere.OR[2].physical_dispatch_status, 'DISPATCHED');
  assert.deepEqual(buildUnassignedVerificationWhere(), {
    status: 'READY_FOR_VERIFICATION',
    physical_master_intake: { status: 'RECEIVED', receipt_no: { not: null } },
    verification_assignments: {
      none: {
        status: { in: ['ASSIGNED', 'IN_PROGRESS', 'WAITING_APPROVAL', 'WAITING_SIGNATURE', 'READY_TO_SEND'] },
      },
    },
  });
});

test('verifier queue config scopes counts to verifier assignments without changing other roles', () => {
  const verifier = { id: 'verifier-1', roles: ['VERIFIKATOR'] };
  assert.deepEqual(
    QUEUE_CONFIG.VERIFIKATOR.map(({ key, tab }) => [key, tab]),
    [
      ['verification_assigned', 'ASSIGNED'],
      ['verification_ready_to_send', 'READY_TO_SEND'],
      ['verification_bast_ready', 'BAST_READY'],
      ['payment_verification_pending', 'Perlu Verifikasi (PAID)'],
    ],
  );
  assert.deepEqual(QUEUE_CONFIG.ADMIN_INTERNAL.map(({ key }) => key), [
    'publisher_registration_pending',
    'master_intake_pending',
    'verification_assignment_pending',
  ]);
  assert.deepEqual(buildVerificationAssignmentsWhere({ status: 'ASSIGNED' }, verifier, { scopeToVerifier: true }), {
    verifier_id: 'verifier-1',
    status: 'ASSIGNED',
  });
  assert.deepEqual(
    buildVerificationAssignmentsWhere({ status: 'READY_TO_SEND' }, verifier, { scopeToVerifier: true }),
    { verifier_id: 'verifier-1', status: 'READY_TO_SEND' },
  );
  assert.deepEqual(
    buildVerificationAssignmentsWhere({ handover_ready: 'true' }, verifier, { scopeToVerifier: true }),
    {
      verifier_id: 'verifier-1',
      status: 'COMPLETED',
      registration: {
        core_distributor_id: { not: null },
        payment_records: { some: { status: 'VERIFIED' } },
        OR: [
          { status: 'PAYMENT_VERIFICATION', physical_handovers: { none: { status: 'PENDING' } } },
          { status: 'PHYSICAL_HANDOVER_CORRECTION_REQUIRED', physical_handovers: { some: { status: 'RETURNED' } } },
        ],
      },
    },
  );

  const verifierAdmin = { id: 'verifier-admin', roles: ['VERIFIKATOR', 'SUPERADMIN'] };
  assert.deepEqual(buildVerificationAssignmentsWhere({ status: 'ASSIGNED' }, verifierAdmin), { status: 'ASSIGNED' });
  assert.deepEqual(
    buildVerificationAssignmentsWhere({ status: 'ASSIGNED' }, verifierAdmin, { scopeToVerifier: true }),
    { verifier_id: 'verifier-admin', status: 'ASSIGNED' },
  );
});

test('payment verification count is scoped to the token user and does not change other roles', () => {
  const verifier = { id: 'verifier-from-token', roles: ['VERIFIKATOR'] };
  const paymentQueue = QUEUE_CONFIG.VERIFIKATOR.find(({ key }) => key === 'payment_verification_pending');

  assert.equal(paymentQueue.model, 'paymentRecord');
  assert.deepEqual(paymentQueue.buildWhere(verifier), {
    status: 'PAID',
    registration: {
      status: 'PAYMENT_VERIFICATION',
      verification_assignments: {
        some: {
          verifier_id: 'verifier-from-token',
          status: 'COMPLETED',
          decision: 'PASSED',
        },
      },
    },
  });
  assert.equal(QUEUE_CONFIG.ADMIN_INTERNAL.some(({ key }) => key === 'payment_verification_pending'), false);
  const superadminPaymentQueue = QUEUE_CONFIG.SUPERADMIN.find(({ key }) => key === 'payment_verification_pending');
  assert.ok(superadminPaymentQueue);
  assert.equal(superadminPaymentQueue.model, 'paymentRecord');
  assert.deepEqual(superadminPaymentQueue.buildWhere({ id: 'sa-1', roles: ['SUPERADMIN'] }), { status: 'PAID' });
});

test('publisher queues scope revisions and unpaid bills to the authenticated publisher', () => {
  const publisher = { id: 'publisher-user-1', publisherId: 'publisher-1', roles: ['PENERBIT'] };
  const revisionQueue = QUEUE_CONFIG.PENERBIT.find(({ key }) => key === 'publisher_revision_pending');
  const billingQueue = QUEUE_CONFIG.PENERBIT.find(({ key }) => key === 'publisher_billing_unpaid');
  const revisionWhere = revisionQueue.buildWhere(publisher);
  const matchesRevision = registration =>
    registration.publisher_id === revisionWhere.publisher_id &&
    revisionWhere.status.in.includes(registration.status);
  const billingWhere = billingQueue.buildWhere(publisher);
  const matchesBilling = payment =>
    payment.status === billingWhere.status &&
    payment.registration.publisher_id === billingWhere.registration.publisher_id;

  assert.deepEqual(
    QUEUE_CONFIG.PENERBIT.map(({ key, tab }) => [key, tab]),
    [
      ['publisher_revision_pending', 'Perlu Tindakan (revisi, koreksi, penolakan)'],
      ['publisher_billing_unpaid', 'Menunggu Bayar (UNPAID)'],
      ['publisher_finding_pending', 'Menunggu Tanggapan'],
    ],
  );
  assert.equal(revisionQueue.model, 'registration');
  assert.deepEqual(revisionWhere, {
    publisher_id: 'publisher-1',
    status: { in: ['REVISION_REQUIRED', 'REJECTED', 'PHYSICAL_HANDOVER_CORRECTION_REQUIRED'] },
  });
  assert.equal('revision_source' in revisionWhere, false);
  assert.equal(matchesRevision({ publisher_id: 'publisher-1', status: 'REVISION_REQUIRED', revision_source: null }), true);
  assert.equal(matchesRevision({ publisher_id: 'publisher-1', status: 'REVISION_REQUIRED', revision_source: 'OTHER' }), true);
  assert.equal(matchesRevision({ publisher_id: 'publisher-1', status: 'PHYSICAL_HANDOVER_CORRECTION_REQUIRED' }), true);
  assert.equal(matchesRevision({ publisher_id: 'publisher-1', status: 'REJECTED' }), true);
  const awaitingPayment = { publisher_id: 'publisher-1', status: 'AWAITING_PAYMENT', payment_status: 'UNPAID' };
  assert.equal(matchesRevision(awaitingPayment), false);
  assert.equal(matchesRevision({ publisher_id: 'publisher-2', status: 'REVISION_REQUIRED' }), false);

  assert.equal(billingQueue.model, 'paymentRecord');
  assert.deepEqual(billingWhere, {
    status: 'UNPAID',
    registration: { publisher_id: 'publisher-1' },
  });
  assert.equal(
    matchesBilling({ status: awaitingPayment.payment_status, registration: { publisher_id: awaitingPayment.publisher_id } }),
    true,
  );
  assert.equal(matchesBilling({ status: 'UNPAID', registration: { publisher_id: 'publisher-2' } }), false);
  assert.equal(QUEUE_CONFIG.ADMIN_INTERNAL.some(({ key }) => ['publisher_revision_pending', 'publisher_billing_unpaid'].includes(key)), false);
  assert.equal(QUEUE_CONFIG.SUPERADMIN.some(({ key }) => ['publisher_revision_pending', 'publisher_billing_unpaid'].includes(key)), false);
});

test('publisher queue counts reject accounts without a linked publisher', () => {
  const queue = QUEUE_CONFIG.PENERBIT.find(({ key }) => key === 'publisher_revision_pending');
  assert.throws(() => queue.buildWhere({ id: 'publisher-user-1', publisherId: null }), { statusCode: 403 });
});

test('distributor queues reuse list filters and stay scoped to the active distributor', () => {
  const firstUser = { id: 'distributor-1', roles: ['DISTRIBUTOR'] };
  const multiRoleUser = { id: 'distributor-1', roles: ['DISTRIBUTOR', 'SUPERADMIN'] };
  const otherUser = { id: 'distributor-2', roles: ['DISTRIBUTOR'] };
  const handoverQueue = QUEUE_CONFIG.DISTRIBUTOR.find(({ key }) => key === 'distribution_handover_pending');
  const registrationQueue = QUEUE_CONFIG.DISTRIBUTOR.find(({ key }) => key === 'distribution_team_pending');

  assert.deepEqual(QUEUE_CONFIG.DISTRIBUTOR.map(({ key, tab }) => [key, tab]), [
    ['distribution_handover_pending', 'HANDOVER / PENDING'],
    ['distribution_team_pending', 'ASSIGNMENT / WAITING_DISTRIBUTION'],
  ]);
  assert.equal(handoverQueue.model, 'physicalManuscriptHandover');
  assert.equal(registrationQueue.model, 'registration');
  assert.deepEqual(handoverQueue.buildWhere(firstUser), buildHandoverWhere(
    { status: 'PENDING' },
    firstUser,
  ));
  assert.deepEqual(handoverQueue.buildWhere(firstUser), { to_user_id: firstUser.id, status: 'PENDING' });
  assert.deepEqual(handoverQueue.buildWhere(multiRoleUser), handoverQueue.buildWhere(firstUser));
  assert.deepEqual(handoverQueue.buildWhere(otherUser), { to_user_id: otherUser.id, status: 'PENDING' });

  assert.deepEqual(registrationQueue.buildWhere(firstUser), {
    ...buildRegistrationScopeWhere(firstUser),
    status: 'WAITING_DISTRIBUTION',
  });
  assert.deepEqual(registrationQueue.buildWhere(firstUser), {
    core_distributor_id: firstUser.id,
    status: 'WAITING_DISTRIBUTION',
  });
  assert.deepEqual(registrationQueue.buildWhere(multiRoleUser), registrationQueue.buildWhere(firstUser));
  assert.deepEqual(registrationQueue.buildWhere(otherUser), {
    core_distributor_id: otherUser.id,
    status: 'WAITING_DISTRIBUTION',
  });

  for (const role of ['ADMIN_INTERNAL', 'SUPERADMIN', 'VERIFIKATOR', 'PENERBIT', 'PENTASHIH', 'DOKUMENTATOR', 'KEPALA_LPMQ']) {
    assert.equal((QUEUE_CONFIG[role] || []).some(({ key }) => key.startsWith('distribution_')), false);
  }
});

test('pentashih active count matches actionable assignments across both stages and all pages', () => {
  const pentashih = { id: 'pentashih-1', roles: ['PENTASHIH'] };
  const queue = QUEUE_CONFIG.PENTASHIH.find(({ key }) => key === 'tashih_active');
  const countWhere = queue.buildWhere(pentashih);

  assert.deepEqual(QUEUE_CONFIG.PENTASHIH.map(({ key, tab }) => [key, tab]), [
    ['tashih_active', 'Tugas Sidang Awal + Tashih Revisi & Dumi (aktif)'],
  ]);
  assert.equal(queue.model, 'assignment');
  assert.deepEqual(buildMyAssignmentsWhere(pentashih, { status: 'ACTIVE' }), {
    assignee_id: 'pentashih-1',
    status: { in: ['ASSIGNED', 'IN_PROGRESS', 'OVERDUE'] },
  });
  assert.deepEqual(countWhere, {
    assignee_id: 'pentashih-1',
    status: { in: ['ASSIGNED', 'IN_PROGRESS', 'OVERDUE'] },
    reviews: { none: {} },
  });

  const matches = assignment =>
    assignment.assignee_id === countWhere.assignee_id &&
    countWhere.status.in.includes(assignment.status) &&
    assignment.reviews.length === 0;
  assert.equal(matches({ assignee_id: 'pentashih-1', status: 'ASSIGNED', stage: 'INITIAL', reviews: [] }), true);
  assert.equal(matches({ assignee_id: 'pentashih-1', status: 'OVERDUE', stage: 'REVISION', reviews: [] }), true);
  assert.equal(matches({ assignee_id: 'pentashih-1', status: 'IN_PROGRESS', stage: 'DUMMY', reviews: [] }), true);
  assert.equal(matches({ assignee_id: 'pentashih-1', status: 'ASSIGNED', stage: 'INITIAL', reviews: [{ id: 'review-1' }] }), false);
  assert.equal(matches({ assignee_id: 'pentashih-2', status: 'ASSIGNED', stage: 'INITIAL', reviews: [] }), false);
  assert.equal(matches({ assignee_id: 'pentashih-1', status: 'COMPLETED', stage: 'INITIAL', reviews: [] }), false);

  assert.equal(QUEUE_CONFIG.PENERBIT.some(({ key }) => key === 'tashih_active'), false);
  assert.equal(QUEUE_CONFIG.SUPERADMIN.some(({ key }) => key === 'tashih_active'), false);
});

test('head queues match approval and actionable signature filters', async () => {
  const head = { id: 'head-from-token', roles: ['KEPALA_LPMQ'] };
  const approvalQueue = QUEUE_CONFIG.KEPALA_LPMQ.find(({ key }) => key === 'verification_approval_pending');
  const signatureQueue = QUEUE_CONFIG.KEPALA_LPMQ.find(({ key }) => key === 'head_signature_pending');

  assert.deepEqual(QUEUE_CONFIG.KEPALA_LPMQ.map(({ key, tab }) => [key, tab]), [
    ['verification_approval_pending', 'WAITING_APPROVAL'],
    ['head_signature_pending', 'NEED_MY_SIGN'],
  ]);
  assert.equal(approvalQueue.model, 'verificationAssignment');
  assert.deepEqual(
    approvalQueue.buildWhere(head),
    buildVerificationAssignmentWhere({ registration_status: 'WAITING_VERIFICATION_APPROVAL' }, head),
  );
  assert.deepEqual(approvalQueue.buildWhere(head), {
    registration: { status: 'WAITING_VERIFICATION_APPROVAL' },
  });

  assert.deepEqual(buildHeadVerificationSignatureWhere(head), {
    document_type: {
      in: ['SURAT_HASIL_VERIFIKASI', 'SURAT_PEMBERITAHUAN_HASIL_VERIFIKASI', 'BERITA_ACARA_VERIFIKASI'],
    },
    status: { in: ['APPROVED', 'SIGNING'] },
    OR: [
      {
        signatories: {
          some: { signer_user_id: head.id, sign_order: 1, status: 'PENDING' },
        },
      },
      {
        AND: [
          { signatories: { some: { signer_user_id: head.id, sign_order: 2, status: 'PENDING' } } },
          { signatories: { some: { sign_order: 1, status: 'SIGNED' } } },
        ],
      },
    ],
  });

  const sttWhere = buildHeadSttSignatureWhere(head);
  assert.equal(sttWhere.document_type, 'SURAT_TANDA_TASHIH');
  assert.equal(sttWhere.status, 'DRAFT');
  assert.deepEqual(sttWhere.registration, { status: { in: ['READY_FOR_STT', 'STT_ISSUED'] } });
  const kepalaPending = (extra = {}) => ({
    some: {
      signing_status: 'PENDING',
      name_position_snapshot: { endsWith: "(Kepala Lajnah Pentashihan Mushaf Al-Qur'an)" },
      ...extra,
    },
  });
  const parafCompleted = { path: '$.tu_workflow.status', equals: 'PARAF_COMPLETED' };
  // Kepala: paraf seluruh Pemaraf lengkap dan baris jabatan Kepala miliknya masih PENDING
  assert.deepEqual(sttWhere.content_snapshot, parafCompleted);
  assert.deepEqual(sttWhere.signatories, kepalaPending({ signer_user_id: head.id }));

  const superadminHead = { id: 'head-admin-from-token', roles: ['KEPALA_LPMQ', 'SUPERADMIN'] };
  assert.deepEqual(buildHeadSttSignatureWhere(superadminHead).signatories, kepalaPending());

  // Pemaraf: draf sudah diserahkan, paraf belum lengkap, dan belum ia paraf sendiri
  const pemarafWhere = buildHeadSttSignatureWhere({ id: 'pemaraf-1', roles: ['KEPALA_LPMQ'], isPemaraf: true });
  assert.deepEqual(pemarafWhere.content_snapshot, { path: '$.tu_workflow.submitted_at', not: Prisma.DbNull });
  assert.deepEqual(pemarafWhere.NOT, [{ content_snapshot: parafCompleted }]);
  assert.deepEqual(pemarafWhere.signatories, { none: { signer_user_id: 'pemaraf-1', signing_status: 'SIGNED' } });
  assert.equal(buildHeadVerificationSignatureWhere(superadminHead).OR[0].signatories.some.signer_user_id, superadminHead.id);

  let verificationWhere;
  let sttWhereFromCount;
  const count = await signatureQueue.count({
    verificationDocument: { count: async ({ where }) => { verificationWhere = where; return 3; } },
    officialDocument: { count: async ({ where }) => { sttWhereFromCount = where; return 2; } },
  }, head);
  assert.equal(count, 5);
  assert.deepEqual(verificationWhere, buildHeadVerificationSignatureWhere(head));
  assert.deepEqual(sttWhereFromCount, buildHeadSttSignatureWhere(head));

  for (const role of ['ADMIN_INTERNAL', 'SUPERADMIN', 'VERIFIKATOR', 'PENERBIT', 'DISTRIBUTOR', 'PENTASHIH', 'DOKUMENTATOR']) {
    assert.equal((QUEUE_CONFIG[role] || []).some(({ key }) => ['verification_approval_pending', 'head_signature_pending'].includes(key)), false);
  }
});

test('active role middleware accepts only a role owned by the authenticated user', () => {
  const next = () => {};
  const acceptedRequest = { headers: { 'x-active-role': 'ADMIN_INTERNAL' }, user: { roles: ['ADMIN_INTERNAL'] } };
  requireActiveRole(acceptedRequest, {}, next);
  assert.equal(acceptedRequest.activeRole, 'ADMIN_INTERNAL');

  // Pemaraf mengirim role identitas PEMARAF; antreannya memakai antrean Kepala LPMQ
  const pemarafRequest = { headers: { 'x-active-role': 'PEMARAF' }, user: { roles: ['KEPALA_LPMQ'], isPemaraf: true } };
  requireActiveRole(pemarafRequest, {}, next);
  assert.equal(pemarafRequest.activeRole, 'KEPALA_LPMQ');

  let statusCode;
  let body;
  const rejectedResponse = {
    status(code) {
      statusCode = code;
      return this;
    },
    json(value) {
      body = value;
      return this;
    },
  };
  const rejectedRequest = { headers: { 'x-active-role': 'SUPERADMIN' }, user: { roles: ['ADMIN_INTERNAL'] } };
  requireActiveRole(rejectedRequest, rejectedResponse, next);
  assert.equal(statusCode, 403);
  assert.equal(body.success, false);
  assert.equal(rejectedRequest.activeRole, undefined);

  // Akun bukan pemaraf tidak bisa memakai PEMARAF untuk masuk antrean Kepala
  statusCode = undefined;
  const fakePemaraf = { headers: { 'x-active-role': 'PEMARAF' }, user: { roles: ['KEPALA_LPMQ'], isPemaraf: false } };
  requireActiveRole(fakePemaraf, rejectedResponse, next);
  assert.equal(statusCode, 403);
});

test('authentication rejects a queue request without a token', async () => {
  let statusCode;
  let body;
  const response = {
    status(code) {
      statusCode = code;
      return this;
    },
    json(value) {
      body = value;
      return this;
    },
  };
  await authenticate({ headers: {} }, response, () => {
    assert.fail('next must not be called without a token');
  });
  assert.equal(statusCode, 401);
  assert.equal(body.success, false);
});

test('riwayat naskah selesai distributor hanya memuat tahap pengarsipan', () => {
  assert.deepEqual(REGISTRATION_SEGMENTS.DISTRIBUTION_ARCHIVE, ['DOCUMENTATION_IN_PROGRESS', 'COMPLETED']);
  // Distributor hanya melihat naskah yang ia tangani.
  assert.deepEqual(buildRegistrationScopeWhere({ id: 'd1', roles: ['DISTRIBUTOR'] }), { core_distributor_id: 'd1' });
});
