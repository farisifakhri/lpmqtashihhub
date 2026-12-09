import test from 'node:test';
import assert from 'node:assert/strict';
import { prisma } from '../../src/config/database.js';
import { submitToTu, parafDocument, signDocument, overrideSttParaf, reconcileParafsForUser, STT_KEPALA_TITLE } from '../../src/services/official-document.service.js';

const KEPALA = { id: 'u-kepala', name: 'H. Abdul Aziz Sidqi, M.Ag. (Kepala LPMQ)', roles: ['KEPALA_LPMQ'] };
const PEMARAF_A = { id: 'u-pemaraf-a', name: 'Pemaraf Uji LPMQ', roles: ['PENTASHIH', 'KEPALA_LPMQ'], isPemaraf: true };
const PEMARAF_B = { id: 'u-pemaraf-b', name: 'dr afdhal', roles: ['PENTASHIH', 'KEPALA_LPMQ'], isPemaraf: true };
const DOKUMENTATOR = { id: 'u-dok', name: 'Dokumentator', roles: ['DOKUMENTATOR'] };

// tx tiruan satu dokumen STT; mencatat baris penandatangan, notifikasi, dan isi snapshot terakhir.
const fakeTx = ({ snapshot = {}, signatories = [], pemaraf = [PEMARAF_A, PEMARAF_B], kepala = KEPALA } = {}) => {
  const state = { snapshot, signatories: [...signatories], notifications: [], docUpdates: [] };
  const tx = {
    $queryRaw: async () => [{ id: 'reg-1' }],
    officialDocument: {
      findUnique: async () => ({
        id: 'doc-1',
        document_no: 'DRAFT-STT-1',
        document_type: 'SURAT_TANDA_TASHIH',
        status: 'DRAFT',
        registration_id: 'reg-1',
        registration: { registration_no: 'REG-1' },
        signatories: state.signatories,
        content_snapshot: state.snapshot,
      }),
      update: async ({ data }) => {
        state.docUpdates.push(data);
        if (data.content_snapshot) state.snapshot = data.content_snapshot;
        return { id: 'doc-1', ...data, signatories: state.signatories };
      },
    },
    user: {
      findMany: async ({ where } = {}) => pemaraf.filter(({ id }) => !where?.id?.in || where.id.in.includes(id)).map(({ id, name }) => ({ id, name })),
      count: async () => pemaraf.length,
      findFirst: async () => kepala,
    },
    documentSignatory: {
      create: async ({ data }) => {
        const row = { id: `sig-${state.signatories.length + 1}`, ...data };
        state.signatories.push(row);
        return row;
      },
      update: async ({ where, data }) => ({ id: where.id, ...data }),
    },
    notification: {
      createMany: async ({ data }) => state.notifications.push(...data),
      create: async () => ({}),
    },
    registration: {
      findUnique: async () => ({ id: 'reg-1', registration_no: 'REG-1', title: 'Mushaf Uji', status: 'READY_FOR_STT', publisher_id: 'pub-1' }),
      updateMany: async () => ({ count: 1 }),
    },
    statusHistory: { create: async () => ({}) },
    publisher: { findUnique: async () => ({ user_id: null }) },
    storedFile: { create: async () => ({}) },
    auditLog: { create: async () => ({}) },
    approvalParaf: {},
  };
  return { tx, state };
};

const withTx = async (fake, run) => {
  const original = prisma.$transaction;
  prisma.$transaction = async (fn) => fn(fake.tx);
  try {
    await run(fake.state);
  } finally {
    prisma.$transaction = original;
  }
};

const BOTH = { pemaraf_ids: [PEMARAF_A.id, PEMARAF_B.id] };

test('submitToTu: hanya menyiapkan baris Kepala, tanpa Paraf 1/2, dan memberi tahu seluruh Pemaraf yang ditunjuk', async () => {
  await withTx(fakeTx(), async (state) => {
    await submitToTu('doc-1', BOTH, DOKUMENTATOR);
    assert.deepEqual(state.snapshot.tu_workflow.pemaraf_ids, [PEMARAF_A.id, PEMARAF_B.id]);
    assert.deepEqual(state.signatories.map((s) => s.name_position_snapshot), [`${KEPALA.name} (${STT_KEPALA_TITLE})`]);
    assert.equal(state.snapshot.tu_workflow.status, 'SUBMITTED_TO_PEMARAF');
    assert.equal(state.snapshot.tu_workflow.paraf_required, 2); // seluruh Pemaraf yang ditunjuk wajib memaraf
    assert.deepEqual(state.notifications.map((n) => n.user_id), [PEMARAF_A.id, PEMARAF_B.id]);
  });
});

