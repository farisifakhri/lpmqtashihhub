import test from 'node:test';
import assert from 'node:assert/strict';
import { changedAccountFields } from '../../src/services/user-management.service.js';

const before = {
  name: 'Alvita', email: 'a@x.id', whatsapp_number: '0812', nip: null, status: 'ACTIVE',
  roles: [{ role: { code: 'VERIFIKATOR' } }],
  publisher: null,
};

test('changedAccountFields: field tak berubah tidak dilaporkan', () => {
  assert.deepEqual(changedAccountFields(before, { roles: ['VERIFIKATOR'] }, { name: 'Alvita', email: 'a@x.id', nip: null, status: 'ACTIVE' }), []);
});

test('changedAccountFields: lapor nama, peran, reset sandi tanpa nilai', () => {
  const out = changedAccountFields(before, { roles: ['VERIFIKATOR', 'PENTASHIH'], password: 'Rahasia123' }, { name: 'Alvita S', password_hash: 'hash' });
  assert.deepEqual(out, ['nama', 'kata sandi direset', 'peran akses']);
  assert.ok(!out.join().includes('Rahasia123'));
});

test('changedAccountFields: data penerbit berubah', () => {
  const pub = { ...before, publisher: { legal_name: 'PT A', entity_type: 'PT', address: null, phone: null } };
  assert.deepEqual(changedAccountFields(pub, { publisher: { legal_name: 'PT A' } }, {}), []);
  assert.deepEqual(changedAccountFields(pub, { publisher: { legal_name: 'PT B' } }, {}), ['data penerbit']);
});
