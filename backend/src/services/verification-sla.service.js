// SLA tahap Verifikasi untuk Portal Penerbit ("Permohonan Saya").
//
// Aturan cut-off: hitungan SLA verifikasi BERHENTI (terkunci) tepat saat Kepala LPMQ
// mengesahkan (TTD) hasil verifikasi, yaitu verification_assignments.completed_at.
// Waktu tunggu sesudahnya (kirim tagihan, pembayaran PNBP, verifikasi pembayaran,
// serah terima ke distributor) tidak menambah hari kerja dan tidak bisa membuat SLA
// verifikasi menjadi terlambat. Sebelum TTD, SLA dihitung berjalan sampai saat ini.
import { countWorkingDays, determineVerificationSlaOutcome, preloadCalendar, workingCalendar } from './sla.service.js';
import { MINUTES_PER_WORKDAY, slaRatio, workMinutesBetween } from './work-minutes.js';

export const VERIFICATION_SLA_TARGET_DAYS = 2;
export const VERIFICATION_SLA_TARGET_MINUTES = VERIFICATION_SLA_TARGET_DAYS * MINUTES_PER_WORKDAY; // 900 menit
export const NEAR_DUE_HOURS = 24;

// Dalam hari kerja (1 HK = 450 menit): "2 HK", "1 HK 3 jam 30 menit", "45 menit".
export const minutesLabel = minutes => {
  const total = Math.max(0, Math.round(minutes));
  if (total === 0) return '0 menit';
  const hk = Math.floor(total / MINUTES_PER_WORKDAY);
  const rest = total % MINUTES_PER_WORKDAY;
  const h = Math.floor(rest / 60);
  const m = rest % 60;
  return [hk && `${hk} HK`, h && `${h} jam`, m && `${m} menit`].filter(Boolean).join(' ');
};

export const VERIFICATION_SLA_STATUS = {
  NOT_STARTED: 'NOT_STARTED',
  IN_PROGRESS: 'IN_PROGRESS',
  NEAR_DUE: 'NEAR_DUE',
  ON_TIME: 'ON_TIME',
  OVERDUE: 'OVERDUE',
};

export const VERIFICATION_SLA_LABELS = {
  NOT_STARTED: 'Belum Dimulai',
  IN_PROGRESS: 'Dalam Batas Waktu',
  NEAR_DUE: 'Mendekati Batas Waktu',
  ON_TIME: 'Tepat Waktu',
  OVERDUE: 'Terlambat',
};

const HANDOVER_TO_DISTRIBUTOR_STAGES = ['VERIFICATION_TO_DISTRIBUTION'];
const iso = value => (value ? new Date(value).toISOString() : null);

// Penugasan verifikasi yang berlaku: yang terbaru dan tidak dicabut.
export function pickVerificationAssignment(assignments = []) {
  return [...assignments]
    .filter(a => a && a.status !== 'REVOKED')
    .sort((a, b) => new Date(b.assigned_at || 0) - new Date(a.assigned_at || 0))[0] || null;
}

// Serah terima pertama dari verifikasi ke distributor (iterasi awal), bukan serah terima naskah perbaikan.
export function pickDistributorHandover(handovers = []) {
  return [...handovers]
    .filter(h => h && HANDOVER_TO_DISTRIBUTOR_STAGES.includes(h.stage) && h.status !== 'CANCELLED')
    .sort((a, b) => new Date(a.created_at || a.handed_over_at || 0) - new Date(b.created_at || b.handed_over_at || 0))[0] || null;
}

export function pickPayment(payments = []) {
  return [...payments]
    .filter(p => p && !['CANCELLED', 'EXPIRED'].includes(p.status))
    .sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0))[0] || null;
}

async function lateWorkingDays(db, dueAt, cutoff) {
  // Hari kerja sesudah tanggal tenggat sampai tanggal cut-off (inklusif); minimal 1 bila terlambat.
  const afterDue = new Date(new Date(dueAt).getTime() + 1);
  const days = await countWorkingDays(db, afterDue, cutoff);
  return Math.max(1, days);
}