test('submitToTu: ditolak bila belum ada Pemaraf aktif, belum ada Kepala, atau sudah pernah diserahkan', async () => {
  await withTx(fakeTx({ pemaraf: [] }), async () => {
    await assert.rejects(submitToTu('doc-1', {}, DOKUMENTATOR), (e) => e.statusCode === 400 && /Pemaraf/.test(e.message));
  });
  await withTx(fakeTx({ kepala: null }), async () => {
    await assert.rejects(submitToTu('doc-1', BOTH, DOKUMENTATOR), (e) => e.statusCode === 400 && /Kepala/.test(e.message));
  });
  await withTx(fakeTx({ snapshot: { tu_workflow: { submitted_at: '2026-11-16T00:00:00Z' } } }), async () => {
    await assert.rejects(submitToTu('doc-1', {}, DOKUMENTATOR), (e) => e.statusCode === 409);
  });
});

test('submitToTu: penunjukan harus minimal 1 Pemaraf aktif yang berbeda dan bukan pengaju', async () => {
  const PEMARAF_C = { id: 'u-pemaraf-c', name: 'Pemaraf C', isPemaraf: true };
  for (const data of [{}, { pemaraf_ids: [] }, { pemaraf_ids: [PEMARAF_A.id, PEMARAF_A.id] }, { pemaraf_ids: [PEMARAF_A.id, 'u-bukan-pemaraf'] }]) {
    await withTx(fakeTx({ pemaraf: [PEMARAF_A, PEMARAF_B, PEMARAF_C] }), async () => {
      await assert.rejects(submitToTu('doc-1', data, DOKUMENTATOR), (e) => e.statusCode === 422, JSON.stringify(data));
    });
  }
  // pengaju yang juga Pemaraf tidak boleh menunjuk dirinya sendiri
  await withTx(fakeTx(), async () => {
    await assert.rejects(submitToTu('doc-1', { pemaraf_ids: [PEMARAF_A.id, PEMARAF_B.id] }, { ...DOKUMENTATOR, id: PEMARAF_A.id }), (e) => e.statusCode === 422 && /dirinya sendiri/.test(e.message));
  });
});

test('submitToTu: 1 Pemaraf cukup (paraf_required 1) dan 3 Pemaraf menjadi paraf_required 3', async () => {
  const PEMARAF_C = { id: 'u-pemaraf-c', name: 'Pemaraf C', isPemaraf: true };
  await withTx(fakeTx({ pemaraf: [PEMARAF_A, PEMARAF_B, PEMARAF_C] }), async (state) => {
    await submitToTu('doc-1', { pemaraf_ids: [PEMARAF_B.id] }, DOKUMENTATOR);
    assert.equal(state.snapshot.tu_workflow.paraf_required, 1);
    assert.deepEqual(state.snapshot.tu_workflow.pemaraf_ids, [PEMARAF_B.id]);
  });
  await withTx(fakeTx({ pemaraf: [PEMARAF_A, PEMARAF_B, PEMARAF_C] }), async (state) => {
    await submitToTu('doc-1', { pemaraf_ids: [PEMARAF_A.id, PEMARAF_B.id, PEMARAF_C.id] }, DOKUMENTATOR);
    assert.equal(state.snapshot.tu_workflow.paraf_required, 3);
  });
});

test('parafDocument: pengaju tidak dapat memaraf draf yang ia ajukan sendiri', async () => {
  const snapshot = { tu_workflow: { submitted_at: '2026-11-18T00:00:00Z', submitted_by: { id: PEMARAF_A.id }, parafs: [], paraf_required: 2, pemaraf_ids: [PEMARAF_A.id, PEMARAF_B.id] } };
  await withTx(fakeTx({ snapshot }), async () => {
    await assert.rejects(parafDocument('doc-1', {}, PEMARAF_A), (e) => e.statusCode === 403 && /Pengaju/.test(e.message));
  });
});

