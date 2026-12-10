import test from 'node:test';
import assert from 'node:assert/strict';
import { prisma } from '../../src/config/database.js';
import {
  headApproveDistribution, overrideDistributionParaf, revokeAssignment, createAssignments, returnDistributionDecision,
} from '../../src/services/distribution.service.js';

// Task 3: tata kelola keputusan distributor (dispensasi R5, peran Kepala, override, pembatalan otomatis R4).
const KEPALA = { id: 'kepala-1', name: 'Kepala', roles: ['KEPALA_LPMQ'], isPemaraf: false };
const SUPERADMIN = { id: 'sa-1', name: 'Super Admin', roles: ['SUPERADMIN'], isPemaraf: false };
const DISTRIBUTOR = { id: 'dist-1', name: 'Distributor', roles: ['DISTRIBUTOR'], isPemaraf: false };
const REG = { id: 'reg-1', registration_no: 'REG-1', title: 'Mushaf Uji', status: 'TASHIH_IN_PROGRESS', core_team_number: 1, core_distributor_id: 'dist-1' };
const openRow = (extra = {}) => ({
  id: 'paraf-1', subject_type: 'DISTRIBUTOR_REVIEW', subject_id: 'reg-1', requested_by_id: 'dist-1', payload: { result: 'PASSED' },
  assigned_ids: ['p-a', 'p-b'], signers: [], required_count: 2, signed_at: null, head_approved_at: null, ...extra,
});

// tx tiruan dengan satu baris paraf keputusan yang bisa diubah/dihapus; mencatat notifikasi & audit.
const fakeTx = (row, extra = {}) => {
  const state = { row, notifications: [], audits: [], deleted: false };
  const tx = {
    $queryRaw: async () => [{ id: 'reg-1' }],
    approvalParaf: {
      findUnique: async () => state.row,
      findFirst: async () => (state.row && !state.row.head_approved_at ? state.row : null),
      update: async ({ data }) => (state.row = { ...state.row, ...data }),
      create: async ({ data }) => (state.row = { id: 'paraf-new', ...data }),
      delete: async () => { state.deleted = true; state.row = null; },
    },
    user: {
      findUnique: async () => null,
      // Pemaraf ditunjuk dianggap aktif; kueri Kepala aktif mengembalikan Kepala.
      findMany: async ({ where }) => (where?.id?.in ? where.id.in.map(id => ({ id })) : [{ id: KEPALA.id }]),
    },
    registration: { findUnique: async () => REG },
    notification: {
      createMany: async ({ data }) => state.notifications.push(...data),
      create: async ({ data }) => state.notifications.push(data),
    },
    auditLog: { create: async ({ data }) => state.audits.push(data) },
    ...extra,
  };
  return { tx, state };
};
const withTx = async ({ tx, state }, run) => {
  const original = prisma.$transaction;
  prisma.$transaction = async (fn) => fn(tx);
  try { await run(state); } finally { prisma.$transaction = original; }
};

test('D1-06: Super Admin tidak dapat mengesahkan keputusan distributor (403), walau paraf lengkap', async () => {
  await withTx(fakeTx(openRow({ signers: [{ id: 'p-a' }, { id: 'p-b' }], signed_at: new Date() })), async (state) => {
    await assert.rejects(headApproveDistribution('reg-1', SUPERADMIN), (e) => e.statusCode === 403);
    assert.equal(state.row.head_approved_at, null);
  });
});

test('D1-05/R5: Kepala yang memberi dispensasi tetap dapat mengesahkan keputusan; dispensasi memberi tahu Kepala', async () => {
  await withTx(fakeTx(openRow({ signers: [{ id: 'p-a', name: 'Pemaraf A' }] })), async (state) => {
    await overrideDistributionParaf('reg-1', { reason: 'Dispensasi darurat: Pemaraf B berhalangan' }, KEPALA);
    assert.ok(state.row.signed_at);
    assert.equal(state.row.signers.at(-1).dispensation, true);
    assert.ok(state.notifications.some(n => n.user_id === KEPALA.id && n.type === 'APPROVAL_REQUEST'));
    // lolos gerbang anti-tanda-tangan-sendiri; berhenti di 409 karena pembuat keputusan sengaja tidak ditemukan
    await assert.rejects(headApproveDistribution('reg-1', KEPALA), (e) => e.statusCode === 409 && /pembuat keputusan/.test(e.message));
  });
});

