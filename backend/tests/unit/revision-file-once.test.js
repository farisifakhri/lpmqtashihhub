import test from 'node:test';
import assert from 'node:assert/strict';
import { revisionFileUploaded } from '../../src/services/workflow-utils.js';

const dbWith = (returnedAt, fileDates) => ({
  statusHistory: { findFirst: async () => (returnedAt ? { changed_at: returnedAt } : null) },
  manuscriptFile: { count: async ({ where }) => fileDates.filter(d => d > where.created_at.gt).length },
});

test('revisionFileUploaded: hanya berkas setelah naskah terakhir dikembalikan yang dihitung', async () => {
  const returned = new Date('2026-12-10T03:00:00Z');
  assert.equal(await revisionFileUploaded(dbWith(returned, [new Date('2026-12-01T00:00:00Z')]), 'reg-1'), false, 'berkas putaran lama tidak mengunci');
  assert.equal(await revisionFileUploaded(dbWith(returned, [new Date('2026-12-11T00:00:00Z')]), 'reg-1'), true, 'sudah kirim berkas perbaikan putaran ini');
  assert.equal(await revisionFileUploaded(dbWith(null, [new Date('2026-12-11T00:00:00Z')]), 'reg-1'), false, 'belum pernah dikembalikan');
});