test('STT [A,B]: A memaraf lalu dinonaktifkan, B aktif belum memaraf -> Kepala ditolak sampai B memaraf', async () => {
  const snapshot = { tu_workflow: { submitted_at: '2026-11-18T00:00:00Z', status: 'SUBMITTED_TO_PEMARAF', parafs: [], paraf_required: 2, pemaraf_ids: [PEMARAF_A.id, PEMARAF_B.id] } };
  const active = [PEMARAF_A, PEMARAF_B];
  await withTx(fakeTx({ snapshot, pemaraf: active }), async (state) => {
    await parafDocument('doc-1', {}, PEMARAF_A);
    assert.equal(state.snapshot.tu_workflow.status, 'PARAF_IN_PROGRESS');
    active.splice(0, 1); // A dinonaktifkan
    await assert.rejects(signDocument('doc-1', KEPALA), (e) => e.statusCode === 409);
    await parafDocument('doc-1', {}, PEMARAF_B);
    assert.equal(state.snapshot.tu_workflow.status, 'PARAF_COMPLETED');
    await signDocument('doc-1', KEPALA);
    assert.ok(state.docUpdates.some((data) => data.status === 'ISSUED'));
  });
});

const KEPALA_SIG = { id: 'sig-k', signer_user_id: KEPALA.id, name_position_snapshot: `${KEPALA.name} (${STT_KEPALA_TITLE})`, signing_status: 'PENDING' };
const SUPERADMIN = { id: 'u-sa', name: 'Super Admin', roles: ['SUPERADMIN'] };

test('STT: dispensasi (override) pada [A,B] tetap memungkinkan Kepala mengesahkan, dan paraf susulan ditolak', async () => {
  const snapshot = { tu_workflow: { submitted_at: '2026-11-18T00:00:00Z', status: 'SUBMITTED_TO_PEMARAF', parafs: [], paraf_required: 2, pemaraf_ids: [PEMARAF_A.id, PEMARAF_B.id] } };
  await withTx(fakeTx({ snapshot, signatories: [KEPALA_SIG] }), async (state) => {
    // Super Admin hanya memantau alur STT: dispensasi ditolak, hanya Kepala LPMQ.
    await assert.rejects(overrideSttParaf('doc-1', { reason: 'Dispensasi darurat: Pemaraf berhalangan' }, SUPERADMIN), (e) => e.statusCode === 403);
    await overrideSttParaf('doc-1', { reason: 'Dispensasi darurat: Pemaraf berhalangan' }, KEPALA);
    assert.equal(state.snapshot.tu_workflow.status, 'PARAF_COMPLETED');
    await assert.rejects(parafDocument('doc-1', {}, PEMARAF_A), (e) => e.statusCode === 409);
    await signDocument('doc-1', KEPALA);
    assert.ok(state.docUpdates.some((data) => data.status === 'ISSUED'));
  });
});

test('R5: Kepala yang memberi dispensasi STT tetap dapat menandatangani STT tersebut', async () => {
  const snapshot = { tu_workflow: { submitted_at: '2026-11-18T00:00:00Z', status: 'SUBMITTED_TO_PEMARAF', parafs: [], paraf_required: 2, pemaraf_ids: [PEMARAF_A.id, PEMARAF_B.id] } };
  await withTx(fakeTx({ snapshot, signatories: [KEPALA_SIG] }), async (state) => {
    await overrideSttParaf('doc-1', { reason: 'Dispensasi darurat: Pemaraf berhalangan' }, KEPALA);
    assert.equal(state.snapshot.tu_workflow.parafs.at(-1).dispensation, true);
    await signDocument('doc-1', KEPALA);
    assert.ok(state.docUpdates.some((data) => data.status === 'ISSUED'));
  });
});

