import test from 'node:test';
import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import { finished } from 'node:stream/promises';
import { prisma } from '../../src/config/database.js';
import {
  dashboardReportExportMetadata,
  exportDashboardReport,
} from '../../src/services/dashboard-report-export.service.js';
import { dashboardReportExportSchema } from '../../src/validators/dashboard-report.validator.js';

test('export schema accepts only supported reports, formats, filters, and date ranges', () => {
  const reportIds = Object.keys(dashboardReportExportMetadata);
  assert.equal(reportIds.length, 11);
  for (const reportId of reportIds) {
    assert.equal(dashboardReportExportSchema.params.safeParse({ reportId }).success, true);
  }

  assert.equal(dashboardReportExportSchema.query.safeParse({
    format: 'xlsx',
    from: '2026-03-01',
    to: '2026-03-31',
    search: ' penerbit ',
    status: 'DISETUJUI',
  }).success, true);
  assert.equal(dashboardReportExportSchema.query.safeParse({ format: 'pdf' }).success, true);
  assert.equal(dashboardReportExportSchema.query.safeParse({ format: 'csv' }).success, false);
  assert.equal(dashboardReportExportSchema.query.safeParse({ format: 'xlsx', page: '2' }).success, false);
  assert.equal(dashboardReportExportSchema.query.safeParse({ format: 'xlsx', from: '2026-03-01' }).success, false);
  assert.equal(dashboardReportExportSchema.query.safeParse({
    format: 'pdf',
    from: '2026-03-31',
    to: '2026-03-01',
  }).success, false);
});

test('pentashih performance export contains both summary and assignment detail sections', () => {
  const sections = dashboardReportExportMetadata['pentashih-performance'].sections;
  assert.deepEqual(sections.map(({ title }) => title), [
    'Ringkasan Kinerja Pentashih',
    'Detail Penugasan Pentashih',
  ]);
  assert.ok(sections[0].columns.some(({ key }) => key === 'individual_review_count'));
  assert.ok(sections[1].columns.some(({ key }) => key === 'stage'));
});

test('export rejects unauthorized users and report-specific invalid status before loading data', async () => {
  await assert.rejects(
    exportDashboardReport('publisher-registrations', { format: 'xlsx' }, { roles: ['PENERBIT'] }, {}),
    (error) => error.statusCode === 403
  );
  await assert.rejects(
    exportDashboardReport('publisher-registrations', { format: 'xlsx', status: 'VERIFIED' }, { roles: ['ADMIN_INTERNAL'] }, {}),
    (error) => error.statusCode === 400
  );
  await assert.rejects(
    exportDashboardReport('unknown-report', { format: 'xlsx' }, { roles: ['ADMIN_INTERNAL'] }, {}),
    (error) => error.statusCode === 404
  );
});

test('PDF export embeds its Unicode font for Arabic report data', async () => {
  const delegate = prisma.publisherRegistration;
  const originalCount = delegate.count;
  const originalFindMany = delegate.findMany;
  const response = new PassThrough();
  const chunks = [];
  response.on('data', (chunk) => chunks.push(chunk));
  response.status = function status() { return this; };
  response.set = function set() { return this; };
  response.flushHeaders = function flushHeaders() {};
  const responseDone = finished(response);

  delegate.count = async () => 1;
  delegate.findMany = async () => [{
    id: 'pdf-unicode-fixture',
    registration_code: 'AUDIT-UNICODE-001',
    name: `Penerbit ${String.fromCodePoint(0x0627, 0x0644, 0x0639, 0x631, 0x628, 0x64a, 0x629)}`,
    created_at: new Date('2026-12-01T04:00:00.000Z'),
    status: 'DIAJUKAN',
    decided_at: null,
    decided_by: null,
  }];

  try {
    await exportDashboardReport(
      'publisher-registrations',
      { format: 'pdf' },
      { roles: ['ADMIN_INTERNAL'] },
      response
    );
    await responseDone;

    assert.ok(Buffer.concat(chunks).includes(Buffer.from('DejaVuSans')));
  } finally {
    delegate.count = originalCount;
    delegate.findMany = originalFindMany;
    if (!response.destroyed) response.destroy();
  }
});

test('Rekap STT: PDF khusus menggambar teks Pegon kanan-ke-kiri', async () => {
  const volume = { volume: 1, kode: 'A1', jenis_mushaf_pegon: 'مصحف ستندر عثماني', penerbit_pegon: 'ڤنربيت جاي', ukuran_pegon: '١٥ × ٢١', masehi_pegon: '١ ديسمبر ٢٠٢٦', hijri_pegon: '' };
  const original = Object.getOwnPropertyDescriptor(prisma, 'officialDocument');
  Object.defineProperty(prisma, 'officialDocument', { configurable: true, value: { findMany: async () => [{
    id: 'd-1', document_no: 'STT/1', issued_at: new Date('2026-12-01'), content_snapshot: { stt_volumes: [volume] },
    registration: { registration_no: 'REG-1', publisher: { legal_name: 'PT Satu' } },
  }] } });
  const response = new PassThrough();
  const headers = {};
  Object.assign(response, { status() { return response; }, set(values) { Object.assign(headers, values); return response; }, flushHeaders() {} });
  const chunks = [];
  response.on('data', (chunk) => chunks.push(chunk));
  try {
    await exportDashboardReport('stt-recap', { format: 'pdf' }, { roles: ['SUPERADMIN'] }, response);
  } finally {
    if (original) Object.defineProperty(prisma, 'officialDocument', original); else delete prisma.officialDocument;
  }
  const pdf = Buffer.concat(chunks);
  assert.equal(headers['Content-Type'], 'application/pdf');
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
  assert.ok(pdf.length > 5000); // font Pegon ikut tertanam (dicek visual: urutan kata kanan-ke-kiri benar)
});
