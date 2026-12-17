import test from 'node:test';
import assert from 'node:assert/strict';
import { approveDistribution } from '../../src/services/distribution.service.js';
import { prisma } from '../../src/config/database.js';

test('keputusan distributor (paraf aktif) menutup sidang saat itu juga: pentashih yang belum selesai langsung bebas', async () => {
  let closed = null;
  const tx = {
    $queryRaw: async () => [],
    registration: { findUnique: async () => ({ id: 'reg-1', registration_no: 'REG-1', status: 'TASHIH_IN_PROGRESS', core_team_number: null }) },
    assignment: {
      findFirst: async () => ({ id: 'a1', iteration: 2, stage: 'INITIAL' }),
      findMany: async () => [
        { id: 'a1', iteration: 2, stage: 'INITIAL', status: 'COMPLETED', reviews: [{ result: 'REVISION_REQUIRED' }] },
        { id: 'a2', iteration: 2, stage: 'INITIAL', status: 'IN_PROGRESS', reviews: [] },
      ],
      updateMany: async (args) => { closed = args; return { count: 1 }; },
    },
    officialDocument: { count: async () => 0 },
    user: { count: async () => 1, findMany: async () => [{ id: 'pemaraf-1', name: 'Pemaraf' }], findFirst: async () => ({ id: 'pemaraf-1', name: 'Pemaraf' }) },
    approvalParaf: { findUnique: async () => null, upsert: async ({ create }) => create, create: async ({ data }) => data, update: async ({ data }) => data, deleteMany: async () => ({}) },
    notification: { create: async () => ({}), createMany: async () => ({}) },
    auditLog: { create: async () => ({}) },
  };
  const original = prisma.$transaction;
  prisma.$transaction = async (callback) => callback(tx);
  try {
    const result = await approveDistribution('reg-1', { result: 'REVISION_REQUIRED', forceOverride: true, notes: 'Sidang ditutup distributor', pemaraf_ids: ['pemaraf-1'] }, { id: 'dist-1', roles: ['DISTRIBUTOR'] });
    assert.ok(result.pending_paraf, 'keputusan menunggu paraf');
  } finally {
    prisma.$transaction = original;
  }
  assert.deepEqual(closed, {
    where: { registration_id: 'reg-1', iteration: 2, status: { notIn: ['COMPLETED', 'REVOKED'] } },
    data: { status: 'COMPLETED' },
  });
});
