import test from 'node:test';
import assert from 'node:assert/strict';
import { prisma } from '../../src/config/database.js';
import {
  buildQuickSearchWhere,
  resolveQuickSearchTargetPath,
  quickSearchRegistrations,
} from '../../src/services/quick-search.service.js';
import searchRoutes from '../../src/routes/search.routes.js';

function createMockRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

test('buildQuickSearchWhere menerapkan isolasi RBAC ketat sesuai activeRole (termasuk akun multi-role)', () => {
  const multiRoleUser = {
    id: 'user-multi-1',
    roles: ['VERIFIKATOR', 'PENTASHIH'],
    publisherId: null,
  };

  const verifikatorWhere = buildQuickSearchWhere('VERIFIKATOR', multiRoleUser, '  REG-2026  ');
  assert.ok(Array.isArray(verifikatorWhere.OR));
  assert.deepEqual(verifikatorWhere.OR, [
    { core_verifier_id: 'user-multi-1' },
    { verification_assignments: { some: { verifier_id: 'user-multi-1' } } },
  ]);
  assert.equal(verifikatorWhere.assignments, undefined);
  assert.ok(verifikatorWhere.AND[0].OR.some((c) => c.registration_no?.contains === 'REG-2026'));
  assert.ok(verifikatorWhere.AND[0].OR.some((c) => c.publisher?.legal_name?.contains === 'REG-2026'));

  const pentashihWhere = buildQuickSearchWhere('PENTASHIH', multiRoleUser, 'Mushaf');
  assert.deepEqual(pentashihWhere.assignments, { some: { assignee_id: 'user-multi-1' } });
  assert.equal(pentashihWhere.OR, undefined);

  const publisherUser = { id: 'pub-u-1', roles: ['PENERBIT'], publisherId: 'pub-99' };
  const pubWhere = buildQuickSearchWhere('PENERBIT', publisherUser, 'REG-2026');
  assert.equal(pubWhere.publisher_id, 'pub-99', 'PENERBIT wajib terkunci pada publisher_id miliknya');
  assert.equal(
    pubWhere.AND[0].OR.some((c) => c.publisher !== undefined),
    false,
    'PENERBIT tidak mencari relasi publisher lain'
  );

  const distWhere = buildQuickSearchWhere('DISTRIBUTOR', { id: 'dist-1' }, 'BAST');
  assert.deepEqual(distWhere.OR, [
    { core_distributor_id: 'dist-1' },
    { physical_handovers: { some: { to_user_id: 'dist-1' } } },
  ]);

  const docWhere = buildQuickSearchWhere('DOKUMENTATOR', { id: 'doc-1' }, 'STT');
  assert.equal(docWhere.core_documenter_id, 'doc-1');

  for (const fullRole of ['ADMIN_INTERNAL', 'SUPERADMIN', 'KEPALA_LPMQ', 'PEMARAF']) {
    const fullWhere = buildQuickSearchWhere(fullRole, { id: 'int-1' }, 'Al-Quran');
    assert.equal(fullWhere.publisher_id, undefined);
    assert.equal(fullWhere.assignments, undefined);
    assert.ok(fullWhere.AND[0].OR.some((c) => c.registration_no?.contains === 'Al-Quran'));
  }

  assert.throws(
    () => buildQuickSearchWhere('PENERBIT', { id: 'pub-no-id', roles: ['PENERBIT'], publisherId: null }, 'REG'),
    (err) => err.statusCode === 403
  );
  assert.throws(
    () => buildQuickSearchWhere('PENANDATANGAN', { id: 'x-1', roles: ['PENANDATANGAN'] }, 'REG'),
    (err) => err.statusCode === 403
  );
});

