import test from 'node:test';
import assert from 'node:assert/strict';
import { prisma } from '../../src/config/database.js';
import { recordReview, approveDistribution } from '../../src/services/distribution.service.js';
import { reviewSchema, myTasksQuerySchema } from '../../src/validators/workflow.validator.js';
import { handoverQuerySchema } from '../../src/validators/handover.validator.js';

function createMockTx(overrides = {}) {
  const mockTx = {
    $queryRaw: async () => [],
    registration: {
      findUnique: async () => ({ id: 'reg-1', status: 'TASHIH_IN_PROGRESS', publisher_id: 'pub-1' }),
      updateMany: async () => ({ count: 1 }),
      update: async ({ data }) => ({ id: 'reg-1', ...data }),
      ...overrides.registration,
    },
    assignment: {
      findUnique: async () => null,
      findFirst: async () => null,
      findMany: async () => [],
      update: async ({ data }) => ({ id: 'assign-1', ...data }),
      ...overrides.assignment,
    },
    tashihReview: {
      create: async ({ data }) => ({ id: 'rev-1', ...data }),
      ...overrides.tashihReview,
    },
    statusHistory: {
      create: async ({ data }) => ({ id: 'hist-1', ...data }),
      ...overrides.statusHistory,
    },
    auditLog: {
      create: async () => ({ id: 'audit-1' }),
      ...overrides.auditLog,
    },
    notification: {
      create: async ({ data }) => ({ id: 'notif-1', ...data }),
      ...overrides.notification,
    },
    user: {
      findMany: async () => [],
      ...overrides.user,
    },
    publisher: {
      findUnique: async () => ({ id: 'pub-1', user_id: 'pub-user-1' }),
      ...overrides.publisher,
    },
    physicalMasterIntake: {
      updateMany: async () => ({ count: 1 }),
      ...overrides.physicalMasterIntake,
    },
    storedFile: {
      findUnique: async ({ where }) => ({ id: where?.id || '123e4567-e89b-12d3-a456-426614174000', mime_type: 'application/pdf' }),
      ...overrides.storedFile,
    },
    ...overrides,
  };
  return mockTx;
}

test('reviewSchema validates review result and notes correctly', () => {
  assert.equal(reviewSchema.body.safeParse({ result: 'PASSED', notes: 'Lafaz dan tanda baca sesuai mushaf standar', recap_file_id: '123e4567-e89b-12d3-a456-426614174000' }).success, true);
  assert.equal(reviewSchema.body.safeParse({ result: 'REVISION_REQUIRED', notes: 'Perbaiki ayat 15 surat Al-Baqarah', recap_file_id: '123e4567-e89b-12d3-a456-426614174000' }).success, true);
  // Invalid result
  assert.equal(reviewSchema.body.safeParse({ result: 'INVALID_STATUS', notes: 'Catatan' }).success, false);
});

test('myTasksQuerySchema bounds paging and rejects unsupported filters', () => {
  assert.deepEqual(myTasksQuerySchema.query.parse({}), { page: 1, limit: 20 });
  assert.deepEqual(myTasksQuerySchema.query.parse({ status: 'ACTIVE', page: '2', limit: '50' }), { status: 'ACTIVE', page: 2, limit: 50 });
  assert.equal(myTasksQuerySchema.query.safeParse({ status: 'UNKNOWN' }).success, false);
  assert.equal(myTasksQuerySchema.query.safeParse({ page: '0' }).success, false);
  assert.equal(myTasksQuerySchema.query.safeParse({ limit: '101' }).success, false);
  assert.equal(myTasksQuerySchema.query.safeParse({ role: 'SUPERADMIN' }).success, false);
});

test('handoverQuerySchema interprets false literally and bounds search', () => {
  assert.equal(handoverQuerySchema.query.parse({ my_tasks: 'false' }).my_tasks, false);
  assert.equal(handoverQuerySchema.query.safeParse({ search: 'a'.repeat(192) }).success, false);
  assert.equal(handoverQuerySchema.query.safeParse({ stage: 'UNKNOWN' }).success, false);
});

