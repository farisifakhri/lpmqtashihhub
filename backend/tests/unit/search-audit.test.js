import test from 'node:test';
import assert from 'node:assert/strict';
import { prisma } from '../../src/config/database.js';
import { normalizeSearch, appendSearchFilter } from '../../src/utils/search.js';
import { listRegistrationsSchema } from '../../src/validators/registration.validator.js';
import { listPublishersSchema } from '../../src/validators/publisher.validator.js';
import { masterListQuerySchema } from '../../src/validators/master.validator.js';
import { myTasksQuerySchema } from '../../src/validators/workflow.validator.js';
import { buildPaymentWhere } from '../../src/services/payment.service.js';
import { buildHandoverWhere } from '../../src/services/handover.service.js';
import {
  buildUnassignedVerificationWhere,
  buildVerificationAssignmentsWhere,
} from '../../src/services/queue-filters.js';
import { buildVerificationAssignmentWhere } from '../../src/services/verification-intake.service.js';
import { listRegistrations } from '../../src/services/registration.service.js';
import { listMyAssignments } from '../../src/services/distribution.service.js';

test('normalizeSearch and appendSearchFilter trim whitespace and preserve existing where.OR', () => {
  assert.equal(normalizeSearch('  Mushaf Standar  '), 'Mushaf Standar');
  assert.equal(normalizeSearch('   '), '');
  assert.equal(normalizeSearch(null), '');

  const where = { OR: [{ to_user_id: 'u-1' }, { to_user_id: null }] };
  appendSearchFilter(where, '  BAST-01  ', (q) => [{ receipt_no: { contains: q } }]);
  assert.equal(where.OR.length, 2);
  assert.deepEqual(where.AND, [{ OR: [{ receipt_no: { contains: 'BAST-01' } }] }]);
});

test('GET search validator schemas trim search keywords and coerce pagination safely', () => {
  const regQuery = listRegistrationsSchema.query.parse({
    search: '  REG-2026-009  ',
    page: '3',
    limit: '15',
  });
  assert.equal(regQuery.search, 'REG-2026-009');
  assert.equal(regQuery.page, 3);
  assert.equal(regQuery.limit, 15);

  const pubQuery = listPublishersSchema.query.parse({
    search: '  Penerbit Al-Huda ',
    page: '2',
  });
  assert.equal(pubQuery.search, 'Penerbit Al-Huda');
  assert.equal(pubQuery.page, 2);

  const masterQuery = masterListQuerySchema.query.parse({
    search: '  Braille  ',
  });
  assert.equal(masterQuery.search, 'Braille');

  const pentashihQuery = myTasksQuerySchema.query.parse({
    status: 'ACTIVE',
    search: '  Mushaf Madinah  ',
    page: '2',
    limit: '50',
  });
  assert.equal(pentashihQuery.search, 'Mushaf Madinah');
  assert.equal(pentashihQuery.page, 2);
  assert.equal(pentashihQuery.limit, 50);
});

test('payment, handover, and verification builders trim search and never clobber top-level OR', () => {
  const distributor = { id: 'dist-1', roles: ['DISTRIBUTOR'] };
  const handoverWhere = buildHandoverWhere({ my_tasks: true, search: '  BAST-77  ' }, distributor);
  assert.equal(handoverWhere.to_user_id, 'dist-1', 'handover assignee scope must remain intact');
  assert.ok(Array.isArray(handoverWhere.AND), 'search filter must be appended into AND');
  assert.deepEqual(handoverWhere.AND[0], {
    OR: [
      { receipt_no: { contains: 'BAST-77' } },
      { registration: { registration_no: { contains: 'BAST-77' } } },
      { registration: { title: { contains: 'BAST-77' } } },
      { registration: { publisher: { legal_name: { contains: 'BAST-77' } } } },
    ],
  });

  // Whitespace-only search is ignored cleanly
  const emptyHandoverWhere = buildHandoverWhere({ search: '   ' }, distributor);
  assert.equal(emptyHandoverWhere.AND, undefined);

  const publisherUser = { id: 'pub-u1', publisherId: 'pub-1', roles: ['PENERBIT'] };
  const paymentWhere = buildPaymentWhere({ search: '  BILL-001  ' }, publisherUser);
  assert.deepEqual(paymentWhere.registration, { publisher_id: 'pub-1' });
  assert.equal(paymentWhere.AND[0].OR[0].billing_no.contains, 'BILL-001');

  const unassignedWhere = buildUnassignedVerificationWhere({ search: '  Al-Kamil  ' });
  assert.equal(unassignedWhere.OR[1].title.contains, 'Al-Kamil');
  assert.equal(buildUnassignedVerificationWhere({ search: '   ' }).OR, undefined);

  const verifier = { id: 'ver-1', roles: ['VERIFIKATOR'] };
  const vQueueWhere = buildVerificationAssignmentsWhere({ search: '  REG-99  ' }, verifier);
  assert.equal(vQueueWhere.registration.AND[0].OR[0].registration_no.contains, 'REG-99');

  const vInboxWhere = buildVerificationAssignmentWhere({ search: '  REG-88  ' }, verifier);
  assert.equal(vInboxWhere.registration.AND[0].OR[0].registration_no.contains, 'REG-88');
});