test('D1-05: Kepala yang benar-benar memaraf (bukan dispensasi) tetap ditolak mengesahkan', async () => {
  await withTx(fakeTx(openRow({ assigned_ids: ['kepala-1'], signers: [{ id: 'kepala-1' }], signed_at: new Date() })), async () => {
    await assert.rejects(headApproveDistribution('reg-1', KEPALA), (e) => e.statusCode === 403);
  });
});

test('D1-24: dispensasi keputusan ditolak (409) bila tidak ada permintaan paraf terbuka yang belum lengkap', async () => {
  for (const row of [null, openRow({ payload: null }), openRow({ signed_at: new Date() }), openRow({ signed_at: new Date(), head_approved_at: new Date() })]) {
    await withTx(fakeTx(row), async (state) => {
      await assert.rejects(overrideDistributionParaf('reg-1', { reason: 'Dispensasi darurat: Pemaraf berhalangan' }, KEPALA), (e) => e.statusCode === 409);
      assert.equal(state.row, row);
      assert.equal(state.notifications.length, 0);
    });
  }
});

test('R4: pengesahan gagal 409 karena penugasan belum selesai -> paraf direset dan distributor diberi tahu', async () => {
  const requester = { id: 'dist-1', name: 'Distributor', roles: [{ role: { code: 'DISTRIBUTOR' } }] };
  const fake = fakeTx(openRow({ signers: [{ id: 'p-a' }, { id: 'p-b' }], signed_at: new Date() }), {
    assignment: {
      findFirst: async () => ({ id: 'a1', iteration: 1, stage: 'INITIAL' }),
      findMany: async () => [{ id: 'a1', status: 'IN_PROGRESS', reviews: [], juz_items: [] }],
    },
  });
  fake.tx.user.findUnique = async () => requester;
  await withTx(fake, async (state) => {
    await assert.rejects(headApproveDistribution('reg-1', KEPALA), (e) => e.statusCode === 409 && /belum selesai/.test(e.message));
    assert.equal(state.deleted, true);
    assert.deepEqual(state.notifications.map(n => n.user_id), ['dist-1']);
    assert.ok(state.audits.some(a => a.action === 'CANCEL_DISTRIBUTOR_REVIEW_PARAF'));
  });
});

const revokeFake = (row) => fakeTx(row, {
  assignment: {
    findUnique: async () => ({ id: 'asg-1', registration_id: 'reg-1', assignee_id: 'pen-1', status: 'IN_PROGRESS', registration: REG, assignee: { id: 'pen-1', name: 'Pentashih' }, juz_items: [] }),
    update: async ({ data }) => ({ id: 'asg-1', ...data }),
  },
});

test('R4: mencabut penugasan saat keputusan menunggu paraf membatalkan permintaan + memberi tahu Pemaraf ditunjuk dan Kepala', async () => {
  await withTx(revokeFake(openRow({ signers: [{ id: 'p-a' }] })), async (state) => {
    await revokeAssignment('asg-1', { reason: 'Pentashih berhalangan karena sakit.' }, DISTRIBUTOR);
    assert.equal(state.deleted, true);
    const cancelled = state.notifications.filter(n => n.type !== 'ASSIGNMENT_REVOKED').map(n => n.user_id).sort();
    assert.deepEqual(cancelled, ['kepala-1', 'p-a', 'p-b']);
  });
});