test('recordReview enforces PENTASHIH role and task ownership', async () => {
  const originalTx = prisma.$transaction;

  try {
    prisma.$transaction = async (cb) => {
      return cb(createMockTx({}));
    };

    // 1. Non-PENTASHIH is rejected with 403
    await assert.rejects(
      recordReview('assign-1', { result: 'PASSED', notes: 'OK' }, { id: 'u1', roles: ['VERIFIKATOR'] }),
      (err) => err.statusCode === 403
    );

    // 2. Pentashih trying to record review on someone else's assignment is rejected with 403
    prisma.$transaction = async (cb) => {
      return cb(createMockTx({
        assignment: {
          findUnique: async ({ where }) => ({
            id: where.id,
            registration_id: 'reg-1',
            assignee_id: 'other-user',
            status: 'ASSIGNED',
            reviews: [],
          }),
        },
      }));
    };

    await assert.rejects(
      recordReview('assign-1', { result: 'PASSED', notes: 'OK' }, { id: 'my-user', roles: ['PENTASHIH'] }),
      (err) => err.statusCode === 403 && err.message.includes('bukan tanggung jawab Anda')
    );

    // 3. Pentashih trying to overwrite already COMPLETED assignment is rejected with 409
    prisma.$transaction = async (cb) => {
      return cb(createMockTx({
        assignment: {
          findUnique: async ({ where }) => ({
            id: where.id,
            registration_id: 'reg-1',
            assignee_id: 'my-user',
            status: 'COMPLETED',
            reviews: [{ id: 'rev-1', result: 'PASSED' }],
          }),
        },
      }));
    };

    await assert.rejects(
      recordReview('assign-1', { result: 'PASSED', notes: 'OK' }, { id: 'my-user', roles: ['PENTASHIH'] }),
      (err) => err.statusCode === 409 && err.message.includes('tidak dapat ditimpa')
    );
  } finally {
    prisma.$transaction = originalTx;
  }
});

test('recordReview successfully stores review and transitions assignment status to COMPLETED', async () => {
  const originalTx = prisma.$transaction;
  let createdReview = null;
  let updatedAssignment = null;
  let auditCreated = null;

  try {
    prisma.$transaction = async (cb) => {
      return cb(createMockTx({
        assignment: {
          findUnique: async ({ where }) => ({
            id: where.id,
            registration_id: 'reg-1',
            assignee_id: 'pentashih-1',
            status: 'ASSIGNED',
            reviews: [],
          }),
          update: async ({ where, data }) => {
            updatedAssignment = { id: where.id, ...data };
            return updatedAssignment;
          },
        },
        tashihReview: {
          create: async ({ data }) => {
            createdReview = { id: 'rev-100', ...data };
            return createdReview;
          },
        },
        auditLog: {
          create: async ({ data }) => {
            auditCreated = data;
            return { id: 'audit-1', ...data };
          },
        },
      }));
    };

    const res = await recordReview(
      'assign-1',
      { result: 'PASSED', notes: 'Semua rasm usmani telah sesuai kriteria.', recap_file_id: '123e4567-e89b-12d3-a456-426614174000' },
      { id: 'pentashih-1', roles: ['PENTASHIH'] }
    );

    assert.equal(res.id, 'rev-100');
    assert.equal(res.result, 'PASSED');
    assert.equal(updatedAssignment.status, 'COMPLETED');
    assert.equal(auditCreated.action, 'TASHIH_REVIEW');
  } finally {
    prisma.$transaction = originalTx;
  }
});

