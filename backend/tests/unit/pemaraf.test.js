import test from 'node:test';
import assert from 'node:assert/strict';
import { withPemaraf, toAccessRole, forbidPemaraf } from '../../src/utils/pemaraf.js';
import { requireParaf, recordParaf, parafProgress, openParafRequest, overrideParafByAdmin, resolveDesignatedPemaraf, reconcileApprovalParafs, hasParafedPersonally } from '../../src/services/paraf.service.js';

// tx tiruan: satu tabel paraf di memori, dengan jumlah akun Pemaraf aktif yang bisa diatur.
const fakeTx = (activePemaraf) => {
  const rows = new Map();
  const inactive = new Set();
  const key = w => `${w.subject_type_subject_id.subject_type}:${w.subject_type_subject_id.subject_id}`;
  return {
    rows,
    inactive,
    // findMany tiruan: semua id yang diminta dianggap Pemaraf aktif kecuali yang ada di `inactive`
    user: { count: async () => activePemaraf, findMany: async ({ where }) => (where.id?.in ?? []).filter(id => !inactive.has(id)).map(id => ({ id, name: id })) },
    registration: { findUnique: async () => ({ registration_no: 'REG-1' }) },
    notification: { createMany: async () => {} },
    auditLog: { create: async () => {} },
    approvalParaf: {
      findUnique: async ({ where }) => rows.get(key(where)) || null,
      findMany: async () => [...rows.values()].filter(r => !r.signed_at),
      create: async ({ data }) => {
        const row = { id: `row-${rows.size + 1}`, ...data };
        rows.set(`${data.subject_type}:${data.subject_id}`, row);
        return row;
      },
      update: async ({ where, data }) => {
        const [k, row] = [...rows.entries()].find(([, r]) => r.id === where.id);
        const next = { ...row, ...data };
        rows.set(k, next);
        return next;
      },
    },
  };
};
const PEMARAF_A = { id: 'p1', name: 'Pemaraf A', isPemaraf: true };
const PEMARAF_B = { id: 'p2', name: 'Pemaraf B', isPemaraf: true };

test('Pemaraf mendapat akses setara Kepala LPMQ tetapi tampil sebagai role Pemaraf sendiri', () => {
  assert.deepEqual(withPemaraf(['PEMARAF']), { isPemaraf: true, roles: ['KEPALA_LPMQ'], identityRoles: ['PEMARAF'] });
  assert.deepEqual(withPemaraf(['DISTRIBUTOR', 'PEMARAF']), { isPemaraf: true, roles: ['DISTRIBUTOR', 'KEPALA_LPMQ'], identityRoles: ['DISTRIBUTOR', 'PEMARAF'] });
  assert.deepEqual(withPemaraf(['KEPALA_LPMQ']), { isPemaraf: false, roles: ['KEPALA_LPMQ'], identityRoles: ['KEPALA_LPMQ'] });
  // Kepala asli yang juga diberi peran Pemaraf tetap bertindak sebagai Kepala bila tanpa activeRole
  assert.deepEqual(withPemaraf(['KEPALA_LPMQ', 'PEMARAF']), { isPemaraf: false, roles: ['KEPALA_LPMQ'], identityRoles: ['KEPALA_LPMQ'] });
  // Namun bila akun multi-role beralih ke peran aktif PEMARAF (X-Active-Role: PEMARAF), maka berhak bertindak sebagai Pemaraf
  assert.deepEqual(withPemaraf(['KEPALA_LPMQ', 'PEMARAF'], 'PEMARAF'), { isPemaraf: true, roles: ['KEPALA_LPMQ', 'KEPALA_LPMQ'], identityRoles: ['KEPALA_LPMQ', 'PEMARAF'] });
  assert.deepEqual(withPemaraf(['SUPERADMIN', 'PEMARAF', 'KEPALA_LPMQ'], 'PEMARAF'), { isPemaraf: true, roles: ['SUPERADMIN', 'KEPALA_LPMQ', 'KEPALA_LPMQ'], identityRoles: ['SUPERADMIN', 'PEMARAF', 'KEPALA_LPMQ'] });
  assert.equal(toAccessRole('PEMARAF', true), 'KEPALA_LPMQ');
  assert.equal(toAccessRole('DISTRIBUTOR', true), 'DISTRIBUTOR');
});

