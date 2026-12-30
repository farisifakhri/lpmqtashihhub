import test from 'node:test';
import assert from 'node:assert/strict';
import app from '../../src/app.js';

test('parameter alamat tidak pernah menjadi objek filter', () => {
  assert.deepEqual({ ...app.get('query parser fn')('status[not]=ACTIVE&search=a') }, { 'status[not]': 'ACTIVE', search: 'a' });
});

test('token tautan perbaikan pendaftaran tidak tertulis di log akses', async (t) => {
  const server = app.listen(0);
  t.after(() => server.close());
  const write = process.stdout.write.bind(process.stdout);
  const logged = new Promise((resolve) => t.mock.method(process.stdout, 'write', (chunk, ...rest) => {
    if (String(chunk).includes('/revision/')) resolve(String(chunk));
    return write(chunk, ...rest); // laporan tes juga lewat stdout, jadi harus tetap diteruskan
  }));
  await fetch(`http://127.0.0.1:${server.address().port}/api/v1/publisher-registrations/revision/TOKEN-RAHASIA?x=1`, { method: 'DELETE' });
  const line = await logged;
  assert.match(line, /\/revision\/\*\*\*\?x=1/);
  assert.doesNotMatch(line, /TOKEN-RAHASIA/);
});