test('approveDistribution enforces DISTRIBUTOR role and completeness of all pentashih reviews', async () => {
  const originalTx = prisma.$transaction;

  try {
    prisma.$transaction = async (cb) => {
      return cb(createMockTx({}));
    };

    // 1. ADMIN_INTERNAL or PENTASHIH is rejected with 403
    await assert.rejects(
      approveDistribution('reg-1', { result: 'PASSED', notes: 'OK' }, { id: 'u1', roles: ['ADMIN_INTERNAL'] }),
      (err) => err.statusCode === 403
    );
    await assert.rejects(
      approveDistribution('reg-1', { result: 'PASSED', notes: 'OK' }, { id: 'u2', roles: ['PENTASHIH'] }),
      (err) => err.statusCode === 403
    );

    // 2. Rejects if not all team pentashih have completed reviews (409)
    prisma.$transaction = async (cb) => {
      return cb(createMockTx({
        assignment: {
          findFirst: async () => ({ iteration: 1 }),
          findMany: async () => [
            { id: 'a1', status: 'COMPLETED', reviews: [{ id: 'r1', result: 'PASSED', recap_file_id: 'file-1' }] },
            { id: 'a2', status: 'ASSIGNED', reviews: [] }, // Still ongoing
          ],
        },
      }));
    };

    await assert.rejects(
      approveDistribution('reg-1', { result: 'PASSED', notes: 'Lulus' }, { id: 'dist-1', roles: ['DISTRIBUTOR'] }),
      (err) => err.statusCode === 409 && err.message.includes('masih ada penugasan yang belum selesai')
    );

    // 2b. Allows decision when forceOverride is true even if assignments are incomplete
    let updatedAssignments = [];
    prisma.$transaction = async (cb) => {
      return cb(createMockTx({
        assignment: {
          findFirst: async () => ({ iteration: 1, stage: 'INITIAL' }),
          findMany: async () => [
            { id: 'a1', status: 'COMPLETED', reviews: [{ id: 'r1', result: 'PASSED', recap_file_id: 'file-1' }] },
            { id: 'a2', status: 'ASSIGNED', reviews: [] },
          ],
          update: async ({ where, data }) => {
            updatedAssignments.push({ where, data });
            return { id: where.id, ...data };
          },
        },
      }));
    };

    const overrideRes = await approveDistribution('reg-1', { result: 'PASSED', notes: 'Lulus dengan override', forceOverride: true }, { id: 'dist-1', roles: ['DISTRIBUTOR'] });
    assert.ok(overrideRes);
    assert.ok(updatedAssignments.some(u => u.where.id === 'a2' && u.data.status === 'COMPLETED'), 'Penugasan yang belum selesai harus diselesaikan otomatis saat override');

    // 3. Rejects PASSED decision on DUMMY stage if any pentashih flagged REVISION_REQUIRED (409)
    prisma.$transaction = async (cb) => {
      return cb(createMockTx({
        assignment: {
          findFirst: async () => ({ iteration: 1, stage: 'DUMMY' }),
          findMany: async () => [
            { id: 'a1', status: 'COMPLETED', reviews: [{ id: 'r1', result: 'PASSED', recap_file_id: 'file-1' }] },
            { id: 'a2', status: 'COMPLETED', reviews: [{ id: 'r2', result: 'REVISION_REQUIRED', recap_file_id: 'file-2' }] },
          ],
        },
      }));
    };

    await assert.rejects(
      approveDistribution('reg-1', { result: 'PASSED', notes: 'Lulus' }, { id: 'dist-1', roles: ['DISTRIBUTOR'] }),
      (err) => err.statusCode === 409 && err.message.includes('masih ada hasil sidang yang tidak lulus')
    );
  } finally {
    prisma.$transaction = originalTx;
  }
});

