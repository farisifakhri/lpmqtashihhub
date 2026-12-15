import test from 'node:test';
import assert from 'node:assert/strict';
import { verificationDraftSchema } from '../../src/validators/verification.validator.js';
import { computeDocumentHash } from '../../src/services/verification-signing.service.js';

const checklist = [
  'REGISTRATION_DATA', 'DIGITAL_FILES', 'PHYSICAL_MASTER', 'MANUSCRIPT_CONTENT',
].map(code => ({ code, result: 'SESUAI' }));

test('surat lolos wajib memiliki kode billing sebelum diajukan', () => {
  const base = { decision: 'PASSED', checklist, letter_text: 'Naskah memenuhi syarat pemeriksaan.' };
  assert.equal(verificationDraftSchema.body.safeParse(base).success, false);
  assert.equal(verificationDraftSchema.body.safeParse({ ...base, billing_no: 'SIMPONI-001' }).success, true);
});

test('penolakan awal memerlukan catatan dan butir tidak sesuai, tanpa kode billing', () => {
  const payload = {
    decision: 'REJECTED',
    checklist: checklist.map((item, index) => index ? item : { ...item, result: 'TIDAK_SESUAI', notes: 'Perbaiki naskah.' }),
    notes: 'Naskah ditolak berdasarkan catatan pemeriksaan.',
    letter_text: 'Permohonan naskah ditolak berdasarkan hasil verifikasi.',
  };
  assert.equal(verificationDraftSchema.body.safeParse(payload).success, true);
  assert.equal(verificationDraftSchema.body.safeParse({ ...payload, billing_no: 'SIMPONI-001' }).success, false);
  assert.equal(verificationDraftSchema.body.safeParse({ ...payload, notes: '' }).success, false);
  assert.equal(verificationDraftSchema.body.safeParse({
    ...payload,
    checklist: checklist.map(item => ({ ...item })),
  }).success, false);
});

test('keputusan perbaikan tidak lagi dapat diajukan pada verifikasi awal', () => {
  const payload = {
    decision: 'REVISION_REQUIRED',
    checklist: checklist.map((item, index) => index ? item : { ...item, result: 'TIDAK_SESUAI', notes: 'Catatan lama.' }),
    notes: 'Catatan perbaikan yang sudah diajukan.',
    letter_text: 'Surat perbaikan lama tetap dapat diproses.',
  };
  assert.equal(verificationDraftSchema.body.safeParse(payload).success, false);
});

test('tanda tangan draf tetap cocok saat urutan properti JSON berubah', () => {
  const base = { id: 'doc-1', document_type: 'SURAT_HASIL_VERIFIKASI', version: 1 };
  assert.equal(
    computeDocumentHash({ ...base, content_snapshot: { decision: 'PASSED', billing_no: 'SIMPONI-001' } }),
    computeDocumentHash({ ...base, content_snapshot: { billing_no: 'SIMPONI-001', decision: 'PASSED' } }),
  );
});
