import test from 'node:test';
import assert from 'node:assert/strict';
import { prisma } from '../../src/config/database.js';
import { normalizeSearch, appendSearchFilter } from '../../src/utils/search.js';
import { PublisherVerificationStatus, RegistrationStatus } from '@prisma/client';
import { validate } from '../../src/middlewares/validate.middleware.js';
import { listRegistrationsSchema } from '../../src/validators/registration.validator.js';
import { listPublishersSchema } from '../../src/validators/publisher.validator.js';
import { verificationInboxSchema } from '../../src/validators/verification.validator.js';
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
import { listUsers } from '../../src/services/user-management.service.js';
import { buildAdminPublisherRegistrationWhere } from '../../src/services/queue-filters.js';
import { listPublishers, getPublicPublisherDirectory } from '../../src/services/publisher.service.js';
import { listPublisherMasterRequests, listAdminMasterRequests } from '../../src/services/master-request.service.js';
import {
  getNipSearchVariants,
  getPhoneSearchVariants,
  isNonPnsSearchQuery,
  getMatchingRoleCodes,
  getMatchingPublisherTypes,
} from '../../src/utils/search.js';

test('normalizeSearch and appendSearchFilter trim whitespace and preserve existing where.OR', () => {
  assert.equal(normalizeSearch('  Mushaf Standar  '), 'Mushaf Standar');
  assert.equal(normalizeSearch('   '), '');
  assert.equal(normalizeSearch(null), '');

  const where = { OR: [{ to_user_id: 'u-1' }, { to_user_id: null }] };
  appendSearchFilter(where, '  BAST-01  ', (q) => [{ receipt_no: { contains: q } }]);
  assert.equal(where.OR.length, 2);
  assert.deepEqual(where.AND, [{ OR: [{ receipt_no: { contains: 'BAST-01' } }] }]);
});

for (const [name, schema, key, values] of [
  ['permohonan', listRegistrationsSchema, 'status', RegistrationStatus],
  ['permohonan di daftar verifikasi', verificationInboxSchema, 'registration_status', RegistrationStatus],
  ['penerbit', listPublishersSchema, 'status', PublisherVerificationStatus],
]) test(`filter status ${name} menolak nilai asing dengan 400, bukan galat 500 dari Prisma`, () => {
  const query = (status) => {
    const result = {};
    const res = { status: (code) => { result.code = code; return res; }, json: (body) => { result.body = body; } };
    validate(schema)({ query: { [key]: status } }, res, () => { result.next = true; });
    return result;
  };
  const ditolak = query("' OR '1'='1");
  assert.equal(ditolak.code, 400);
  assert.match(ditolak.body.message, /belum sesuai/);
  for (const status of Object.values(values)) assert.equal(query(status).next, true, status);
  assert.equal(query(undefined).next, true);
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
  assert.ok(Array.isArray(handoverWhere.AND[0].OR));
  assert.equal(handoverWhere.AND[0].OR[0].receipt_no.contains, 'BAST-77');
  assert.equal(handoverWhere.AND[0].OR[1].registration.registration_no.contains, 'BAST-77');
  assert.equal(handoverWhere.AND[0].OR[2].registration.title.contains, 'BAST-77');
  assert.equal(handoverWhere.AND[0].OR[3].registration.publisher.legal_name.contains, 'BAST-77');
  assert.ok(handoverWhere.AND[0].OR.some((c) => c.from_user?.name?.contains === 'BAST-77'));
  assert.ok(handoverWhere.AND[0].OR.some((c) => c.to_user?.is?.name?.contains === 'BAST-77'));
  assert.ok(handoverWhere.AND[0].OR.some((c) => c.registration?.official_documents?.some?.document_no?.contains === 'BAST-77'));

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
  assert.equal(searchOr.some((c) => c.registration?.official_documents?.some?.document_no?.contains === 'Tim Sidang A'), true);
});

test('helper pencarian utilitas: spasi ganda, NIP tanpa spasi, telepon +62/08, Non-PNS, peran, dan jenis penerbit', () => {
  assert.equal(normalizeSearch('  Pustaka   Almaida  '), 'Pustaka Almaida');
  assert.ok(getNipSearchVariants('198001012005011001').includes('19800101 200501 1 001'));
  assert.ok(getNipSearchVariants('19800101 200501 1 001').includes('198001012005011001'));
  assert.ok(getPhoneSearchVariants('08123456789').includes('628123456789'));
  assert.ok(getPhoneSearchVariants('628123456789').includes('08123456789'));
  assert.equal(isNonPnsSearchQuery('Non-PNS'), true);
  assert.equal(isNonPnsSearchQuery('tanpa nip'), true);
  assert.equal(isNonPnsSearchQuery('Ahmad'), false);
  assert.ok(getMatchingRoleCodes('Super Admin').includes('SUPERADMIN'));
  assert.ok(getMatchingRoleCodes('Helper Admin').includes('ADMIN_INTERNAL'));
  assert.ok(getMatchingRoleCodes('VERIFIKATOR').includes('VERIFIKATOR'));
  assert.ok(getMatchingPublisherTypes('PT').includes('PERUSAHAAN'));
});

