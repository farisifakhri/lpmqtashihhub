import test from 'node:test';
import assert from 'node:assert/strict';
import { renderSttPdf, renderDraft } from '../../src/services/official-document.service.js';
import { visualWord } from '../../src/services/stt-pegon-pdf.service.js';

test('U-15 / B-09: renderSttPdf generates valid PDF with dynamic placeholders and official clauses', async () => {
  const document = {
    id: 'stt-test-01',
    document_type: 'SURAT_TANDA_TASHIH',
    document_no: 'STT/LPMQ/2026/0001',
    status: 'ISSUED',
    qr_token: '12345678-1234-1234-1234-123456789abc',
    created_at: new Date('2026-10-21T08:00:00Z'),
    issued_at: new Date('2026-10-21T08:00:00Z'),
    valid_until: new Date('2028-10-21T08:00:00Z'),
    content_snapshot: {
      title: 'Mushaf Al-Qur\'an Al-Karim 30 Juz Standar Indonesia',
      publisher: 'PT Pustaka Litera Mulia',
      nomor_naskah: '055/PLM/X/2026',
      tanggal_naskah: '15 Oktober 2026',
      nama_pengirim: 'H. Lukman Hakim',
      ttd_pengirim: 'Direktur Utama',
      jenis_mushaf: 'Mushaf Standar Usmani',
      sizes_formatted: 'A4 (21 x 29.7 cm), B5 (17.5 x 25 cm)',
      oplah_formatted: '10.000 Eksemplar',
      total_oplah: 10000,
    },
  };

  const pdfBytes = await renderSttPdf(document, { draft: false });
  assert.ok(Buffer.isBuffer(pdfBytes));
  assert.equal(pdfBytes.subarray(0, 5).toString(), '%PDF-');
  assert.ok(pdfBytes.length > 5000);

  // Periksa apakah draft mode juga dapat dirender
  const draftBytes = await renderDraft({ ...document, status: 'DRAFT' });
  assert.ok(Buffer.isBuffer(draftBytes));
  assert.equal(draftBytes.subarray(0, 5).toString(), '%PDF-');
});

test('U-15: renderSttPdf throws 422 if unsupported Arabic characters are present in snapshot', async () => {
  const document = {
    id: 'stt-test-02',
    document_type: 'SURAT_TANDA_TASHIH',
    document_no: 'DRAFT-STT-02',
    status: 'DRAFT',
    content_snapshot: {
      title: 'القرآن الكريم',
      publisher: 'PT Penerbit Quran',
    },
  };

  await assert.rejects(
    renderSttPdf(document, { draft: true }),
    error => error.statusCode === 422
  );
});


const returnLetter = notes => ({
  document_type: 'REVISION_RETURN_LETTER',
  document_no: 'SPK/LPMQ/2026/0001',
  version: 1,
  status: 'DRAFT',
  content_snapshot: { title: 'Mushaf', registration_no: 'REG-1', publisher: 'PT A', revision_round: 1, notes },
});

test('renderDraft surat pengembalian menerima catatan multi-baris dan titik tengah', async () => {
  const bytes = await renderDraft(returnLetter('Hasil sidang:\n[Abdul Wahid, Lc · Juz 1]: mrf;g\r\n\tbaris tab'));
  assert.equal(Buffer.from(bytes).subarray(0, 5).toString(), '%PDF-');
});

test('renderDraft surat pengembalian tetap menolak huruf Arab dengan 422', async () => {
  await assert.rejects(renderDraft(returnLetter('Catatan:\nبسم')), error => error.statusCode === 422);
});

test('STT Pegon: satu halaman per volume dengan huruf Arab tersematkan', async () => {
  const volume = (kode) => ({
    kode, jenis_mushaf_pegon: 'مصحف القران 30 جزء', penerbit_pegon: 'ڤوندوك مودرن ڬونتور، ڤونوروڬو',
    ukuran_pegon: '14,8 x 21 چ م', hijri_pegon: '23 صفر 1448 ه', masehi_pegon: '7 اڬوستوس 2026 م',
  });
  const document = {
    id: 'stt-pegon-01', document_type: 'SURAT_TANDA_TASHIH', document_no: 'STT/LPMQ/2026/0002', status: 'DRAFT',
    content_snapshot: { stt_volumes: [volume('I1IA42024091'), volume('I2IA42024091'), volume('I3IA42024091')] },
  };

  const pdfBytes = await renderDraft(document);
  assert.equal(pdfBytes.subarray(0, 5).toString(), '%PDF-');
  const text = pdfBytes.toString('latin1');
  assert.equal(text.match(/\/Type \/Page\b/g)?.length, 3);
  assert.match(text, /\/FontFile2/); // font Arab (Amiri atau STT_PEGON_FONT) tersemat sebagai TrueType
});

test('STT Pegon: titik penutup angka jatuh di ujung kiri, pemisah desimal dan kurung tetap di tempatnya', () => {
  // fontkit menampilkan kata angka terbalik, jadi hasil di bawah tampil sebagai ".٢٠", "١٤،٨", dan "(١٤)".
  assert.equal(visualWord('٢٠.'), '٠٢.');
  assert.equal(visualWord('١٤،٨'), '٨،٤١');
  assert.equal(visualWord('(١٤)'), ')٤١(');
  assert.equal(visualWord('اوليه:'), 'اوليه:');
});

test('renderDraft: Surat Penerbitan Surat Tanda Tashih terbit menjadi PDF valid', async () => {
  const bytes = await renderDraft({
    id: 'dumi-1', document_type: 'DUMMY_RESULT_LETTER', document_no: 'SHD-REG-1', status: 'ISSUED',
    created_at: new Date('2026-12-01T00:00:00Z'), issued_at: new Date('2026-12-02T00:00:00Z'),
    content_snapshot: { title: 'Mushaf Uji', registration_no: 'REG-1', publisher: 'PT Uji', notes: 'Baris 1\nBaris 2', distributor_name: 'Distributor', stt_no: 'STT/LPMQ/2026/0001' },
  });
  assert.ok(Buffer.from(bytes).subarray(0, 4).toString() === '%PDF');
});

test('renderDraft: surat hasil sidang naskah dumi (a.n. Kepala, catatan panjang) menjadi PDF valid', async () => {
  const notes = Array.from({ length: 60 }, (_, i) => `[Pentashih ${i + 1} · Juz ${i % 30 + 1}]: catatan koreksi tanda waqaf dan harakat yang cukup panjang untuk memaksa halaman baru.`).join('\n');
  const bytes = await renderDraft({ ...returnLetter(notes), id: 'srv-dumi', content_snapshot: { ...returnLetter(notes).content_snapshot, revision_kind: 'NASKAH_DUMI', distributor_name: 'Distributor' } });
  assert.equal(Buffer.from(bytes).subarray(0, 5).toString(), '%PDF-');
});
