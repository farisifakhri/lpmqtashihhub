import { prisma } from '../config/database.js';
import { getReportDateRange } from './dashboard-report.service.js';
import { fail, requireRole } from './workflow-utils.js';

const REPORT_ROLES = ['ADMIN_INTERNAL', 'KEPALA_LPMQ', 'SUPERADMIN'];
const TIME_ZONE = 'Asia/Jakarta';
const ACTIVE_SUPERVISION_STATUSES = ['DIAJUKAN', 'DISETUJUI', 'BERLANGSUNG', 'MENUNGGU_LAPORAN'];

const requireReportAccess = (user) => requireRole(user, REPORT_ROLES);

export const getDateOnlyRange = ({ from, to } = {}) => {
  if (!from && !to) return null;
  if (!from || !to || from > to) fail(400, 'Tanggal awal dan akhir harus diisi berurutan.');
  return {
    gte: new Date(`${from}T00:00:00.000Z`),
    lte: new Date(`${to}T00:00:00.000Z`),
  };
};

const dateWhere = (field, range) => (range ? { [field]: range } : {});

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

const cleanSearchOf = (query) => (typeof query.search === 'string' ? query.search.trim() : '');

// ---------------------------------------------------------------------------
// Dashboard Laporan Pembinaan
// ---------------------------------------------------------------------------
export const getCoachingReportSummary = async (filters, user) => {
  requireReportAccess(user);
  const activityRange = getDateOnlyRange(filters);
  const activityWhere = { kind: 'PEMBINAAN', ...dateWhere('starts_on', activityRange) };
  const participantWhere = { activity: activityWhere };

  const [
    totalActivities,
    activeActivities,
    completedActivities,
    totalParticipants,
    attendedParticipants,
    scoreAgg,
    activeMaterials,
  ] = await Promise.all([
    prisma.supervisionActivity.count({ where: activityWhere }),
    prisma.supervisionActivity.count({
      where: { ...activityWhere, status: { in: ACTIVE_SUPERVISION_STATUSES } },
    }),
    prisma.supervisionActivity.count({ where: { ...activityWhere, status: 'SELESAI' } }),
    prisma.supervisionParticipant.count({ where: participantWhere }),
    prisma.supervisionParticipant.count({ where: { ...participantWhere, attendance: 'HADIR' } }),
    prisma.supervisionParticipant.aggregate({
      where: participantWhere,
      _avg: { pre_score: true, post_score: true },
      _count: { pre_score: true, post_score: true },
    }),
    prisma.coachingMaterial.count({
      where: { status: 'BERLAKU', ...dateWhere('valid_from', activityRange) },
    }),
  ]);

  const avgPre = scoreAgg?._count?.pre_score > 0 && scoreAgg?._avg?.pre_score != null
    ? Number(Number(scoreAgg._avg.pre_score).toFixed(1))
    : null;
  const avgPost = scoreAgg?._count?.post_score > 0 && scoreAgg?._avg?.post_score != null
    ? Number(Number(scoreAgg._avg.post_score).toFixed(1))
    : null;

  return {
    generated_at: new Date().toISOString(),
    period: { from: filters.from || null, to: filters.to || null, time_zone: TIME_ZONE },
    summary: {
      total_activities: totalActivities,
      active_activities: activeActivities,
      completed_activities: completedActivities,
      total_participants: totalParticipants,
      attended_participants: attendedParticipants,
      avg_pre_score: avgPre,
      avg_post_score: avgPost,
      active_materials: activeMaterials,
    },
  };
};

export const listCoachingActivities = async (query, user) => {
  requireReportAccess(user);
  const range = getDateOnlyRange(query);
  const cleanSearch = cleanSearchOf(query);
  const where = {
    kind: 'PEMBINAAN',
    ...(query.status ? { status: query.status } : {}),
    ...dateWhere('starts_on', range),
    ...(cleanSearch ? {
      OR: [
        { activity_no: { contains: cleanSearch } },
        { title: { contains: cleanSearch } },
        { province: { contains: cleanSearch } },
        { location: { contains: cleanSearch } },
        { members: { some: { user: { name: { contains: cleanSearch } } } } },
        { participants: { some: { name: { contains: cleanSearch } } } },
      ],
    } : {}),
  };

  return listRows(prisma.supervisionActivity, where, query, {
    orderBy: [{ starts_on: 'desc' }, { created_at: 'desc' }],
    select: {
      id: true,
      activity_no: true,
      title: true,
      coaching_type: true,
      method: true,
      scale: true,
      province: true,
      starts_on: true,
      ends_on: true,
      status: true,
      members: { where: { role: 'KETUA' }, select: { user: { select: { name: true } } } },
      participants: { select: { attendance: true } },
    },
    map: (row) => ({
      id: row.id,
      activity_no: row.activity_no,
      title: row.title,
      coaching_type: row.coaching_type,
      method: row.method,
      scale: row.scale,
      province: row.province,
      starts_on: row.starts_on,
      ends_on: row.ends_on,
      lead_name: row.members[0]?.user?.name || null,
      participant_count: row.participants.length,
      attended_count: row.participants.filter((p) => p.attendance === 'HADIR').length,
      status: row.status,
    }),
  });
};