function buildProgress({ assignment, paraf, payment, handover, decision }) {
  const steps = [];
  const push = (key, label, state, at = null, note = null) => steps.push({ key, label, state, at: iso(at), note });

  const submittedAt = assignment?.review_submitted_at || null;
  const approvedAt = assignment?.completed_at || null;
  const sentAt = assignment?.result_sent_at || null;

  push('SUBMITTED', 'Diajukan Verifikator', submittedAt ? 'DONE' : 'PENDING', submittedAt);

  if (paraf?.signed_at) push('PARAF', 'Paraf Pemaraf', 'DONE', paraf.signed_at);
  else if (paraf) push('PARAF', 'Paraf Pemaraf', approvedAt ? 'DONE' : 'CURRENT', null, approvedAt ? null : 'Menunggu paraf Pemaraf');
  else if (approvedAt) push('PARAF', 'Paraf Pemaraf', 'SKIPPED', null, 'Tidak memerlukan paraf');
  else push('PARAF', 'Paraf Pemaraf', submittedAt ? 'CURRENT' : 'PENDING', null, submittedAt ? 'Menunggu paraf Pemaraf' : null);

  push('APPROVED', 'Disahkan Kepala LPMQ', approvedAt ? 'DONE' : 'PENDING', approvedAt,
    approvedAt ? 'SLA verifikasi terkunci pada tahap ini' : null);

  push('SENT', 'Dikirim ke Penerbit', sentAt ? 'DONE' : (approvedAt ? 'CURRENT' : 'PENDING'), sentAt,
    !sentAt && approvedAt ? 'Menunggu pengiriman surat hasil' : null);

  const passed = !decision || decision === 'PASSED';
  if (!passed) {
    const note = decision === 'REVISION_REQUIRED' ? 'Perlu perbaikan berkas terlebih dahulu' : 'Tidak dilanjutkan';
    push('PAYMENT', 'Pembayaran PNBP', 'SKIPPED', null, note);
    push('HANDOVER', 'Serah Terima ke Distributor', 'SKIPPED', null, note);
  } else {
    if (payment?.status === 'VERIFIED') push('PAYMENT', 'Pembayaran PNBP', 'DONE', payment.verified_at || payment.paid_at, 'Pembayaran terverifikasi');
    else if (payment?.status === 'PAID') push('PAYMENT', 'Pembayaran PNBP', 'CURRENT', payment.paid_at, 'Menunggu verifikasi pembayaran');
    else if (sentAt) push('PAYMENT', 'Pembayaran PNBP', 'CURRENT', null, 'Menunggu pembayaran PNBP');
    else push('PAYMENT', 'Pembayaran PNBP', 'PENDING');

    const paid = payment?.status === 'VERIFIED';
    if (handover?.status === 'RECEIVED') push('HANDOVER', 'Serah Terima ke Distributor', 'DONE', handover.received_at, 'Diterima distributor');
    else if (handover) push('HANDOVER', 'Serah Terima ke Distributor', 'CURRENT', handover.handed_over_at, 'Menunggu konfirmasi distributor');
    else if (paid) push('HANDOVER', 'Serah Terima ke Distributor', 'CURRENT', null, 'Menunggu serah terima ke distributor');
    else push('HANDOVER', 'Serah Terima ke Distributor', 'PENDING');
  }

  const current = steps.find(s => s.state === 'CURRENT');
  const last = steps[steps.length - 1];
  const completed = last.state === 'DONE';
  const lastDone = [...steps].reverse().find(s => s.state === 'DONE');
  const currentLabel = completed
    ? 'Sudah diserahterimakan ke distributor'
    : current
    ? (current.note || current.label)
    : steps.every(s => s.state !== 'PENDING') && lastDone
    ? lastDone.label
    : 'Menunggu pemeriksaan verifikator';

  return { steps, current_step: current?.key || (completed ? 'HANDOVER' : null), current_label: currentLabel, completed };
}

