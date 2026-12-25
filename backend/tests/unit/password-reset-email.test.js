import test from 'node:test';
import assert from 'node:assert/strict';
import { renderEmailBody } from '../../src/services/email-provider.service.js';
import { resultEmailMessage } from '../../src/services/verification-review.service.js';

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

test('email tidak pernah mencetak nama kolom, kode keputusan, atau tanggal mentah dari payload', () => {
  const result = {
    registration_no: 'REG-202612-0001', title: 'Mushaf Uji', decision: 'PASSED', notes: '',
    letter_text: 'Naskah dinyatakan lolos verifikasi.', billing_no: '820261026001', billing_amount: '4500000',
    billing_expires_at: '2026-12-25T17:00:00.000Z',
  };
  const { messageText } = renderEmailBody({ template: 'VERIFICATION_PASSED', payload: { ...result, message: resultEmailMessage(result) } });
  assert.match(messageText, /Jumlah tagihan: Rp 4\.500\.000/);
  assert.match(messageText, /Batas waktu bayar: 26 Desember 2026 Pukul 00\.00 WIB/);
  assert.doesNotMatch(messageText, /PASSED|billing_|T17:00/);

  const withoutMessage = renderEmailBody({ template: 'APA_SAJA', payload: result });
  assert.doesNotMatch(withoutMessage.messageText + withoutMessage.html, /decision|PASSED|REG-202612-0001/);
});
