import { prisma } from '../config/database.js';
import { fail, requireRole } from './workflow-utils.js';

const REPORT_ROLES = ['ADMIN_INTERNAL', 'KEPALA_LPMQ', 'SUPERADMIN'];
const TIME_ZONE = 'Asia/Jakarta';
const ACTIVE_REGISTRATION_EXCLUDED = ['DRAFT', 'COMPLETED', 'CANCELLED'];

const requireReportAccess = (user) => requireRole(user, REPORT_ROLES);

const nextDateOnly = (value) => {
  const [year, month, day] = value.split('-').map(Number);
  const next = new Date(Date.UTC(year, month - 1, day + 1));
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, '0')}-${String(next.getUTCDate()).padStart(2, '0')}`;
};

export const getReportDateRange = ({ from, to } = {}) => {
  if (!from && !to) return null;
  if (!from || !to || from > to) fail(400, 'Tanggal awal dan akhir harus diisi berurutan.');
  return {
    gte: new Date(`${from}T00:00:00+07:00`),
    lt: new Date(`${nextDateOnly(to)}T00:00:00+07:00`),
  };
};

const dateWhere = (field, range) => range ? { [field]: range } : {};

const buildWhere = ({ range, dateFields, status, search, searchConditions }) => {
  const where = {};
  const and = [];
  if (status) where.status = status;
  if (range && dateFields?.length === 1) and.push({ [dateFields[0]]: range });
  if (range && dateFields?.length > 1) {
    and.push({ OR: dateFields.map((field) => ({ [field]: range })) });
  }
  const cleanSearch = typeof search === 'string' ? search.trim() : '';
  if (cleanSearch && searchConditions) and.push({ OR: searchConditions(cleanSearch) });
  if (and.length) where.AND = and;
  return where;
};

const pageResult = (items, total, { page, limit }) => ({
  items,
  pagination: {
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  },
});

const listRows = async (model, where, query, options = {}) => {
  const skip = (query.page - 1) * query.limit;
  const configuredOrderBy = options.orderBy || { created_at: 'desc' };
  const orderBy = [
    ...(Array.isArray(configuredOrderBy) ? configuredOrderBy : [configuredOrderBy]),
    { id: 'asc' },
  ];
  const [total, rows] = await Promise.all([
    query.skipCount ? Promise.resolve(null) : model.count({ where }),
    model.findMany({
      where,
      skip,
      take: query.limit,
      orderBy,
      ...(options.select ? { select: options.select } : {}),
      ...(options.include ? { include: options.include } : {}),
    }),
  ]);
  return pageResult(options.map ? rows.map(options.map) : rows, total ?? 0, query);
};

export const getDashboardSummary = async (filters, user) => {
  requireReportAccess(user);
  const range = getReportDateRange(filters);
  const [
    publisherProfiles,
    registrations,
    registrationsInProgress,
    verificationResults,
    verifiedPayments,
    pentashihAssignments,
    issuedStt,
    exemplarReceipts,
  ] = await prisma.$transaction([
    prisma.publisher.count({ where: dateWhere('created_at', range) }),
    prisma.registration.count({ where: dateWhere('created_at', range) }),
    prisma.registration.count({
      where: {
        ...dateWhere('created_at', range),
        status: { notIn: ACTIVE_REGISTRATION_EXCLUDED },
      },
    }),
    prisma.verificationAssignment.count({
      where: {
        ...dateWhere('assigned_at', range),
        decision: { not: null },
      },
    }),
    prisma.paymentRecord.count({
      where: {
        ...dateWhere('verified_at', range),
        status: 'VERIFIED',
      },
    }),
    prisma.assignment.count({ where: dateWhere('created_at', range) }),
    prisma.officialDocument.count({
      where: {
        ...dateWhere('issued_at', range),
        document_type: 'SURAT_TANDA_TASHIH',
        status: 'ISSUED',
      },
    }),
    prisma.documentationItem.count({
      where: {
        ...dateWhere('checked_at', range),
        item_type: 'PHYSICAL_EXEMPLAR_RECEIVED',
        status: 'RECEIVED',
        quantity_actual: { gte: 5 },
      },
    }),
  ]);

  return {
    generated_at: new Date().toISOString(),
    period: { from: filters.from || null, to: filters.to || null, time_zone: TIME_ZONE },
    summary: {
      publisher_profiles: publisherProfiles,
      registrations,
      registrations_in_progress: registrationsInProgress,
      verification_results: verificationResults,
      verified_payments: verifiedPayments,
      pentashih_assignments: pentashihAssignments,
      issued_stt: issuedStt,
      exemplar_receipts: exemplarReceipts,
    },
    definitions: {
      publisher_profiles: 'Profil Publisher dibuat pada periode terpilih.',
      registrations: 'Registration dibuat pada periode terpilih; dihitung unik per registrasi.',
      registrations_in_progress: 'Registrasi dibuat pada periode terpilih dan status terkini bukan DRAFT, COMPLETED, atau CANCELLED.',
      verification_results: 'Baris VerificationAssignment yang dibuat pada periode terpilih dan memiliki keputusan; seluruh riwayat penugasan dihitung.',
      verified_payments: 'PaymentRecord berstatus terkini VERIFIED dengan verified_at pada periode terpilih.',
      pentashih_assignments: 'Jumlah baris Assignment yang dibuat pada periode terpilih, termasuk status REVOKED.',
      issued_stt: 'OfficialDocument jenis SURAT_TANDA_TASHIH berstatus ISSUED dengan issued_at pada periode terpilih.',
      exemplar_receipts: 'Baris DocumentationItem terkonfirmasi RECEIVED dengan quantity_actual minimal 5 dan checked_at pada periode terpilih.',
    },
  };
};

export const listPublisherRegistrations = async (query, user) => {
  requireReportAccess(user);
  const where = buildWhere({
    range: getReportDateRange(query),
    dateFields: ['created_at'],
    status: query.status,
    search: query.search,
    searchConditions: (search) => [
      { registration_code: { contains: search } },
      { name: { contains: search } },
    ],
  });
  return listRows(prisma.publisherRegistration, where, query, {
    orderBy: { created_at: 'desc' },
    select: {
      id: true,
      registration_code: true,
      name: true,
      created_at: true,
      status: true,
      decided_at: true,
      decided_by: { select: { name: true } },
    },
    map: (row) => ({
      id: row.id,
      registration_code: row.registration_code,
      publisher_name: row.name,
      created_at: row.created_at,
      status: row.status,
      decided_at: row.decided_at,
      decided_by_name: row.decided_by?.name || null,
    }),
  });
};

export const listRegistrations = async (query, user) => {
  requireReportAccess(user);
  const where = buildWhere({
    range: getReportDateRange(query),
    dateFields: ['created_at'],
    status: query.status,
    search: query.search,
    searchConditions: (search) => [
      { registration_no: { contains: search } },
      { title: { contains: search } },
      { publisher: { legal_name: { contains: search } } },
      { service_type: { name: { contains: search } } },
    ],
  });
  return listRows(prisma.registration, where, query, {
    orderBy: { created_at: 'desc' },
    select: {
      id: true,
      registration_no: true,
      title: true,
      created_at: true,
      status: true,
      fee_sla_snapshot: true,
      publisher: { select: { legal_name: true } },
      service_type: { select: { name: true } },
      _count: { select: { manuscripts: true } },
      status_histories: {
        orderBy: { changed_at: 'desc' },
        take: 1,
        select: { changed_at: true },
      },
    },
    map: (row) => ({
      id: row.id,
      registration_no: row.registration_no,
      title: row.title,
      publisher_name: row.publisher.legal_name,
      service_type: row.fee_sla_snapshot?.layanan_display || row.service_type.name,
      manuscript_count: row._count.manuscripts,
      created_at: row.created_at,
      status: row.status,
      last_status_changed_at: row.status_histories[0]?.changed_at || null,
    }),
  });
};

export const listVerificationAssignments = async (query, user) => {
  requireReportAccess(user);
  const where = buildWhere({
    range: getReportDateRange(query),
    dateFields: ['assigned_at'],
    status: query.status,
    search: query.search,
    searchConditions: (search) => [
      { registration: { registration_no: { contains: search } } },
      { registration: { publisher: { legal_name: { contains: search } } } },
      { verifier: { name: { contains: search } } },
    ],
  });
  return listRows(prisma.verificationAssignment, where, query, {
    orderBy: { assigned_at: 'desc' },
    select: {
      id: true,
      assigned_at: true,
      started_at: true,
      review_submitted_at: true,
      completed_at: true,
      decision: true,
      status: true,
      registration: {
        select: {
          registration_no: true,
          publisher: { select: { legal_name: true } },
        },
      },
      verifier: { select: { name: true } },
    },
    map: (row) => ({
      id: row.id,
      registration_no: row.registration.registration_no,
      publisher_name: row.registration.publisher.legal_name,
      verifier_name: row.verifier.name,
      assigned_at: row.assigned_at,
      started_at: row.started_at,
      review_submitted_at: row.review_submitted_at,
      completed_at: row.completed_at,
      decision: row.decision,
      status: row.status,
    }),
  });
};

export const listPaymentRecords = async (query, user) => {
  requireReportAccess(user);
  const where = buildWhere({
    range: getReportDateRange(query),
    dateFields: ['created_at', 'paid_at', 'verified_at'],
    status: query.status,
    search: query.search,
    searchConditions: (search) => [
      { billing_no: { contains: search } },
      { registration: { registration_no: { contains: search } } },
      { registration: { publisher: { legal_name: { contains: search } } } },
    ],
  });
  return listRows(prisma.paymentRecord, where, query, {
    orderBy: { created_at: 'desc' },
    select: {
      id: true,
      billing_no: true,
      amount: true,
      status: true,
      paid_at: true,
      verified_at: true,
      rejection_reason: true,
      registration: {
        select: {
          registration_no: true,
          publisher: { select: { legal_name: true } },
        },
      },
    },
    map: (row) => ({
      id: row.id,
      registration_no: row.registration.registration_no,
      publisher_name: row.registration.publisher.legal_name,
      billing_no: row.billing_no,
      amount: row.amount,
      paid_at: row.paid_at,
      verified_at: row.verified_at,
      status: row.status,
      rejection_reason: row.rejection_reason,
    }),
  });
};

const assignmentSearchConditions = (search) => [
  { registration: { registration_no: { contains: search } } },
  { registration: { publisher: { legal_name: { contains: search } } } },
  { assignee: { name: { contains: search } } },
  { team: { name: { contains: search } } },
];

const listAssignmentRows = async (query, user, stage) => {
  requireReportAccess(user);
  const range = getReportDateRange(query);
  const where = buildWhere({
    range,
    dateFields: ['created_at'],
    status: query.status,
    search: query.search,
    searchConditions: assignmentSearchConditions,
  });
  where.stage = stage;

  const result = await listRows(prisma.assignment, where, query, {
    orderBy: { created_at: 'desc' },
    select: {
      id: true,
      registration_id: true,
      stage: true,
      iteration: true,
      status: true,
      created_at: true,
      assignee: { select: { name: true } },
      team: { select: { name: true } },
      registration: {
        select: {
          registration_no: true,
          publisher: { select: { legal_name: true } },
          publisher_revision_recaps: {
            orderBy: { round_number: 'desc' },
            select: { round_number: true, revision_kind: true, created_at: true },
          },
        },
      },
      reviews: {
        orderBy: { completed_at: 'desc' },
        take: 1,
        select: { result: true, notes: true, recap_scope: true, completed_at: true },
      },
    },
    map: (row) => ({
      id: row.id,
      registration_id: row.registration_id,
      registration_no: row.registration.registration_no,
      publisher_name: row.registration.publisher.legal_name,
      pentashih_name: row.assignee.name,
      team_name: row.team?.name || null,
      stage: row.stage,
      iteration: row.iteration,
      status: row.status,
      assigned_at: row.created_at,
      review_result: row.reviews[0]?.result || null,
      review_notes: row.reviews[0]?.notes || null,
      review_scope: row.reviews[0]?.recap_scope || null,
      review_completed_at: row.reviews[0]?.completed_at || null,
      revision_recap: row.registration.publisher_revision_recaps.find((recap) => recap.round_number === row.iteration) || null,
    }),
  });

  if (stage !== 'REVISION' || result.items.length === 0) return result;

  const registrationIds = [...new Set(result.items.map((row) => row.registration_id))];
  const revisionRequests = await prisma.statusHistory.findMany({
    where: {
      registration_id: { in: registrationIds },
      to_status: 'REVISION_REQUIRED',
    },
    select: { registration_id: true, changed_at: true },
    orderBy: { changed_at: 'desc' },
  });

  return {
    ...result,
    items: result.items.map((row) => {
      const request = revisionRequests.find((history) =>
        history.registration_id === row.registration_id
        && history.changed_at <= row.assigned_at
      );
      return {
        ...row,
        revision_round: row.iteration,
        revision_kind: row.revision_recap?.revision_kind || null,
        revision_requested_at: request?.changed_at || null,
        resubmitted_at: row.revision_recap?.created_at || null,
      };
    }),
  };
};

export const listInitialAssignments = (query, user) => listAssignmentRows(query, user, 'INITIAL');
export const listRevisionAssignments = (query, user) => listAssignmentRows(query, user, 'REVISION');
export const listDummyAssignments = (query, user) => listAssignmentRows(query, user, 'DUMMY');

export const listPentashihPerformance = async (query, user) => {
  requireReportAccess(user);
  const range = getReportDateRange(query);
  const where = buildWhere({
    range,
    dateFields: ['created_at'],
    status: query.status,
    search: query.search,
    searchConditions: assignmentSearchConditions,
  });
  const userWhere = { assignments: { some: where } };
  const [total, users] = await Promise.all([
    query.skipCount ? Promise.resolve(null) : prisma.user.count({ where: userWhere }),
    prisma.user.findMany({
      where: userWhere,
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      select: { id: true, name: true },
    }),
  ]);
  if (users.length === 0) return pageResult([], total ?? 0, query);

  const assigneeIds = users.map((row) => row.id);

  const [statusGroups, reviewGroups] = await Promise.all([
    prisma.assignment.groupBy({
      by: ['assignee_id', 'status'],
      where: { ...where, assignee_id: { in: assigneeIds } },
      _count: { _all: true },
    }),
    prisma.assignment.groupBy({
      by: ['assignee_id'],
      where: {
        ...where,
        assignee_id: { in: assigneeIds },
        reviews: { some: { recap_scope: 'SELF' } },
      },
      _count: { _all: true },
    }),
  ]);

  const countsByAssignee = new Map();
  for (const group of statusGroups) {
    const counts = countsByAssignee.get(group.assignee_id) || {
      total: 0,
      assigned: 0,
      in_progress: 0,
      completed: 0,
      overdue: 0,
      revoked: 0,
    };
    counts.total += group._count._all;
    const statusKey = {
      ASSIGNED: 'assigned',
      IN_PROGRESS: 'in_progress',
      COMPLETED: 'completed',
      OVERDUE: 'overdue',
      REVOKED: 'revoked',
    }[group.status];
    if (statusKey) counts[statusKey] = group._count._all;
    countsByAssignee.set(group.assignee_id, counts);
  }

  const reviewCountByAssignee = new Map(reviewGroups.map((group) => [group.assignee_id, group._count._all]));
  const items = users.map((row) => ({
    assignee_id: row.id,
    pentashih_name: row.name,
    total: countsByAssignee.get(row.id)?.total || 0,
    assigned: countsByAssignee.get(row.id)?.assigned || 0,
    in_progress: countsByAssignee.get(row.id)?.in_progress || 0,
    completed: countsByAssignee.get(row.id)?.completed || 0,
    overdue: countsByAssignee.get(row.id)?.overdue || 0,
    revoked: countsByAssignee.get(row.id)?.revoked || 0,
    individual_review_count: reviewCountByAssignee.get(row.id) || 0,
  }));
  return pageResult(items, total ?? 0, query);
};

export const listPentashihAssignments = async (query, user) => {
  requireReportAccess(user);
  const where = buildWhere({
    range: getReportDateRange(query),
    dateFields: ['created_at'],
    status: query.status,
    search: query.search,
    searchConditions: assignmentSearchConditions,
  });
  return listRows(prisma.assignment, where, query, {
    orderBy: { created_at: 'desc' },
    select: {
      id: true,
      stage: true,
      status: true,
      created_at: true,
      assignee: { select: { name: true } },
      team: { select: { name: true } },
      registration: {
        select: {
          registration_no: true,
          publisher: { select: { legal_name: true } },
        },
      },
      reviews: {
        orderBy: { completed_at: 'desc' },
        take: 1,
        select: { result: true, completed_at: true, recap_scope: true },
      },
    },
    map: (row) => ({
      id: row.id,
      pentashih_name: row.assignee.name,
      registration_no: row.registration.registration_no,
      publisher_name: row.registration.publisher.legal_name,
      stage: row.stage,
      team_name: row.team?.name || null,
      assigned_at: row.created_at,
      review_completed_at: row.reviews[0]?.completed_at || null,
      status: row.status,
      review_result: row.reviews[0]?.result || null,
      review_scope: row.reviews[0]?.recap_scope || null,
    }),
  });
};

export const listOfficialDocuments = async (query, user) => {
  requireReportAccess(user);
  const where = buildWhere({
    range: getReportDateRange(query),
    dateFields: ['created_at', 'issued_at'],
    status: query.status,
    search: query.search,
    searchConditions: (search) => [
      { document_no: { contains: search } },
      { registration: { registration_no: { contains: search } } },
      { registration: { publisher: { legal_name: { contains: search } } } },
    ],
  });
  where.document_type = 'SURAT_TANDA_TASHIH';
  return listRows(prisma.officialDocument, where, query, {
    orderBy: { created_at: 'desc' },
    select: {
      id: true,
      document_no: true,
      version: true,
      issued_at: true,
      valid_until: true,
      status: true,
      registration: {
        select: {
          registration_no: true,
          publisher: { select: { legal_name: true } },
        },
      },
      signatories: {
        where: { signing_status: 'SIGNED' },
        orderBy: { signed_at: 'asc' },
        select: { name_position_snapshot: true, signed_at: true },
      },
    },
    map: (row) => ({
      id: row.id,
      document_no: row.document_no,
      registration_no: row.registration.registration_no,
      publisher_name: row.registration.publisher.legal_name,
      version: row.version,
      issued_at: row.issued_at,
      valid_until: row.valid_until,
      status: row.status,
      signatories: row.signatories.map((signatory) => signatory.name_position_snapshot),
    }),
  });
};

export const listPhysicalExemplarReceipts = async (query, user) => {
  requireReportAccess(user);
  const where = buildWhere({
    range: getReportDateRange(query),
    dateFields: ['checked_at'],
    status: query.status,
    search: query.search,
    searchConditions: (search) => [
      { registration: { registration_no: { contains: search } } },
      { registration: { publisher: { legal_name: { contains: search } } } },
    ],
  });
  where.item_type = 'PHYSICAL_EXEMPLAR_RECEIVED';
  const result = await listRows(prisma.documentationItem, where, query, {
    orderBy: [{ checked_at: 'desc' }, { registration_id: 'asc' }],
    select: {
      id: true,
      quantity_target: true,
      quantity_actual: true,
      checked_at: true,
      checked_by: true,
      status: true,
      registration: {
        select: {
          registration_no: true,
          publisher: { select: { legal_name: true } },
        },
      },
    },
    map: (row) => ({
      id: row.id,
      registration_no: row.registration.registration_no,
      publisher_name: row.registration.publisher.legal_name,
      quantity_target: row.quantity_target,
      quantity_actual: row.quantity_actual,
      checked_at: row.checked_at,
      checked_by_id: row.checked_by,
      status: row.status,
    }),
  });
  const checkerIds = [...new Set(result.items.map((row) => row.checked_by_id).filter(Boolean))];
  if (!checkerIds.length) {
    return { ...result, items: result.items.map(({ checked_by_id, ...row }) => ({ ...row, checked_by_name: null })) };
  }

  const checkers = await prisma.user.findMany({
    where: { id: { in: checkerIds } },
    select: { id: true, name: true },
  });
  const checkerNames = new Map(checkers.map((row) => [row.id, row.name]));
  return {
    ...result,
    items: result.items.map(({ checked_by_id, ...row }) => ({
      ...row,
      checked_by_name: checkerNames.get(checked_by_id) || null,
    })),
  };
};
