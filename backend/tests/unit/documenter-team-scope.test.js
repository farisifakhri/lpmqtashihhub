import test from 'node:test';
import assert from 'node:assert/strict';
import { prisma } from '../../src/config/database.js';
import { buildRegistrationScopeWhere } from '../../src/services/registration.service.js';
import { requireCoreTeamMember } from '../../src/services/workflow-utils.js';
import { receiveExemplars } from '../../src/services/documentation.service.js';

const dok = { id: 'dok-1', name: 'Dokumentator Tim 1', roles: ['DOKUMENTATOR'] };
const teamReg = { id: 'reg-1', core_team_number: 1, core_verifier_id: 'ver-1', core_distributor_id: 'dis-1', core_documenter_id: 'dok-1' };

test('daftar naskah dokumentator dibatasi ke tim intinya', () => {
  assert.deepEqual(buildRegistrationScopeWhere(dok), { core_documenter_id: 'dok-1' });
  assert.deepEqual(buildRegistrationScopeWhere({ id: 'adm', roles: ['ADMIN_INTERNAL'] }), {});
});

test('requireCoreTeamMember: tim lain ditolak 403, anggota tim/Admin/tanpa tim lolos', () => {
  assert.doesNotThrow(() => requireCoreTeamMember(teamReg, dok));
  assert.doesNotThrow(() => requireCoreTeamMember(teamReg, { id: 'kepala', roles: ['KEPALA_LPMQ'] }));
  assert.doesNotThrow(() => requireCoreTeamMember({ ...teamReg, core_team_number: null }, { id: 'dok-2', roles: ['DOKUMENTATOR'] }));
  assert.throws(() => requireCoreTeamMember(teamReg, { id: 'dok-2', roles: ['DOKUMENTATOR'] }), (e) => e.statusCode === 403);
});

const withTx = async (reg, item, fn) => {
  const calls = { moved: null, notifs: [], meta: null, item: null };
  const tx = {
    $queryRaw: async () => [{ id: reg.id }],
    registration: {
      findUnique: async () => reg,
      update: async ({ data }) => { calls.meta = data.foreign_metadata; return reg; },
      updateMany: async ({ data }) => { calls.moved = data.status; return { count: 1 }; },
    },
    statusHistory: { create: async () => ({}) },
    documentationItem: {
      findFirst: async () => item,
      update: async ({ data }) => (calls.item = data),
      create: async ({ data }) => (calls.item = data),
    },
    publisher: { findUnique: async () => ({ user_id: 'u-pub' }) },
    notification: { create: async ({ data }) => calls.notifs.push(data) },
    auditLog: { create: async () => ({}) },
  };
  const orig = prisma.$transaction;
  prisma.$transaction = async (cb) => cb(tx);
  try { return await fn(calls); } finally { prisma.$transaction = orig; }
};

const sttReg = {
  ...teamReg, status: 'STT_ISSUED', publisher_id: 'pub-1', registration_no: 'REG-1', title: 'Mushaf Uji',
  foreign_metadata: { printing_reports: [{ exemplar_sent: true, exemplar_courier: 'JNE', exemplar_tracking_no: 'JNE123' }] },
};

test('dokumentator tim menerima 5 eksemplar: item RECEIVED, status DOCUMENTATION_IN_PROGRESS, penerbit diberi tahu', async () => {
  await withTx(sttReg, null, async (calls) => {
    const res = await receiveExemplars('reg-1', { received_date: '2026-12-17' }, dok, null);
    assert.equal(calls.item.status, 'RECEIVED');
    assert.equal(calls.item.quantity_actual, 5);
    assert.equal(calls.moved, 'DOCUMENTATION_IN_PROGRESS');
    assert.equal(res.exemplar_receipt.tracking_no, 'JNE123');
    assert.equal(calls.meta.exemplar_receipt.received_by.id, 'dok-1');
    assert.equal(calls.meta.documentation_archive, undefined, 'arsip belum diisi tidak boleh tercipta');
    assert.equal(calls.notifs[0].user_id, 'u-pub');
  });
});

test('penerimaan eksemplar ditolak untuk tim lain, sebelum STT terbit, dan bila sudah diterima', async () => {
  await withTx(sttReg, null, async () => {
    await assert.rejects(() => receiveExemplars('reg-1', { received_date: '2026-12-17' }, { id: 'dok-2', name: 'X', roles: ['DOKUMENTATOR'] }, null), (e) => e.statusCode === 403);
  });
  await withTx({ ...sttReg, status: 'TASHIH_IN_PROGRESS' }, null, async () => {
    await assert.rejects(() => receiveExemplars('reg-1', { received_date: '2026-12-17' }, dok, null), (e) => e.statusCode === 409);
  });
  await withTx(sttReg, { id: 'di-1', status: 'RECEIVED', quantity_actual: 5 }, async () => {
    await assert.rejects(() => receiveExemplars('reg-1', { received_date: '2026-12-17' }, dok, null), (e) => e.statusCode === 409);
  });
});
