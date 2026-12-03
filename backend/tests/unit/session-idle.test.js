import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { prisma } from '../../src/config/database.js';
import { ENV } from '../../src/config/env.js';
import { authenticate } from '../../src/middlewares/auth.middleware.js';
import { SESSION_IDLE_MINUTES, SESSION_WARNING_SECONDS } from '../../src/config/session.js';

// Logout otomatis saat sesi didiamkan: batas sama untuk semua peran.

const mockRes = () => {
  const res = { statusCode: 200, body: null };
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (payload) => { res.body = payload; return res; };
  return res;
};

const withUser = async (roleCode, fn) => {
  const original = prisma.user.findUnique;
  prisma.user.findUnique = async () => ({
    id: 'u1', name: 'Uji', email: 'uji@lpmq.go.id', nip: null, status: 'ACTIVE',
    password_changed_at: null, publisher: null,
    roles: [{ role: { code: roleCode } }],
  });
  try { return await fn(); } finally { prisma.user.findUnique = original; }
};

const tokenAgedMinutes = (minutes) => jwt.sign(
  { userId: 'u1', email: 'uji@lpmq.go.id', roles: ['PENERBIT'], type: 'access', iat: Math.floor(Date.now() / 1000) - minutes * 60 },
  ENV.JWT_SECRET,
  { expiresIn: '7d' },
);

test('batas diam 60 menit dan peringatan 1 menit sebelum berakhir', () => {
  assert.equal(SESSION_IDLE_MINUTES, 60);
  assert.equal(SESSION_WARNING_SECONDS, 60);
});

test('token lebih tua dari batas diam ditolak di server, bukan hanya di browser', async () => {
  await withUser('PENERBIT', async () => {
    const res = mockRes();
    await authenticate({ headers: { authorization: `Bearer ${tokenAgedMinutes(61)}` } }, res, () => {
      assert.fail('permintaan seharusnya ditolak');
    });
    assert.equal(res.statusCode, 401);
    assert.equal(res.body.code, 'SESSION_IDLE_TIMEOUT');
    assert.match(res.body.message, /60 menit/);
  });
});

test('token yang masih dalam batas diam diteruskan beserta idleMinutes', async () => {
  await withUser('PENERBIT', async () => {
    const req = { headers: { authorization: `Bearer ${tokenAgedMinutes(59)}` } };
    let passed = false;
    await authenticate(req, mockRes(), () => { passed = true; });
    assert.equal(passed, true);
    assert.equal(req.user.idleMinutes, 60);
  });
});

test('batas berlaku sama untuk peran mana pun, termasuk Super Admin', async () => {
  for (const roleCode of ['SUPERADMIN', 'VERIFIKATOR', 'PENERBIT']) {
    await withUser(roleCode, async () => {
      const res = mockRes();
      await authenticate({ headers: { authorization: `Bearer ${tokenAgedMinutes(61)}` } }, res, () => {
        assert.fail(`${roleCode} seharusnya ikut ditolak`);
      });
      assert.equal(res.statusCode, 401, roleCode);
    });
  }
});
