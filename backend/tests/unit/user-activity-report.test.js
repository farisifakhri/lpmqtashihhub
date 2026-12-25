import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getUserActivityRoles,
  listUserActivityUsers,
  getUserActivitySummary,
  listUserActivityDetails,
} from '../../src/services/user-activity-report.service.js';

const admin = { id: 'admin-1', roles: ['SUPERADMIN'] };
const publisher = { id: 'pub-1', roles: ['PENERBIT'] };

function createDb({ targets = [], assignments = [], verification = [], auditLogs = [], registrations = [] } = {}) {
  const emptyFindMany = async () => [];
  return {
    user: {
      count: async () => targets.length,
      findUnique: async ({ where }) => targets.find((target) => target.id === where.id) || null,
      findMany: async () => targets,
    },
    verificationAssignment: { findMany: async () => verification },
    verificationDocument: { findMany: async () => [] },
    physicalMasterIntake: { findMany: async () => [] },
    physicalManuscriptHandover: { findMany: async () => [] },
    distributorComparison: { findMany: async () => [] },
    assignment: { findMany: async () => assignments },
    documentationItem: { findMany: async () => [] },
    approvalParaf: { findMany: async () => [] },
    documentSignatory: { findMany: async () => [] },
    auditLog: { findMany: async () => auditLogs },
    registration: { findMany: async () => registrations },
    officialDocument: { findMany: async () => [] },
    masterMushafRequest: { findMany: async () => [] },
  };
}

test('laporan aktivitas menyediakan tepat delapan role dan menolak Penerbit', async () => {
  const roles = await getUserActivityRoles(admin);
  assert.deepEqual(roles.map((role) => role.code), [
    'SUPERADMIN', 'ADMIN_INTERNAL', 'VERIFIKATOR', 'DISTRIBUTOR',
    'PENTASHIH', 'DOKUMENTATOR', 'KEPALA_LPMQ', 'PEMARAF',
  ]);
  await assert.rejects(getUserActivityRoles(publisher), (error) => error.statusCode === 403);
});

test('daftar pengguna mendukung role ganda, pencarian, dan pengguna tidak aktif', async () => {
  const inactiveMultiRole = {
    id: 'u-1',
    name: 'Ahmad Pentashih',
    nip: '123',
    status: 'INACTIVE',
    roles: [
      { role: { code: 'PENTASHIH' } },
      { role: { code: 'VERIFIKATOR' } },
    ],
  };
  const db = createDb({ targets: [inactiveMultiRole] });
  const result = await listUserActivityUsers({ role: 'PENTASHIH', page: 1, limit: 20 }, admin, db);
  assert.equal(result.items.length, 1);
  assert.deepEqual(result.items[0].roles, ['PENTASHIH', 'VERIFIKATOR']);
  assert.equal(result.items[0].status, 'INACTIVE');
});

test('assignment COMPLETED tanpa TashihReview tidak dihitung selesai', async () => {
  const target = {
    id: 't-1',
    name: 'Pentashih Uji',
    status: 'ACTIVE',
    roles: [{ role: { code: 'PENTASHIH' } }],
  };
  const db = createDb({
    targets: [target],
    assignments: [{
      id: 'a-1',
      assignee_id: 't-1',
      stage: 'INITIAL',
      iteration: 1,
      status: 'COMPLETED',
      created_at: new Date('2026-11-01T01:00:00Z'),
      revoked_at: null,
      revocation_reason: null,
      registration: { registration_no: 'REG-001' },
      reviews: [],
    }],
  });

  const summary = await getUserActivitySummary({ role: 'PENTASHIH', user_id: 't-1' }, admin, db);
  assert.equal(summary.total, 1);
  assert.equal(summary.completed, 0);
  assert.equal(summary.not_completed, 1);

  const detail = await listUserActivityDetails({ role: 'PENTASHIH', user_id: 't-1', page: 1, limit: 20 }, admin, db);
  assert.equal(detail.items[0].performed_by, null);
  assert.equal(detail.items[0].completed_by, null);
  assert.equal(detail.items[0].normalized_status, 'NOT_COMPLETED');
});

test('role PENERBIT ditolak pada filter user activity', async () => {
  const db = createDb();
  await assert.rejects(
    getUserActivitySummary({ role: 'PENERBIT', user_id: 't-1' }, admin, db),
    (error) => error.statusCode === 400
  );
});

test('filter dan pagination detail berlaku pada data yang dinormalisasi', async () => {
  const target = {
    id: 'v-1',
    name: 'Verifikator Uji',
    status: 'ACTIVE',
    roles: [{ role: { code: 'VERIFIKATOR' } }],
  };
  const db = createDb({
    targets: [target],
    verification: [
      {
        id: 'va-1',
        verifier_id: 'v-1',
        assigned_by_id: null,
        assigned_at: new Date('2026-11-01T01:00:00Z'),
        started_at: new Date('2026-11-02T01:00:00Z'),
        review_submitted_at: null,
        completed_at: null,
        status: 'IN_PROGRESS',
        decision: null,
        notes: 'Pemeriksaan',
        registration: { registration_no: 'REG-VER-1' },
      },
      {
        id: 'va-2',
        verifier_id: 'v-1',
        assigned_by_id: null,
        assigned_at: new Date('2026-10-01T01:00:00Z'),
        started_at: new Date('2026-10-02T01:00:00Z'),
        review_submitted_at: null,
        completed_at: new Date('2026-10-03T01:00:00Z'),
        status: 'COMPLETED',
        decision: 'PASSED',
        notes: null,
        registration: { registration_no: 'REG-VER-2' },
      },
    ],
  });

  const result = await listUserActivityDetails({
    role: 'VERIFIKATOR',
    user_id: 'v-1',
    status: 'COMPLETED',
    page: 1,
    limit: 1,
  }, admin, db);
  assert.equal(result.items.length, 1);
  assert.equal(result.pagination.total, 1);
  assert.equal(result.items[0].performed_by, 'Verifikator Uji');
});

test('tindakan admin tampil sebagai kalimat dan nomor registrasi, bukan kode dan ID', async () => {
  const target = { id: 'admin-2', name: 'Admin Uji', status: 'ACTIVE', roles: [{ role: { code: 'SUPERADMIN' } }] };
  const log = (id, action, subject_id) => ({ id, actor_id: 'admin-2', action, subject_id, created_at: new Date('2026-11-01T01:00:00Z') });
  const db = createDb({
    targets: [target],
    registrations: [{ id: 'uuid-registrasi', registration_no: 'REG-2026-0001' }],
    auditLogs: [log('1', 'SUBMIT_REGISTRATION', 'uuid-registrasi'), log('2', 'MASTER_LETTER_SIGNED', 'uuid-lain'), log('3', 'KODE_BARU_BELUM_DIKENAL', 'uuid-lain')],
  });

  const { items } = await listUserActivityDetails({ role: 'SUPERADMIN', user_id: 'admin-2', page: 1, limit: 20 }, admin, db);
  assert.deepEqual(items.map((item) => [item.activity_title, item.reference_number]), [
    ['Mengajukan permohonan tashih', 'REG-2026-0001'],
    ['Menandatangani surat persetujuan master', null],
    ['Tindakan lain pada sistem', null],
  ]);
});
