import test from 'node:test';
import assert from 'node:assert/strict';
import { prisma } from '../../src/config/database.js';
import { recordReview } from '../../src/services/distribution.service.js';

// Dua pentashih mandiri pada satu putaran; `otherDone` menentukan apakah yang lain sudah selesai.
async function submitReview({ otherDone, ownStatus = 'ASSIGNED' }) {
  const sent = [];
  const own = { id: 'a-1', registration_id: 'reg-1', assignee_id: 'p-1', iteration: 1, status: ownStatus, reviews: [], juz_items: [] };
  const reg = { id: 'reg-1', registration_no: 'REG-1', status: 'TASHIH_IN_PROGRESS', core_distributor_id: 'dist-1' };
  const tx = {
    $queryRaw: async () => [],
    registration: { findUnique: async () => reg },
    assignment: {
      findUnique: async () => ({ ...own }),
      update: async ({ data }) => Object.assign(own, data),
      findMany: async () => [own, { id: 'a-2', status: otherDone ? 'COMPLETED' : 'ASSIGNED', reviews: otherDone ? [{ result: 'PASSED' }] : [], juz_items: [] }],
    },
    tashihReview: { create: async ({ data }) => { own.reviews = [data]; return { id: 'r-1', ...data }; } },
    auditLog: { create: async () => ({}) },
    notification: { create: async ({ data }) => { sent.push(data); } },
  };
  const original = prisma.$transaction;
  prisma.$transaction = async callback => callback(tx);
  try { await recordReview('a-1', { result: 'REVISION_REQUIRED', notes: 'x' }, { id: 'p-1', roles: ['PENTASHIH'] }); } finally { prisma.$transaction = original; }
  return sent;
}

test('distributor tim inti diberi tahu hanya ketika hasil pentashih terakhir masuk', async () => {
  assert.deepEqual(await submitReview({ otherDone: false }), []);
  const [sent, ...rest] = await submitReview({ otherDone: true });
  assert.equal(rest.length, 0);
  assert.equal(sent.user_id, 'dist-1');
  assert.equal(sent.type, 'TASHIH_COMPLETED');
  assert.equal(sent.payload.link, '/internal/distributions/monitoring?review=reg-1');
});

test('hasil susulan anggota yang sudah diwakili rekap kelompok tidak mengirim notifikasi ganda', async () => {
  assert.deepEqual(await submitReview({ otherDone: true, ownStatus: 'COMPLETED' }), []);
});