test('STT: semua Pemaraf ditunjuk nonaktif + dispensasi -> Kepala tetap dapat mengesahkan', async () => {
  const snapshot = { tu_workflow: { submitted_at: '2026-11-18T00:00:00Z', status: 'SUBMITTED_TO_PEMARAF', parafs: [], paraf_required: 2, pemaraf_ids: [PEMARAF_A.id, PEMARAF_B.id] } };
  await withTx(fakeTx({ snapshot, signatories: [KEPALA_SIG], pemaraf: [] }), async (state) => {
    await assert.rejects(signDocument('doc-1', KEPALA), (e) => e.statusCode === 409);
    await overrideSttParaf('doc-1', { reason: 'Dispensasi darurat: seluruh Pemaraf nonaktif' }, KEPALA);
    await signDocument('doc-1', KEPALA);
    assert.ok(state.docUpdates.some((data) => data.status === 'ISSUED'));
  });
});

// tx tiruan + findMany dokumen/paraf yang dibutuhkan hook penyegaran.
const withReconcile = (fake, run) => withTx(fake, async (state) => {
  fake.tx.approvalParaf.findMany = async () => [];
  fake.tx.officialDocument.findMany = async () => [{
    id: 'doc-1', document_no: 'DRAFT-STT-1', registration_id: 'reg-1', registration: { registration_no: 'REG-1' }, content_snapshot: state.snapshot,
  }];
  await run(state);
});

test('STT (a): Pemaraf ditunjuk dinonaktifkan sebelum ada paraf -> paraf_required tersimpan 1, belum lengkap', async () => {
  const snapshot = { tu_workflow: { submitted_at: '2026-11-18T00:00:00Z', status: 'SUBMITTED_TO_PEMARAF', parafs: [], paraf_required: 2, pemaraf_ids: [PEMARAF_A.id, PEMARAF_B.id] } };
  const fake = fakeTx({ snapshot, pemaraf: [PEMARAF_A] });
  await withReconcile(fake, async (state) => {
    await reconcileParafsForUser(fake.tx, PEMARAF_B.id);
    assert.equal(state.snapshot.tu_workflow.paraf_required, 1);
    assert.equal(state.snapshot.tu_workflow.status, 'SUBMITTED_TO_PEMARAF');
  });
});

test('STT (b)(c)(d): [A,B], A memaraf, B dinonaktifkan -> hook menyimpan PARAF_COMPLETED, memberi tahu Kepala, dan Kepala dapat mengesahkan', async () => {
  const snapshot = { tu_workflow: { submitted_at: '2026-11-18T00:00:00Z', status: 'SUBMITTED_TO_PEMARAF', parafs: [], paraf_required: 2, pemaraf_ids: [PEMARAF_A.id, PEMARAF_B.id] } };
  const active = [PEMARAF_A, PEMARAF_B];
  const fake = fakeTx({ snapshot, signatories: [KEPALA_SIG], pemaraf: active });
  await withReconcile(fake, async (state) => {
    await parafDocument('doc-1', {}, PEMARAF_A);
    active.splice(1, 1); // B dinonaktifkan
    await reconcileParafsForUser(fake.tx, PEMARAF_B.id);
    assert.equal(state.snapshot.tu_workflow.status, 'PARAF_COMPLETED');
    assert.equal(state.snapshot.tu_workflow.paraf_required, 1);
    assert.ok(state.notifications.some((n) => n.type === 'STT_READY_FOR_SIGNATURE'));
    // B diaktifkan kembali: tidak dapat memaraf dokumen yang sudah lengkap
    active.push(PEMARAF_B);
    await assert.rejects(parafDocument('doc-1', {}, PEMARAF_B), (e) => e.statusCode === 409);
    await signDocument('doc-1', KEPALA);
    assert.ok(state.docUpdates.some((data) => data.status === 'ISSUED'));
  });
});

test('STT [A]: satu paraf dari satu-satunya yang ditunjuk melengkapi dokumen', async () => {
  const snapshot = { tu_workflow: { submitted_at: '2026-11-18T00:00:00Z', status: 'SUBMITTED_TO_PEMARAF', parafs: [], paraf_required: 1, pemaraf_ids: [PEMARAF_A.id] } };
  await withTx(fakeTx({ snapshot }), async (state) => {
    await parafDocument('doc-1', {}, PEMARAF_A);
    assert.equal(state.snapshot.tu_workflow.status, 'PARAF_COMPLETED');
  });
});

