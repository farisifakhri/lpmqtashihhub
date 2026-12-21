import test from 'node:test';
import assert from 'node:assert/strict';
import { renderEmailBody } from '../../src/services/email-provider.service.js';

test('email reset kata sandi memuat kode verifikasi tanpa tautan (hindari Spam)', () => {
  const body = renderEmailBody({
    toName: 'Ahmad',
    template: 'PASSWORD_RESET',
    payload: { resetCode: '12345678', expiresMinutes: 10 },
  });
  const text = body.messageText;
  assert.match(text, /Kode verifikasi: 12345678/);
  assert.doesNotMatch(body.html + text, /https?:\/\/|href=|reset-password/);
  assert.doesNotMatch(body.html + text, /token reset/i);
  assert.match(text, /^Assalamualaikum Warahmatullahi Wabarakatuh Ahmad,/);
  assert.match(body.html, /Kode verifikasi: <strong>12345678<\/strong>/);
  assert.match(text, /Kode berlaku 10 menit/);
});