test('Persetujuan Kepala ditolak sampai KEDUA Pemaraf memaraf (urutan bebas, masing-masing sekali)', async () => {
  const tx = fakeTx(2);
  await assert.rejects(requireParaf(tx, 'MASTER_LETTER', 'm1'), e => e.statusCode === 409);

  // Pemaraf B lebih dulu: belum lengkap, Kepala masih ditolak
  await recordParaf(tx, 'MASTER_LETTER', 'm1', PEMARAF_B);
  await assert.rejects(requireParaf(tx, 'MASTER_LETTER', 'm1'), e => e.statusCode === 409);
  // Pemaraf yang sama tidak bisa memaraf dua kali
  await assert.rejects(recordParaf(tx, 'MASTER_LETTER', 'm1', PEMARAF_B), e => e.statusCode === 409 && /sudah membubuhkan/.test(e.message));

  await recordParaf(tx, 'MASTER_LETTER', 'm1', PEMARAF_A);
  await requireParaf(tx, 'MASTER_LETTER', 'm1');
  const progress = parafProgress(await tx.approvalParaf.findUnique({ where: { subject_type_subject_id: { subject_type: 'MASTER_LETTER', subject_id: 'm1' } } }));
  assert.deepEqual(progress.signers.map(s => s.id), ['p2', 'p1']);
  assert.equal(progress.required, 2);
  assert.equal(progress.complete, true);

  // Setelah lengkap, paraf tambahan ditolak
  await assert.rejects(recordParaf(tx, 'MASTER_LETTER', 'm1', { id: 'p3', name: 'Pemaraf C', isPemaraf: true }), e => e.statusCode === 409);
});

test('Hanya akun berperan Pemaraf yang dapat memaraf', async () => {
  await assert.rejects(recordParaf(fakeTx(2), 'MASTER_LETTER', 'm1', { id: 'k1', name: 'Kepala', isPemaraf: false }), e => e.statusCode === 403);
});

test('Baris paraf lama (satu pemaraf, sudah lengkap) tetap dianggap lengkap', () => {
  const legacy = { pemaraf_id: 'p1', signed_at: new Date('2026-11-01') };
  assert.deepEqual(parafProgress(legacy), { signers: [{ id: 'p1', signed_at: legacy.signed_at }], required: 1, complete: true, assigned: null });
});

test('Tanpa akun Pemaraf aktif, alur lama tetap berjalan tanpa paraf', async () => {
  await requireParaf(fakeTx(0), 'MASTER_LETTER', 'm1');
});

test('forbidPemaraf menolak user dengan isPemaraf: true dan meloloskan user lain', () => {
  const pemarafUser = { id: 'p1', isPemaraf: true, roles: ['KEPALA_LPMQ'] };
  const kepalaUser = { id: 'k1', isPemaraf: false, roles: ['KEPALA_LPMQ'] };

  assert.throws(
    () => forbidPemaraf(pemarafUser, 'mengembalikan draf surat'),
    (err) => err.statusCode === 403 && err.message.includes('tidak berwenang')
  );

  assert.doesNotThrow(() => forbidPemaraf(kepalaUser, 'mengembalikan draf surat'));
  assert.doesNotThrow(() => forbidPemaraf({ id: 's1', roles: ['SUPERADMIN'] }, 'mengembalikan draf surat'));
});

test('Penunjukan: hanya 2 Pemaraf yang ditunjuk boleh memaraf, paraf lengkap setelah keduanya', async () => {
  const tx = fakeTx(3);
  tx.approvalParaf.upsert = async ({ create }) => tx.approvalParaf.create({ data: create });
  await openParafRequest(tx, 'VERIFICATION_RESULT', 'a1', [PEMARAF_A, PEMARAF_B]);
  const outsider = { id: 'p3', name: 'Pemaraf C', isPemaraf: true };
  await assert.rejects(recordParaf(tx, 'VERIFICATION_RESULT', 'a1', outsider), e => e.statusCode === 403 && /tidak ditunjuk/.test(e.message));
  await recordParaf(tx, 'VERIFICATION_RESULT', 'a1', PEMARAF_B);
  await assert.rejects(requireParaf(tx, 'VERIFICATION_RESULT', 'a1'), e => e.statusCode === 409);
  const last = await recordParaf(tx, 'VERIFICATION_RESULT', 'a1', PEMARAF_A);
  assert.ok(last.signed_at);
  await requireParaf(tx, 'VERIFICATION_RESULT', 'a1');
});