test('parafDocument: Pemaraf yang ditunjuk lalu dinonaktifkan tidak membuat STT macet', async () => {
  // ditunjuk A dan B, tetapi B sudah tidak aktif: paraf A saja melengkapi, lalu Kepala dapat mengesahkan
  const snapshot = { tu_workflow: { submitted_at: '2026-11-18T00:00:00Z', status: 'SUBMITTED_TO_PEMARAF', parafs: [], paraf_required: 2, pemaraf_ids: [PEMARAF_A.id, PEMARAF_B.id] } };
  await withTx(fakeTx({ snapshot, pemaraf: [PEMARAF_A] }), async (state) => {
    await parafDocument('doc-1', {}, PEMARAF_A);
    assert.equal(state.snapshot.tu_workflow.status, 'PARAF_COMPLETED');
    assert.equal(state.snapshot.tu_workflow.paraf_required, 1);
    await signDocument('doc-1', KEPALA);
    assert.ok(state.docUpdates.some((data) => data.status === 'ISSUED'));
  });
});

test('parafDocument: Pemaraf yang tidak ditunjuk ditolak', async () => {
  const snapshot = { tu_workflow: { submitted_at: '2026-11-18T00:00:00Z', parafs: [], paraf_required: 2, pemaraf_ids: [PEMARAF_A.id, 'u-lain'] } };
  await withTx(fakeTx({ snapshot }), async () => {
    await assert.rejects(parafDocument('doc-1', {}, PEMARAF_B), (e) => e.statusCode === 403 && /tidak ditunjuk/.test(e.message));
  });
});

test('parafDocument: hanya akun berperan Pemaraf; Tata Usaha, Super Admin, dan Kepala ditolak', async () => {
  await withTx(fakeTx({ snapshot: { tu_workflow: { submitted_at: '2026-11-16T00:00:00Z' } } }), async () => {
    for (const user of [
      { id: 'u-tu', name: 'Staf TU', roles: ['ADMIN_INTERNAL'] },
      { id: 'u-sa', name: 'Super Admin', roles: ['SUPERADMIN'] },
      KEPALA,
    ]) {
      await assert.rejects(parafDocument('doc-1', {}, user), (e) => e.statusCode === 403, user.name);
    }
  });
});

const SUBMITTED = () => ({ tu_workflow: { submitted_at: '2026-11-16T00:00:00Z', status: 'SUBMITTED_TO_PEMARAF', paraf_required: 2, parafs: [] } });

test('parafDocument: kedua Pemaraf wajib memaraf (urutan bebas); Kepala belum bisa sebelum keduanya selesai', async () => {
  await withTx(fakeTx({ snapshot: SUBMITTED() }), async (state) => {
    // Pemaraf B lebih dulu: tidak ada urutan Paraf 1/Paraf 2
    await parafDocument('doc-1', {}, PEMARAF_B);
    assert.equal(state.snapshot.tu_workflow.status, 'PARAF_IN_PROGRESS');
    await assert.rejects(signDocument('doc-1', KEPALA), (e) => e.statusCode === 409);

    await parafDocument('doc-1', {}, PEMARAF_A);
    assert.equal(state.snapshot.tu_workflow.status, 'PARAF_COMPLETED');
    assert.deepEqual(state.snapshot.tu_workflow.parafs.map((p) => p.signed_by.id), [PEMARAF_B.id, PEMARAF_A.id]);
    assert.deepEqual(state.signatories.map((s) => [s.name_position_snapshot, s.signing_status]), [
      ['dr afdhal (Pemaraf)', 'SIGNED'],
      ['Pemaraf Uji LPMQ (Pemaraf)', 'SIGNED'],
    ]);
  });
});

test('parafDocument: Pemaraf yang sama tidak bisa memaraf dua kali, dan paraf ditolak setelah lengkap', async () => {
  await withTx(fakeTx({ snapshot: SUBMITTED() }), async () => {
    await parafDocument('doc-1', {}, PEMARAF_A);
    await assert.rejects(parafDocument('doc-1', {}, PEMARAF_A), (e) => e.statusCode === 409 && /sudah membubuhkan/.test(e.message));
    await parafDocument('doc-1', {}, PEMARAF_B);
    const pemarafC = { id: 'u-pemaraf-c', name: 'Pemaraf C', roles: ['KEPALA_LPMQ'], isPemaraf: true };
    await assert.rejects(parafDocument('doc-1', {}, pemarafC), (e) => e.statusCode === 409 && /seluruh Pemaraf/.test(e.message));
  });
});