test('resolveQuickSearchTargetPath mengembalikan rute valid bebas 403 untuk semua 9 role', () => {
  const sampleReg = {
    id: 'reg-1',
    registration_no: 'REG-202612-0001',
    title: 'Mushaf Standar',
    status: 'IN_VERIFICATION',
    core_verifier_id: 'ver-1',
    verification_assignments: [{ id: 'va-1', verifier_id: 'ver-1', status: 'IN_PROGRESS' }],
    assignments: [{ id: 'ta-1', stage: 'INITIAL', status: 'ACTIVE' }],
    physical_master_intake: { status: 'RECEIVED' },
  };

  assert.equal(
    resolveQuickSearchTargetPath('PENERBIT', sampleReg, { id: 'pub-u-1' }),
    '/publisher/registrations/reg-1'
  );
  assert.equal(
    resolveQuickSearchTargetPath('VERIFIKATOR', sampleReg, { id: 'ver-1' }),
    '/internal/verifications/va-1'
  );
  assert.equal(
    resolveQuickSearchTargetPath('VERIFIKATOR', { ...sampleReg, verification_assignments: [], core_verifier_id: 'ver-1' }, { id: 'ver-1' }),
    '/internal/verifications?search=REG-202612-0001'
  );
  assert.equal(
    resolveQuickSearchTargetPath('PENTASHIH', sampleReg, { id: 'pen-1' }),
    '/internal/tashih?search=REG-202612-0001'
  );
  assert.equal(
    resolveQuickSearchTargetPath(
      'PENTASHIH',
      { ...sampleReg, assignments: [{ id: 'ta-2', stage: 'REVISION', status: 'ACTIVE' }] },
      { id: 'pen-1' }
    ),
    '/internal/tashih?search=REG-202612-0001&tab=REVISION'
  );
  assert.equal(
    resolveQuickSearchTargetPath(
      'PENTASHIH',
      { ...sampleReg, assignments: [{ id: 'ta-3', stage: 'INITIAL', status: 'COMPLETED' }] },
      { id: 'pen-1' }
    ),
    '/internal/tashih?search=REG-202612-0001&tab=COMPLETED'
  );
  assert.equal(
    resolveQuickSearchTargetPath('DISTRIBUTOR', { ...sampleReg, status: 'WAITING_DISTRIBUTOR_RECEIPT' }, { id: 'dist-1' }),
    '/internal/distributions?stage=HANDOVER&search=REG-202612-0001'
  );
  assert.equal(
    resolveQuickSearchTargetPath('DISTRIBUTOR', { ...sampleReg, status: 'READY_FOR_STT' }, { id: 'dist-1' }),
    '/internal/distributions?stage=STT_LIFECYCLE&search=REG-202612-0001'
  );
  assert.equal(
    resolveQuickSearchTargetPath('DOKUMENTATOR', sampleReg, { id: 'doc-1' }),
    '/internal/documents?id=reg-1'
  );
  assert.equal(
    resolveQuickSearchTargetPath('PEMARAF', { ...sampleReg, status: 'WAITING_VERIFICATION_APPROVAL' }, { id: 'pem-1' }),
    '/internal/verifications/va-1'
  );
  assert.equal(
    resolveQuickSearchTargetPath('KEPALA_LPMQ', { ...sampleReg, status: 'COMPLETED' }, { id: 'kep-1' }),
    '/internal/archive?id=reg-1'
  );
  // ADMIN_INTERNAL tidak boleh diarahkan ke /internal/payments (khusus VERIFIKATOR & SUPERADMIN)
  const adminPaymentTarget = resolveQuickSearchTargetPath(
    'ADMIN_INTERNAL',
    { ...sampleReg, status: 'AWAITING_PAYMENT', verification_assignments: [] },
    { id: 'adm-1' }
  );
  assert.equal(adminPaymentTarget, '/internal/archive?id=reg-1');
  assert.equal(
    resolveQuickSearchTargetPath('SUPERADMIN', { ...sampleReg, status: 'PAYMENT_VERIFICATION' }, { id: 'sup-1' }),
    '/internal/payments?search=REG-202612-0001'
  );
});

