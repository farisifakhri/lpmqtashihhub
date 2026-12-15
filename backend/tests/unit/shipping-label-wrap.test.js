import test from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { wrapText, renderShippingLabelPdf } from '../../src/services/registration-receipt-pdf.service.js';

test('wrapText tidak membuang karakter dan setiap baris muat di lebar kolom', async () => {
  const font = await (await PDFDocument.create()).embedFont(StandardFonts.Helvetica);
  const text = 'U.p. PJ Mushaf Terjemah Terjemah Per Kata Tajwid Warna | Telp/WA: +6285273875479 0812345678901234567890123456789';
  const lines = wrapText(text, font, 8, 120);
  assert.ok(lines.length > 1);
  for (const line of lines) assert.ok(font.widthOfTextAtSize(line, 8) <= 120, line);
  assert.equal(lines.join('').replace(/\s/g, ''), text.replace(/\s/g, ''));
});

test('label pengiriman dengan data panjang tetap ter-render', async () => {
  const long = 'Jalan Sangat Panjang Sekali Nomor 123 RT 01 RW 02 '.repeat(4);
  const bytes = await renderShippingLabelPdf({
    registration_no: 'REG-202612-0047', title: 'Mushaf Terjemah Terjemah Per Kata Tajwid Warna '.repeat(3),
    publisher: { legal_name: 'Penerbit ABC', address: long },
    foreign_metadata: { penanggung_jawab_produk: 'PJ Mushaf Terjemah Terjemah Per Kata Tajwid Warna', penanggung_jawab_wa: '+6285273875479' },
  }, { variant: 'perdana' });
  assert.ok(bytes.length > 1000);
});