test('approveDistribution allows PASSED decision on INITIAL stage even with REVISION_REQUIRED reviews (transition to NASKAH_DUMI)', async () => {
  const originalTx = prisma.$transaction;
  let statusHistory = null;
  let updatedRegistration = null;

  try {
    prisma.$transaction = async (cb) => {
      return cb(createMockTx({
        assignment: {
          findFirst: async () => ({ iteration: 1, stage: 'INITIAL' }),
          findMany: async () => [
            { id: 'a1', status: 'COMPLETED', reviews: [{ id: 'r1', result: 'PASSED', recap_file_id: 'file-1' }] },
            { id: 'a2', status: 'COMPLETED', reviews: [{ id: 'r2', result: 'REVISION_REQUIRED', recap_file_id: 'file-2' }] },
          ],
        },
        registration: {
          findUnique: async () => ({
            id: 'reg-1',
            status: 'TASHIH_IN_PROGRESS',
            publisher_id: 'pub-1',
            publisher: { legal_name: 'PT Mushaf Utama' },
          }),
          updateMany: async () => ({ count: 1 }),
          update: async ({ data }) => {
            updatedRegistration = data;
            return { id: 'reg-1', ...data };
          },
        },
        statusHistory: {
          create: async ({ data }) => {
            statusHistory = data;
            return { id: 'hist-1', ...data };
          },
        },
        officialDocument: {
          count: async () => 0,
          create: async ({ data }) => ({ id: 'doc-1', ...data }),
        },
        user: {
          findMany: async () => [{ id: 'pub-user-1', name: 'Penerbit Admin', publisher_id: 'pub-1' }],
        },
        notification: {
          create: async () => ({ id: 'notif-1' }),
        },
      }));
    };

    const res = await approveDistribution(
      'reg-1',
      { result: 'PASSED', notes: 'Loloskan ke tahap dumi fisik' },
      { id: 'dist-1', roles: ['DISTRIBUTOR'] }
    );

    assert.equal(statusHistory.to_status, 'REVISION_REQUIRED');
    assert.equal(updatedRegistration.revision_source, 'TASHIH_REVISION');
    assert.ok(res);
  } finally {
    prisma.$transaction = originalTx;
  }
});

test('approveDistribution transitions to READY_FOR_STT on PASSED and notifies signatories', async () => {
  const originalTx = prisma.$transaction;
  let statusHistory = null;
  let notifications = [];

  try {
    prisma.$transaction = async (cb) => {
      return cb(createMockTx({
        assignment: {
          findFirst: async () => ({ iteration: 1, stage: 'DUMMY' }),
          findMany: async () => [
            { id: 'a1', status: 'COMPLETED', reviews: [{ id: 'r1', result: 'PASSED', recap_file_id: 'file-1' }] },
            { id: 'a2', status: 'COMPLETED', reviews: [{ id: 'r2', result: 'PASSED', recap_file_id: 'file-2' }] },
          ],
        },
        statusHistory: {
          create: async ({ data }) => {
            statusHistory = data;
            return { id: 'hist-1', ...data };
          },
        },
        user: {
          findMany: async () => [
            { id: 'kepala-1', name: 'Kepala LPMQ' },
            { id: 'dok-1', name: 'Dokumentator' },
          ],
        },
        notification: {
          create: async ({ data }) => {
            notifications.push(data);
            return { id: 'notif-1', ...data };
          },
        },
      }));
    };

    const res = await approveDistribution(
      'reg-1',
      { result: 'PASSED', notes: 'Seluruh pentashih menyetujui mushaf tanpa koreksi' },
      { id: 'dist-1', roles: ['DISTRIBUTOR'] }
    );

    assert.equal(statusHistory.to_status, 'READY_FOR_STT');
    assert.equal(notifications.length, 2);
    assert.equal(notifications[0].type, 'READY_FOR_STT');
  } finally {
    prisma.$transaction = originalTx;
  }
});

test('approveDistribution transitions to REVISION_REQUIRED and notifies publisher users', async () => {
  const originalTx = prisma.$transaction;
  let statusHistory = null;
  let notifications = [];

  try {
    prisma.$transaction = async (cb) => {
      return cb(createMockTx({
        assignment: {
          findFirst: async () => ({ iteration: 1 }),
          findMany: async () => [
            { id: 'a1', status: 'COMPLETED', reviews: [{ id: 'r1', result: 'REVISION_REQUIRED', recap_file_id: '123e4567-e89b-12d3-a456-426614174000' }] },
          ],
        },
        statusHistory: {
          create: async ({ data }) => {
            statusHistory = data;
            return { id: 'hist-1', ...data };
          },
        },
        user: {
          findMany: async () => [
            { id: 'pub-user-1', name: 'Penerbit Admin', publisher_id: 'pub-1' },
          ],
        },
        notification: {
          create: async ({ data }) => {
            notifications.push(data);
            return { id: 'notif-1', ...data };
          },
        },
      }));
    };

    const res = await approveDistribution(
      'reg-1',
      { result: 'REVISION_REQUIRED', notes: 'Perbaiki harakat surat Al-Fatihah' },
      { id: 'dist-1', roles: ['DISTRIBUTOR'] }
    );

    assert.equal(statusHistory.to_status, 'REVISION_REQUIRED');
    assert.equal(notifications.length, 1);
    assert.equal(notifications[0].type, 'REVISION_REQUIRED');
    assert.equal(notifications[0].user_id, 'pub-user-1');
  } finally {
    prisma.$transaction = originalTx;
  }
});