test('signDocument: Kepala berhasil menandatangani setelah kedua Pemaraf memaraf', async () => {
  await withTx(fakeTx({ snapshot: SUBMITTED(), signatories: [
    { id: 'sig-k', signer_user_id: KEPALA.id, name_position_snapshot: `${KEPALA.name} (${STT_KEPALA_TITLE})`, signing_status: 'PENDING' },
  ] }), async (state) => {
    await parafDocument('doc-1', {}, PEMARAF_A);
    await parafDocument('doc-1', {}, PEMARAF_B);
    await signDocument('doc-1', KEPALA);
    assert.ok(state.docUpdates.some((data) => data.status === 'ISSUED'));
  });
});

test('parafDocument: ditolak bila draf belum diserahkan', async () => {
  await withTx(fakeTx(), async () => {
    await assert.rejects(parafDocument('doc-1', {}, PEMARAF_A), (e) => e.statusCode === 409);
  });
});

test('signDocument: ditolak (409) sebelum diparaf Pemaraf, dan Pemaraf tidak dapat mengesahkan', async () => {
  await withTx(fakeTx({ snapshot: { tu_workflow: { submitted_at: '2026-11-16T00:00:00Z' } } }), async () => {
    await assert.rejects(signDocument('doc-1', KEPALA), (e) => e.statusCode === 409);
    await assert.rejects(signDocument('doc-1', PEMARAF_A), (e) => e.statusCode === 403);
  });
});

test('signDocument: Kepala dikenali dari baris jabatannya walau nama Pemaraf memuat "LPMQ" (regresi)', async () => {
  // Data nyata yang sebelumnya gagal: baris paraf "Pemaraf Uji LPMQ ..." ikut cocok dengan kata "LPMQ".
  const signatories = [
    { id: 'sig-p1', signer_user_id: PEMARAF_A.id, name_position_snapshot: 'Pemaraf Uji LPMQ (Penandatangan 1 - Tata Usaha (Paraf 1))', signing_status: 'SIGNED' },
    { id: 'sig-p2', signer_user_id: PEMARAF_B.id, name_position_snapshot: 'dr afdhal (Penandatangan 2 - Tata Usaha (Paraf 2))', signing_status: 'SIGNED' },
    { id: 'sig-k', signer_user_id: KEPALA.id, name_position_snapshot: `${KEPALA.name} (${STT_KEPALA_TITLE})`, signing_status: 'PENDING' },
  ];
  const snapshot = { tu_workflow: { submitted_at: '2026-11-16T00:00:00Z', paraf_1: { signed_by: { id: PEMARAF_A.id } }, paraf_2: { signed_by: { id: PEMARAF_B.id } } } };
  await withTx(fakeTx({ snapshot, signatories }), async (state) => {
    await signDocument('doc-1', KEPALA);
    assert.ok(state.docUpdates.some((data) => data.status === 'ISSUED'));
  });
});

test('signDocument: Kepala lain yang bukan penandatangan dokumen tetap ditolak', async () => {
  const signatories = [
    { id: 'sig-p', signer_user_id: PEMARAF_A.id, name_position_snapshot: 'Pemaraf Uji LPMQ (Pemaraf)', signing_status: 'SIGNED' },
    { id: 'sig-k', signer_user_id: KEPALA.id, name_position_snapshot: `${KEPALA.name} (${STT_KEPALA_TITLE})`, signing_status: 'PENDING' },
  ];
  const snapshot = { tu_workflow: { submitted_at: '2026-11-16T00:00:00Z', status: 'PARAF_COMPLETED', paraf_required: 1, parafs: [{ signed_by: { id: PEMARAF_A.id } }] } };
  await withTx(fakeTx({ snapshot, signatories }), async () => {
    await assert.rejects(signDocument('doc-1', { id: 'u-kepala-lain', name: 'Kepala Lain', roles: ['KEPALA_LPMQ'] }), (e) => e.statusCode === 403);
  });
});