test('Pemaraf aktif berkurang (misal cuti/dinonaktifkan): kuorum dinamis menyesuaikan tanpa membuat alur macet', async () => {
  // Awalnya ada 2 pemaraf, dokumen diserahkan dengan target 2
  const tx = fakeTx(2);
  await recordParaf(tx, 'MASTER_LETTER', 'm-dyn', PEMARAF_A);

  // Belum lengkap saat masih ada 2 pemaraf
  await assert.rejects(requireParaf(tx, 'MASTER_LETTER', 'm-dyn'), e => e.statusCode === 409);

  // Kemudian 1 pemaraf dinonaktifkan sehingga hanya tersisa 1 pemaraf aktif
  tx.user.count = async () => 1;

  // Dengan 1 pemaraf aktif dan PEMARAF_A sudah memaraf, dokumen kini dianggap lengkap
  await requireParaf(tx, 'MASTER_LETTER', 'm-dyn');
});

const PEMARAF_C = { id: 'p3', name: 'Pemaraf C', isPemaraf: true };
const openFor = async (tx, id, pemarafs, extra = {}) => {
  tx.approvalParaf.upsert = async ({ create }) => tx.approvalParaf.create({ data: create });
  await openParafRequest(tx, 'VERIFICATION_RESULT', id, pemarafs, extra);
};

test('Penunjukan 1 Pemaraf: cukup satu paraf, target efektif 1 walau ada 3 Pemaraf aktif', async () => {
  const tx = fakeTx(3);
  await openFor(tx, 'n1', [PEMARAF_A]);
  await assert.rejects(requireParaf(tx, 'VERIFICATION_RESULT', 'n1'), e => e.statusCode === 409 && /\(0\/1\)/.test(e.message));
  const result = await recordParaf(tx, 'VERIFICATION_RESULT', 'n1', PEMARAF_A);
  assert.ok(result.signed_at);
  assert.equal(parafProgress(result).required, 1);
  await requireParaf(tx, 'VERIFICATION_RESULT', 'n1');
});

test('Penunjukan 3 Pemaraf: seluruhnya wajib memaraf, urutan bebas', async () => {
  const tx = fakeTx(3);
  await openFor(tx, 'n3', [PEMARAF_A, PEMARAF_B, PEMARAF_C]);
  for (const pemaraf of [PEMARAF_C, PEMARAF_A]) {
    assert.equal((await recordParaf(tx, 'VERIFICATION_RESULT', 'n3', pemaraf)).signed_at, null);
    await assert.rejects(requireParaf(tx, 'VERIFICATION_RESULT', 'n3'), e => e.statusCode === 409);
  }
  assert.ok((await recordParaf(tx, 'VERIFICATION_RESULT', 'n3', PEMARAF_B)).signed_at);
  await requireParaf(tx, 'VERIFICATION_RESULT', 'n3');
});

test('Pemaraf yang ditunjuk lalu dinonaktifkan tidak membuat alur macet (target = ditunjuk yang masih aktif)', async () => {
  const tx = fakeTx(2); // B dinonaktifkan, C aktif tetapi tidak ditunjuk
  await openFor(tx, 'd1', [PEMARAF_A, PEMARAF_B]);
  tx.inactive.add(PEMARAF_B.id);
  await assert.rejects(recordParaf(tx, 'VERIFICATION_RESULT', 'd1', PEMARAF_C), e => e.statusCode === 403);
  assert.ok((await recordParaf(tx, 'VERIFICATION_RESULT', 'd1', PEMARAF_A)).signed_at);
  await requireParaf(tx, 'VERIFICATION_RESULT', 'd1');
});

test('Penunjukan [A,B]: A memaraf lalu dinonaktifkan, B masih aktif dan belum memaraf -> belum lengkap sampai B memaraf', async () => {
  const tx = fakeTx(2);
  await openFor(tx, 'k1', [PEMARAF_A, PEMARAF_B]);
  assert.equal((await recordParaf(tx, 'VERIFICATION_RESULT', 'k1', PEMARAF_A)).signed_at, null);
  tx.inactive.add(PEMARAF_A.id);
  await assert.rejects(requireParaf(tx, 'VERIFICATION_RESULT', 'k1'), e => e.statusCode === 409 && e.message.includes('(1/2)'));
  assert.ok((await recordParaf(tx, 'VERIFICATION_RESULT', 'k1', PEMARAF_B)).signed_at);
  await requireParaf(tx, 'VERIFICATION_RESULT', 'k1');
});