test('recordReview completes all juz_items in assignment and records recap_file_id', async () => {
  const originalTx = prisma.$transaction;
  let updatedJuz = null;
  let createdReview = null;

  try {
    prisma.$transaction = async (cb) => {
      return cb(createMockTx({
        assignment: {
          findUnique: async () => ({
            id: 'assign-range',
            registration_id: 'reg-1',
            assignee_id: 'pentashih-1',
            status: 'IN_PROGRESS',
            reviews: [],
            juz_items: [{ id: 'j1', juz_number: 1 }, { id: 'j2', juz_number: 2 }],
          }),
          update: async ({ data }) => ({ id: 'assign-range', ...data }),
        },
        assignmentJuz: {
          updateMany: async ({ where, data }) => {
            updatedJuz = { where, data };
            return { count: 2 };
          },
        },
        tashihReview: {
          create: async ({ data }) => {
            createdReview = { id: 'rev-200', ...data };
            return createdReview;
          },
        },
      }));
    };

    const res = await recordReview(
      'assign-range',
      { result: 'REVISION_REQUIRED', notes: 'Ada koreksi rasm', recap_file_id: '123e4567-e89b-12d3-a456-426614174000' },
      { id: 'pentashih-1', roles: ['PENTASHIH'] }
    );

    assert.equal(res.id, 'rev-200');
    assert.equal(res.result, 'REVISION_REQUIRED');
    assert.equal(res.recap_file_id, '123e4567-e89b-12d3-a456-426614174000');
    assert.equal(createdReview.recap_file_id, '123e4567-e89b-12d3-a456-426614174000');
    assert.equal(updatedJuz.data.result, 'REVISION_REQUIRED');
  } finally {
    prisma.$transaction = originalTx;
  }
});

test('approveDistribution creates official REVISION_RETURN_LETTER with round and revision_kind', async () => {
  const originalTx = prisma.$transaction;
  let createdDoc = null;

  try {
    prisma.$transaction = async (cb) => {
      return cb(createMockTx({
        assignment: {
          findFirst: async () => ({ iteration: 1 }),
          findMany: async () => [
            { id: 'a1', status: 'COMPLETED', reviews: [{ id: 'r1', result: 'REVISION_REQUIRED', recap_file_id: 'file-1' }] },
          ],
        },
        registration: {
          findUnique: async ({ select } = {}) => (select?.publisher
            ? { publisher: { legal_name: 'PT Penerbit Uji' } }
            : { id: 'reg-1', status: 'TASHIH_IN_PROGRESS', publisher_id: 'pub-1' }),
          updateMany: async () => ({ count: 1 }),
          update: async ({ data }) => ({ id: 'reg-1', ...data }),
        },
        officialDocument: {
          count: async () => 0,
          create: async ({ data }) => {
            createdDoc = data;
            return { id: 'doc-rev-1', ...data };
          },
        },
      }));
    };

    await approveDistribution(
      'reg-1',
      { result: 'REVISION_REQUIRED', notes: 'Perbaiki kaidah rasm pada juz 1-5', revision_kind: 'NASKAH_DUMI' },
      { id: 'dist-1', roles: ['DISTRIBUTOR'] }
    );

    assert.ok(createdDoc);
    assert.equal(createdDoc.document_type, 'REVISION_RETURN_LETTER');
    assert.equal(createdDoc.version, 1);
    assert.equal(createdDoc.content_snapshot.revision_round, 1);
    assert.equal(createdDoc.content_snapshot.revision_kind, 'NASKAH_DUMI');
    assert.equal(createdDoc.content_snapshot.publisher, 'PT Penerbit Uji');
    assert.match(createdDoc.document_no, /^B-\d{4}\/LPMQ\.01\/TL\.01\/[IVX]+\/\d{4}$/);
  } finally {
    prisma.$transaction = originalTx;
  }
});

