import { fail, requireRole } from './workflow-utils.js';
import { decisionLabel, documentTypeLabel } from '../utils/user-messages.js';
import { auditActionLabel } from '../utils/audit-labels.js';
import { conditionText } from './physical-master-receipt-pdf.service.js';

const STAGE_TITLES = { INITIAL: 'naskah awal', REVISION: 'naskah perbaikan', DUMMY: 'naskah dumi' };
const PARAF_SUBJECTS = { VERIFICATION_RESULT: 'hasil verifikasi', MASTER_LETTER: 'surat persetujuan master', DISTRIBUTOR_REVIEW: 'keputusan sidang distributor' };
import { getReportDateRange } from './dashboard-report.service.js';
import { getMatchingRoleCodes, getNipSearchVariants, isNonPnsSearchQuery, normalizeSearch } from '../utils/search.js';

export const USER_ACTIVITY_REPORT_ROLES = [
  { code: 'SUPERADMIN', name: 'Super Admin' },
  { code: 'ADMIN_INTERNAL', name: 'Helper Admin' },
  { code: 'VERIFIKATOR', name: 'Verifikator Naskah' },
  { code: 'DISTRIBUTOR', name: 'Distributor Sidang' },
  { code: 'PENTASHIH', name: 'Pentashih' },
  { code: 'DOKUMENTATOR', name: 'Dokumentator' },
  { code: 'KEPALA_LPMQ', name: 'Kepala LPMQ' },
  { code: 'PEMARAF', name: 'Pemaraf' },
];

export const USER_ACTIVITY_TYPES = [
  'AUDIT_ACTION',
  'VERIFICATION',
  'VERIFICATION_DOCUMENT',
  'PHYSICAL_INTAKE',
  'PHYSICAL_HANDOVER',
  'DISTRIBUTOR_COMPARISON',
  'PENTASHIH_ASSIGNMENT',
  'TASHIH_REVIEW',
  'DOCUMENTATION',
  'PARAF',
  'DOCUMENT_SIGNATURE',
  'Kepala_LPMQ_APPROVAL',
];

const REPORT_ACCESS = ['SUPERADMIN', 'ADMIN_INTERNAL', 'KEPALA_LPMQ'];
const normalizedRoleCodes = new Set(USER_ACTIVITY_REPORT_ROLES.map((role) => role.code));
const roleLabels = Object.fromEntries(USER_ACTIVITY_REPORT_ROLES.map((role) => [role.code, role.name]));

const dateRangeWhere = (range, field) => range ? { [field]: range } : {};

const completionState = (status, evidence) => {
  if (['COMPLETED', 'RECEIVED', 'SIGNED', 'ISSUED', 'APPROVED', 'VERIFIED', 'PASSED', 'DITANDATANGANI', 'DIKIRIM', 'SELESAI'].includes(status)) {
    return evidence === false ? 'NOT_COMPLETED' : 'COMPLETED';
  }
  if (['CANCELLED', 'CANCELED', 'REVOKED', 'RETURNED', 'REJECTED', 'DITOLAK', 'EXPIRED'].includes(status)) {
    return 'CANCELLED';
  }
  if (['ASSIGNED', 'IN_PROGRESS', 'WAITING_APPROVAL', 'WAITING_SIGNATURE', 'READY_TO_SEND', 'PENDING', 'MENUNGGU_VERIFIKASI', 'DIAJUKAN', 'DRAFT', 'SUBMITTED'].includes(status)) {
    return 'IN_PROGRESS';
  }
  return 'NOT_COMPLETED';
};

const makeActivity = ({
  activity_id,
  user_id,
  user_name,
  role,
  activity_type,
  activity_title,
  reference_number = null,
  assigned_by = null,
  assigned_to = null,
  performed_by = null,
  status_changed_by = null,
  completed_by = null,
  assigned_at = null,
  started_at = null,
  action_at = null,
  completed_at = null,
  status = null,
  result = null,
  notes = null,
  source_table,
  evidence = null,
}) => {
  const normalizedStatus = completionState(status, evidence);
  return {
    activity_id,
    user_id,
    user_name,
    role,
    activity_type,
    activity_title,
    reference_number,
    assigned_by,
    assigned_to,
    performed_by,
    status_changed_by,
    completed_by,
    assigned_at,
    started_at,
    action_at,
    completed_at,
    status,
    normalized_status: normalizedStatus,
    result,
    notes,
    source_table,
  };
};

const userMapFor = (users) => new Map(users.map((user) => [user.id, user.name]));

