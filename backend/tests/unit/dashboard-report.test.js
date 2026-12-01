import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getDashboardSummary,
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