test('Penunjukan [A,B]: B dinonaktifkan sebelum ada yang memaraf, A memaraf -> lengkap; [A] cukup A', async () => {
  const tx = fakeTx(2);
  await openFor(tx, 'k2', [PEMARAF_A, PEMARAF_B]);
  tx.inactive.add(PEMARAF_B.id);
  const result = await recordParaf(tx, 'VERIFICATION_RESULT', 'k2', PEMARAF_A);
  assert.ok(result.signed_at);
  assert.equal(parafProgress(result).required, 1);
  const single = fakeTx(2);
  await openFor(single, 'k3', [PEMARAF_A]);
  assert.ok((await recordParaf(single, 'VERIFICATION_RESULT', 'k3', PEMARAF_A)).signed_at);
});

test('(a) Pemaraf ditunjuk dinonaktifkan sebelum ada paraf: hook menyegarkan target tersimpan (0/2 -> 0/1)', async () => {
  const tx = fakeTx(2);
  await openFor(tx, 'r1', [PEMARAF_A, PEMARAF_B]);
  tx.inactive.add(PEMARAF_B.id);
  await reconcileApprovalParafs(tx, PEMARAF_B.id);
  const row = tx.rows.get('VERIFICATION_RESULT:r1');
  assert.equal(parafProgress(row).required, 1);
  assert.equal(row.signed_at ?? null, null);
});

test('(b) [A,B], A memaraf lalu B dinonaktifkan: hook menyimpan paraf lengkap tanpa paraf baru, gerbang lolos', async () => {
  const tx = fakeTx(2);
  await openFor(tx, 'r2', [PEMARAF_A, PEMARAF_B]);
  await recordParaf(tx, 'VERIFICATION_RESULT', 'r2', PEMARAF_A);
  tx.inactive.add(PEMARAF_B.id);
  await reconcileApprovalParafs(tx, PEMARAF_B.id);
  const row = tx.rows.get('VERIFICATION_RESULT:r2');
  assert.ok(row.signed_at);
  assert.equal(parafProgress(row).complete, true);
  await requireParaf(tx, 'VERIFICATION_RESULT', 'r2');
});

test('(b) tanpa hook: requireParaf yang lolos secara live ikut menyimpan signed_at', async () => {
  const tx = fakeTx(2);
  await openFor(tx, 'r3', [PEMARAF_A, PEMARAF_B]);
  await recordParaf(tx, 'VERIFICATION_RESULT', 'r3', PEMARAF_A);
  tx.inactive.add(PEMARAF_B.id);
  await requireParaf(tx, 'VERIFICATION_RESULT', 'r3');
  assert.ok(tx.rows.get('VERIFICATION_RESULT:r3').signed_at);
});

test('(d) baris yang sudah disahkan Kepala tidak menerima paraf lagi walau Pemaraf diaktifkan kembali', async () => {
  const tx = fakeTx(2);
  await openFor(tx, 'r4', [PEMARAF_A, PEMARAF_B]);
  tx.rows.get('VERIFICATION_RESULT:r4').head_approved_at = new Date();
  await assert.rejects(recordParaf(tx, 'VERIFICATION_RESULT', 'r4', PEMARAF_B), e => e.statusCode === 409);
});

test('Dispensasi paraf pada baris berpenunjukan tetap melolosi gerbang Kepala', async () => {
  const tx = fakeTx(2);
  await openFor(tx, 'r5', [PEMARAF_A, PEMARAF_B]);
  await overrideParafByAdmin(tx, 'VERIFICATION_RESULT', 'r5', { id: 'sa-1', name: 'SA', roles: ['SUPERADMIN'] }, 'Dispensasi darurat: Pemaraf berhalangan');
  await requireParaf(tx, 'VERIFICATION_RESULT', 'r5');
});

test('R5: Kepala yang memberi dispensasi tetap dapat menyetujui hasil verifikasi; Pemaraf yang memaraf tetap ditolak', async () => {
  const tx = fakeTx(2);
  const kepala = { id: 'k1', name: 'Kepala', roles: ['KEPALA_LPMQ'] };
  await openFor(tx, 'r6', [PEMARAF_A, PEMARAF_B]);
  await recordParaf(tx, 'VERIFICATION_RESULT', 'r6', PEMARAF_A);
  await overrideParafByAdmin(tx, 'VERIFICATION_RESULT', 'r6', kepala, 'Dispensasi darurat: Pemaraf B berhalangan');
  const entry = tx.rows.get('VERIFICATION_RESULT:r6').signers.find(s => s.id === 'k1');
  assert.equal(entry.dispensation, true);
  await requireParaf(tx, 'VERIFICATION_RESULT', 'r6', kepala);
  await assert.rejects(requireParaf(tx, 'VERIFICATION_RESULT', 'r6', { id: PEMARAF_A.id }), e => e.statusCode === 403);
});