// ID objek menjadi nomor registrasi/surat yang bisa dibaca; objek tanpa nomor tampil "-".
async function referenceNumbers(db, ids) {
  const id = { in: [...new Set(ids.filter(Boolean))] };
  if (id.in.length === 0) return new Map();
  const numbers = await Promise.all([
    db.registration.findMany({ where: { id }, select: { id: true, registration_no: true } }),
    db.officialDocument.findMany({ where: { id }, select: { id: true, document_no: true } }),
    db.verificationDocument.findMany({ where: { id }, select: { id: true, document_no: true } }),
    db.verificationAssignment.findMany({ where: { id }, select: { id: true, registration: { select: { registration_no: true } } } }),
    db.masterMushafRequest.findMany({ where: { id }, select: { id: true, letter_number: true } }),
  ]);
  return new Map(numbers.flat().map((row) => [
    row.id, row.registration_no || row.document_no || row.registration?.registration_no || row.letter_number || null,
  ]));
}

export async function getUserActivityRoles(user) {
  requireRole(user, REPORT_ACCESS);
  return USER_ACTIVITY_REPORT_ROLES;
}

export async function listUserActivityUsers(query, user, db) {
  requireRole(user, REPORT_ACCESS);
  if (query.role && !normalizedRoleCodes.has(query.role)) {
    fail(400, 'Role pengguna tidak tersedia untuk laporan aktivitas.');
  }

  const roleCodes = query.role ? [query.role] : USER_ACTIVITY_REPORT_ROLES.map((role) => role.code);
  const where = {
    roles: {
      some: {
        role: { code: { in: roleCodes } },
      },
    },
  };
  const cleanSearch = normalizeSearch(query.search);
  if (query.status) where.status = query.status;
  if (cleanSearch) {
    const matchingRoles = getMatchingRoleCodes(cleanSearch);
    where.OR = [
      { name: { contains: cleanSearch } },
      { email: { contains: cleanSearch } },
      ...getNipSearchVariants(cleanSearch).map((variant) => ({ nip: { contains: variant } })),
      { publisher: { is: { legal_name: { contains: cleanSearch } } } },
      ...(matchingRoles.length > 0 ? [{ roles: { some: { role: { code: { in: matchingRoles } } } } }] : []),
      ...(isNonPnsSearchQuery(cleanSearch)
        ? [{ AND: [{ OR: [{ nip: null }, { nip: '' }] }, { publisher: { is: null } }] }]
        : []),
    ];
  }

  const page = query.page || 1;
  const limit = query.limit || 20;
  const [total, users] = await Promise.all([
    db.user.count({ where }),
    db.user.findMany({
      where,
      skip: (page - 1) * limit,
      take: limit,
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        name: true,
        nip: true,
        status: true,
        roles: { select: { role: { select: { code: true } } } },
      },
    }),
  ]);

  return {
    role: query.role || null,
    items: users.map((item) => ({
      id: item.id,
      name: item.name,
      nip: item.nip,
      status: item.status,
      roles: item.roles
        .map((itemRole) => itemRole.role.code)
        .filter((code) => normalizedRoleCodes.has(code)),
    })),
    pagination: { total, page, limit, totalPages: Math.ceil(total / limit) },
  };
}

async function resolveTargets(db, query) {
  if (query.role && !normalizedRoleCodes.has(query.role)) {
    fail(400, 'Role pengguna tidak tersedia untuk laporan aktivitas.');
  }
  if (query.user_id) {
    const target = await db.user.findUnique({
      where: { id: query.user_id },
      select: {
        id: true,
        name: true,
        status: true,
        roles: { select: { role: { select: { code: true } } } },
      },
    });
    if (!target) fail(404, 'Pengguna tidak ditemukan.');
    const targetRoles = target.roles.map((item) => item.role.code).filter((code) => normalizedRoleCodes.has(code));
    if (query.role && !targetRoles.includes(query.role)) {
      fail(400, 'Pengguna tidak memiliki role yang dipilih.');
    }
    return { targets: [target], targetIds: [target.id], roles: query.role ? [query.role] : targetRoles };
  }

  const roles = query.role ? [query.role] : USER_ACTIVITY_REPORT_ROLES.map((role) => role.code);
  const targets = await db.user.findMany({
    where: { roles: { some: { role: { code: { in: roles } } } } },
    select: {
      id: true,
      name: true,
      status: true,
      roles: { select: { role: { select: { code: true } } } },
    },
  });
  return { targets, targetIds: targets.map((target) => target.id), roles };
}