/**
 * Hitung SLA verifikasi + progres pasca-verifikasi satu permohonan.
 * @param {object} db Prisma client / transaksi / mock (butuh workingDay.count)
 * @param {object} input { assignment, paraf, payment, handover, now }
 */
export async function computeVerificationSla(db, { assignment, paraf = null, payment = null, handover = null, now = new Date() } = {}) {
  const target = VERIFICATION_SLA_TARGET_DAYS;
  const base = {
    target_working_days: target,
    working_days_used: 0,
    due_at: null,
    started_at: null,
    cutoff_at: null,
    locked: false,
    days_late: 0,
    target_minutes: VERIFICATION_SLA_TARGET_MINUTES,
    used_minutes: 0,
    remaining_minutes: VERIFICATION_SLA_TARGET_MINUTES,
    outcome: null,
    sla_ratio: 1,
    holidays: [],
    workdays: [],
  };

  if (!assignment) {
    return {
      ...base,
      status: VERIFICATION_SLA_STATUS.NOT_STARTED,
      status_label: VERIFICATION_SLA_LABELS.NOT_STARTED,
      summary: 'SLA verifikasi dimulai saat verifikator ditugaskan.',
      progress: buildProgress({ assignment: null, paraf, payment, handover, decision: null }),
    };
  }

  // Sama dengan acuan due_at (calculateDueAt dari assigned_at), agar sisa waktu & status sejalan.
  const startedAt = new Date(assignment.assigned_at || assignment.started_at);
  const dueAt = assignment.due_at ? new Date(assignment.due_at) : null;
  const lockedAt = assignment.completed_at ? new Date(assignment.completed_at) : null;
  const cutoff = lockedAt || now;

  const workingDaysUsed = lockedAt && Number.isInteger(assignment.sla_working_days_used)
    ? assignment.sla_working_days_used
    : await countWorkingDays(db, startedAt, cutoff, { applyCutoff: true });
  const calendar = await workingCalendar(db, startedAt, new Date(Math.max(cutoff.getTime(), dueAt ? dueAt.getTime() : 0, now.getTime())));
  const usedMinutes = Math.round(workMinutesBetween(startedAt, cutoff, calendar.isWorkingDay));
  const remainingMinutes = target * MINUTES_PER_WORKDAY - usedMinutes;
  const outcome = lockedAt ? assignment.sla_outcome || determineVerificationSlaOutcome(dueAt, lockedAt) : null;

  let status;
  if (lockedAt) {
    status = outcome === 'LATE' ? VERIFICATION_SLA_STATUS.OVERDUE : VERIFICATION_SLA_STATUS.ON_TIME;
  } else if (dueAt && now.getTime() > dueAt.getTime()) {
    status = VERIFICATION_SLA_STATUS.OVERDUE;
  } else if (dueAt && remainingMinutes <= MINUTES_PER_WORKDAY) {
    status = VERIFICATION_SLA_STATUS.NEAR_DUE;
  } else {
    status = VERIFICATION_SLA_STATUS.IN_PROGRESS;
  }

  const daysLate = status === VERIFICATION_SLA_STATUS.OVERDUE && dueAt ? await lateWorkingDays(db, dueAt, cutoff) : 0;

  // Ringkasan dalam hari kerja (1 HK = 450 menit), pola sama dengan portal internal: "Target 2 HK · Berjalan 1 HK 5 jam".
  const targetText = `Target ${minutesLabel(target * MINUTES_PER_WORKDAY)}`;
  let summary;
  if (lockedAt) {
    summary = remainingMinutes < 0 || status === VERIFICATION_SLA_STATUS.OVERDUE
      ? `${targetText} · Selesai dalam ${minutesLabel(usedMinutes)} · terlambat ${minutesLabel(-remainingMinutes)}.`
      : `${targetText} · Selesai dalam ${minutesLabel(usedMinutes)} · lebih cepat ${minutesLabel(remainingMinutes)} (Tepat Waktu).`;
  } else if (status === VERIFICATION_SLA_STATUS.OVERDUE) {
    summary = `${targetText} · Berjalan ${minutesLabel(usedMinutes)} · terlambat ${minutesLabel(-remainingMinutes)}.`;
  } else {
    summary = `${targetText} · Berjalan ${minutesLabel(usedMinutes)}.`;
  }

  return {
    ...base,
    status,
    status_label: VERIFICATION_SLA_LABELS[status],
    working_days_used: workingDaysUsed,
    due_at: iso(dueAt),
    started_at: iso(startedAt),
    cutoff_at: iso(lockedAt),
    locked: Boolean(lockedAt),
    days_late: daysLate,
    used_minutes: usedMinutes,
    remaining_minutes: remainingMinutes,
    outcome,
    sla_ratio: slaRatio(target * MINUTES_PER_WORKDAY, usedMinutes),
    holidays: calendar.holidays,
    workdays: calendar.workdays,
    summary,
    progress: buildProgress({ assignment, paraf, payment, handover, decision: assignment.decision }),
  };
}