test('R4: mencabut penugasan tanpa keputusan terbuka tidak menyentuh paraf', async () => {
  await withTx(revokeFake(null), async (state) => {
    await revokeAssignment('asg-1', { reason: 'Pentashih berhalangan karena sakit.' }, DISTRIBUTOR);
    assert.equal(state.deleted, false);
    assert.deepEqual(state.notifications.map(n => n.type), ['ASSIGNMENT_REVOKED']);
  });
});

test('R4: menambah pentashih saat keputusan menunggu paraf membatalkan permintaan + memberi tahu Pemaraf ditunjuk dan Kepala', async () => {
  const fake = fakeTx(openRow(), {
    paymentRecord: { findFirst: async () => ({ id: 'pay-1' }) },
    assignment: {
      // iterasi berjalan: pentashih lama aktif, penugasan baru mewarisi tenggatnya
      findFirst: async () => ({ id: 'a1', iteration: 1, stage: 'INITIAL', due_at: new Date('2026-12-20'), due_meta: {} }),
      findMany: async () => [],
      create: async ({ data }) => ({ id: 'a-new', ...data }),
    },
  });
  fake.tx.user.findFirst = async () => ({ id: 'pen-2' });
  await withTx(fake, async (state) => {
    await createAssignments('reg-1', { stage: 'INITIAL', is_individual: true, assignee_ids: ['pen-2'] }, DISTRIBUTOR);
    assert.equal(state.deleted, true);
    const cancelled = state.notifications.filter(n => n.type !== 'ASSIGNMENT').map(n => n.user_id).sort();
    assert.deepEqual(cancelled, ['kepala-1', 'p-a', 'p-b']);
  });
});

const PEMARAF_A = { id: 'p-a', name: 'Pemaraf A', roles: ['KEPALA_LPMQ'], isPemaraf: true };
const RETURN_REASON = { reason: 'Catatan keputusan belum mencerminkan hasil sidang.' };

test('D1-14: Pemaraf ditunjuk mengembalikan keputusan -> paraf dihapus, distributor diberi tahu beserta alasan', async () => {
  await withTx(fakeTx(openRow()), async (state) => {
    await returnDistributionDecision('reg-1', RETURN_REASON, PEMARAF_A);
    assert.equal(state.deleted, true);
    assert.deepEqual(state.notifications.map(n => n.user_id), ['dist-1']);
    assert.equal(state.notifications[0].payload.reason, RETURN_REASON.reason);
    assert.ok(state.audits.some(a => a.action === 'RETURN_DISTRIBUTOR_REVIEW'));
  });
});

test('D1-14: Kepala dapat mengembalikan keputusan yang paraf-nya sudah lengkap (menunggu pengesahan)', async () => {
  await withTx(fakeTx(openRow({ signers: [{ id: 'p-a' }, { id: 'p-b' }], signed_at: new Date() })), async (state) => {
    await returnDistributionDecision('reg-1', RETURN_REASON, KEPALA);
    assert.equal(state.deleted, true);
    assert.deepEqual(state.notifications.map(n => n.user_id), ['dist-1']);
  });
});

test('D1-14: pengembalian ditolak untuk Pemaraf tidak ditunjuk, Pemaraf saat paraf lengkap, Distributor, dan keputusan tidak terbuka', async () => {
  const cases = [
    [openRow(), { ...PEMARAF_A, id: 'p-x' }, 403],
    [openRow({ signers: [{ id: 'p-a' }, { id: 'p-b' }], signed_at: new Date() }), PEMARAF_A, 409],
    [openRow(), DISTRIBUTOR, 403],
    [null, KEPALA, 409],
    [openRow({ signed_at: new Date(), head_approved_at: new Date() }), KEPALA, 409],
  ];
  for (const [row, user, status] of cases) {
    await withTx(fakeTx(row), async (state) => {
      await assert.rejects(returnDistributionDecision('reg-1', RETURN_REASON, user), (e) => e.statusCode === status);
      assert.equal(state.deleted, false);
      assert.equal(state.notifications.length, 0);
    });
  }
});
