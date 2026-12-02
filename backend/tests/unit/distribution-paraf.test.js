import 'dotenv/config';
import test from 'node:test';
import assert from 'node:assert/strict';
import { prisma } from '../../src/config/database.js';
import { parafDistribution, headApproveDistribution } from '../../src/services/distribution.service.js';

// Keputusan distributor yang menunggu paraf tanpa Pemaraf yang ditunjuk (pemaraf_id: null).
const withPendingParaf = async (run, row = {}, activeIds = null) => {
  const original = prisma.$transaction;
  const tx = {
    approvalParaf: { update: async () => ({}), findUnique: async () => ({ id: 'paraf-1', pemaraf_id: null, requested_by_id: 'dist-1', payload: { result: 'PASSED' }, signed_at: null, ...row }) },
    // pembuat keputusan sengaja tidak ditemukan: bila otorisasi lolos, layanan berhenti di 409 (bukan 403)
    user: {
      findUnique: async () => null,
      findMany: async ({ where }) => where.id.in.filter(id => !activeIds || activeIds.includes(id)).map(id => ({ id })),
    },
  };
  prisma.$transaction = async (fn) => fn(tx);
  try {
    await run(tx);
  } finally {
    prisma.$transaction = original;
  }
};

test('baris lama tanpa penunjukan: setiap akun berperan Pemaraf boleh membubuhkan paraf', async () => {
  await withPendingParaf(async () => {
    const pemaraf = { id: 'pemaraf-lain', name: 'Pemaraf B', roles: ['KEPALA_LPMQ'], isPemaraf: true };
    await assert.rejects(parafDistribution('reg-1', pemaraf), (error) => error.statusCode === 409);
  });
});

test('hanya Pemaraf: Super Admin, Kepala LPMQ asli, dan Distributor ditolak', async () => {
  await withPendingParaf(async () => {
    for (const user of [
      { id: 'sa-1', name: 'Super Admin', roles: ['SUPERADMIN'], isPemaraf: false },
      { id: 'kepala-1', name: 'Kepala', roles: ['KEPALA_LPMQ'], isPemaraf: false },
      { id: 'dist-1', name: 'Distributor', roles: ['DISTRIBUTOR'], isPemaraf: false },
    ]) {
      await assert.rejects(parafDistribution('reg-1', user), (error) => error.statusCode === 403, user.name);
    }
  });
});

const PEMARAF_A = { id: 'p-a', name: 'Pemaraf A', roles: ['KEPALA_LPMQ'], isPemaraf: true };
const KEPALA = { id: 'kepala-1', name: 'Kepala', roles: ['KEPALA_LPMQ'], isPemaraf: false };

test('pengesahan Kepala: Pemaraf ditolak, dan Kepala ditolak sebelum kedua paraf lengkap', async () => {
  await withPendingParaf(async () => {
    await assert.rejects(headApproveDistribution('reg-1', PEMARAF_A), (error) => error.statusCode === 403);
    await assert.rejects(headApproveDistribution('reg-1', KEPALA), (error) => error.statusCode === 409 && /belum diparaf/.test(error.message));
  }, { assigned_ids: ['p-a', 'p-b'], signers: [{ id: 'p-a' }] });
});

test('pengesahan Kepala: yang sudah memaraf dinonaktifkan tetapi Pemaraf aktif lain belum memaraf -> ditolak', async () => {
  await withPendingParaf(async () => {
    await assert.rejects(headApproveDistribution('reg-1', KEPALA), (error) => error.statusCode === 409 && /belum diparaf/.test(error.message));
  }, { assigned_ids: ['p-a', 'p-b'], signers: [{ id: 'p-a' }] }, ['p-b']);
});

test('pengesahan Kepala: Pemaraf yang belum memaraf dinonaktifkan, yang sudah memaraf cukup -> lolos gerbang paraf', async () => {
  await withPendingParaf(async () => {
    // lolos gerbang paraf; berhenti di 409 berikutnya karena pembuat keputusan sengaja tidak ditemukan
    await assert.rejects(headApproveDistribution('reg-1', KEPALA), (error) => error.statusCode === 409 && /pembuat keputusan/.test(error.message));
  }, { assigned_ids: ['p-a', 'p-b'], signers: [{ id: 'p-a' }] }, ['p-a']);
});

test('(d) keputusan yang sudah disahkan Kepala tidak menerima paraf lagi walau Pemaraf diaktifkan kembali', async () => {
  await withPendingParaf(async () => {
    await assert.rejects(parafDistribution('reg-1', PEMARAF_A), (error) => error.statusCode === 409 && /Tidak ada keputusan/.test(error.message));
  }, { assigned_ids: ['p-a', 'p-b'], signers: [{ id: 'p-a' }], head_approved_at: new Date() });
});

test('pengesahan Kepala: gerbang yang lolos secara live menyimpan signed_at', async () => {
  let saved = null;
  await withPendingParaf(async (tx) => {
    tx.approvalParaf.update = async ({ data }) => { saved = data; return {}; };
    await assert.rejects(headApproveDistribution('reg-1', KEPALA), (error) => error.statusCode === 409 && /pembuat keputusan/.test(error.message));
  }, { assigned_ids: ['p-a', 'p-b'], signers: [{ id: 'p-a' }] }, ['p-a']);
  assert.ok(saved?.signed_at);
  assert.equal(saved.required_count, 1);
});

test('pengesahan Kepala: baris lama yang sudah dijalankan tidak bisa disahkan ulang', async () => {
  await withPendingParaf(async () => {
    await assert.rejects(headApproveDistribution('reg-1', KEPALA), (error) => error.statusCode === 409 && /menunggu pengesahan/.test(error.message));
  }, { signed_at: new Date() });
});
