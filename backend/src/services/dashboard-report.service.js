import { prisma } from '../config/database.js';
import { fail, requireRole } from './workflow-utils.js';
import { ACCOUNT_SLA_DAYS, computeAccountSla, workingCalendar } from './sla.service.js';
import { MINUTES_PER_WORKDAY, slaRatio, workMinutesBetween } from './work-minutes.js';

const REPORT_ROLES = ['ADMIN_INTERNAL', 'KEPALA_LPMQ', 'SUPERADMIN'];
const TIME_ZONE = 'Asia/Jakarta';
const ACTIVE_REGISTRATION_EXCLUDED = ['DRAFT', 'COMPLETED', 'CANCELLED'];
const PENTASHIH_STAGES = ['INITIAL', 'REVISION', 'DUMMY'];
const STAGE_SLA_KEYS = {
  INITIAL: { snapshot: 'sla_initial_days', serviceType: 'duration_initial' },
  REVISION: { snapshot: 'sla_revision_days', serviceType: 'duration_revision' },
  DUMMY: { snapshot: 'sla_dummy_days', serviceType: 'duration_dummy' },
};
const SLA_DETAIL_CATEGORIES = ['publisher_verification', 'master_physical', 'initial', 'revision', 'dummy'];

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
    issuedSttDocuments,
    pnbpReceived,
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
    prisma.registration.count({
      where: {
        official_documents: {
          some: {
            ...dateWhere('issued_at', range),
            document_type: 'SURAT_TANDA_TASHIH',
            status: 'ISSUED',
          },
        },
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
    prisma.officialDocument.findMany({
      where: { ...dateWhere('issued_at', range), document_type: 'SURAT_TANDA_TASHIH', status: 'ISSUED' },
      select: { content_snapshot: true },
    }),
    prisma.paymentRecord.aggregate({
      where: { ...dateWhere('verified_at', range), status: 'VERIFIED' },
      _sum: { amount: true },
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
      issued_stt_volumes: issuedSttDocuments.reduce((total, doc) => total + (sttVolumesOf(doc.content_snapshot).length || 1), 0),
      pnbp_received: Number(pnbpReceived._sum.amount || 0),
    },
    definitions: {
      publisher_profiles: 'Profil Publisher dibuat pada periode terpilih.',
      registrations: 'Registration dibuat pada periode terpilih; dihitung unik per registrasi.',
      registrations_in_progress: 'Registrasi dibuat pada periode terpilih dan status terkini bukan DRAFT, COMPLETED, atau CANCELLED.',
      verification_results: 'Baris VerificationAssignment yang dibuat pada periode terpilih dan memiliki keputusan; seluruh riwayat penugasan dihitung.',
      verified_payments: 'PaymentRecord berstatus terkini VERIFIED dengan verified_at pada periode terpilih.',
      pentashih_assignments: 'Jumlah baris Assignment yang dibuat pada periode terpilih, termasuk status REVOKED.',
      issued_stt: 'Jumlah pendaftaran mushaf unik yang memiliki STT berstatus ISSUED dengan issued_at pada periode terpilih.',
      issued_stt_volumes: 'Jumlah volume/ukuran pada STT berstatus ISSUED (satu baris tabel draf STT = satu STT); dokumen tanpa tabel volume dihitung satu.',
      pnbp_received: 'Jumlah nominal PaymentRecord berstatus VERIFIED (dikonfirmasi verifikator) dengan verified_at pada periode terpilih.',
      exemplar_receipts: 'Baris DocumentationItem terkonfirmasi RECEIVED dengan quantity_actual minimal 5 dan checked_at pada periode terpilih.',
    },
  };
};

const toValidDate = (value) => {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
};

const summarizeSlaResults = (rows) => {
  const count = rows.length;
  const metCount = rows.filter((row) => row.meets_sla).length;
  const exceededCount = count - metCount;
  return {
    count,
    meets_sla: metCount,
    exceeds_sla: exceededCount,
    average_sla_percent: count
      ? Number(((rows.reduce((sum, row) => sum + row.sla_ratio, 0) / count) * 100).toFixed(1))
      : null,
    compliance_percent: count ? Number(((metCount / count) * 100).toFixed(1)) : null,
    meets_sla_percent: count ? Number(((metCount / count) * 100).toFixed(1)) : null,
    exceeds_sla_percent: count ? Number(((exceededCount / count) * 100).toFixed(1)) : null,
  };
};

const getStageTargetDays = (assignments, stage) => {
  const config = STAGE_SLA_KEYS[stage];
  if (!config) return 0;
  const assignmentWithTarget = assignments.find((row) => Number(row.due_meta?.sla_days) > 0) || assignments[0];
  const snapshot = assignmentWithTarget?.registration?.fee_sla_snapshot || {};
  const serviceType = assignmentWithTarget?.registration?.service_type || {};
  return Number(assignmentWithTarget?.due_meta?.sla_days)
    || Number(snapshot[config.snapshot])
    || Number(serviceType[config.serviceType])
    || 0;
};

const getStageStart = (assignments) => {
  const metadataStart = assignments
    .map((row) => toValidDate(row.due_meta?.start))
    .find(Boolean);
  if (metadataStart) return metadataStart;
  return assignments
    .map((row) => toValidDate(row.created_at))
    .filter(Boolean)
    .sort((a, b) => a - b)[0] || null;
};

/**
 * Rekap kepatuhan SLA untuk verifikasi penerbit dan siklus naskah master fisik.
 * Cohort master fisik memakai tanggal mulai tahap pentashihan pertama; semua tahap
 * yang tersimpan pada registrasi cohort tersebut ikut dihitung seperti satu baris template.
 */
const buildSlaDashboardReport = async (filters = {}, user) => {
  requireReportAccess(user);
  const range = getReportDateRange(filters);
  const now = new Date();

  const [publisherRegistrations, cohortAssignments] = await Promise.all([
    prisma.publisherRegistration.findMany({
      where: dateWhere('created_at', range),
      select: {
        id: true,
        registration_code: true,
        name: true,
        created_at: true,
        status: true,
        decided_at: true,
        documents: { select: { created_at: true } },
      },
    }),
    prisma.assignment.findMany({
      where: {
        ...dateWhere('created_at', range),
        status: { not: 'REVOKED' },
        stage: { in: PENTASHIH_STAGES },
      },
      select: { registration_id: true },
    }),
  ]);

  const publisherIds = publisherRegistrations.map((row) => row.id);
  const auditLogs = publisherIds.length
    ? await prisma.auditLog.findMany({
      where: {
        subject_type: 'PublisherRegistration',
        subject_id: { in: publisherIds },
        action: { in: ['DECIDE_PUBLISHER_REGISTRATION', 'SUBMIT_PUBLISHER_REVISION'] },
      },
      select: { subject_id: true, action: true, created_at: true },
      orderBy: { created_at: 'asc' },
    })
    : [];
  const auditLogsByPublisher = new Map();
  for (const log of auditLogs) {
    const logs = auditLogsByPublisher.get(log.subject_id) || [];
    logs.push(log);
    auditLogsByPublisher.set(log.subject_id, logs);
  }

  const registrationIds = [...new Set(cohortAssignments.map((row) => row.registration_id))];
  const assignments = registrationIds.length
    ? await prisma.assignment.findMany({
      where: {
        registration_id: { in: registrationIds },
        status: { not: 'REVOKED' },
        stage: { in: PENTASHIH_STAGES },
      },
      orderBy: [{ iteration: 'asc' }, { created_at: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        registration_id: true,
        stage: true,
        iteration: true,
        status: true,
        created_at: true,
        due_meta: true,
        registration: {
          select: {
            registration_no: true,
            title: true,
            fee_sla_snapshot: true,
            publisher: { select: { legal_name: true } },
            service_type: {
              select: {
                duration_initial: true,
                duration_revision: true,
                duration_dummy: true,
              },
            },
          },
        },
        reviews: {
          orderBy: { completed_at: 'desc' },
          take: 1,
          select: { completed_at: true },
        },
      },
    })
    : [];

  const roundsByRegistration = new Map();
  for (const assignment of assignments) {
    const byIteration = roundsByRegistration.get(assignment.registration_id) || new Map();
    const key = String(assignment.iteration);
    const round = byIteration.get(key) || [];
    round.push(assignment);
    byIteration.set(key, round);
    roundsByRegistration.set(assignment.registration_id, byIteration);
  }

  const cohortIds = new Set(registrationIds);
  const cohortStarts = [];
  const groupedRounds = new Map();
  for (const [registrationId, rounds] of roundsByRegistration) {
    const normalizedRounds = [...rounds.values()].map((roundAssignments) => ({
      registrationId,
      assignments: roundAssignments,
      stage: roundAssignments[0].stage,
      startedAt: getStageStart(roundAssignments),
    }));
    const firstStart = normalizedRounds
      .map((round) => round.startedAt)
      .filter(Boolean)
      .sort((a, b) => a - b)[0];

    if (!cohortIds.has(registrationId)) continue;
    if (range && (!firstStart || firstStart < range.gte || firstStart >= range.lt)) continue;

    groupedRounds.set(registrationId, normalizedRounds);
    for (const round of normalizedRounds) {
      if (round.startedAt) cohortStarts.push(round.startedAt);
    }
  }

  const accountStarts = publisherRegistrations.map((row) => toValidDate(row.created_at)).filter(Boolean);
  const allStarts = [...accountStarts, ...cohortStarts];
  const calendar = allStarts.length
    ? await workingCalendar(
      prisma,
      new Date(allStarts.reduce((minimum, date) => Math.min(minimum, date.getTime()), Infinity)),
      new Date(now.getTime() + 14 * 86400000)
    )
    : null;

  const publisherSlaRows = [];
  const publisherDetails = [];
  for (const registration of publisherRegistrations) {
    const sla = await computeAccountSla(prisma, registration, now, {
      logs: auditLogsByPublisher.get(registration.id) || [],
      documents: registration.documents || [],
      ...(calendar ? { calendar } : {}),
    });
    if (!sla?.total) continue;
    publisherSlaRows.push({
      sla_ratio: sla.total.sla_ratio,
      meets_sla: sla.total.used_minutes <= sla.total.target_minutes,
    });
    for (const round of sla.rounds) {
      const targetMinutes = ACCOUNT_SLA_DAYS * MINUTES_PER_WORKDAY;
      publisherDetails.push({
        id: `${registration.id}-verification-${round.round}`,
        registration_no: registration.registration_code,
        publisher_name: registration.name,
        manuscript_title: null,
        iteration_label: `Putaran ${round.round}`,
        started_at: round.started_at,
        completed_at: round.completed_at,
        target_minutes: targetMinutes,
        used_minutes: round.used_minutes,
        sla_percent: Number((slaRatio(targetMinutes, round.used_minutes) * 100).toFixed(1)),
        status: round.used_minutes <= targetMinutes ? 'Memenuhi SLA' : 'Melebihi SLA',
      });
    }
  }

  const stageRows = { INITIAL: [], REVISION: [], DUMMY: [] };
  const stageDetails = { INITIAL: [], REVISION: [], DUMMY: [] };
  const masterRows = [];
  const masterDetails = [];
  let stageRoundsMissingTarget = 0;
  let stageRoundsMissingStart = 0;
  let masterProcessesMissingData = 0;

  for (const rounds of groupedRounds.values()) {
    let totalTargetMinutes = 0;
    let totalUsedMinutes = 0;
    let hasMissingTarget = false;
    let measuredRounds = 0;
    let firstStartedAt = null;
    let lastEndedAt = null;
    let allMeasuredRoundsCompleted = true;

    for (const round of rounds) {
      if (!PENTASHIH_STAGES.includes(round.stage)) {
        hasMissingTarget = true;
        continue;
      }
      if (!round.startedAt) {
        stageRoundsMissingStart++;
        hasMissingTarget = true;
        continue;
      }
      const targetDays = getStageTargetDays(round.assignments, round.stage);
      if (!(targetDays > 0)) {
        stageRoundsMissingTarget++;
        hasMissingTarget = true;
        continue;
      }

      const assignmentRows = round.assignments;
      const completed = assignmentRows.every((row) => row.status === 'COMPLETED');
      const finishTimes = assignmentRows
        .flatMap((row) => row.reviews || [])
        .map((review) => toValidDate(review.completed_at))
        .filter(Boolean)
        .map((date) => date.getTime());
      const endedAt = completed && finishTimes.length
        ? new Date(Math.max(...finishTimes))
        : now;
      const targetMinutes = targetDays * MINUTES_PER_WORKDAY;
      const usedMinutes = Math.round(workMinutesBetween(
        round.startedAt,
        endedAt,
        calendar?.isWorkingDay
      ));
      const stageResult = {
        sla_ratio: slaRatio(targetMinutes, usedMinutes),
        meets_sla: usedMinutes <= targetMinutes,
      };
      stageRows[round.stage].push(stageResult);
      const identity = assignmentRows[0]?.registration || {};
      stageDetails[round.stage].push({
        id: `${round.registrationId}-${round.stage}-${assignmentRows[0]?.iteration ?? measuredRounds + 1}`,
        registration_no: identity.registration_no,
        publisher_name: identity.publisher?.legal_name,
        manuscript_title: identity.title,
        iteration_label: `Putaran ${assignmentRows[0]?.iteration ?? measuredRounds + 1}`,
        started_at: round.startedAt.toISOString(),
        completed_at: completed && finishTimes.length ? endedAt.toISOString() : null,
        target_minutes: targetMinutes,
        used_minutes: usedMinutes,
        sla_percent: Number((stageResult.sla_ratio * 100).toFixed(1)),
        status: stageResult.meets_sla ? 'Memenuhi SLA' : 'Melebihi SLA',
      });
      totalTargetMinutes += targetMinutes;
      totalUsedMinutes += usedMinutes;
      measuredRounds++;
      if (!firstStartedAt || round.startedAt < firstStartedAt) firstStartedAt = round.startedAt;
      if (!lastEndedAt || endedAt > lastEndedAt) lastEndedAt = endedAt;
      if (!completed || !finishTimes.length) allMeasuredRoundsCompleted = false;
    }

    if (!measuredRounds) {
      if (hasMissingTarget) masterProcessesMissingData++;
      continue;
    }
    if (hasMissingTarget) {
      masterProcessesMissingData++;
      continue;
    }
    const masterRatio = slaRatio(totalTargetMinutes, totalUsedMinutes);
    const masterMeetsSla = totalUsedMinutes <= totalTargetMinutes;
    masterRows.push({ sla_ratio: masterRatio, meets_sla: masterMeetsSla });
    const firstAssignment = rounds.flatMap((round) => round.assignments)[0];
    const identity = firstAssignment?.registration || {};
    masterDetails.push({
      id: identity.registration_no || rounds[0]?.registrationId || 'master-physical',
      registration_no: identity.registration_no,
      publisher_name: identity.publisher?.legal_name,
      manuscript_title: identity.title,
      iteration_label: `${measuredRounds} tahap tercatat`,
      started_at: firstStartedAt?.toISOString() || null,
      completed_at: allMeasuredRoundsCompleted ? lastEndedAt?.toISOString() || null : null,
      target_minutes: totalTargetMinutes,
      used_minutes: totalUsedMinutes,
      sla_percent: Number((masterRatio * 100).toFixed(1)),
      status: masterMeetsSla ? 'Memenuhi SLA' : 'Melebihi SLA',
    });
  }

  return {
    generated_at: now.toISOString(),
    period: { from: filters.from || null, to: filters.to || null, time_zone: TIME_ZONE },
    summary: {
      publisher_verification: summarizeSlaResults(publisherSlaRows),
      master_physical: summarizeSlaResults(masterRows),
      stages: {
        initial: summarizeSlaResults(stageRows.INITIAL),
        revision: summarizeSlaResults(stageRows.REVISION),
        dummy: summarizeSlaResults(stageRows.DUMMY),
      },
    },
    detail_rows: {
      publisher_verification: publisherDetails,
      master_physical: masterDetails,
      initial: stageDetails.INITIAL,
      revision: stageDetails.REVISION,
      dummy: stageDetails.DUMMY,
    },
    data_quality: {
      publisher_without_sla_data: publisherRegistrations.length - publisherSlaRows.length,
      stage_rounds_without_sla_target: stageRoundsMissingTarget,
      stage_rounds_without_start_time: stageRoundsMissingStart,
      master_processes_excluded_for_incomplete_sla_data: masterProcessesMissingData,
    },
    definitions: {
      publisher_verification: 'SLA target 2 hari kerja per putaran pemeriksaan. Waktu ketika berkas menunggu perbaikan di pihak penerbit tidak dihitung. Persentase rata-rata dibatasi maksimum 100%.',
      master_physical: 'Satu baris per registrasi dengan tahap pentashihan yang dimulai pada periode. Target dan menit kerja aktual seluruh tahap yang tercatat dijumlahkan; proses dengan target tahap yang belum lengkap tidak dimasukkan.',
      stages: 'Satu observasi per putaran/tahap, bukan per pentashih. Persentase rata-rata adalah rata-rata MIN(100%, target menit ÷ menit kerja aktual).',
      compliance: 'Memenuhi SLA jika total menit kerja aktual tidak melebihi total target. Selain itu dihitung melebihi SLA. Tahap berjalan dihitung sampai waktu laporan.',
      workday: `${MINUTES_PER_WORKDAY} menit kerja efektif per hari kerja, mengikuti kalender kerja LPMQ.` ,
      date_basis: 'Periode verifikasi penerbit mengikuti tanggal pengajuan. Periode master fisik mengikuti tanggal mulai pentashihan pertama; seluruh tahap pada cohort naskah tersebut ikut dihitung.',
    },
  };
};

export const getSlaDashboardFullReport = async (filters = {}, user) => buildSlaDashboardReport(filters, user);

export const getSlaDashboardSummary = async (filters = {}, user) => {
  const report = await buildSlaDashboardReport(filters, user);
  const category = SLA_DETAIL_CATEGORIES.includes(filters.detail_category)
    ? filters.detail_category
    : 'publisher_verification';
  const page = Math.max(1, Number(filters.page) || 1);
  const limit = Math.max(1, Math.min(100, Number(filters.limit) || 20));
  const rows = report.detail_rows[category] || [];
  const start = (page - 1) * limit;
  const { detail_rows, ...summary } = report;
  return {
    ...summary,
    details: {
      category,
      items: rows.slice(start, start + limit),
      pagination: {
        total: rows.length,
        page,
        limit,
        totalPages: rows.length ? Math.ceil(rows.length / limit) : 0,
      },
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

const sttVolumesOf = (snapshot) => {
  const value = typeof snapshot === 'string' ? JSON.parse(snapshot || '{}') : snapshot;
  return Array.isArray(value?.stt_volumes) ? value.stt_volumes : [];
};

// Rekap STT: satu baris per volume dari tabel draf STT (Pegon) pada STT yang sudah terbit.
// shortcut: volume tersimpan di JSON content_snapshot, jadi dipaginasi di memori; pindah ke tabel tersendiri bila STT terbit mencapai puluhan ribu.
export const listSttRecap = async (query, user) => {
  requireReportAccess(user);
  const where = buildWhere({
    range: getReportDateRange(query),
    dateFields: ['issued_at'],
    search: query.search,
    searchConditions: (search) => [
      { document_no: { contains: search } },
      { registration: { registration_no: { contains: search } } },
      { registration: { publisher: { legal_name: { contains: search } } } },
    ],
  });
  Object.assign(where, { document_type: 'SURAT_TANDA_TASHIH', status: 'ISSUED' });
  const documents = await prisma.officialDocument.findMany({
    where,
    orderBy: [{ issued_at: 'desc' }, { id: 'asc' }],
    select: {
      id: true,
      document_no: true,
      issued_at: true,
      content_snapshot: true,
      registration: { select: { registration_no: true, publisher: { select: { legal_name: true } } } },
    },
  });
  const rows = documents.flatMap((doc) => sttVolumesOf(doc.content_snapshot).map((volume, index) => ({
    id: `${doc.id}:${index + 1}`,
    publisher_name: doc.registration.publisher.legal_name,
    registration_no: doc.registration.registration_no,
    volume: volume.volume || index + 1,
    kode: volume.kode || '',
    jenis_mushaf_pegon: volume.jenis_mushaf_pegon || '',
    penerbit_pegon: volume.penerbit_pegon || '',
    ukuran_pegon: volume.ukuran_pegon || '',
    masehi_pegon: volume.masehi_pegon || '',
    hijri_pegon: volume.hijri_pegon || '',
    document_no: doc.document_no,
    issued_at: doc.issued_at,
  })));
  const skip = (query.page - 1) * query.limit;
  return pageResult(rows.slice(skip, skip + query.limit), rows.length, query);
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
