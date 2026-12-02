import test from 'node:test';
import assert from 'node:assert/strict';
import { prisma } from '../../src/config/database.js';
import { isWaitingForMe, isWaitingForHead, listMyParafQueue } from '../../src/services/paraf-queue.service.js';

/** Ganti delegate Prisma sementara selama `fn` berjalan. */
async function withDelegates(delegates, fn) {
  const originals = Object.fromEntries(Object.keys(delegates).map((key) => [key, Object.getOwnPropertyDescriptor(prisma, key)]));
  try {
    for (const [key, value] of Object.entries(delegates)) Object.defineProperty(prisma, key, { configurable: true, value });
    return await fn();
  } finally {
    for (const [key, original] of Object.entries(originals)) {
      if (original) Object.defineProperty(prisma, key, original);
      else delete prisma[key];
    }
  }
}

const pemaraf = { id: 'pem-1', name: 'Pemaraf Satu', isPemaraf: true };
const reg = (id, status) => ({ id, registration_no: `REG-${id}`, title: `Naskah ${id}`, status, publisher: { legal_name: 'PT Mushaf' } });

test('isWaitingForMe: hanya Pemaraf yang ditunjuk dan belum memaraf', () => {
  assert.equal(isWaitingForMe('a', ['a', 'b'], []), true);
  assert.equal(isWaitingForMe('c', ['a', 'b'], []), false);
  assert.equal(isWaitingForMe('a', ['a', 'b'], ['a']), false);
  assert.equal(isWaitingForMe('a', null, []), true); // dokumen lama tanpa penunjukan
});

test('antrean ditolak untuk akun yang bukan Pemaraf maupun Kepala', async () => {
  await assert.rejects(listMyParafQueue({ id: 'v-1', roles: ['VERIFIKATOR'], isPemaraf: false }), (err) => err.statusCode === 403);
});

test('isWaitingForHead: hanya paraf lengkap, dan Kepala bukan Pemaraf dokumen itu', () => {
  // paraf belum lengkap -> belum giliran Kepala
  assert.equal(isWaitingForHead('kep-1', false, [{ id: 'pem-1' }]), false);
  assert.equal(isWaitingForHead('kep-1', true, [{ id: 'pem-1' }, { id: 'pem-2' }]), true);
  // Kepala ikut memaraf dokumen ini -> tidak boleh mengesahkan sendiri
  assert.equal(isWaitingForHead('kep-1', true, [{ id: 'pem-1' }, { id: 'kep-1' }]), false);
  // entri STT memakai signed_by
  assert.equal(isWaitingForHead('kep-1', true, [{ signed_by: { id: 'kep-1' } }]), false);
  assert.equal(isWaitingForHead('kep-1', true, [{ signed_by: { id: 'pem-1' } }]), true);
  // dispensasi Kepala dicatat di daftar paraf tetapi bukan paraf -> tetap boleh mengesahkan
  assert.equal(isWaitingForHead('kep-1', true, [{ id: 'kep-1', dispensation: true }]), true);
  assert.equal(isWaitingForHead('kep-1', true, [{ id: 'kep-1', name: '[DISPENSASI KEPALA LPMQ] Bu Kepala' }]), true);
});

