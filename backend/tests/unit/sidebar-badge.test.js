import test from 'node:test';
import assert from 'node:assert/strict';
import { prisma } from '../../src/config/database.js';
import { getSidebarBadges } from '../../src/services/sidebar-badge.service.js';

// Stub seluruh query yang dipakai service badge; setiap stub mencatat argumen `where`.
function stubPrisma(overrides = {}) {
  const calls = [];
  const originals = [];
  const stub = (model, method, impl) => {
    originals.push([model, method, prisma[model][method]]);
    prisma[model][method] = async args => {
      calls.push({ model, method, where: args?.where });
      return impl(args);
    };
  };
  for (const model of ['registration', 'publisherRegistration', 'verificationAssignment', 'paymentRecord', 'physicalManuscriptHandover', 'assignment']) {
    stub(model, 'count', overrides[model] || (() => 2));
  }
  stub('verificationDocumentSignatory', 'findMany', overrides.signatories || (() => []));
  stub('complaint', 'count', overrides.complaint || (() => 0));
  stub('masterMushafRequest', 'count', overrides.masterMushafRequest || (() => 0));
  stub('approvalParaf', 'count', overrides.approvalParafCount || (() => 0));
  stub('approvalParaf', 'findMany', overrides.approvalParafFindMany || (() => []));
  const restore = () => originals.forEach(([model, method, fn]) => { prisma[model][method] = fn; });
  return { calls, restore };
}

test('Penerbit tidak memicu query badge karena menu penerbit memakai hitungan antrean', async () => {
  const { calls, restore } = stubPrisma();
  try {
    assert.deepEqual(await getSidebarBadges({ id: 'u-pub', roles: ['PENERBIT'], publisherId: 'pub-1' }), {});
    assert.equal(calls.length, 0);
  } finally { restore(); }
});

test('Penerbit yang belum terhubung ke penerbit tidak memicu query dan tidak mendapat badge', async () => {
  const { calls, restore } = stubPrisma();
  try {
    assert.deepEqual(await getSidebarBadges({ id: 'u-pub', roles: ['PENERBIT'], publisherId: null }), {});
    assert.equal(calls.length, 0);
  } finally { restore(); }
});

test('Verifikator hanya menghitung penugasan miliknya dan tidak menerima antrean admin', async () => {
  const { calls, restore } = stubPrisma();
  try {
    const badges = await getSidebarBadges({ id: 'u-ver', roles: ['VERIFIKATOR'] });
    for (const key of ['verification_assigned', 'payments_pending_verification', 'signatures_pending']) {
      assert.ok(key in badges, `${key} harus tersedia untuk verifikator`);
    }
    for (const key of ['master_intake', 'master_requests_pending', 'stt_ready', 'documentation_pending']) {
      assert.ok(!(key in badges), `${key} tidak boleh tersedia untuk verifikator`);
    }
    const assignmentCalls = calls.filter(c => c.model === 'verificationAssignment');
    assert.ok(assignmentCalls.length > 0);
    assert.ok(assignmentCalls.every(c => c.where.verifier_id === 'u-ver'));
    const assigned = assignmentCalls.find(c => c.where.status?.in);
    assert.deepEqual(assigned.where.status.in, ['ASSIGNED', 'IN_PROGRESS']);
  } finally { restore(); }
});

test('Helper Admin hanya menerima antrean yang aksinya miliknya', async () => {
  const { restore } = stubPrisma();
  try {
    const badges = await getSidebarBadges({ id: 'u-adm', roles: ['ADMIN_INTERNAL'] });
    assert.deepEqual(Object.keys(badges).sort(), ['documentation_pending', 'master_intake', 'master_requests_pending', 'stt_ready']);
    for (const key of ['payments_pending_verification', 'verification_assigned', 'signatures_pending']) {
      assert.ok(!(key in badges), `${key} tidak boleh tersedia untuk ADMIN_INTERNAL`);
    }
  } finally { restore(); }
});

test('Super Admin hanya menghitung permohonan master; antrean lain memakai hitungan antrean', async () => {
  const { calls, restore } = stubPrisma();
  try {
    assert.deepEqual(Object.keys(await getSidebarBadges({ id: 'u-sa', roles: ['SUPERADMIN'] })), ['master_requests_pending']);
    assert.deepEqual(calls.map(c => c.model), ['masterMushafRequest']);
  } finally { restore(); }
});

test('Badge pengaduan menghitung aduan yang ditugaskan kepada penindaklanjut dan belum selesai', async () => {
  const { calls, restore } = stubPrisma({ complaint: () => 4 });
  try {
    for (const [role, type] of [['VERIFIKATOR', 'PELAYANAN'], ['DISTRIBUTOR', 'PELAYANAN'], ['DOKUMENTATOR', 'PELAYANAN'], ['PENTASHIH', 'KESALAHAN_CETAK']]) {
      calls.length = 0;
      assert.equal((await getSidebarBadges({ id: 'u-1', roles: [role] })).assigned_complaints, 4);
      assert.deepEqual(calls.find(c => c.model === 'complaint').where, {
        type, status: { in: ['MENUNGGU_TINDAK_LANJUT', 'DALAM_PROSES'] }, assignees: { some: { user_id: 'u-1' } },
      });
    }
    assert.ok(!('assigned_complaints' in await getSidebarBadges({ id: 'u-adm', roles: ['ADMIN_INTERNAL'] })));
  } finally { restore(); }
});

test('Tanda tangan hanya dihitung bila penanda tangan sebelumnya sudah menandatangani', async () => {
  const signatories = () => [
    { sign_order: 1, document: { signatories: [{ sign_order: 1, status: 'PENDING' }] } },
    { sign_order: 2, document: { signatories: [{ sign_order: 1, status: 'SIGNED' }, { sign_order: 2, status: 'PENDING' }] } },
    { sign_order: 2, document: { signatories: [{ sign_order: 1, status: 'PENDING' }, { sign_order: 2, status: 'PENDING' }] } },
  ];
  const { restore } = stubPrisma({ signatories });
  try {
    const badges = await getSidebarBadges({ id: 'u-ver', roles: ['VERIFIKATOR'] });
    assert.equal(badges.signatures_pending, 2);
  } finally { restore(); }
});

test('Antrean yang gagal dihitung dilewati tanpa menghilangkan badge lainnya', async () => {
  const { restore } = stubPrisma({ masterMushafRequest: () => { throw new Error('db down'); } });
  const originalError = console.error;
  console.error = () => {};
  try {
    const badges = await getSidebarBadges({ id: 'u-adm', roles: ['ADMIN_INTERNAL'] });
    assert.ok(!('master_requests_pending' in badges));
    assert.equal(badges.master_intake, 2);
  } finally { console.error = originalError; restore(); }
});