test('quickSearchRegistrations memfilter sesuai activeRole dan menyembunyikan publisher_name bagi PENERBIT', async (t) => {
  const origFindMany = prisma.registration.findMany;
  const capturedArgs = [];

  prisma.registration.findMany = async (args) => {
    capturedArgs.push(args);
    return [
      {
        id: 'reg-101',
        registration_no: 'REG-202612-0001',
        title: 'Mushaf Al-Quran Standar Utsmani',
        status: 'IN_VERIFICATION',
        core_verifier_id: 'ver-1',
        publisher: { id: 'pub-1', legal_name: 'PT Pustaka Mulia' },
        verification_assignments: [{ id: 'va-10', verifier_id: 'ver-1', status: 'IN_PROGRESS' }],
      },
    ];
  };
  t.after(() => {
    prisma.registration.findMany = origFindMany;
  });

  // Query kurang dari 2 karakter tidak memanggil database
  const shortRes = await quickSearchRegistrations({
    user: { id: 'ver-1', roles: ['VERIFIKATOR'] },
    activeRole: 'VERIFIKATOR',
    query: ' R ',
  });
  assert.deepEqual(shortRes, []);
  assert.equal(capturedArgs.length, 0);

  // PENERBIT hanya melihat miliknya dan publisher_name bernilai null
  const pubRes = await quickSearchRegistrations({
    user: { id: 'pub-u-1', roles: ['PENERBIT'], publisherId: 'pub-1' },
    activeRole: 'PENERBIT',
    query: '  REG-202612-0001  ',
    limit: 99,
  });
  assert.equal(capturedArgs[0].take, 20);
  assert.equal(capturedArgs[0].where.publisher_id, 'pub-1');
  assert.equal(pubRes[0].publisher_name, null);
  assert.equal(pubRes[0].target_path, '/publisher/registrations/reg-101');

  // VERIFIKATOR melihat nama penerbit dan target_path pemeriksaan
  const verRes = await quickSearchRegistrations({
    user: { id: 'ver-1', roles: ['VERIFIKATOR', 'PENTASHIH'] },
    activeRole: 'VERIFIKATOR',
    query: '0001',
    limit: 8,
  });
  assert.equal(verRes[0].publisher_name, 'PT Pustaka Mulia');
  assert.equal(verRes[0].target_path, '/internal/verifications/va-10');
});

test('route GET /search/registrations menolak X-Active-Role yang tidak dimiliki user dan menjaga identitas PEMARAF', async (t) => {
  const layer = searchRoutes.stack.find((l) => l.route?.path === '/search/registrations');
  assert.ok(layer, 'Route /search/registrations harus terdaftar');
  const handler = layer.route.stack.at(-1).handle;

  const origFindMany = prisma.registration.findMany;
  prisma.registration.findMany = async () => [];
  t.after(() => {
    prisma.registration.findMany = origFindMany;
  });

  // 1. Menolak spoof role yang tidak dimiliki
  const reqSpoof = {
    headers: { 'x-active-role': 'SUPERADMIN' },
    query: { q: 'REG-2026', limit: 8 },
    user: { id: 'u-pub', roles: ['PENERBIT'], publisherId: 'pub-1' },
  };
  const resSpoof = createMockRes();
  await handler(reqSpoof, resSpoof, (err) => {
    throw err;
  });
  assert.equal(resSpoof.statusCode, 403);
  assert.equal(resSpoof.body.success, false);

  // 2. PEMARAF (identityRole) tetap diterima ketika user memiliki KEPALA_LPMQ & isPemaraf = true
  const reqPemaraf = {
    headers: { 'x-active-role': 'PEMARAF' },
    query: { q: 'REG-2026', limit: 8 },
    user: { id: 'u-pem', roles: ['KEPALA_LPMQ'], isPemaraf: true },
  };
  const resPemaraf = createMockRes();
  await handler(reqPemaraf, resPemaraf, (err) => {
    throw err;
  });
  assert.equal(resPemaraf.statusCode, 200);
  assert.equal(resPemaraf.body.success, true);
  assert.deepEqual(resPemaraf.body.data, []);
});