test('user-management listUsers mencocokkan nama, PT penerbit, email, NIP, Non-PNS, WA, dan peran', async (t) => {
  const origCount = prisma.user.count;
  const origFindMany = prisma.user.findMany;
  const capturedWheres = [];

  prisma.user.count = async ({ where }) => {
    capturedWheres.push(where);
    return 0;
  };
  prisma.user.findMany = async () => [];
  t.after(() => {
    prisma.user.count = origCount;
    prisma.user.findMany = origFindMany;
  });

  const adminActor = { id: 'admin-1', roles: ['SUPERADMIN'] };

  await listUsers({ search: '  Pustaka   Almaida  ', page: 1, limit: 10 }, adminActor);
  const ptOr = capturedWheres.at(-1).AND[1].OR;
  assert.ok(ptOr.some((c) => c.name?.contains === 'Pustaka Almaida'));
  assert.ok(ptOr.some((c) => c.email?.contains === 'Pustaka Almaida'));
  assert.ok(ptOr.some((c) => c.publisher?.is?.OR?.some((p) => p.legal_name?.contains === 'Pustaka Almaida')));

  await listUsers({ search: '198001012005011001', page: 1, limit: 10 }, adminActor);
  const nipOr = capturedWheres.at(-1).AND[1].OR;
  assert.ok(nipOr.some((c) => c.nip?.contains === '198001012005011001'));
  assert.ok(nipOr.some((c) => c.nip?.contains === '19800101 200501 1 001'));

  await listUsers({ search: 'Non-PNS', page: 1, limit: 10 }, adminActor);
  const nonPnsOr = capturedWheres.at(-1).AND[1].OR;
  assert.ok(nonPnsOr.some((c) => Array.isArray(c.AND) && c.AND.some((sub) => sub.publisher?.is === null)));

  await listUsers({ search: 'Super Admin', page: 1, limit: 10 }, adminActor);
  const roleOr = capturedWheres.at(-1).AND[1].OR;
  assert.ok(roleOr.some((c) => c.roles?.some?.role?.code?.in?.includes('SUPERADMIN')));
});

test('buildAdminPublisherRegistrationWhere dan listPublishers mendukung pencarian profil legalitas lengkap', async (t) => {
  const pubRegWhere = buildAdminPublisherRegistrationWhere({ search: '  PT Jaya  ' });
  assert.ok(pubRegWhere.OR.some((c) => c.nib?.contains === 'PT Jaya'));
  assert.ok(pubRegWhere.OR.some((c) => c.pic_name?.contains === 'PT Jaya'));
  assert.ok(pubRegWhere.OR.some((c) => c.address?.contains === 'PT Jaya'));

  const origCount = prisma.publisher.count;
  const origFindMany = prisma.publisher.findMany;
  let capturedPubWhere;
  prisma.publisher.count = async ({ where }) => {
    capturedPubWhere = where;
    return 0;
  };
  prisma.publisher.findMany = async (args) => {
    if (args?.select?.legal_name) {
      return [
        {
          id: 'pub-1',
          legal_name: 'PT Cahaya Abadi',
          entity_type: 'PT',
          address: 'Jl. Merdeka, Bandung',
          phone: '0812999888',
          nomor_induk_penerbit: 'NIP-001',
          npwp: '01.234.567.8-901.000',
          nib: '912000123',
          created_at: new Date(),
          user: { name: 'Budi', email: 'rahasia@cahaya.id' },
          registration_submission: null,
        },
      ];
    }
    return [];
  };
  t.after(() => {
    prisma.publisher.count = origCount;
    prisma.publisher.findMany = origFindMany;
  });

  await listPublishers({ search: '912000123' });
  assert.ok(capturedPubWhere.OR.some((c) => c.nib?.contains === '912000123'));
  assert.ok(capturedPubWhere.OR.some((c) => c.npwp?.contains === '912000123'));

  // Anti-enumerasi direktori publik: email tidak boleh cocok di mode publik
  const publicDir = await getPublicPublisherDirectory({ search: 'rahasia@cahaya.id' });
  assert.equal(publicDir.items.length, 0);
  const publicDirByName = await getPublicPublisherDirectory({ search: 'Cahaya Abadi' });
  assert.equal(publicDirByName.items.length, 1);
});

test('master-request mendukung pencarian penerbit maupun admin (termasuk PT, telepon, kota)', async (t) => {
  const origFindMany = prisma.masterMushafRequest.findMany;
  const origCount = prisma.masterMushafRequest.count;
  const origGroupBy = prisma.masterMushafRequest.groupBy;
  const capturedWheres = [];

  prisma.masterMushafRequest.count = async () => 0;
  prisma.masterMushafRequest.groupBy = async () => [];
  prisma.masterMushafRequest.findMany = async ({ where }) => {
    capturedWheres.push(where);
    return [];
  };
  t.after(() => {
    prisma.masterMushafRequest.findMany = origFindMany;
    prisma.masterMushafRequest.count = origCount;
    prisma.masterMushafRequest.groupBy = origGroupBy;
  });

  await listPublisherMasterRequests({ id: 'u-1', roles: ['PENERBIT'], publisherId: 'pub-1', publisher: { id: 'pub-1', verification_status: 'VERIFIED' } }, { search: 'PMQ-2026' });
  assert.ok(capturedWheres[0].OR.some((c) => c.request_code?.contains === 'PMQ-2026'));
  assert.ok(capturedWheres[0].OR.some((c) => c.letter_number?.contains === 'PMQ-2026'));

  await listAdminMasterRequests({ search: 'Jakarta Timur' });
  assert.ok(capturedWheres[1].OR.some((c) => c.regency_name?.contains === 'Jakarta Timur'));
  assert.ok(capturedWheres[1].OR.some((c) => c.publisher?.is?.legal_name?.contains === 'Jakarta Timur'));
});