test('listRegistrations hides internal verifier-name search for PENERBIT but includes manuscript & STT numbers', async (t) => {
  const capturedWheres = [];
  const origCount = prisma.registration.count;
  const origFindMany = prisma.registration.findMany;
  const origGroupBy = prisma.registration.groupBy;

  prisma.registration.count = async ({ where }) => {
    capturedWheres.push(where);
    return 0;
  };
  prisma.registration.findMany = async () => [];
  prisma.registration.groupBy = async () => [];

  t.after(() => {
    prisma.registration.count = origCount;
    prisma.registration.findMany = origFindMany;
    prisma.registration.groupBy = origGroupBy;
  });

  await listRegistrations({
    user: { id: 'pub-u1', publisherId: 'pub-1', roles: ['PENERBIT'] },
    search: '  STT-2026-01  ',
    page: 1,
    limit: 10,
  });

  const publisherWhere = capturedWheres[0];
  const publisherOr = publisherWhere.AND[0].OR;
  assert.equal(publisherOr.some((cond) => 'verification_assignments' in cond), false);
  assert.equal(publisherOr.some((cond) => cond.manuscripts?.some?.title?.contains === 'STT-2026-01'), true);
  assert.equal(publisherOr.some((cond) => cond.official_documents?.some?.document_no?.contains === 'STT-2026-01'), true);

  capturedWheres.length = 0;
  await listRegistrations({
    user: { id: 'ver-1', roles: ['VERIFIKATOR'] },
    search: '  Ahmad Verifikator  ',
    page: 1,
    limit: 10,
  });

  const internalWhere = capturedWheres[0];
  const internalOr = internalWhere.AND[0].OR;
  assert.equal(
    internalOr.some((cond) => cond.verification_assignments?.some?.verifier?.name?.contains === 'Ahmad Verifikator'),
    true
  );
});

test('listMyAssignments applies server-side trimmed search and deterministic tie-breaker orderBy', async (t) => {
  let capturedArgs = null;
  const origFindMany = prisma.assignment.findMany;
  prisma.assignment.findMany = async (args) => {
    capturedArgs = args;
    return [];
  };
  t.after(() => {
    prisma.assignment.findMany = origFindMany;
  });

  await listMyAssignments(
    { id: 'pentashih-1', roles: ['PENTASHIH'] },
    { status: 'ACTIVE', search: '  Tim Sidang A  ', page: 2, limit: 20 }
  );

  assert.equal(capturedArgs.skip, 20);
  assert.equal(capturedArgs.take, 20);
  assert.deepEqual(capturedArgs.orderBy, [{ created_at: 'desc' }, { id: 'asc' }]);
  const searchOr = capturedArgs.where.AND[0].OR;
  assert.equal(searchOr.some((c) => c.team?.name?.contains === 'Tim Sidang A'), true);
  assert.equal(searchOr.some((c) => c.registration?.manuscripts?.some?.title?.contains === 'Tim Sidang A'), true);
});
