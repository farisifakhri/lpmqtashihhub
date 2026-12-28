import 'dotenv/config';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import app from '../../src/app.js';
import { prisma } from '../../src/config/database.js';
import { assertIsolatedTestDatabase } from '../../src/utils/test-database.js';
import { totpCode, toBase32, matchTotpStep } from '../../src/services/two-factor.service.js';

assertIsolatedTestDatabase(process.env.DATABASE_URL);
// Vektor uji resmi RFC 6238 (SHA-1) dan RFC 4648.
const rfc = Buffer.from('12345678901234567890');
assert.equal(totpCode(rfc, Math.floor(59 / 30)), '287082');
assert.equal(totpCode(rfc, Math.floor(1111111109 / 30)), '081804');
assert.equal(toBase32(Buffer.from('foobar')), 'MZXW6YTBOI');
assert.equal(matchTotpStep(rfc, '287082', 0, 59_000), 1);
assert.equal(matchTotpStep(rfc, '287082', 1, 59_000), null, 'Kode yang sudah dipakai harus ditolak');
assert.equal(matchTotpStep(rfc, '287082', 0, 200_000), null, 'Kode lama harus ditolak');

const server = app.listen(0, '127.0.0.1');
await once(server, 'listening');
const base = `http://127.0.0.1:${server.address().port}/api/v1`;
const call = async (path, token, method = 'GET', body, expected = 200) => {
  const response = await fetch(`${base}${path}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const result = await response.json();
  assert.equal(response.status, expected, `${method} ${path}: ${JSON.stringify(result)}`);
  return result;
};
const fromBase32 = (key) => Buffer.from([...key].map((char) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(char).toString(2).padStart(5, '0')).join('').match(/.{8}/g).map((byte) => parseInt(byte, 2)));
const now = () => Math.floor(Date.now() / 30_000);

try {
  const officer = { email: 'verifikator@lpmq.kemenag.go.id', password: 'password123' };
  const { data: { token, user } } = await call('/auth/login', null, 'POST', officer);
  const admin = (await call('/auth/login', null, 'POST', { email: 'admin@lpmq.kemenag.go.id', password: 'password123' })).data.token;

  const { password_hash: originalHash } = await prisma.user.findUnique({ where: { id: user.id } });

  const { data: { key, qr } } = await call('/auth/2fa/setup', token, 'POST');
  assert.match(qr, /^data:image\/png;base64,/);
  const secret = fromBase32(key);
  const record = () => prisma.userTwoFactor.findUnique({ where: { user_id: user.id } });
  assert.ok(!(await record()).secret.includes(key), 'Rahasia harus tersimpan terenkripsi');
  assert.ok((await call('/auth/login', null, 'POST', officer)).data.token, 'Sebelum dikonfirmasi, login tidak boleh berubah');

  const first = totpCode(secret, now() - 1);
  await call('/auth/2fa/enable', token, 'POST', { code: '12345' }, 400);
  await call('/auth/2fa/enable', token, 'POST', { code: first });
  assert.equal((await call('/auth/2fa', token)).data.enabled, true);
  await call('/auth/2fa/setup', token, 'POST', undefined, 409);

  const pending = (await call('/auth/login', null, 'POST', officer)).data;
  assert.deepEqual(pending, { two_factor_required: true }, 'Token tidak boleh keluar sebelum kode benar');
  assert.equal((await call('/auth/login', null, 'POST', { ...officer, password: 'salah' }, 401)).data?.two_factor_required, undefined);
  assert.equal((await call('/auth/login', null, 'POST', { ...officer, code: first }, 401)).code, 'TWO_FACTOR_INVALID');

  // Kode yang sama dikirim bersamaan hanya boleh berhasil sekali.
  const code = totpCode(secret, now() + 1);
  const both = await Promise.all([1, 2].map(() => fetch(`${base}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...officer, code }) }).then((res) => res.status)));
  assert.deepEqual(both.sort(), [200, 401]);

  await call('/auth/2fa/disable', token, 'POST', { password: 'salah', code: '000000' }, 400);
  assert.equal((await call('/auth/2fa', token)).data.enabled, true);

  // Ponsel hilang: kata sandi baru dari Super Admin melepas verifikasi dua langkah.
  await call(`/users/${user.id}`, admin, 'PUT', { password: 'KataSandiBaru1' });
  assert.equal(await record(), null);
  assert.ok((await call('/auth/login', null, 'POST', { ...officer, password: 'KataSandiBaru1' })).data.token);
  assert.equal(await prisma.auditLog.count({ where: { actor_id: user.id, action: { in: ['ENABLE_2FA', 'LOGIN_2FA_FAILED'] } } }), 3);
  await prisma.user.update({ where: { id: user.id }, data: { password_hash: originalHash } });
  console.log('Verifikasi dua langkah: lolos.');
} finally {
  server.close();
  await prisma.$disconnect();
}
