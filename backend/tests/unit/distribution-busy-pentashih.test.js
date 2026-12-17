import test from 'node:test';
import assert from 'node:assert/strict';
import { busyPentashih } from '../../src/services/distribution.service.js';

test('busyPentashih: pentashih bertugas aktif di naskah lain, naskah yang sedang dibuka tidak dihitung', async () => {
  let where;
  const db = { assignment: { findMany: async (args) => {
    where = args.where;
    return [
      { assignee_id: 'u1', assignee: { name: 'Ahmad' }, registration: { registration_no: 'REG-1' } },
      { assignee_id: 'u1', assignee: { name: 'Ahmad' }, registration: { registration_no: 'REG-1' } },
      { assignee_id: 'u1', assignee: { name: 'Ahmad' }, registration: { registration_no: 'REG-2' } },
      { assignee_id: 'u3', assignee: { name: 'Budi' }, registration: { registration_no: null, title: 'Mushaf Draf' } },
    ];
  } } };
  const busy = await busyPentashih(db, ['u1', 'u2'], 'reg-open');
  assert.deepEqual(where.status.in, ['ASSIGNED', 'IN_PROGRESS', 'OVERDUE']);
  assert.deepEqual(where.registration_id, { not: 'reg-open' });
  assert.deepEqual(busy.get('u1'), { name: 'Ahmad', registration_nos: ['REG-1', 'REG-2'] });
  assert.equal(busy.has('u2'), false);
  assert.deepEqual(busy.get('u3').registration_nos, ['"Mushaf Draf"'], 'naskah belum bernomor memakai judul');
  assert.equal((await busyPentashih(db, [])).size, 0);
});