test('antrean paraf menggabungkan keempat alur, membuang yang bukan giliran saya, dan urut terlama', async () => {
  const rows = [
    { subject_type: 'VERIFICATION_RESULT', subject_id: 'asg-1', assigned_ids: ['pem-1', 'pem-2'], signers: [], required_count: 2, created_at: new Date('2026-11-20') },
    { subject_type: 'DISTRIBUTOR_REVIEW', subject_id: 'reg-2', assigned_ids: ['pem-1', 'pem-2'], signers: [{ id: 'pem-2' }], required_count: 2, requested_by_id: 'dist-1', payload: { result: 'PASSED' }, created_at: new Date('2026-11-18') },
    // sudah saya paraf -> tidak tampil
    { subject_type: 'MASTER_LETTER', subject_id: 'mst-1', assigned_ids: ['pem-1', 'pem-2'], signers: [{ id: 'pem-1' }], required_count: 2, created_at: new Date('2026-11-19') },
    // bukan saya yang ditunjuk -> tidak tampil
    { subject_type: 'MASTER_LETTER', subject_id: 'mst-2', assigned_ids: ['pem-2', 'pem-3'], signers: [], required_count: 2, created_at: new Date('2026-11-19') },
    { subject_type: 'DISTRIBUTOR_REVIEW', subject_id: 'reg-6', assigned_ids: ['pem-1'], signers: [], required_count: 1, requested_by_id: 'dist-1', payload: { result: 'PASSED' }, created_at: new Date('2026-11-10') },
    { subject_type: 'MASTER_LETTER', subject_id: 'mst-3', assigned_ids: ['pem-1', 'pem-2'], signers: [], required_count: 2, created_at: new Date('2026-11-21') },
  ];
  const items = await withDelegates({
    approvalParaf: { findMany: async () => rows },
    user: { findMany: async () => [{ id: 'dist-1', name: 'Distributor A' }] },
    verificationAssignment: { findMany: async () => [{ id: 'asg-1', verifier: { name: 'Verifikator' }, registration: reg('1', 'WAITING_VERIFICATION_APPROVAL') }] },
    verificationDocument: { findMany: async () => [{ id: 'vdoc-1', assignment_id: 'asg-1', document_type: 'SURAT_HASIL_VERIFIKASI' }] },
    // reg-6: keputusan basi (registrasi sudah pindah dari TASHIH_IN_PROGRESS) -> tidak tampil (D1-25)
    registration: { findMany: async () => [reg('reg-2', 'TASHIH_IN_PROGRESS'), reg('reg-6', 'REVISION_REQUIRED')] },
    masterMushafRequest: { findMany: async ({ where }) => [{ id: 'mst-3', request_code: 'PMQ-3', letter_number: 'B-3', mushaf_type_label: 'Yasin dan Tahlil', institution: 'Yayasan', publisher: null }].filter((l) => where.id.in.includes(l.id)) },
    officialDocument: { findMany: async () => [
      { id: 'stt-1', document_no: 'STT-1', registration: reg('4', 'READY_FOR_STT'), content_snapshot: { tu_workflow: { submitted_at: '2026-11-17T00:00:00.000Z', pemaraf_ids: ['pem-1', 'pem-2'], parafs: [], paraf_required: 2 } } },
      // belum diserahkan ke Pemaraf -> tidak tampil
      { id: 'stt-2', document_no: 'STT-2', registration: reg('5', 'READY_FOR_STT'), content_snapshot: {} },
    ] },
  }, () => listMyParafQueue(pemaraf));

  assert.deepEqual(items.map((i) => `${i.type}:${i.action_id}`), [
    'STT:stt-1', 'DISTRIBUTOR_REVIEW:reg-2', 'VERIFICATION_RESULT:vdoc-1', 'MASTER_LETTER:mst-3',
  ]);
  const review = items.find((i) => i.type === 'DISTRIBUTOR_REVIEW');
  assert.equal(review.paraf_done, 1);
  assert.equal(review.detail, 'Keputusan: Lulus tashih');
  assert.deepEqual(review.people, [{ role: 'Distributor', name: 'Distributor A' }]);
  assert.deepEqual(items.map((i) => i.queue_position), [1, 2, 3, 4]);
});

test('U-08: badge Persetujuan Verifikasi Pemaraf hanya menghitung surat hasil yang masih menunggu parafnya', async () => {
  const { QUEUE_CONFIG } = await import('../../src/services/queue.config.js');
  const queue = QUEUE_CONFIG.KEPALA_LPMQ.find(({ key }) => key === 'verification_approval_pending');
  const rows = [
    { subject_type: 'VERIFICATION_RESULT', subject_id: 'asg-1', assigned_ids: ['pem-1', 'pem-2'], signers: [], created_at: new Date('2026-11-20') },
    // sudah saya paraf -> tidak dihitung
    { subject_type: 'VERIFICATION_RESULT', subject_id: 'asg-2', assigned_ids: ['pem-1', 'pem-2'], signers: [{ id: 'pem-1' }], created_at: new Date('2026-11-20') },
  ];
  const count = await withDelegates({
    approvalParaf: { findMany: async () => rows },
    user: { findMany: async () => [] },
    verificationAssignment: { findMany: async ({ where }) => where.id.in.map((id) => ({ id, verifier: { name: 'V' }, registration: reg(id, 'WAITING_VERIFICATION_APPROVAL') })) },
    verificationDocument: { findMany: async ({ where }) => where.assignment_id.in.map((id) => ({ id: `doc-${id}`, assignment_id: id, document_type: 'SURAT_HASIL_VERIFIKASI' })) },
    registration: { findMany: async () => [] },
    masterMushafRequest: { findMany: async () => [] },
    officialDocument: { findMany: async () => [] },
  }, () => queue.count(prisma, pemaraf));
  assert.equal(count, 1);

  // Kepala (bukan Pemaraf) tetap menghitung seluruh pengajuan yang menunggu persetujuan.
  const kepala = { id: 'kepala', roles: ['KEPALA_LPMQ'], isPemaraf: false };
  const db = { verificationAssignment: { count: async ({ where }) => (where.registration.status === 'WAITING_VERIFICATION_APPROVAL' ? 2 : 0) } };
  assert.equal(await queue.count(db, kepala), 2);
});