test('R5: entri dispensasi lama (tanpa penanda, nama [DISPENSASI ...]) juga diabaikan pemeriksaan anti-tanda-tangan-sendiri', () => {
  const legacy = [{ id: 'k1', name: '[DISPENSASI KEPALA LPMQ] Kepala', reason: 'x' }, { id: 'p1', name: 'Pemaraf A' }];
  assert.equal(hasParafedPersonally(legacy, 'k1'), false);
  assert.equal(hasParafedPersonally(legacy, 'p1'), true);
  const stt = [{ signed_by: { id: 'k1', name: '[DISPENSASI KEPALA LPMQ] Kepala' }, notes: '[DISPENSASI DARURAT] x' }, { signed_by: { id: 'p1' } }];
  assert.equal(hasParafedPersonally(stt, 'k1'), false);
  assert.equal(hasParafedPersonally(stt, 'p1'), true);
});

test('requireParaf melaporkan progres terhadap Pemaraf yang ditunjuk, bukan seluruh Pemaraf aktif', async () => {
  const tx = fakeTx(5);
  await openFor(tx, 'g5', [PEMARAF_A, PEMARAF_B]);
  await assert.rejects(requireParaf(tx, 'VERIFICATION_RESULT', 'g5'), e => /\(0\/2\)/.test(e.message));
});

test('Pengaju tidak dapat memaraf pengajuannya sendiri', async () => {
  const tx = fakeTx(2);
  await openFor(tx, 's1', [PEMARAF_A, PEMARAF_B], { requested_by_id: PEMARAF_A.id });
  await assert.rejects(recordParaf(tx, 'VERIFICATION_RESULT', 's1', PEMARAF_A), e => e.statusCode === 403 && /Pengaju/.test(e.message));
});

test('resolveDesignatedPemaraf: minimal 1, berbeda, bukan pengaju, dan harus Pemaraf aktif', async () => {
  const tx = fakeTx(3);
  tx.user.count = async () => 3; // gerbang aktif
  assert.deepEqual((await resolveDesignatedPemaraf(tx, ['p1'], { excludeUserId: 'dist' })).map(p => p.id), ['p1']);
  assert.equal((await resolveDesignatedPemaraf(tx, ['p1', 'p2', 'p3'])).length, 3);
  const rejected = (ids, opts, re) => assert.rejects(resolveDesignatedPemaraf(tx, ids, opts), e => e.statusCode === 422 && re.test(e.message));
  await rejected([], {}, /minimal 1/);
  await rejected(undefined, {}, /minimal 1/);
  await rejected(['p1', 'p1'], {}, /berbeda/);
  await rejected(['p1', 'dist'], { excludeUserId: 'dist' }, /dirinya sendiri/);
  tx.inactive.add('p2');
  await rejected(['p1', 'p2'], {}, /akun aktif/);
  // gerbang mati (tanpa Pemaraf aktif): tidak ada penunjukan
  tx.user.count = async () => 0;
  assert.equal(await resolveDesignatedPemaraf(tx, [], {}), null);
});

test('Super Admin dapat melakukan penimpaan paraf darurat (overrideParafByAdmin) dengan audit log', async () => {
  const tx = fakeTx(2);
  const adminUser = { id: 'sa-1', name: 'Super Admin LPMQ', roles: ['SUPERADMIN'] };

  // Penimpaan tanpa alasan cukup (< 10 karakter) ditolak
  await assert.rejects(
    overrideParafByAdmin(tx, 'MASTER_LETTER', 'm-override', adminUser, 'pendek'),
    e => e.statusCode === 400
  );

  // Bukan superadmin ditolak
  await assert.rejects(
    overrideParafByAdmin(tx, 'MASTER_LETTER', 'm-override', { id: 'u1', roles: ['VERIFIKATOR'] }, 'Alasan darurat karena kendala teknis'),
    e => e.statusCode === 403
  );

  // Super Admin berhasil melakukan penimpaan darurat
  const result = await overrideParafByAdmin(
    tx,
    'MASTER_LETTER',
    'm-override',
    adminUser,
    'Dispensasi darurat: seluruh pemaraf cuti dinas luar kota'
  );
  assert.equal(result.complete, true);
  await requireParaf(tx, 'MASTER_LETTER', 'm-override');
});
