// Surat resmi tidak boleh memuat data mentah: potongan ID, kode internal, nama akun aplikasi, atau NIP orang lain.
import test from 'node:test';
import assert from 'node:assert/strict';
import { renderHandoverPdf } from '../../src/services/handover-pdf.service.js';
import { conditionText, renderPhysicalMasterReceiptPdf } from '../../src/services/physical-master-receipt-pdf.service.js';
import { renderVerificationPdf } from '../../src/services/verification-document-pdf.service.js';
import { KEPALA_NAME, KEPALA_NIP, kepalaSigner, officer } from '../../src/utils/officials.js';
import { pdfTextLines } from './pdf-text.js';

const textOf = async (bytes) => (await pdfTextLines(bytes)).join('\n');

test('nama akun aplikasi tidak dianggap nama pejabat', () => {
  assert.equal(officer({ name: 'Super Admin LPMQ', nip: '1' }), null);
  assert.equal(officer({ name: 'Kepala LPMQ' }), null);
  assert.equal(officer(null), null);
  assert.deepEqual(officer({ name: 'Budi Santoso, S.Ag. (Verifikator)' }), { name: 'Budi Santoso, S.Ag.', nip: '-' });
  assert.deepEqual(kepalaSigner({ name: 'H. Abdul Aziz Sidqi, M.Ag. (Kepala LPMQ)', nip: KEPALA_NIP }), { name: KEPALA_NAME, nip: KEPALA_NIP });
  assert.deepEqual(kepalaSigner(undefined), { name: KEPALA_NAME, nip: KEPALA_NIP });
  assert.deepEqual(kepalaSigner({ name: 'Pejabat Pengganti, M.A.', nip: '2' }), { name: 'Pejabat Pengganti, M.A.', nip: '2' });
});

test('Berita Acara Verifikasi memuat identitas penerbit dan NIP verifikatornya sendiri', async () => {
  const document = {
    document_type: 'BERITA_ACARA_VERIFIKASI', document_no: 'BA-0001/LPMQ.01/TL.01/XII/2026', version: 1,
    content_snapshot: {
      registration_no: 'REG-1', title: 'Mushaf Uji', decision: 'PASSED',
      publisher_id: 'ab5c0cb1-1111-4111-8111-111111111111', publisher_name: 'PT Uji', publisher_no: '31.74.26.12.01.001',
      verifier_name: 'Alvita Eka Rahmah, S.Ag', verifier_nip: '199001012020122001',
      category_label: 'Perpanjangan Tanda Tashih', service_days: 45, stt_count: 3,
      checklist: [{ code: 'BRAILLE_PEDOMAN', result: 'TIDAK_BERLAKU' }],
    },
  };
  const text = await textOf(await renderVerificationPdf(document, { draft: true }));
  for (const expected of ['PT Uji', '31.74.26.12.01.001', 'Perpanjangan Tanda Tashih', '45 hari kerja', '3 Surat Tanda Tashih', 'NIP. 199001012020122001', 'Tidak Berlaku']) {
    assert.ok(text.includes(expected), expected);
  }
  assert.doesNotMatch(text, /ab5c0cb1|199409252022031001|TIDAK_BERLAKU/);

  // Verifikator tanpa NIP dicetak "-", bukan NIP pegawai lain.
  document.content_snapshot.verifier_nip = null;
  const withoutNip = await textOf(await renderVerificationPdf(document, { draft: true }));
  assert.match(withoutNip, /NIP\. -/);
  assert.doesNotMatch(withoutNip, /199409252022031001/);
});

test('BAST dan tanda terima master fisik mencetak label kondisi dan nama petugas, bukan kode', async () => {
  const registration = { registration_no: 'REG-1', title: 'Mushaf Uji', publisher: { legal_name: 'PT Uji' }, service_type: { name: 'Pentashihan' } };
  const superAdmin = { name: 'Super Admin LPMQ', nip: '198001012005011001' };
  const handover = await textOf(await renderHandoverPdf({
    receipt_no: 'BAST-0001/LPMQ.01/TL.01/XII/2026', status: 'PENDING', stage: 'ADMIN_TO_DISTRIBUTION', condition: 'BAIK',
    handed_over_at: new Date('2026-12-16T07:00:00Z'), volume_count: 30, from_user: superAdmin, to_user: { name: 'Rina Distributor', nip: '2' }, registration,
  }));
  const receipt = await textOf(await renderPhysicalMasterReceiptPdf({
    ...registration,
    physical_master_intake: {
      status: 'RECEIVED', receipt_no: 'TT-0001/LPMQ.01/TL.01/XII/2026', received_at: new Date('2026-12-16T02:00:00Z'),
      volume_count: 30, format: 'A4', binding_method: 'JILID_LEPAS', condition: 'BAIK', received_by: superAdmin,
    },
  }));
  assert.ok(handover.includes('Rina Distributor'));
  assert.ok(receipt.includes('Jilid lepas'));
  for (const text of [handover, receipt]) {
    assert.ok(text.includes('Baik & lengkap'));
    assert.doesNotMatch(text, /Super Admin|198001012005011001|JILID_LEPAS|\bBAIK\b/);
  }
  for (const code of ['BAIK', 'LENGKAP', 'LENGKAP_CATATAN', 'CUKUP', 'CACAT']) assert.notEqual(conditionText(code), code);
});
