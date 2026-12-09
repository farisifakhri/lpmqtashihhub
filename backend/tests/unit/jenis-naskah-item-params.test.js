import test from 'node:test';
import assert from 'node:assert/strict';
import { prisma } from '../../src/config/database.js';
import { createJenisNaskahItem, updateJenisNaskahItem } from '../../src/services/master.service.js';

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

const admin = { id: 'admin-1', roles: ['SUPERADMIN'] };

// Menyimpan hasil create/update supaya isinya bisa diperiksa.
function fakeItems(current = null) {
  const written = {};
  const delegate = {
    findFirst: async () => null,
    findUnique: async ({ where }) => (where.id && current && where.id === current.id ? current : null),
    create: async ({ data }) => (written.created = { id: 'new-1', ...data }),
    update: async ({ data }) => (written.updated = { ...current, ...data }),
  };
  const tx = { jenisNaskahItem: delegate, auditLog: { create: async () => ({}) } };
  return { written, delegates: { jenisNaskahItem: delegate, $transaction: async (fn) => fn(tx) } };
}

test('peran item parameter mengikuti kategori; media selalu tanpa tarif', async () => {
  const { written, delegates } = fakeItems();
  await withDelegates(delegates, async () => {
    // Fitur tambahan yang dikirim sebagai DASAR tetap disimpan sebagai TAMBAHAN
    await createJenisNaskahItem({ name: 'Asbabun Nuzul', group_number: 3, role: 'DASAR', fee_per_unit: 400000, duration_initial: 0, duration_revision: 0, duration_dummy: 0 }, admin);
    assert.equal(written.created.role, 'TAMBAHAN');
    assert.equal(Number(written.created.fee_per_unit), 400000);

    // Jenis naskah yang dikirim sebagai TAMBAHAN tetap DASAR
    await createJenisNaskahItem({ name: 'Mushaf Saku', group_number: 1, role: 'TAMBAHAN', fee_per_unit: 750000, duration_initial: 10, duration_revision: 5, duration_dummy: 2 }, admin);
    assert.equal(written.created.role, 'DASAR');

    // Media: tarif dipaksa 0 dan SLA 0 diperbolehkan (media tidak ber-SLA)
    await createJenisNaskahItem({ name: 'E-Book', group_number: 2, fee_per_unit: 900000, duration_initial: 0, duration_revision: 0, duration_dummy: 0 }, admin);
    assert.equal(written.created.role, 'DASAR');
    assert.equal(Number(written.created.fee_per_unit), 0);

    // Jenis naskah tetap wajib SLA minimal 1 hari kerja
    await assert.rejects(
      () => createJenisNaskahItem({ name: 'Mushaf Mini', group_number: 1, duration_initial: 0, duration_revision: 1, duration_dummy: 1 }, admin),
      (err) => err.statusCode === 422
    );
  });
});

test('mengubah media lama yang masih punya tarif menyimpan tarif 0; pindah kategori ikut mengganti peran', async () => {
  const av = { id: 'av-1', code: 'AV', name: 'Audio/Visual', group_number: 2, role: 'DASAR', fee_per_unit: 1000000 };
  const media = fakeItems(av);
  await withDelegates(media.delegates, async () => {
    await updateJenisNaskahItem('av-1', { name: 'Audio Visual', fee_per_unit: 1000000 }, admin);
  });
  assert.equal(Number(media.written.updated.fee_per_unit), 0);

  const fitur = { id: 'f-1', code: 'QIRAAT', name: 'Qiraat', group_number: 3, role: 'TAMBAHAN', fee_per_unit: 500000 };
  const moved = fakeItems(fitur);
  await withDelegates(moved.delegates, async () => {
    await updateJenisNaskahItem('f-1', { group_number: 1, duration_initial: 5, duration_revision: 2, duration_dummy: 1 }, admin);
  });
  assert.equal(moved.written.updated.group_number, 1);
  assert.equal(moved.written.updated.role, 'DASAR');
});
