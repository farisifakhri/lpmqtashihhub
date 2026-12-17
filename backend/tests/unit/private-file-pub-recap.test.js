import test from 'node:test';
import assert from 'node:assert/strict';
import { prisma } from '../../src/config/database.js';
import { readPrivateFile } from '../../src/services/private-file.service.js';

function mockPrisma(t) {
  const set = (model, method, fn) => {
    const original = prisma[model][method];
    prisma[model][method] = fn;
    t.after(() => { prisma[model][method] = original; });
  };
  set('storedFile', 'findUnique', async () => ({ id: 'f-1', owner_id: 'publisher-user' }));
  set('manuscriptFile', 'findFirst', async () => null);
  set('tashihReview', 'findFirst', async () => null);
  set('publisherRevisionRecap', 'findFirst', async () => ({ recap_file_id: 'f-1', registration: { id: 'reg-1', publisher_id: 'pub-1' } }));
  set('assignment', 'findFirst', async ({ where }) => (where.assignee_id === 'pentashih-1' ? { id: 'a-1' } : null));
}

const notForbidden = (err) => err.statusCode !== 403;

test('rekap perbaikan penerbit: distributor dan pentashih yang ditugaskan lolos cek akses', async (t) => {
  mockPrisma(t);
  // Lolos cek akses lalu gagal membaca berkas fisik (tidak ada di disk); yang penting bukan 403.
  await assert.rejects(readPrivateFile('f-1', { id: 'dist-1', roles: ['DISTRIBUTOR'] }), notForbidden);
  await assert.rejects(readPrivateFile('f-1', { id: 'pentashih-1', roles: ['PENTASHIH'] }), notForbidden);
});

test('rekap perbaikan penerbit: pentashih lain dan penerbit lain ditolak 403', async (t) => {
  mockPrisma(t);
  await assert.rejects(readPrivateFile('f-1', { id: 'pentashih-9', roles: ['PENTASHIH'] }), (err) => err.statusCode === 403);
  await assert.rejects(readPrivateFile('f-1', { id: 'pub-user-9', roles: ['PENERBIT'], publisherId: 'pub-9' }), (err) => err.statusCode === 403);
});