test('antrean Kepala: hanya yang parafnya lengkap, dari keempat alur, urut terlama', async () => {
  const kepala = { id: 'kep-1', name: 'Kepala LPMQ', roles: ['KEPALA_LPMQ'], isPemaraf: false };
  // Kepala hanya menerima baris signed_at terisi & head_approved_at null; tiru filter where-nya di sini.
  const rows = [
    { subject_type: 'VERIFICATION_RESULT', subject_id: 'asg-1', assigned_ids: ['pem-1'], signers: [{ id: 'pem-1' }], required_count: 1, signed_at: new Date('2026-11-20'), head_approved_at: null, created_at: new Date('2026-11-20') },
    { subject_type: 'DISTRIBUTOR_REVIEW', subject_id: 'reg-2', assigned_ids: ['pem-1'], signers: [{ id: 'pem-1' }], required_count: 1, signed_at: new Date('2026-11-18'), head_approved_at: null, requested_by_id: 'dist-1', payload: { result: 'PASSED' }, created_at: new Date('2026-11-18') },
    { subject_type: 'MASTER_LETTER', subject_id: 'mst-1', assigned_ids: ['pem-1'], signers: [{ id: 'pem-1' }], required_count: 1, signed_at: new Date('2026-11-21'), head_approved_at: null, created_at: new Date('2026-11-21') },
    // Kepala ini ikut memaraf -> tidak boleh ia sahkan sendiri
    { subject_type: 'MASTER_LETTER', subject_id: 'mst-9', assigned_ids: ['kep-1'], signers: [{ id: 'kep-1' }], required_count: 1, signed_at: new Date('2026-11-21'), head_approved_at: null, created_at: new Date('2026-11-21') },
  ];
  const items = await withDelegates({
    approvalParaf: { findMany: async ({ where }) => {
      // pastikan Kepala meminta baris berparaf lengkap yang belum disahkan
      assert.deepEqual(where.signed_at, { not: null });
      assert.equal(where.head_approved_at, null);
      return rows;
    } },
    user: { findMany: async () => [{ id: 'dist-1', name: 'Distributor A' }] },
    verificationAssignment: { findMany: async () => [{ id: 'asg-1', verifier: { name: 'Verifikator' }, registration: reg('1', 'WAITING_VERIFICATION_APPROVAL') }] },
    verificationDocument: { findMany: async () => [{ id: 'vdoc-1', assignment_id: 'asg-1', document_type: 'SURAT_HASIL_VERIFIKASI' }] },
    registration: { findMany: async () => [reg('reg-2', 'TASHIH_IN_PROGRESS')] },
    masterMushafRequest: { findMany: async ({ where }) => [
      { id: 'mst-1', request_code: 'PMQ-1', letter_number: 'B-1', mushaf_type_label: 'Yasin', institution: 'Yayasan', publisher: null },
      { id: 'mst-9', request_code: 'PMQ-9', letter_number: 'B-9', mushaf_type_label: 'Tahlil', institution: 'Yayasan', publisher: null },
    ].filter((l) => where.id.in.includes(l.id)) },
    officialDocument: { findMany: async () => [
      // paraf STT lengkap -> menunggu pengesahan Kepala
      { id: 'stt-1', document_no: 'STT-1', registration: reg('4', 'READY_FOR_STT'), created_at: new Date('2026-11-17'), content_snapshot: { tu_workflow: { submitted_at: '2026-11-17T00:00:00.000Z', pemaraf_ids: ['pem-1'], parafs: [{ signed_by: { id: 'pem-1' } }], paraf_required: 1 } } },
      // paraf STT belum lengkap -> belum giliran Kepala
      { id: 'stt-2', document_no: 'STT-2', registration: reg('5', 'READY_FOR_STT'), created_at: new Date('2026-11-16'), content_snapshot: { tu_workflow: { submitted_at: '2026-11-16T00:00:00.000Z', pemaraf_ids: ['pem-1', 'pem-2'], parafs: [{ signed_by: { id: 'pem-1' } }], paraf_required: 2 } } },
    ] },
  }, () => listMyParafQueue(kepala));

  assert.deepEqual(items.map((i) => `${i.type}:${i.action_id}`), [
    'STT:stt-1', 'DISTRIBUTOR_REVIEW:reg-2', 'VERIFICATION_RESULT:vdoc-1', 'MASTER_LETTER:mst-1',
  ]);
  // mode ikut terkirim supaya frontend memanggil endpoint pengesahan, bukan paraf
  assert.deepEqual([...new Set(items.map((i) => i.mode))], ['approve']);
});