export const listCoachingParticipants = async (query, user) => {
  requireReportAccess(user);
  const range = getDateOnlyRange(query);
  const cleanSearch = cleanSearchOf(query);
  const where = {
    activity: {
      kind: 'PEMBINAAN',
      ...dateWhere('starts_on', range),
    },
    ...(query.status ? { attendance: query.status } : {}),
    ...(cleanSearch ? {
      OR: [
        { name: { contains: cleanSearch } },
        { publisher: { legal_name: { contains: cleanSearch } } },
        { user: { name: { contains: cleanSearch } } },
        { activity: { activity_no: { contains: cleanSearch } } },
        { activity: { title: { contains: cleanSearch } } },
      ],
    } : {}),
  };

  return listRows(prisma.supervisionParticipant, where, query, {
    orderBy: [{ activity: { starts_on: 'desc' } }, { created_at: 'desc' }],
    select: {
      id: true,
      publisher_id: true,
      name: true,
      attendance: true,
      pre_score: true,
      post_score: true,
      activity: { select: { activity_no: true, title: true, starts_on: true } },
      publisher: { select: { legal_name: true } },
      user: { select: { name: true } },
    },
    map: (row) => {
      const hasDelta = row.pre_score !== null && row.pre_score !== undefined
        && row.post_score !== null && row.post_score !== undefined;
      return {
        id: row.id,
        activity_no: row.activity.activity_no,
        activity_title: row.activity.title,
        participant_name: row.publisher?.legal_name || row.user?.name || row.name,
        participant_kind: row.publisher_id ? 'Penerbit' : 'Pentashih',
        starts_on: row.activity.starts_on,
        attendance: row.attendance,
        pre_score: row.pre_score,
        post_score: row.post_score,
        score_delta: hasDelta ? row.post_score - row.pre_score : null,
      };
    },
  });
};

export const listCoachingMaterials = async (query, user) => {
  requireReportAccess(user);
  const range = getDateOnlyRange(query);
  const cleanSearch = cleanSearchOf(query);
  const where = {
    ...(query.status ? { status: query.status } : {}),
    ...dateWhere('valid_from', range),
    ...(cleanSearch ? {
      OR: [
        { title: { contains: cleanSearch } },
        { created_by: { name: { contains: cleanSearch } } },
      ],
    } : {}),
  };

  return listRows(prisma.coachingMaterial, where, query, {
    orderBy: [{ valid_from: 'desc' }, { version: 'desc' }],
    select: {
      id: true,
      title: true,
      version: true,
      valid_from: true,
      valid_until: true,
      status: true,
      created_by: { select: { name: true } },
      _count: { select: { activities: true } },
    },
    map: (row) => ({
      id: row.id,
      title: row.title,
      version: row.version,
      created_by_name: row.created_by?.name || null,
      valid_from: row.valid_from,
      valid_until: row.valid_until,
      usage_count: row._count.activities,
      status: row.status,
    }),
  });
};

