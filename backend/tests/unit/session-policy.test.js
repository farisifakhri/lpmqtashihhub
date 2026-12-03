import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { prisma } from '../../src/config/database.js';
import { ENV } from '../../src/config/env.js';
import { authenticate } from '../../src/middlewares/auth.middleware.js';
import {
  DEFAULT_IDLE_MINUTES,
  listIdlePolicies,
  resolveIdleMinutes,
  setIdlePolicy,
  deleteIdlePolicy,
} from '../../src/services/session-policy.service.js';
import { setIdlePolicySchema } from '../../src/validators/session-policy.validator.js';

const withPolicies = async (rows, fn) => {
  const original = prisma.sessionIdlePolicy;
  prisma.sessionIdlePolicy = {
    findMany: async ({ where } = {}) => {
      if (!where?.OR) return rows;
      const roles = where.OR.find((o) => o.role?.in)?.role.in || [];
      return rows.filter((r) => r.role === null || roles.includes(r.role));
    },
    findFirst: async ({ where }) => rows.find((r) => r.role === where.role) || null,
  };
  try { return await fn(); } finally { prisma.sessionIdlePolicy = original; }
};

test('batas efektif memakai aturan peran paling ketat, bukan nilai umum', async () => {
  await withPolicies([
    { id: 'g', role: null, idle_minutes: 60 },
    { id: 'p', role: 'PENERBIT', idle_minutes: 30 },
    { id: 's', role: 'SUPERADMIN', idle_minutes: 45 },
  ], async () => {
    assert.equal(await resolveIdleMinutes(['PENERBIT']), 30);
    assert.equal(await resolveIdleMinutes(['SUPERADMIN']), 45);
    // Pengguna multi-peran tunduk pada batas terketat yang berlaku baginya.
    assert.equal(await resolveIdleMinutes(['SUPERADMIN', 'PENERBIT']), 30);
    // Peran tanpa aturan sendiri jatuh ke nilai umum.
    assert.equal(await resolveIdleMinutes(['PENTASHIH']), 60);
    assert.equal(await resolveIdleMinutes([]), 60);
  });
});

test('tabel kosong tetap memberi batas bawaan, sesi tidak jadi tanpa batas', async () => {
  await withPolicies([], async () => {
    assert.equal(await resolveIdleMinutes(['PENERBIT']), DEFAULT_IDLE_MINUTES);
    const list = await listIdlePolicies();
    assert.equal(list.default_minutes, DEFAULT_IDLE_MINUTES);
    assert.deepEqual(list.roles, []);
    assert.ok(list.allowed_minutes.includes(30) && list.allowed_minutes.includes(60));
  });
});

test('tabel kebijakan bermasalah tidak memutus login, jatuh ke batas bawaan', async () => {
  const original = prisma.sessionIdlePolicy;
  prisma.sessionIdlePolicy = { findMany: async () => { throw new Error('tabel belum ada'); } };
  try {
    assert.equal(await resolveIdleMinutes(['PENERBIT']), DEFAULT_IDLE_MINUTES);
  } finally { prisma.sessionIdlePolicy = original; }
});

test('menit di luar daftar ditolak, termasuk nilai nol dan negatif', async () => {
  for (const idle_minutes of [0, -30, 7, 1440, 61]) {
    assert.equal(setIdlePolicySchema.body.safeParse({ idle_minutes }).success, false, String(idle_minutes));
  }
  assert.equal(setIdlePolicySchema.body.safeParse({ idle_minutes: 30 }).success, true);
  assert.equal(setIdlePolicySchema.body.safeParse({ role: 'PENERBIT', idle_minutes: 45 }).success, true);
  assert.equal(setIdlePolicySchema.body.safeParse({ role: 'HANTU', idle_minutes: 45 }).success, false);

  await withPolicies([], async () => {
    await assert.rejects(
      () => setIdlePolicy({ role: null, idleMinutes: 5, user: { id: 'u1' }, req: {} }),
      (error) => error.statusCode === 422,
    );
  });
});

test('batas umum tidak dapat dihapus', async () => {
  await withPolicies([{ id: 'g', role: null, idle_minutes: 60 }], async () => {
    await assert.rejects(
      () => deleteIdlePolicy({ role: null, user: { id: 'u1' }, req: {} }),
      (error) => error.statusCode === 422,
    );
  });
});

const mockRes = () => {
  const res = { statusCode: 200, body: null };
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (payload) => { res.body = payload; return res; };
  return res;
};

const withUser = async (fn) => {
  const original = prisma.user.findUnique;
  prisma.user.findUnique = async () => ({
    id: 'u1', name: 'Uji', email: 'uji@lpmq.go.id', nip: null, status: 'ACTIVE',
    password_changed_at: null, publisher: null,
    roles: [{ role: { code: 'PENERBIT' } }],
  });
  try { return await fn(); } finally { prisma.user.findUnique = original; }
};

const tokenAgedMinutes = (minutes) => jwt.sign(
  { userId: 'u1', email: 'uji@lpmq.go.id', roles: ['PENERBIT'], type: 'access', iat: Math.floor(Date.now() / 1000) - minutes * 60 },
  ENV.JWT_SECRET,
  { expiresIn: '7d' },
);

test('token lebih tua dari batas diam ditolak di server, bukan hanya di browser', async () => {
  await withPolicies([{ id: 'p', role: 'PENERBIT', idle_minutes: 30 }], async () => {
    await withUser(async () => {
      const res = mockRes();
      await authenticate({ headers: { authorization: `Bearer ${tokenAgedMinutes(31)}` } }, res, () => {
        assert.fail('permintaan seharusnya ditolak');
      });
      assert.equal(res.statusCode, 401);
      assert.equal(res.body.code, 'SESSION_IDLE_TIMEOUT');
      assert.match(res.body.message, /30 menit/);
    });
  });
});

test('token yang masih dalam batas diam diteruskan beserta idleMinutes', async () => {
  await withPolicies([{ id: 'p', role: 'PENERBIT', idle_minutes: 30 }], async () => {
    await withUser(async () => {
      const req = { headers: { authorization: `Bearer ${tokenAgedMinutes(29)}` } };
      let passed = false;
      await authenticate(req, mockRes(), () => { passed = true; });
      assert.equal(passed, true);
      assert.equal(req.user.idleMinutes, 30);
    });
  });
});
