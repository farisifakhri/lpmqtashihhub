import test from 'node:test';
import assert from 'node:assert/strict';
import { sidangFindings } from '../../src/services/workflow-utils.js';
import { renderDraft } from '../../src/services/official-document.service.js';

test('sidangFindings: juz perlu perbaikan digabung per juz, urut, tanpa duplikat; catatan umum ikut; penugasan dicabut diabaikan', () => {
  const findings = sidangFindings([
    { status: 'COMPLETED', reviews: [{ result: 'REVISION_REQUIRED', notes: 'Cek waqaf [RECAP_FILE:abc-123]' }],
      juz_items: [{ juz_number: 3, result: 'REVISION_REQUIRED', notes: 'Harakat ayat 5' }, { juz_number: 1, result: 'REVISION_REQUIRED', notes: '' }, { juz_number: 2, result: 'PASSED', notes: 'abaikan' }] },
    { status: 'COMPLETED', reviews: [{ result: 'PASSED', notes: 'Bersih' }],
      juz_items: [{ juz_number: 3, result: 'REVISION_REQUIRED', notes: 'Harakat ayat 5' }, { juz_number: 3, result: 'REVISION_REQUIRED', notes: 'Rasm ayat 9' }] },
    { status: 'REVOKED', reviews: [{ result: 'REVISION_REQUIRED', notes: 'dicabut' }], juz_items: [{ juz_number: 9, result: 'REVISION_REQUIRED' }] },
  ]);
  assert.deepEqual(findings, ['Juz 1: perlu perbaikan', 'Juz 3: Harakat ayat 5; Rasm ayat 9', 'Cek waqaf']);
});

test('surat hasil sidang dengan temuan tersnapshot tetap ter-render', async () => {
  const bytes = await renderDraft({
    document_type: 'REVISION_RETURN_LETTER', document_no: 'SRV-REG-1-1', version: 1, status: 'ISSUED',
    content_snapshot: { title: 'Mushaf', registration_no: 'REG-1', publisher: 'PT A', revision_round: 1, sidang_stage: 'INITIAL',
      revision_kind: 'NASKAH_PERBAIKAN', findings: ['Juz 1: Harakat ayat 5'], notes: '' },
  });
  assert.equal(Buffer.from(bytes).subarray(0, 5).toString(), '%PDF-');
});
