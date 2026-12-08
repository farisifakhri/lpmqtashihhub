import test from 'node:test';
import assert from 'node:assert/strict';
import { prisma } from '../../src/config/database.js';
import { reorderJenisNaskahItems, removeJenisNaskahItem } from '../../src/services/master.service.js';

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

test('reorder menyimpan subject_id audit sebagai string', async () => {
  const items = [
    { id: 'item-a', group_number: 1, sort_order: 0 },
    { id: 'item-b', group_number: 1, sort_order: 1 },
  ];
  let auditData;
  const tx = {
    jenisNaskahItem: {
      findMany: async ({ where }) => where.id
        ? items.filter((item) => where.id.in.includes(item.id))
        : [...items].sort((a, b) => a.sort_order - b.sort_order),
      update: async ({ where, data }) => {
        const item = items.find(({ id }) => id === where.id);
        item.sort_order = data.sort_order;
        return item;
      },
    },
    auditLog: {
      create: async ({ data }) => {
        auditData = data;
        return data;
      },
    },
  };

  const result = await withDelegates(
    { $transaction: async (callback) => callback(tx) },
    () => reorderJenisNaskahItems(['item-b', 'item-a'], { id: 'admin-1' }),
  );

  assert.deepEqual(result.map(({ id }) => id), ['item-b', 'item-a']);
  assert.equal(auditData.subject_type, 'JenisNaskahItem');
  assert.equal(auditData.subject_id, '1');
  assert.equal(typeof auditData.subject_id, 'string');
});

test('hapus permanen hanya untuk item yang belum dipakai naskah', async () => {
  const item = { id: 'item-audio', name: 'Audio', group_number: 2 };
  const run = (usedCount) => {
    const deleted = [];
    const tx = {
      manuscriptItem: { count: async () => usedCount },
      jenisNaskahItem: { delete: async ({ where }) => deleted.push(where.id) },
      auditLog: { create: async ({ data }) => data },
    };
    return withDelegates(
      {
        jenisNaskahItem: { findUnique: async () => item },
        $transaction: async (callback) => callback(tx),
      },
      () => removeJenisNaskahItem('item-audio', { id: 'admin-1' }),
    ).then(() => deleted);
  };

  assert.deepEqual(await run(0), ['item-audio']);
  await assert.rejects(run(3), (error) => error.statusCode === 409 && error.message.includes('Nonaktifkan'));
});
