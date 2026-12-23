import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import authRouter from '../../src/routes/auth.routes.js';
import {
  getClientIp,
  authAccountKeyGenerator,
  authIpKeyGenerator,
} from '../../src/middlewares/rateLimiter.middleware.js';

test('RateLimiter: getClientIp memakai req.ip, bukan header kiriman klien', () => {
  const headers = { 'cf-connecting-ip': '1.2.3.4', 'x-forwarded-for': '1.2.3.4', 'x-real-ip': '1.2.3.4' };
  assert.equal(getClientIp({ headers, ip: '103.10.5.2' }), '103.10.5.2');
  // Satu pelanggan IPv6 memegang banyak alamat, jadi dihitung per blok
  assert.equal(getClientIp({ ip: '2001:db8:1:2::1' }), getClientIp({ ip: '2001:db8:1:2::ffff' }));
});

test('RateLimiter: IP palsu di header diabaikan saat TRUST_PROXY sesuai jumlah proxy', async () => {
  const app = express();
  app.set('trust proxy', 2); // proxy HTTPS + nginx
  app.get('/', (req, res) => res.send(getClientIp(req)));
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  try {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/`, {
      headers: { 'X-Forwarded-For': '1.2.3.4, 103.10.5.2, 10.0.0.1', 'CF-Connecting-IP': '1.2.3.4' },
    });
    assert.equal(await res.text(), '103.10.5.2');
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});

test('RateLimiter: authAccountKeyGenerator mengisolasi percobaan login per-akun per-IP', () => {
  const reqA = {
    ip: '114.122.1.50',
    body: { email: 'nabil@example.com' },
  };
  const reqB = {
    ip: '114.122.1.50',
    body: { email: 'afdhal@example.com' },
  };

  // Kedua laptop berada di WiFi/NAT yang sama (IP sama), tetapi login ke akun berbeda
  // keyGenerator wajib menghasilkan kunci yang berbeda agar kegagalan akun A tidak memblokir akun B
  const keyA = authAccountKeyGenerator(reqA);
  const keyB = authAccountKeyGenerator(reqB);

  assert.equal(keyA, '114.122.1.50_nabil@example.com');
  assert.equal(keyB, '114.122.1.50_afdhal@example.com');
  assert.notEqual(keyA, keyB);
});

test('RateLimiter: authIpKeyGenerator mengawasi akumulasi IP secara menyeluruh', () => {
  const req = {
    ip: '114.122.1.50',
    body: { email: 'siapapun@example.com' },
  };
  assert.equal(authIpKeyGenerator(req), '114.122.1.50');
});

// Isian sengaja tidak lolos validasi (400): dihitung gagal, tetapi tidak menyentuh database, email, atau WhatsApp.
test('RateLimiter: batas login dan reset tidak bisa dilewati dengan IP palsu atau email acak', async () => {
  const originalEnv = process.env.NODE_ENV;
  const app = express();
  app.set('trust proxy', true); // kondisi terburuk: semua IP di header dipercaya
  app.use(express.json());
  app.use(authRouter);
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));

  const countAllowed = async (path, total, request) => {
    let allowed = 0;
    for (let i = 0; i < total; i += 1) {
      const { ip, body } = request(i);
      const res = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip },
        body: JSON.stringify(body),
      });
      assert.ok([400, 429].includes(res.status), `status tak terduga ${res.status}`);
      if (res.status === 400) allowed += 1;
    }
    return allowed;
  };

  try {
    process.env.NODE_ENV = 'production';

    assert.equal(await countAllowed('/login', 60, (i) => ({
      ip: `10.1.0.${i}`, body: { email: i % 2 ? 'korban@x.id' : ' KORBAN@x.id ', password: '' },
    })), 50, 'login satu akun dengan IP berganti');
    assert.equal(await countAllowed('/login', 1, () => ({
      ip: '10.1.0.1', body: { email: 'lain@x.id', password: '' },
    })), 1, 'akun lain tidak ikut terblokir');

    assert.equal(await countAllowed('/reset-password', 20, (i) => ({
      ip: '10.2.0.1', body: { token: '1', new_password: 'x', email: `${i}@x.id` },
    })), 15, 'reset satu IP dengan email acak');
    assert.equal(await countAllowed('/reset-password', 100, (i) => ({
      ip: `10.3.0.${i}`, body: { token: '1', new_password: 'x' },
    })), 85, 'reset dengan IP berganti: total semua IP 100');

    assert.equal(await countAllowed('/forgot-password', 10, (i) => ({
      ip: '10.4.0.1', body: { method: 'whatsapp', phone: '1', email: `${i}@x.id` },
    })), 5, 'permintaan kode WhatsApp dengan email acak');
  } finally {
    process.env.NODE_ENV = originalEnv;
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});