// ---------------------------------------------------------------------------
// Dashboard Laporan Pengawasan
// ---------------------------------------------------------------------------
export const getSupervisionReportSummary = async (filters, user) => {
  requireReportAccess(user);
  const dateOnlyRange = getDateOnlyRange(filters);
  const dateTimeRange = getReportDateRange(filters);
  const activityWhere = { kind: 'PENGAWASAN', ...dateWhere('starts_on', dateOnlyRange) };
  const inspectionWhere = dateWhere('inspected_at', dateTimeRange);
  const inventoryWhere = dateWhere('created_at', dateTimeRange);
  const findingWhere = dateWhere('created_at', dateTimeRange);
  const sanctionWhere = dateWhere('created_at', dateTimeRange);

  const [
    totalActivities,
    completedActivities,
    totalInspections,
    mushafInventoried,
    totalFindings,
    openFindings,
    criticalFindings,
    noResponseFindings,
    proposedSanctions,
    approvedSanctions,
  ] = await Promise.all([
    prisma.supervisionActivity.count({ where: activityWhere }),
    prisma.supervisionActivity.count({ where: { ...activityWhere, status: 'SELESAI' } }),
    prisma.inspection.count({ where: inspectionWhere }),
    prisma.mushafInventory.count({ where: inventoryWhere }),
    prisma.finding.count({ where: findingWhere }),
    prisma.finding.count({ where: { ...findingWhere, status: { not: 'DITUTUP' } } }),
    prisma.finding.count({ where: { ...findingWhere, severity: 'KRITIS' } }),
    prisma.finding.count({ where: { ...findingWhere, no_response: true } }),
    prisma.sanctionRecommendation.count({ where: sanctionWhere }),
    prisma.sanctionRecommendation.count({ where: { ...sanctionWhere, decision: 'DISETUJUI' } }),
  ]);

  return {
    generated_at: new Date().toISOString(),
    period: { from: filters.from || null, to: filters.to || null, time_zone: TIME_ZONE },
    summary: {
      total_activities: totalActivities,
      completed_activities: completedActivities,
      total_inspections: totalInspections,
      mushaf_inventoried: mushafInventoried,
      total_findings: totalFindings,
      open_findings: openFindings,
      critical_findings: criticalFindings,
      no_response_findings: noResponseFindings,
      proposed_sanctions: proposedSanctions,
      approved_sanctions: approvedSanctions,
    },
  };
};

export const listSupervisionActivities = async (query, user) => {
  requireReportAccess(user);
  const range = getDateOnlyRange(query);
  const cleanSearch = cleanSearchOf(query);
  const where = {
    kind: 'PENGAWASAN',
    ...(query.status ? { status: query.status } : {}),
    ...dateWhere('starts_on', range),
    ...(cleanSearch ? {
      OR: [
        { activity_no: { contains: cleanSearch } },
        { title: { contains: cleanSearch } },
        { province: { contains: cleanSearch } },
        { location: { contains: cleanSearch } },
        { members: { some: { user: { name: { contains: cleanSearch } } } } },
      ],
    } : {}),
  };

  return listRows(prisma.supervisionActivity, where, query, {
    orderBy: [{ starts_on: 'desc' }, { created_at: 'desc' }],
    select: {
      id: true,
      activity_no: true,
      title: true,
      object_type: true,
      scale: true,
      province: true,
      starts_on: true,
      ends_on: true,
      status: true,
      members: { where: { role: 'KETUA' }, select: { user: { select: { name: true } } } },
      _count: { select: { inspections: true } },
    },
    map: (row) => ({
      id: row.id,
      activity_no: row.activity_no,
      title: row.title,
      object_type: row.object_type,
      scale: row.scale,
      province: row.province,
      starts_on: row.starts_on,
      ends_on: row.ends_on,
      lead_name: row.members[0]?.user?.name || null,
      inspection_count: row._count.inspections,
      status: row.status,
    }),
  });
};

export const listSupervisionInspections = async (query, user) => {
  requireReportAccess(user);
  const range = getReportDateRange(query);
  const cleanSearch = cleanSearchOf(query);
  const where = {
    ...dateWhere('inspected_at', range),
    ...(cleanSearch ? {
      OR: [
        { place: { contains: cleanSearch } },
        { province: { contains: cleanSearch } },
        { activity: { activity_no: { contains: cleanSearch } } },
        { mushaf: { title: { contains: cleanSearch } } },
        { mushaf: { publisher_name: { contains: cleanSearch } } },
        { mushaf: { publisher: { legal_name: { contains: cleanSearch } } } },
        { inspector: { name: { contains: cleanSearch } } },
      ],
    } : {}),
  };

  return listRows(prisma.inspection, where, query, {
    orderBy: { inspected_at: 'desc' },
    select: {
      id: true,
      place: true,
      province: true,
      inspected_at: true,
      activity: { select: { activity_no: true } },
      mushaf: { select: { title: true, publisher_name: true, origin: true, publisher: { select: { legal_name: true } } } },
      inspector: { select: { name: true } },
      _count: { select: { findings: true } },
    },
    map: (row) => ({
      id: row.id,
      activity_no: row.activity?.activity_no || null,
      mushaf_title: row.mushaf?.title || null,
      publisher_name: row.mushaf?.publisher?.legal_name || row.mushaf?.publisher_name || null,
      origin: row.mushaf?.origin || null,
      place: row.place,
      province: row.province,
      inspector_name: row.inspector?.name || null,
      inspected_at: row.inspected_at,
      finding_count: row._count.findings,
    }),
  });
};

