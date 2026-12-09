// SLA tahap Pentashihan (sidang tashih) untuk Portal Penerbit.
//
// Penerbit melihat BATAS MAKSIMAL SLA layanan untuk iterasi yang sedang berjalan (Sidang Perdana,
// Perbaikan, atau Dumi): dihitung sejak Distributor menerima naskah fisik iterasi itu, sebanyak hari
// kerja SLA tahapnya pada snapshot tarif (fee_sla_snapshot). Tanggal ini sama dengan
// physical_manuscript_handovers.tashih_due_at yang ditetapkan saat penerimaan fisik, yaitu
// "Batas Maksimal" pada dialog penugasan Distributor. Tanggal target yang dipilih Distributor untuk
// pentashih (assignments.due_at) adalah urusan internal dan TIDAK ditampilkan kepada penerbit.
import { countWorkingDays } from './sla.service.js';

export const TASHIH_SLA_ACTIVE_STATUSES = ['WAITING_DISTRIBUTION', 'TASHIH_IN_PROGRESS'];
export const TASHIH_NEAR_DUE_WORKING_DAYS = 2;

export const TASHIH_SLA_STATUS = {
  IN_PROGRESS: 'IN_PROGRESS',
  NEAR_DUE: 'NEAR_DUE',
  OVERDUE: 'OVERDUE',
};

export const TASHIH_SLA_LABELS = {
  IN_PROGRESS: 'Dalam Batas Waktu',
  NEAR_DUE: 'Mendekati Batas Waktu',
  OVERDUE: 'Terlambat',
};

export const TASHIH_STAGE_LABELS = {
  INITIAL: 'Sidang Perdana',
  REVISION: 'Sidang Perbaikan',
  DUMMY: 'Sidang Dumi',
};

const iso = value => (value ? new Date(value).toISOString() : null);

// Tahap iterasi: Surat Pengembalian terakhir yang terbit sebelum naskah fisik iterasi itu diserahkan.
// Sama dengan aturan receiveHandover saat menetapkan tashih_due_at.
export function tashihStageFor(handover, letters = [], registrationType = null) {
  const madeAt = new Date(handover.created_at || handover.handed_over_at || handover.received_at);
  const letter = letters
    .filter(l => new Date(l.created_at) <= madeAt)
    .sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
    .at(-1);
  if (letter) {
    return {
      stage: letter.content_snapshot?.revision_kind === 'NASKAH_DUMI' ? 'DUMMY' : 'REVISION',
      round: Number(letter.content_snapshot?.revision_round ?? letter.version) || null,
    };
  }
  return { stage: registrationType === 'EXTENSION' ? 'DUMMY' : 'INITIAL', round: null };
}

/**
 * SLA pentashihan satu permohonan, atau null bila tidak sedang dalam sidang tashih / naskah fisik
 * iterasi ini belum diterima Distributor.
 */
export async function computeTashihSla(db, { registration, handover, letters = [], now = new Date() }) {
  if (!registration || !TASHIH_SLA_ACTIVE_STATUSES.includes(registration.status)) return null;
  if (!handover?.received_at || !handover.tashih_due_at) return null;

  const { stage, round } = tashihStageFor(handover, letters, registration.registration_type);
  const target = Number(registration.fee_sla_snapshot?.[`sla_${stage.toLowerCase()}_days`]) || null;
  const startedAt = new Date(handover.received_at);
  const dueAt = new Date(handover.tashih_due_at);

  const workingDaysUsed = await countWorkingDays(db, startedAt, now, { applyCutoff: true });
  let status;
  let daysLate = 0;
  let daysLeft = 0;
  if (now.getTime() > dueAt.getTime()) {
    status = TASHIH_SLA_STATUS.OVERDUE;
    // Hari kerja terlambat dihitung mulai hari sesudah tanggal batas (hari batas itu sendiri belum terlambat).
    daysLate = Math.max(1, await countWorkingDays(db, new Date(dueAt.getTime() + 86400000), now));
  } else {
    daysLeft = await countWorkingDays(db, new Date(now.getTime() + 1), dueAt);
    status = daysLeft <= TASHIH_NEAR_DUE_WORKING_DAYS ? TASHIH_SLA_STATUS.NEAR_DUE : TASHIH_SLA_STATUS.IN_PROGRESS;
  }

  const of = target ? `${workingDaysUsed}/${target}` : `${workingDaysUsed}`;
  const summary = status === TASHIH_SLA_STATUS.OVERDUE
    ? `Berjalan ${of} hari kerja, terlambat ${daysLate} hari kerja.`
    : `Berjalan ${of} hari kerja, sisa ${daysLeft} hari kerja.`;

  return {
    stage,
    stage_label: TASHIH_STAGE_LABELS[stage],
    revision_round: round,
    target_working_days: target,
    working_days_used: workingDaysUsed,
    days_left: daysLeft,
    days_late: daysLate,
    started_at: iso(startedAt),
    due_at: iso(dueAt),
    status,
    status_label: TASHIH_SLA_LABELS[status],
    summary,
  };
}

/**
 * Lengkapi daftar permohonan dengan `tashih_sla` (batch, tanpa N+1). Hanya permohonan yang sedang
 * dalam sidang tashih yang diproses.
 */
export async function attachTashihSla(db, registrations, now = new Date()) {
  const result = new Map();
  const active = (registrations || []).filter(r => TASHIH_SLA_ACTIVE_STATUSES.includes(r.status));
  if (!active.length || !db?.physicalManuscriptHandover?.findMany) return result;
  const ids = active.map(r => r.id);

  const [handovers, letters, snapshots] = await Promise.all([
    db.physicalManuscriptHandover.findMany({
      where: { registration_id: { in: ids }, status: 'RECEIVED', tashih_due_at: { not: null } },
      select: { registration_id: true, created_at: true, handed_over_at: true, received_at: true, tashih_due_at: true },
    }),
    !db.officialDocument?.findMany ? [] : db.officialDocument.findMany({
      where: { registration_id: { in: ids }, document_type: 'REVISION_RETURN_LETTER' },
      select: { registration_id: true, version: true, created_at: true, content_snapshot: true },
    }),
    // Daftar ringkas tidak selalu memuat snapshot tarif/jenis pendaftaran; lengkapi seperlunya.
    active.every(r => r.fee_sla_snapshot !== undefined && r.registration_type !== undefined) || !db.registration?.findMany
      ? []
      : db.registration.findMany({
          where: { id: { in: ids } },
          select: { id: true, fee_sla_snapshot: true, registration_type: true },
        }),
  ]);
  const snapshotById = new Map(snapshots.map(s => [s.id, s]));

  for (const reg of active) {
    const latest = handovers
      .filter(h => h.registration_id === reg.id)
      .sort((a, b) => new Date(b.received_at) - new Date(a.received_at))[0];
    const full = { ...snapshotById.get(reg.id), ...reg };
    if (full.fee_sla_snapshot === undefined) full.fee_sla_snapshot = snapshotById.get(reg.id)?.fee_sla_snapshot;
    if (full.registration_type === undefined) full.registration_type = snapshotById.get(reg.id)?.registration_type;
    const sla = await computeTashihSla(db, {
      registration: full,
      handover: latest,
      letters: letters.filter(l => l.registration_id === reg.id),
      now,
    });
    if (sla) result.set(reg.id, sla);
  }
  return result;
}
