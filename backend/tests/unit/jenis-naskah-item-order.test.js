import test from 'node:test';
import assert from 'node:assert/strict';
import { prisma } from '../../src/config/database.js';
import { reorderJenisNaskahItems } from '../../src/services/master.service.js';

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
