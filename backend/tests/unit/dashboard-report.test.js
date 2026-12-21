import test from 'node:test';
import assert from 'node:assert/strict';
import { prisma } from '../../src/config/database.js';
import {
  getDashboardSummary,
  listSttRecap,
  getReportDateRange,
  listPublisherRegistrations,
} from '../../src/services/dashboard-report.service.js';
import {
  assignmentReportQuerySchema,
  dashboardSummaryQuerySchema,
  registrationReportQuerySchema,
} from '../../src/validators/dashboard-report.validator.js';

test('dashboard report query validates paired real calendar dates and bounded pagination', () => {
  const valid = dashboardSummaryQuerySchema.query.safeParse({
    from: '2026-03-01',
    to: '2026-03-31',
    page: '2',
    limit: '50',
  });
  assert.equal(valid.success, true);
  assert.equal(valid.data.page, 2);
  assert.equal(valid.data.limit, 50);

  for (const query of [
    { from: '2026-03-01' },
    { from: '2026-02-30', to: '2026-03-31' },
    { from: '2026-04-01', to: '2026-03-31' },
    { from: '2026-03-01', to: '2026-03-31', limit: '101' },
  ]) {
    assert.equal(dashboardSummaryQuerySchema.query.safeParse(query).success, false);
  }
});

test('dashboard report status filters only accept statuses defined for that report', () => {
  assert.equal(assignmentReportQuerySchema.query.safeParse({ status: 'OVERDUE' }).success, true);
  assert.equal(assignmentReportQuerySchema.query.safeParse({ status: 'VERIFIED' }).success, false);
  assert.equal(registrationReportQuerySchema.query.safeParse({ status: 'COMPLETED' }).success, true);
});

test('report date range uses inclusive Jakarta dates and an exclusive next-day boundary', () => {
  const range = getReportDateRange({ from: '2026-03-01', to: '2026-03-02' });
  assert.equal(range.gte.toISOString(), '2026-02-28T17:00:00.000Z');
  assert.equal(range.lt.toISOString(), '2026-03-02T17:00:00.000Z');
  assert.equal(getReportDateRange({}), null);
});

test('report service rejects roles outside the reporting access list before querying data', async () => {
  await assert.rejects(
    getDashboardSummary({}, { roles: ['PENERBIT'] }),
    (error) => error.statusCode === 403
  );
  await assert.rejects(
    listPublisherRegistrations({ page: 1, limit: 20 }, { roles: ['VERIFIKATOR'] }),
    (error) => error.statusCode === 403
  );
});

/** Ganti delegate Prisma sementara selama `fn` berjalan. */
async function withDelegates(delegates, fn) {
  const originals = Object.fromEntries(Object.keys(delegates).map((key) => [key, Object.getOwnPropertyDescriptor(prisma, key)]));
  try {
    for (const [key, value] of Object.entries(delegates)) Object.defineProperty(prisma, key, { configurable: true, value });
    return await fn();
  } finally {
    for (const [key, original] of Object.entries(originals)) {
      if (original) Object.defineProperty(prisma, key, original);
      else delete prisma[key];
    }
  }
}

const admin = { roles: ['SUPERADMIN'] };
const volume = (n, kode) => ({ volume: n, kode, jenis_mushaf_pegon: 'مصحف', penerbit_pegon: 'ڤنربيت', ukuran_pegon: '١٥', masehi_pegon: 'م', hijri_pegon: 'ه' });
const issuedDocs = [
  { id: 'd-1', document_no: 'STT/1', issued_at: new Date('2026-12-01'), content_snapshot: { stt_volumes: [volume(1, 'A1'), volume(2, 'A2'), volume(3, 'A3')] },
    registration: { registration_no: 'REG-1', publisher: { legal_name: 'PT Satu' } } },
  // Versi STT lain untuk registrasi yang sama: tetap satu pendaftaran, volume lama tanpa tabel dihitung satu.
  { id: 'd-2', document_no: 'STT/2', issued_at: new Date('2026-11-01'), content_snapshot: JSON.stringify({ title: 'lama' }),
    registration: { registration_no: 'REG-1', publisher: { legal_name: 'PT Satu' } } },
];

test('ringkasan: STT dihitung per volume, total PNBP dari pembayaran VERIFIED', async () => {
  let issuedRegistrationWhere;
  const registration = { count: async ({ where }) => {
    if (where.official_documents) {
      issuedRegistrationWhere = where;
      return 1;
    }
    return 2;
  } };
  let paymentWhere;
  await withDelegates({
    $transaction: async (ops) => Promise.all(ops),
    publisher: { count: async () => 2 }, registration, verificationAssignment: { count: async () => 2 }, assignment: { count: async () => 2 }, documentationItem: { count: async () => 2 },
    paymentRecord: { count: async () => 2, aggregate: async ({ where }) => { paymentWhere = where; return { _sum: { amount: '1250000' } }; } },
    officialDocument: { findMany: async () => issuedDocs },
  }, async () => {
    const { summary } = await getDashboardSummary({}, admin);
    assert.equal(summary.issued_stt, 1);
    assert.equal(summary.issued_stt_volumes, 4);
    assert.equal(summary.pnbp_received, 1250000);
    assert.deepEqual(issuedRegistrationWhere.official_documents.some, {
      document_type: 'SURAT_TANDA_TASHIH',
      status: 'ISSUED',
    });
    assert.equal(paymentWhere.status, 'VERIFIED');
  });
});

test('Rekap STT: satu baris per volume dari STT terbit, dipaginasi', async () => {
  let where;
  await withDelegates({ officialDocument: { findMany: async (args) => { where = args.where; return issuedDocs; } } }, async () => {
    const page1 = await listSttRecap({ page: 1, limit: 2 }, admin);
    assert.equal(where.status, 'ISSUED');
    assert.equal(where.document_type, 'SURAT_TANDA_TASHIH');
    assert.deepEqual(page1.pagination, { total: 3, page: 1, limit: 2, totalPages: 2 });
    assert.deepEqual(page1.items.map((row) => [row.publisher_name, row.registration_no, row.volume, row.kode]), [
      ['PT Satu', 'REG-1', 1, 'A1'], ['PT Satu', 'REG-1', 2, 'A2'],
    ]);
    assert.equal(page1.items[0].penerbit_pegon, 'ڤنربيت');
    const page2 = await listSttRecap({ page: 2, limit: 2 }, admin);
    assert.deepEqual(page2.items.map((row) => row.kode), ['A3']);
  });
  await assert.rejects(listSttRecap({ page: 1, limit: 20 }, { roles: ['PENERBIT'] }), (error) => error.statusCode === 403);
});
