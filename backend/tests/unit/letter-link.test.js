import test from 'node:test';
import assert from 'node:assert/strict';
import { letterToken, letterUrl, parseLetterToken } from '../../src/services/letter-link.service.js';
import { openOriginalLetter } from '../../src/services/letter-original.service.js';

test('token QR surat bolak-balik ke jenis dan ID yang sama', () => {
  const token = letterToken('bast', 'abc-123');
  assert.deepEqual(parseLetterToken(token), { kind: 'bast', id: 'abc-123' });
  assert.match(letterUrl('bast', 'abc-123'), /\/surat\/bast\.abc-123\.[\w-]{22}$/);
});

test('token QR surat yang diubah atau ditebak ditolak', async () => {
  const [, , sig] = letterToken('bast', 'abc-123').split('.');
  assert.equal(parseLetterToken(`bast.abc-124.${sig}`), null, 'ID lain dengan tanda tangan lama');
  assert.equal(parseLetterToken(`bukti-daftar.abc-123.${sig}`), null, 'jenis lain dengan tanda tangan lama');
  assert.equal(parseLetterToken(`lain.abc-123.${sig}`), null, 'jenis tidak dikenal');
  assert.equal(parseLetterToken('bast.abc-123'), null);
  assert.equal(parseLetterToken(''), null);
  await assert.rejects(openOriginalLetter(`bast.abc-124.${sig}`), { statusCode: 404 });
});