/**
 * Lengkapi daftar permohonan dengan `verification_sla` (batch, tanpa N+1).
 * @param {object} db Prisma client
 * @param {Array<{id:string}>} registrations
 */
export async function attachVerificationSla(db, registrations, now = new Date()) {
  if (!registrations?.length || !db?.verificationAssignment?.findMany) return new Map();
  const ids = registrations.map(r => r.id);
  const [assignments, payments, handovers] = await Promise.all([
    db.verificationAssignment.findMany({
      where: { registration_id: { in: ids }, status: { not: 'REVOKED' } },
      select: {
        id: true, registration_id: true, status: true, decision: true, assigned_at: true, started_at: true,
        due_at: true, review_submitted_at: true, completed_at: true, result_sent_at: true,
        sla_outcome: true, sla_working_days_used: true,
      },
    }),
    !db.paymentRecord?.findMany ? [] : db.paymentRecord.findMany({
      where: { registration_id: { in: ids } },
      select: { registration_id: true, status: true, created_at: true, paid_at: true, verified_at: true },
    }),
    !db.physicalManuscriptHandover?.findMany ? [] : db.physicalManuscriptHandover.findMany({
      where: { registration_id: { in: ids }, stage: { in: HANDOVER_TO_DISTRIBUTOR_STAGES } },
      select: { registration_id: true, stage: true, status: true, created_at: true, handed_over_at: true, received_at: true },
    }),
  ]);

  const group = (rows) => rows.reduce((map, row) => {
    if (!map.has(row.registration_id)) map.set(row.registration_id, []);
    map.get(row.registration_id).push(row);
    return map;
  }, new Map());
  const assignmentsByReg = group(assignments);
  const paymentsByReg = group(payments);
  const handoversByReg = group(handovers);

  const chosen = new Map(ids.map(id => [id, pickVerificationAssignment(assignmentsByReg.get(id))]));
  const assignmentIds = [...chosen.values()].filter(Boolean).map(a => a.id);
  const parafs = assignmentIds.length && db.approvalParaf?.findMany
    ? await db.approvalParaf.findMany({
        where: { subject_type: 'VERIFICATION_RESULT', subject_id: { in: assignmentIds } },
        select: { subject_id: true, signed_at: true },
      })
    : [];
  const parafByAssignment = new Map(parafs.map(p => [p.subject_id, p]));

  const calendar = assignmentIds.length ? await preloadCalendar(db) : db;
  const result = new Map();
  for (const id of ids) {
    const assignment = chosen.get(id);
    result.set(id, await computeVerificationSla(calendar, {
      assignment,
      paraf: assignment ? parafByAssignment.get(assignment.id) || null : null,
      payment: pickPayment(paymentsByReg.get(id)),
      handover: pickDistributorHandover(handoversByReg.get(id)),
      now,
    }));
  }
  return result;
}