export const listSupervisionFindings = async (query, user) => {
  requireReportAccess(user);
  const range = getReportDateRange(query);
  const cleanSearch = cleanSearchOf(query);
  const where = {
    ...(query.status ? { status: query.status } : {}),
    ...dateWhere('created_at', range),
    ...(cleanSearch ? {
      OR: [
        { finding_no: { contains: cleanSearch } },
        { error_type: { contains: cleanSearch } },
        { mushaf: { title: { contains: cleanSearch } } },
        { mushaf: { publisher_name: { contains: cleanSearch } } },
        { publisher: { legal_name: { contains: cleanSearch } } },
        { inspection: { province: { contains: cleanSearch } } },
      ],
    } : {}),
  };

  return listRows(prisma.finding, where, query, {
    orderBy: { created_at: 'desc' },
    select: {
      id: true,
      finding_no: true,
      error_type: true,
      severity: true,
      status: true,
      created_at: true,
      due_on: true,
      no_response: true,
      mushaf: { select: { title: true, publisher_name: true } },
      publisher: { select: { legal_name: true } },
      inspection: { select: { province: true } },
    },
    map: (row) => ({
      id: row.id,
      finding_no: row.finding_no,
      publisher_name: row.publisher?.legal_name || row.mushaf?.publisher_name || null,
      mushaf_title: row.mushaf?.title || null,
      error_type: row.error_type,
      severity: row.severity,
      province: row.inspection?.province || null,
      created_at: row.created_at,
      due_on: row.due_on,
      no_response_label: row.no_response
        ? 'Tidak menanggapi'
        : row.status === 'MENUNGGU_PENERBIT'
          ? 'Menunggu tanggapan'
          : 'Normal',
      status: row.status,
    }),
  });
};

export const listSupervisionSanctions = async (query, user) => {
  requireReportAccess(user);
  const range = getReportDateRange(query);
  const cleanSearch = cleanSearchOf(query);
  const where = {
    ...(query.status ? { decision: query.status } : {}),
    ...dateWhere('created_at', range),
    ...(cleanSearch ? {
      OR: [
        { finding: { finding_no: { contains: cleanSearch } } },
        { finding: { mushaf: { title: { contains: cleanSearch } } } },
        { finding: { mushaf: { publisher_name: { contains: cleanSearch } } } },
        { finding: { publisher: { legal_name: { contains: cleanSearch } } } },
        { proposed_by: { name: { contains: cleanSearch } } },
        { decided_by: { name: { contains: cleanSearch } } },
      ],
    } : {}),
  };

  return listRows(prisma.sanctionRecommendation, where, query, {
    orderBy: { created_at: 'desc' },
    select: {
      id: true,
      form: true,
      decision: true,
      created_at: true,
      decided_at: true,
      finding: {
        select: {
          finding_no: true,
          mushaf: { select: { title: true, publisher_name: true } },
          publisher: { select: { legal_name: true } },
        },
      },
      proposed_by: { select: { name: true } },
      decided_by: { select: { name: true } },
    },
    map: (row) => ({
      id: row.id,
      finding_no: row.finding?.finding_no || null,
      publisher_name: row.finding?.publisher?.legal_name || row.finding?.mushaf?.publisher_name || null,
      mushaf_title: row.finding?.mushaf?.title || null,
      form: row.form,
      proposed_by_name: row.proposed_by?.name || null,
      created_at: row.created_at,
      decision: row.decision,
      decided_by_name: row.decided_by?.name || null,
      decided_at: row.decided_at,
    }),
  });
};

export const listSupervisionInventory = async (query, user) => {
  requireReportAccess(user);
  const range = getReportDateRange(query);
  const cleanSearch = cleanSearchOf(query);
  const where = {
    ...(query.status ? { origin: query.status } : {}),
    ...dateWhere('created_at', range),
    ...(cleanSearch ? {
      OR: [
        { title: { contains: cleanSearch } },
        { publisher_name: { contains: cleanSearch } },
        { publisher: { legal_name: { contains: cleanSearch } } },
        { stt_number: { contains: cleanSearch } },
      ],
    } : {}),
  };

  return listRows(prisma.mushafInventory, where, query, {
    orderBy: { created_at: 'desc' },
    select: {
      id: true,
      title: true,
      publisher_name: true,
      origin: true,
      stt_number: true,
      print_year: true,
      created_at: true,
      publisher: { select: { legal_name: true } },
      _count: { select: { inspections: true, findings: true } },
    },
    map: (row) => ({
      id: row.id,
      title: row.title,
      publisher_name: row.publisher?.legal_name || row.publisher_name,
      origin: row.origin,
      stt_number: row.stt_number,
      print_year: row.print_year,
      inspection_count: row._count.inspections,
      finding_count: row._count.findings,
      created_at: row.created_at,
    }),
  });
};
