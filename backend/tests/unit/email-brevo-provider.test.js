import test from 'node:test';
import assert from 'node:assert/strict';
import { BrevoEmailProvider, renderEmailBody } from '../../src/services/email-provider.service.js';
import { ENV } from '../../src/config/env.js';

// Pengiriman email lupa kata sandi lewat API HTTP Brevo. fetch diganti tiruan agar
// tidak ada permintaan keluar sungguhan saat pengujian.
const withFetch = async (impl, fn) => {
  const original = globalThis.fetch;
  const originalKey = ENV.BREVO_API_KEY;
  globalThis.fetch = impl;
  ENV.BREVO_API_KEY = 'kunci-uji';
  try {
    return await fn();
  } finally {
    globalThis.fetch = original;
    ENV.BREVO_API_KEY = originalKey;
  }
};

const resetEmail = {
  to: 'penerbit@contoh.test',
  toName: 'Penerbit Uji',
  subject: 'Pemulihan Kata Sandi',
  template: 'PASSWORD_RESET',
  payload: { resetCode: '123456', expiresMinutes: 10 },
};

test('Brevo: email pemulihan kata sandi dikirim ke endpoint Brevo dengan isi yang sama seperti SMTP', async () => {
  let request = null;
  const messageId = await withFetch(async (url, init) => {
    request = { url, init };
    return { ok: true, status: 201, json: async () => ({ messageId: '<brevo-1@lpmq>' }) };
  }, async () => (await new BrevoEmailProvider().sendEmail(resetEmail)).messageId);

  assert.equal(messageId, '<brevo-1@lpmq>');
  assert.equal(request.url, 'https://api.brevo.com/v3/smtp/email');
  assert.equal(request.init.headers['api-key'], 'kunci-uji');

  const body = JSON.parse(request.init.body);
  assert.deepEqual(body.to, [{ email: 'penerbit@contoh.test', name: 'Penerbit Uji' }]);
  assert.equal(body.sender.email, ENV.MAIL_FROM_ADDRESS);
  assert.equal(body.subject, 'Pemulihan Kata Sandi');

  // Isi email harus identik dengan jalur SMTP: kode pemulihan ikut terkirim.
  const expected = renderEmailBody({ toName: resetEmail.toName, template: resetEmail.template, payload: resetEmail.payload });
  assert.equal(body.textContent, expected.messageText);
  assert.equal(body.htmlContent, expected.html);
  assert.ok(body.textContent.includes('123456'), 'kode pemulihan harus termuat di email');
});

test('Brevo: penolakan dari Brevo dilaporkan sebagai galat dan tidak dianggap terkirim', async () => {
  await withFetch(
    async () => ({ ok: false, status: 401, json: async () => ({ message: 'Key not found' }) }),
    () => assert.rejects(
      () => new BrevoEmailProvider().sendEmail(resetEmail),
      (err) => err.message.includes('401') && err.message.includes('Key not found'),
    ),
  );
});

test('Brevo: kegagalan koneksi dilaporkan sebagai galat, bukan dianggap terkirim', async () => {
  await withFetch(
    async () => { throw new Error('getaddrinfo ENOTFOUND api.brevo.com'); },
    () => assert.rejects(
      () => new BrevoEmailProvider().sendEmail(resetEmail),
      (err) => err.message.startsWith('Koneksi ke layanan email Brevo gagal'),
    ),
  );
});
