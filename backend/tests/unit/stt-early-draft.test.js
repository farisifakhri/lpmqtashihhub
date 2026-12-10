import test from 'node:test';
import assert from 'node:assert/strict';
import { awaitingDumiPassDecision } from '../../src/services/official-document.service.js';

const txWith = (paraf, stage) => ({
  approvalParaf: { findUnique: async () => paraf },
  assignment: { findFirst: async () => (stage ? { stage } : null) },
});
const reg = { id: 'reg-1', status: 'TASHIH_IN_PROGRESS' };

test('draf STT boleh lebih awal hanya saat keputusan dumi lolos masih menunggu paraf/pengesahan', async () => {
  assert.equal(await awaitingDumiPassDecision(txWith({ payload: { result: 'PASSED' } }, 'DUMMY'), reg), true);
  // Sudah disahkan Kepala, bukan lolos, bukan tahap dumi, atau tanpa keputusan: kembali ke aturan READY_FOR_STT.
  assert.equal(await awaitingDumiPassDecision(txWith({ payload: { result: 'PASSED' }, head_approved_at: new Date() }, 'DUMMY'), reg), false);
  assert.equal(await awaitingDumiPassDecision(txWith({ payload: { result: 'REVISION_REQUIRED' } }, 'DUMMY'), reg), false);
  assert.equal(await awaitingDumiPassDecision(txWith({ payload: { result: 'PASSED' } }, 'INITIAL'), reg), false);
  assert.equal(await awaitingDumiPassDecision(txWith(null, 'DUMMY'), reg), false);
  assert.equal(await awaitingDumiPassDecision(txWith({ payload: { result: 'PASSED' } }, 'DUMMY'), { ...reg, status: 'READY_FOR_STT' }), false);
});
