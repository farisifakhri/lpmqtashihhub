import test from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument } from 'pdf-lib';
import { printingReportSchema } from '../../src/validators/workflow.validator.js';
import { renderShippingLabelPdf } from '../../src/services/registration-receipt-pdf.service.js';

const base = { print_date: '2026-12-16', oplah_printed: 100, printer_name: 'PT Grafika', printer_location: 'Cirebon' };
const parse = (extra) => printingReportSchema.body.safeParse({ ...base, ...extra });

test('laporan cetak tanpa kirim eksemplar tidak butuh data pengiriman', () => {
  assert.equal(parse({ exemplar_sent: false }).success, true);
});

test('kirim 5 eksemplar: metode dan tanggal kirim wajib; resi wajib untuk ekspedisi, tidak untuk antar langsung', () => {
  assert.equal(parse({ exemplar_sent: true }).success, false);
  assert.equal(parse({ exemplar_sent: true, exemplar_courier: 'JNE', exemplar_dispatch_date: '2026-12-16' }).success, false);
  assert.equal(parse({ exemplar_sent: true, exemplar_courier: 'JNE', exemplar_dispatch_date: '2026-12-16', exemplar_tracking_no: '-' }).success, false);
  assert.equal(parse({ exemplar_sent: true, exemplar_courier: 'JNE', exemplar_tracking_no: 'JNE123' }).success, false);
  assert.equal(parse({ exemplar_sent: true, exemplar_courier: 'JNE', exemplar_dispatch_date: '2026-12-16', exemplar_tracking_no: 'JNE123' }).success, true);
  assert.equal(parse({ exemplar_sent: true, exemplar_courier: 'LOKET_LPMQ', exemplar_dispatch_date: '2026-12-16', exemplar_tracking_no: '-' }).success, true);
  assert.equal(parse({ exemplar_sent: true, exemplar_courier: 'KURIR_PALSU', exemplar_dispatch_date: '2026-12-16' }).success, false);
});

test('label varian eksemplar ter-render', async () => {
  const bytes = await renderShippingLabelPdf({
    registration_no: 'REG-202612-0011', title: 'Mushaf Uji', status: 'STT_ISSUED', revision_round: 2,
    publisher: { legal_name: 'PT Jaya', address: 'Jl. Contoh 1' }, foreign_metadata: {},
  }, { variant: 'eksemplar' });
  const pdf = await PDFDocument.load(bytes);
  assert.ok(pdf.getPageCount() >= 1);
});