export async function collectUserActivities(db, query, user) {
  requireRole(user, REPORT_ACCESS);
  const range = getReportDateRange(query);
  const { targets, targetIds, roles } = await resolveTargets(db, query);
  if (targetIds.length === 0) return { activities: [], targets };

  const targetNames = userMapFor(targets);
  const activities = [];
  const roleFor = (targetId) => {
    const target = targets.find((item) => item.id === targetId);
    const codes = target?.roles?.map((item) => item.role.code).filter((code) => normalizedRoleCodes.has(code)) || [];
    return roles.find((code) => codes.includes(code)) || codes[0] || null;
  };

  const userName = (id) => (id ? targetNames.get(id) || null : null);

  const [verification, documents, physicalIntakes, handovers, comparisons, assignments, documentation, parafs, signatories, verificationDocs, auditLogs] =
    await Promise.all([
      db.verificationAssignment.findMany({
        where: {
          verifier_id: { in: targetIds },
          ...(range ? { OR: [{ assigned_at: range }, { started_at: range }, { completed_at: range }] } : {}),
        },
        select: {
          id: true, verifier_id: true, assigned_by_id: true, assigned_at: true, started_at: true, review_submitted_at: true,
          completed_at: true, status: true, decision: true, notes: true,
          registration: { select: { registration_no: true } },
        },
      }),
      db.verificationDocument.findMany({
        where: {
          AND: [
            { OR: [
              { created_by_id: { in: targetIds } },
              { approved_by_id: { in: targetIds } },
            ] },
            ...(range ? [{ OR: [{ created_at: range }, { approved_at: range }, { signed_at: range }, { sent_at: range }] }] : []),
          ],
        },
        select: {
          id: true, registration_id: true, document_type: true, document_no: true, status: true,
          created_by_id: true, approved_by_id: true, approved_at: true, created_at: true,
          sent_at: true, signed_at: true,
          registration: { select: { registration_no: true } },
        },
      }),
      db.physicalMasterIntake.findMany({
        where: {
          received_by_id: { in: targetIds },
          ...dateRangeWhere(range, 'received_at'),
        },
        select: {
          id: true, registration_id: true, received_by_id: true, received_at: true,
          receipt_no: true, status: true, condition: true, notes: true,
          registration: { select: { registration_no: true } },
        },
      }),
      db.physicalManuscriptHandover.findMany({
        where: {
          AND: [
            { OR: [{ from_user_id: { in: targetIds } }, { to_user_id: { in: targetIds } }] },
            ...(range ? [{ OR: [{ created_at: range }, { handed_over_at: range }, { received_at: range }] }] : []),
          ],
        },
        select: {
          id: true, registration_id: true, from_user_id: true, to_user_id: true, stage: true,
          receipt_no: true, status: true, handed_over_at: true, received_at: true,
          created_at: true, notes: true,
          registration: { select: { registration_no: true } },
        },
      }),
      db.distributorComparison.findMany({
        where: {
          distributor_id: { in: targetIds },
          ...dateRangeWhere(range, 'created_at'),
        },
        select: {
          id: true, distributor_id: true, round_number: true, notes: true,
          created_at: true, registration: { select: { registration_no: true } },
        },
      }),
      db.assignment.findMany({
        where: {
          assignee_id: { in: targetIds },
          ...dateRangeWhere(range, 'created_at'),
        },
        select: {
          id: true, assignee_id: true, revoked_by_id: true, stage: true, iteration: true, status: true,
          due_at: true, created_at: true, revoked_at: true, revocation_reason: true,
          registration: { select: { registration_no: true } },
          reviews: {
            orderBy: { completed_at: 'desc' },
            take: 1,
            select: { id: true, result: true, notes: true, completed_at: true, recap_scope: true },
          },
        },
      }),
      db.documentationItem.findMany({
        where: {
          checked_by: { in: targetIds },
          ...dateRangeWhere(range, 'checked_at'),
        },
        select: {
          id: true, registration_id: true, checked_by: true, checked_at: true,
          status: true, quantity_actual: true, item_type: true, file_id: true,
          registration: { select: { registration_no: true } },
        },
      }),
      db.approvalParaf.findMany({
        where: range ? { created_at: range } : {},
        select: {
          id: true, subject_type: true, subject_id: true, pemaraf_id: true,
          requested_by_id: true, signers: true, assigned_ids: true, signed_at: true,
          head_approved_at: true, head_approved_by_id: true, created_at: true,
        },
      }),
      db.documentSignatory.findMany({
        where: {
          signer_user_id: { in: targetIds },
          ...(range ? { signed_at: range } : {}),
        },
        select: {
          id: true, signer_user_id: true, official_document_id: true,
          signing_status: true, signed_at: true,
          official_document: { select: { document_no: true, document_type: true, registration: { select: { registration_no: true } } } },
        },
      }),
      db.verificationDocument.findMany({
        where: range ? { OR: [{ created_at: range }, { approved_at: range }, { signed_at: range }, { sent_at: range }] } : {},
        select: {
          id: true, registration_id: true, document_type: true, document_no: true, status: true,
          created_by_id: true, approved_by_id: true, approved_at: true, created_at: true,
          sent_at: true, signed_at: true,
          registration: { select: { registration_no: true } },
        },
      }),
      db.auditLog.findMany({
        where: {
          actor_id: { in: targetIds },
          ...dateRangeWhere(range, 'created_at'),
        },
        take: 5000,
        orderBy: [{ created_at: 'desc' }, { id: 'asc' }],
        select: {
          id: true, actor_id: true, action: true, subject_type: true, subject_id: true,
          before_json: true, after_json: true, created_at: true,
        },
      }),
    ]);

  const references = await referenceNumbers(db, [...parafs, ...auditLogs].map((row) => row.subject_id));

  for (const row of verification) {
    const actorId = row.verifier_id;
    activities.push(makeActivity({
      activity_id: `verification:${row.id}`, user_id: actorId, user_name: userName(actorId),
      role: roleFor(actorId), activity_type: 'VERIFICATION',
      activity_title: 'Penugasan dan hasil verifikasi naskah',
      reference_number: row.registration?.registration_no || null,
      assigned_by: userName(row.assigned_by_id),
      assigned_to: userName(row.verifier_id),
      performed_by: row.started_at || row.completed_at ? userName(row.verifier_id) : null,
      completed_by: row.completed_at ? userName(row.verifier_id) : null,
      assigned_at: row.assigned_at, started_at: row.started_at,
      action_at: row.review_submitted_at || row.completed_at || row.started_at || row.assigned_at,
      completed_at: row.completed_at, status: row.status, result: row.decision ? decisionLabel(row.decision) : null,
      notes: row.notes, source_table: 'verification_assignments',
    }));
  }

  for (const row of physicalIntakes) {
    const actorId = row.received_by_id;
    activities.push(makeActivity({
      activity_id: `physical-intake:${row.id}`, user_id: actorId,
      user_name: userName(actorId), role: roleFor(actorId),
      activity_type: 'PHYSICAL_INTAKE',
      activity_title: 'Penerimaan master fisik',
      reference_number: row.registration?.registration_no || row.receipt_no,
      performed_by: userName(actorId),
      completed_by: row.status === 'RECEIVED' ? userName(actorId) : null,
      action_at: row.received_at,
      completed_at: row.status === 'RECEIVED' ? row.received_at : null,
      status: row.status, notes: row.notes || conditionText(row.condition),
      source_table: 'physical_master_intakes',
    }));
  }

  for (const row of handovers) {
    for (const actorId of [...new Set([row.from_user_id, row.to_user_id].filter((id) => targetIds.includes(id)))]) {
      activities.push(makeActivity({
        activity_id: `handover:${row.id}:${actorId}`,
        user_id: actorId, user_name: userName(actorId), role: roleFor(actorId),
        activity_type: 'PHYSICAL_HANDOVER',
        activity_title: 'Serah terima naskah fisik',
        reference_number: row.registration?.registration_no || row.receipt_no,
        assigned_to: userName(row.to_user_id),
        performed_by: userName(actorId),
        completed_by: row.status === 'RECEIVED' ? userName(row.to_user_id) : null,
        assigned_at: row.created_at, action_at: row.received_at || row.handed_over_at || row.created_at,
        completed_at: row.status === 'RECEIVED' ? row.received_at : null,
        status: row.status, notes: row.notes, source_table: 'physical_manuscript_handovers',
      }));
    }
  }

  for (const row of comparisons) {
    activities.push(makeActivity({
      activity_id: `comparison:${row.id}`, user_id: row.distributor_id,
      user_name: userName(row.distributor_id), role: roleFor(row.distributor_id),
      activity_type: 'DISTRIBUTOR_COMPARISON',
      activity_title: 'Pemeriksaan/rekap perbandingan distributor',
      reference_number: row.registration?.registration_no || null,
      performed_by: userName(row.distributor_id),
      action_at: row.created_at, status: 'COMPLETED', result: null,
      notes: row.notes, source_table: 'distributor_comparisons',
    }));
  }

  for (const row of assignments) {
    const review = row.reviews?.[0] || null;
    const completed = Boolean(review?.completed_at);
    activities.push(makeActivity({
      activity_id: `assignment:${row.id}`,
      user_id: row.assignee_id, user_name: userName(row.assignee_id),
      role: roleFor(row.assignee_id), activity_type: 'PENTASHIH_ASSIGNMENT',
      activity_title: `Penugasan pentashihan ${STAGE_TITLES[row.stage] || ''}`.trim(),
      reference_number: row.registration?.registration_no || null,
      assigned_to: userName(row.assignee_id),
      performed_by: completed ? userName(row.assignee_id) : null,
      completed_by: completed ? userName(row.assignee_id) : null,
      assigned_at: row.created_at, action_at: review?.completed_at || row.created_at,
      completed_at: completed ? review.completed_at : null,
      status: row.status, result: review?.result ? decisionLabel(review.result) : null,
      notes: review?.notes || row.revocation_reason,
      source_table: 'assignments',
      evidence: completed,
    }));
  }

  for (const row of documentation) {
    const actorId = row.checked_by;
    if (!targetIds.includes(actorId)) continue;
    activities.push(makeActivity({
      activity_id: `documentation:${row.id}`, user_id: actorId,
      user_name: userName(actorId), role: roleFor(actorId),
      activity_type: 'DOCUMENTATION',
      activity_title: 'Pemeriksaan dokumentasi/eksemplar fisik',
      reference_number: row.registration?.registration_no || null,
      performed_by: userName(actorId),
      completed_by: row.status === 'RECEIVED' ? userName(actorId) : null,
      action_at: row.checked_at, completed_at: row.status === 'RECEIVED' ? row.checked_at : null,
      status: row.status, result: row.quantity_actual,
      notes: row.file_id ? `file_id: ${row.file_id}` : null,
      source_table: 'documentation_items',
    }));
  }

  for (const row of verificationDocs) {
    const actorIds = [...new Set([row.created_by_id, row.approved_by_id].filter((id) => targetIds.includes(id)))];
    for (const actorId of actorIds) {
      const role = roleFor(actorId);
      const isApprover = row.approved_by_id === actorId;
      activities.push(makeActivity({
        activity_id: `verification-document:${row.id}:${actorId}`,
        user_id: actorId, user_name: userName(actorId), role,
        activity_type: 'VERIFICATION_DOCUMENT',
        activity_title: row.document_type ? documentTypeLabel(row.document_type) : 'Dokumen verifikasi',
        reference_number: row.document_no || row.registration?.registration_no || null,
        performed_by: userName(actorId),
        completed_by: isApprover && row.approved_at ? userName(actorId) : null,
        action_at: row.approved_at || row.signed_at || row.sent_at || row.created_at,
        completed_at: row.approved_at || row.signed_at || null,
        status: row.status, status_changed_by: isApprover ? userName(actorId) : null,
        source_table: 'verification_documents',
      }));
    }
  }

  for (const row of signatories) {
    const actorId = row.signer_user_id;
    activities.push(makeActivity({
      activity_id: `document-signatory:${row.id}`, user_id: actorId,
      user_name: userName(actorId), role: roleFor(actorId),
      activity_type: 'DOCUMENT_SIGNATURE',
      activity_title: row.official_document?.document_type ? `Tanda tangan ${documentTypeLabel(row.official_document.document_type)}` : 'Tanda tangan dokumen',
      reference_number: row.official_document?.document_no || row.official_document?.registration?.registration_no || null,
      performed_by: userName(actorId),
      completed_by: row.signing_status === 'SIGNED' ? userName(actorId) : null,
      action_at: row.signed_at, completed_at: row.signing_status === 'SIGNED' ? row.signed_at : null,
      status: row.signing_status, source_table: 'document_signatories',
    }));
  }

  for (const row of parafs) {
    const signers = Array.isArray(row.signers) ? row.signers : [];
    for (const signer of signers) {
      if (!targetIds.includes(signer.id)) continue;
      activities.push(makeActivity({
        activity_id: `paraf:${row.id}:${signer.id}`,
        user_id: signer.id, user_name: userName(signer.id),
        role: roleFor(signer.id), activity_type: 'PARAF',
        activity_title: `Paraf ${PARAF_SUBJECTS[row.subject_type] || row.subject_type}`,
        reference_number: references.get(row.subject_id) || null,
        assigned_to: (Array.isArray(row.assigned_ids) ? row.assigned_ids : [])
          .map((id) => userName(id)).filter(Boolean).join(', ') || null,
        performed_by: userName(signer.id),
        completed_by: userName(signer.id),
        assigned_at: row.created_at, action_at: signer.signed_at ? new Date(signer.signed_at) : row.signed_at,
        completed_at: signer.signed_at ? new Date(signer.signed_at) : row.signed_at,
        status: 'SIGNED', source_table: 'approval_parafs',
      }));
    }
    if (row.head_approved_by_id && targetIds.includes(row.head_approved_by_id)) {
      const actorId = row.head_approved_by_id;
      activities.push(makeActivity({
        activity_id: `head-approval:${row.id}`, user_id: actorId,
        user_name: userName(actorId), role: roleFor(actorId),
        activity_type: 'Kepala_LPMQ_APPROVAL',
        activity_title: `Persetujuan Kepala LPMQ: ${PARAF_SUBJECTS[row.subject_type] || row.subject_type}`,
        reference_number: references.get(row.subject_id) || null,
        performed_by: userName(actorId),
        completed_by: userName(actorId),
        action_at: row.head_approved_at,
        completed_at: row.head_approved_at,
        status: 'APPROVED', source_table: 'approval_parafs',
      }));
    }
  }

  for (const row of auditLogs) {
    const role = roleFor(row.actor_id);
    if (!['SUPERADMIN', 'ADMIN_INTERNAL'].includes(role)) continue;
    activities.push(makeActivity({
      activity_id: `audit:${row.id}`, user_id: row.actor_id,
      user_name: userName(row.actor_id), role,
      activity_type: 'AUDIT_ACTION',
      activity_title: auditActionLabel(row.action),
      reference_number: references.get(row.subject_id) || null,
      performed_by: userName(row.actor_id),
      action_at: row.created_at,
      status: 'COMPLETED',
      notes: null,
      source_table: 'audit_logs',
    }));
  }

  const rangeFilter = (activity) => {
    if (!range) return true;
    const date = activity.action_at || activity.assigned_at || activity.completed_at;
    return date ? date >= range.gte && date < range.lt : false;
  };

  return {
    activities: activities.filter(rangeFilter).filter((activity) => {
      if (query.activity_type && activity.activity_type !== query.activity_type) return false;
      if (query.status) {
        if (activity.status !== query.status && activity.normalized_status !== query.status) return false;
      }
      const cleanSearch = normalizeSearch(query.search).toLowerCase();
      if (cleanSearch) {
        const text = [
          activity.activity_title,
          activity.reference_number,
          activity.user_name,
          activity.performed_by,
          activity.completed_by,
          activity.notes,
          activity.result,
          activity.status,
        ].filter((value) => value !== null && value !== undefined).join(' ').toLowerCase();
        if (!text.includes(cleanSearch)) return false;
      }
      return true;
    }).sort((a, b) => {
      const ad = a.action_at ? new Date(a.action_at).getTime() : 0;
      const bd = b.action_at ? new Date(b.action_at).getTime() : 0;
      return bd - ad || String(a.activity_id).localeCompare(String(b.activity_id));
    }),
    targets,
  };
}

export async function getUserActivitySummary(query, user, db) {
  const { activities } = await collectUserActivities(db, query, user);
  const byType = {};
  const counts = {
    total: activities.length,
    completed: 0,
    in_progress: 0,
    not_completed: 0,
    cancelled: 0,
  };
  for (const activity of activities) {
    byType[activity.activity_type] = (byType[activity.activity_type] || 0) + 1;
    if (activity.normalized_status === 'COMPLETED') counts.completed += 1;
    else if (activity.normalized_status === 'IN_PROGRESS') counts.in_progress += 1;
    else if (activity.normalized_status === 'CANCELLED') counts.cancelled += 1;
    else counts.not_completed += 1;
  }
  return {
    ...counts,
    by_type: Object.entries(byType).map(([type, count]) => ({
      activity_type: type,
      label: roleLabels[type] || type,
      count,
    })),
  };
}

export async function listUserActivityDetails(query, user, db) {
  const { activities } = await collectUserActivities(db, query, user);
  const page = query.page || 1;
  const limit = query.limit || 20;
  const total = activities.length;
  const items = activities.slice((page - 1) * limit, page * limit);
  return {
    items,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    },
  };
}
