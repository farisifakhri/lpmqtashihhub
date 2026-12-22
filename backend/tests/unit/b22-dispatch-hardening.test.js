import test from 'node:test';
import assert from 'node:assert/strict';
import { dispatchVerificationResult, submitVerificationDraft } from '../../src/services/verification-review.service.js';
import { prisma } from '../../src/config/database.js';

test('B22-Hardening: submitVerificationDraft menolak pemaraf_id yang tidak ada atau bukan Pemaraf aktif (400)', async () => {
  const originalTx = prisma.$transaction;

  prisma.$transaction = async (callback) => {
    const fakeTx = {
      $queryRaw: async () => [{ id: 'reg-1', status: 'IN_VERIFICATION', registration_no: 'REG-2026-0001', publisher_id: 'pub-1' }],
      verificationAssignment: {
        findUnique: async () => ({
          id: 'assign-1',
          registration_id: 'reg-1',
          verifier_id: 'u-1',
          status: 'IN_PROGRESS',
        }),
      },
      registration: {
        findUnique: async () => ({
          id: 'reg-1',
          registration_no: 'REG-2026-0001',
          status: 'IN_VERIFICATION',
          publisher_id: 'pub-1',
        }),
      },
      publisher: {
        findUnique: async () => ({ legal_name: 'PT Percetakan', address: 'Jakarta' }),
      },
      verificationDocument: {
        findFirst: async () => null,
      },
      user: {
        findFirst: async () => null, // Tidak ditemukan / bukan pemaraf
      },
    };
    return callback(fakeTx);
  };

  const dummyData = {
    checklist: [],
    decision: 'REVISION_REQUIRED',
    letter_text: 'Surat Catatan Perbaikan',
    pemaraf_id: 'a0000000-0000-0000-0000-000000000001',
  };

  try {
    await assert.rejects(
      async () => {
        await submitVerificationDraft('assign-1', dummyData, { id: 'u-1', name: 'Verifikator', roles: ['VERIFIKATOR'] }, null);
      },
      err => {
        assert.equal(err.statusCode, 400);
        assert.match(err.message, /Pemaraf yang ditunjuk tidak ditemukan/i);
        return true;
      }
    );
  } finally {
    prisma.$transaction = originalTx;
  }
});

test('Portal terpisah dari email: email gagal tidak menahan hasil di portal penerbit', async () => {
  const saved = {
    findUnique: prisma.verificationDocument.findUnique,
    findFirst: prisma.verificationDocument.findFirst,
    updateMany: prisma.verificationDocument.updateMany,
    update: prisma.verificationDocument.update,
    tx: prisma.$transaction,
  };
  const docUpdates = [];
  const txCalls = { moved: null, assignment: null, notified: false };

  prisma.verificationDocument.findUnique = async () => ({
    id: 'doc-2', document_type: 'SURAT_HASIL_VERIFIKASI', status: 'SIGNED', version: 1, assignment_id: 'assign-2',
    signatories: [{ id: 's', status: 'SIGNED', name_position_snapshot: 'Kepala LPMQ' }],
    content_snapshot: { decision: 'REJECTED', notes: 'Tidak memenuhi' },
    registration: {
      id: 'reg-2', registration_no: 'REG-2026-0002', status: 'VERIFICATION_APPROVED', publisher_id: 'pub-2',
      publisher: { legal_name: 'PT Tanpa Email', email: null, user_id: 'pu-2', user: { email: 'tanpa-email' } },
    },
  });
  prisma.verificationDocument.findFirst = async () => null;
  prisma.verificationDocument.updateMany = async () => ({ count: 1 });
  prisma.verificationDocument.update = async ({ data }) => { docUpdates.push(data); return { id: 'doc-2', ...data }; };
  prisma.$transaction = async (callback) => callback({
    verificationDocument: { update: async ({ data }) => ({ id: 'doc-2', ...data }) },
    verificationAssignment: { update: async ({ data }) => { txCalls.assignment = data; return data; } },
    registration: { updateMany: async ({ data }) => { txCalls.moved = data.status; return { count: 1 }; } },
    statusHistory: { create: async () => ({}) },
    auditLog: { create: async () => ({}) },
    notification: { create: async () => { txCalls.notified = true; return {}; } },
  });

  try {
    const result = await dispatchVerificationResult('doc-2', { id: 'v2', name: 'Verifikator', roles: ['VERIFIKATOR'] });
    assert.equal(result.document.status, 'SENT');
    assert.equal(result.document.sent_channel, 'PORTAL');
    assert.equal(txCalls.moved, 'REJECTED', 'Status permohonan penerbit tetap berpindah');
    assert.equal(txCalls.assignment.status, 'COMPLETED');
    assert.equal(txCalls.notified, true, 'Notifikasi portal penerbit tetap dibuat');
    assert.match(result.email_error, /^Hasil sudah tampil di portal penerbit, tetapi email pemberitahuan gagal: /);
    assert.equal(docUpdates.at(-1).dispatch_error, result.email_error, 'Kegagalan email dicatat untuk dicoba ulang');
    assert.ok(!docUpdates.some(d => d.status === 'EMAIL_FAILED'), 'Dokumen tidak lagi ditahan sebagai EMAIL_FAILED');
  } finally {
    prisma.verificationDocument.findUnique = saved.findUnique;
    prisma.verificationDocument.findFirst = saved.findFirst;
    prisma.verificationDocument.updateMany = saved.updateMany;
    prisma.verificationDocument.update = saved.update;
    prisma.$transaction = saved.tx;
  }
});

