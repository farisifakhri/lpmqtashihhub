import test from 'node:test';
import assert from 'node:assert/strict';
import { ENV } from '../../src/config/env.js';
import { sendWhatsAppOtp } from '../../src/services/whatsapp-provider.service.js';

const QONTAK_KEYS = ['WHATSAPP_DRIVER', 'QONTAK_ACCESS_TOKEN', 'QONTAK_CHANNEL_INTEGRATION_ID', 'QONTAK_TEMPLATE_UUID'];

async function withQontak(overrides, fn) {
  const saved = Object.fromEntries(QONTAK_KEYS.map(k => [k, ENV[k]]));
  const originalFetch = globalThis.fetch;
  Object.assign(ENV, { WHATSAPP_DRIVER: 'qontak', QONTAK_ACCESS_TOKEN: 'tok', QONTAK_CHANNEL_INTEGRATION_ID: 'chan', QONTAK_TEMPLATE_UUID: 'tpl', ...overrides });
  try { await fn(); } finally { Object.assign(ENV, saved); globalThis.fetch = originalFetch; }
}

test('sendWhatsAppOtp memakai Bearer token Qontak dan mengirim kode ke body serta tombol salin', () => withQontak({}, async () => {
  let call;
  globalThis.fetch = async (url, init) => { call = { url, init }; return new Response(JSON.stringify({ data: { id: 'msg-1' } }), { status: 201 }); };
  assert.deepEqual(await sendWhatsAppOtp({ to: '0812-3456-7890', recipientName: 'Ahmad', code: '12345678' }), { success: true, messageId: 'msg-1' });
  assert.equal(call.url, `${ENV.QONTAK_CHAT_API_BASE_URL}/broadcasts/whatsapp/direct`);
  assert.equal(call.init.headers.Authorization, 'Bearer tok');
  const body = JSON.parse(call.init.body);
  assert.equal(body.to_number, '6281234567890');
  assert.equal(body.message_template_id, 'tpl');
  assert.equal(body.channel_integration_id, 'chan');
  assert.deepEqual(body.parameters.body, [{ key: '1', value_text: '12345678', value: 'otp' }]);
  assert.deepEqual(body.parameters.buttons, [{ index: '0', type: 'url', value: '12345678' }]);
}));

test('sendWhatsAppOtp melempar error 502 bila Qontak menolak', () => withQontak({}, async () => {
  globalThis.fetch = async () => new Response('{}', { status: 401 });
  await assert.rejects(sendWhatsAppOtp({ to: '081234567890', code: '1' }), e => e.statusCode === 502 && e.providerStatus === 401);
}));

test('sendWhatsAppOtp menolak sebelum memanggil Qontak bila token belum diisi', () => withQontak({ QONTAK_ACCESS_TOKEN: null }, async () => {
  globalThis.fetch = async () => assert.fail('fetch tidak boleh dipanggil');
  await assert.rejects(sendWhatsAppOtp({ to: '081234567890', code: '1' }), /belum lengkap/);
}));