test('B22-Hardening: dispatchVerificationResult klaim atomik dokumen ke status SENDING dan cegah pengiriman ganda', async () => {
  const originalFindUnique = prisma.verificationDocument.findUnique;
  const originalUpdateMany = prisma.verificationDocument.updateMany;
  const originalFindFirst = prisma.verificationDocument.findFirst;

  let updateManyCalledWith = null;

  prisma.verificationDocument.findUnique = async () => ({
    id: 'doc-1',
    document_type: 'SURAT_HASIL_VERIFIKASI',
    status: 'SIGNED',
    version: 1,
    assignment_id: 'assign-1',
    signatories: [
      { id: 'sig-1', status: 'SIGNED', sign_order: 1, name_position_snapshot: 'Verifikator' },
      { id: 'sig-2', status: 'SIGNED', sign_order: 2, name_position_snapshot: 'Kepala LPMQ' },
    ],
    content_snapshot: { decision: 'REVISION_REQUIRED' },
    registration: {
      id: 'reg-1',
      registration_no: 'REG-2026-0001',
      status: 'REVISION_REQUIRED',
      publisher: {
        legal_name: 'PT Percetakan Al-Qur’an',
        email: 'penerbit@kemenag.id',
        user: { email: 'penerbit@kemenag.id' },
      },
    },
  });

  prisma.verificationDocument.findFirst = async () => null; // Tidak ada BA terpisah

  // Simulasi: panggilan kedua gagal klaim karena dokumen sudah SENDING (count: 0)
  prisma.verificationDocument.updateMany = async (args) => {
    updateManyCalledWith = args;
    return { count: 0 }; // Klaim gagal
  };

  try {
    await assert.rejects(
      async () => {
        await dispatchVerificationResult('doc-1', { id: 'v1', name: 'Verifikator', roles: ['VERIFIKATOR'] });
      },
      err => {
        assert.equal(err.statusCode, 409);
        assert.match(err.message, /sedang dalam proses pengiriman atau belum siap dikirim/i);
        return true;
      }
    );

    // Pastikan klaim atomik menargetkan dokumen berstatus SIGNED atau EMAIL_FAILED dan mengubahnya ke EMAIL_QUEUED
    assert.deepEqual(updateManyCalledWith.where.status.in, ['SIGNED', 'EMAIL_FAILED']);
    assert.equal(updateManyCalledWith.data.status, 'EMAIL_QUEUED');
  } finally {
    prisma.verificationDocument.findUnique = originalFindUnique;
    prisma.verificationDocument.updateMany = originalUpdateMany;
    prisma.verificationDocument.findFirst = originalFindFirst;
  }
});
