import { prisma } from '../config/database.js';
import { fail } from './workflow-utils.js';
import { MINUTES_PER_WORKDAY, addWorkMinutes, slaRatio, weekdayRule, workMinutesBetween } from './work-minutes.js';

export const WORK_HOURS_CONFIG = {
  START_HOUR: 8,
  END_HOUR: 16,
  TIMEZONE: 'Asia/Jakarta',
  CUTOFF_HOUR_JAKARTA: 16,
};

export const jakartaDate = date => new Date(date.getTime() + 7 * 3600000).toISOString().slice(0, 10);

const CALENDAR_GAP = 'Tenggat penugasan belum dapat dihitung karena ada tanggal yang belum tercatat pada kalender kerja. Minta administrator melengkapi seluruh tanggal, termasuk hari libur.';
const CALENDAR_END = 'Kalender kerja belum tersedia sampai akhir durasi penugasan. Minta administrator menambahkan kalender periode berikutnya, lalu ulangi penugasan.';
const dayKey = date => date.toISOString().slice(0, 10);

// Tenggat = waktu mulai + (HK × 450) menit kerja efektif, dihitung maju per menit (SLA LPMQ §2).
// Kalender wajib lengkap (termasuk libur) agar libur nasional/cuti bersama tidak terlewat.
export async function calculateDueAt(db, start, days) {
  if (!Number.isInteger(days) || days < 1) fail(409, 'Tenggat penugasan belum dapat dihitung karena durasi layanan pada pengajuan tidak lengkap. Minta administrator memeriksa data durasi layanan.');
  const rows = await db.workingDay.findMany({ where: { date: { gte: new Date(`${jakartaDate(start)}T00:00:00Z`) } }, orderBy: { date: 'asc' }, take: 3660 });
  const calendar = new Map(rows.map(row => [dayKey(row.date), row.is_working_day]));
  const last = rows.length ? dayKey(rows[rows.length - 1].date) : null;
  const due = addWorkMinutes(start, days * MINUTES_PER_WORKDAY, day => {
    if (calendar.has(day)) return calendar.get(day);
    return fail(409, !last || day > last ? CALENDAR_END : CALENDAR_GAP);
  });
  return due || fail(409, CALENDAR_END);
}

// Kalender kerja untuk menghitung durasi (tidak ketat): tanggal yang belum tercatat memakai aturan Senin–Jumat.
// holidays = hari Senin–Jumat yang libur/cuti bersama, dikirim ke frontend untuk hitung mundur langsung.
export async function workingCalendar(db, from, to) {
  const gte = new Date(`${jakartaDate(new Date(from))}T00:00:00Z`);
  const lte = new Date(`${jakartaDate(new Date(to))}T00:00:00Z`);
  const rows = db?.workingDay?.findMany && lte >= gte
    ? await db.workingDay.findMany({ where: { date: { gte, lte } }, select: { date: true, is_working_day: true } })
    : [];
  const calendar = new Map(rows.map(row => [dayKey(new Date(row.date)), row.is_working_day]));
  return {
    isWorkingDay: day => (calendar.has(day) ? calendar.get(day) : weekdayRule(day)),
    holidays: [...calendar].filter(([day, working]) => !working && weekdayRule(day)).map(([day]) => day).sort(),
    workdays: [...calendar].filter(([day, working]) => working && !weekdayRule(day)).map(([day]) => day).sort(),
  };
}

// Daftar menghitung SLA banyak baris sekaligus: kalender kerja dibaca sekali, lalu dijawab dari memori
// lewat bentuk panggilan yang sama, sehingga bisa dipakai sebagai `db` oleh semua fungsi SLA di atas dan di bawah.
export async function preloadCalendar(db) {
  const rows = await db.workingDay.findMany({ orderBy: { date: 'asc' }, select: { date: true, is_working_day: true } });
  const pick = ({ date: { gte, lte } = {}, is_working_day: working } = {}) => rows.filter(row =>
    (!gte || row.date >= gte) && (!lte || row.date <= lte) && (working === undefined || row.is_working_day === working));
  return {
    workingDay: {
      findMany: async ({ where, take } = {}) => pick(where).slice(0, take),
      count: async ({ where } = {}) => pick(where).length,
    },
  };
}

export async function markOverdue(now = new Date()) {
  return prisma.$transaction(async tx => {
    const overdue = await tx.assignment.findMany({ where: { status: { in: ['ASSIGNED', 'IN_PROGRESS'] }, due_at: { lt: now } } });
    let count = 0;
    for (const assignment of overdue) {
      const result = await tx.assignment.updateMany({ where: { id: assignment.id, status: { in: ['ASSIGNED', 'IN_PROGRESS'] }, due_at: { lt: now } }, data: { status: 'OVERDUE' } });
      if (result.count) {
        count++;
        await tx.auditLog.create({ data: { action: 'SLA_OVERDUE', subject_type: 'Assignment', subject_id: assignment.id, after_json: { due_at: assignment.due_at.toISOString() } } });
      }
    }
    return { count };
  });
}

/**
 * Menghitung selisih hari kerja antara dua waktu (from -> to) berbasis kalender kerja resmi (working_days).
 * @param {object} db Prisma client atau transaction
 * @param {Date|string} from Waktu mulai (misal: started_at atau assigned_at)
 * @param {Date|string} to Waktu selesai (misal: completed_at)
 * @param {object} options Opsi perhitungan { applyCutoff: boolean, cutoffHour: number }
 * @returns {Promise<number>} Jumlah hari kerja yang digunakan
 */
export async function countWorkingDays(db, from, to, options = {}) {
  if (!from || !to) return 0;
  const fromDate = from instanceof Date ? from : new Date(from);
  const toDate = to instanceof Date ? to : new Date(to);

  let baseStart = fromDate;
  const applyCutoff = Boolean(options?.applyCutoff);
  if (applyCutoff) {
    const jakartaHour = new Date(fromDate.getTime() + 7 * 3600000).getUTCHours();
    const cutoff = options.cutoffHour ?? WORK_HOURS_CONFIG.CUTOFF_HOUR_JAKARTA;
    if (jakartaHour >= cutoff) {
      baseStart = new Date(fromDate.getTime() + 24 * 3600000);
    }
  }

  const startJakarta = jakartaDate(baseStart);
  const endJakarta = jakartaDate(toDate);
  const dStart = new Date(`${startJakarta}T00:00:00Z`);
  const dEnd = new Date(`${endJakarta}T00:00:00Z`);

  if (dEnd < dStart) return 0;

  const count = await db.workingDay.count({
    where: {
      date: {
        gte: dStart,
        lte: dEnd,
      },
      is_working_day: true,
    },
  });

  // Jika tabel kalender kerja belum terisi untuk rentang tanggal ini,
  // gunakan estimasi hari kerja standar (Senin-Jumat) agar metrik SLA tidak 0 secara diam-diam.
  const totalInCalendar = await db.workingDay.count({
    where: {
      date: {
        gte: dStart,
        lte: dEnd,
      },
    },
  });

  if (totalInCalendar === 0) {
    let standardDays = 0;
    const cur = new Date(dStart);
    while (cur <= dEnd) {
      const day = cur.getUTCDay();
      if (day !== 0 && day !== 6) standardDays++;
      cur.setUTCDate(cur.getUTCDate() + 1);
    }
    return standardDays;
  }

  return count;
}

/**
 * Menentukan klasifikasi hasil SLA verifikasi (EARLY, ON_TIME, LATE).
 * Mengacu pada tanggal dan waktu Indonesia Barat (Asia/Jakarta):
 * - EARLY: tanggal selesai < tanggal due_at
 * - ON_TIME: tanggal selesai = tanggal due_at DAN waktu selesai <= due_at
 * - LATE: selebihnya
 * - null: jika dueAt atau completedAt tidak tersedia
 * @param {Date|string} dueAt Tenggat waktu SLA
 * @param {Date|string} completedAt Waktu Kepala LPMQ mengesahkan hasil verifikasi
 * @returns {'EARLY'|'ON_TIME'|'LATE'|null}
 */
export function determineVerificationSlaOutcome(dueAt, completedAt) {
  if (!dueAt || !completedAt) return null;
  const dDue = dueAt instanceof Date ? dueAt : new Date(dueAt);
  const dCompleted = completedAt instanceof Date ? completedAt : new Date(completedAt);

  const completedJakarta = jakartaDate(dCompleted);
  const dueJakarta = jakartaDate(dDue);

  if (completedJakarta < dueJakarta) {
    return 'EARLY';
  }
  if (completedJakarta === dueJakarta && dCompleted.getTime() <= dDue.getTime()) {
    return 'ON_TIME';
  }
  return 'LATE';
}

/**
 * Menghitung metrik SLA penugasan sidang untuk sebuah registrasi.
 * Mengembalikan { elapsed_working_days, target_working_days, due_at, sla_status, status_label }
 * @param {object} db Prisma client atau transaction
 * @param {object} item Registrasi bersangkutan (termasuk assignments, physical_handovers, service_type)
 * @param {Date} now Waktu acuan sekarang (default: new Date())
 * @returns {Promise<object>}
 */
export async function computeRegistrationSla(db, item, now = new Date()) {
  if (!item) {
    return {
      elapsed_working_days: 0,
      target_working_days: 15,
      due_at: null,
      sla_status: 'ON_TIME',
      status_label: 'Tepat Waktu',
    };
  }

  // Iterasi terbaru dulu: query daftar memuat penugasan tanpa urutan.
  const assignments = [...(item.assignments || [])].sort((a, b) =>
    (b.iteration || 0) - (a.iteration || 0) || new Date(b.created_at || 0) - new Date(a.created_at || 0));
  const latestAssignment = assignments[0];
  // Iterasi baru (perbaikan/dumi) yang belum ditugaskan tidak boleh memakai tenggat iterasi lama.
  const waitingNewRound = !latestAssignment || ['WAITING_DISTRIBUTOR_RECEIPT', 'WAITING_DISTRIBUTION'].includes(item.status);
  const roundAssignments = waitingNewRound
    ? []
    : assignments.filter(a => a.iteration === latestAssignment.iteration && a.status !== 'REVOKED');
  const roundRef = roundAssignments[0] || (waitingNewRound ? null : latestAssignment);
  const dueMeta = roundRef?.due_meta || {};
  // Tahap iterasi baru dibaca dari surat pengembalian terakhir (version = nomor iterasi), sama seperti saat loket menerima naskah.
  const lastRevKind = (item.official_documents || [])
    .filter(d => d.document_type === 'REVISION_RETURN_LETTER')
    .sort((a, b) => (b.version || 0) - (a.version || 0))[0]?.content_snapshot?.revision_kind;
  const stage = roundRef?.stage
    || (latestAssignment
      ? (lastRevKind === 'NASKAH_DUMI' || (!lastRevKind && latestAssignment.stage === 'DUMMY') ? 'DUMMY' : 'REVISION')
      : (item.registration_type === 'EXTENSION' ? 'DUMMY' : 'INITIAL'));

  // Serah-terima fisik terakhir yang sudah diterima (awal hitung SLA iterasi berjalan)
  const receivedHandover = (Array.isArray(item.physical_handovers) ? item.physical_handovers : [])
    .filter(h => h.status === 'RECEIVED' && h.received_at)
    .sort((a, b) => new Date(b.received_at) - new Date(a.received_at))[0] || null;

  // 1. Target working days (HK): SLA yang dipakai saat penugasan (due_meta), lalu hasil kalkulator verifikator
  let targetWorkingDays = Number(dueMeta.sla_days) || stageSlaDays(item, stage);

  // 2. Start Date: awal yang sama dengan perhitungan tenggat penugasan
  let startDate = dueMeta.start
    ? new Date(dueMeta.start)
    : receivedHandover
    ? new Date(receivedHandover.received_at)
    : (item.stage_entered_at ? new Date(item.stage_entered_at) : new Date(item.created_at || now));

  // 3. Due At (tanggal jatuh tempo resmi)
  let dueAt = roundRef?.due_at
    ? new Date(roundRef.due_at)
    : (receivedHandover?.tashih_due_at ? new Date(receivedHandover.tashih_due_at) : null);

  // Tanpa surat pengembalian (mis. daftar portal penerbit), target = jumlah HK sampai tenggat loket,
  // yang dihitung dari SLA tahap yang benar saat naskah diterima.
  if (waitingNewRound && latestAssignment && !lastRevKind && dueAt) {
    const span = await workingCalendar(db, startDate, dueAt);
    targetWorkingDays = Math.round(workMinutesBetween(startDate, dueAt, span.isWorkingDay) / MINUTES_PER_WORKDAY) || targetWorkingDays;
  }

  if (!dueAt) {
    try {
      dueAt = await calculateDueAt(db, startDate, targetWorkingDays);
    } catch {
      // Kalender belum lengkap: estimasi tetap memakai libur yang sudah tercatat, sisanya Senin–Jumat.
      const span = await workingCalendar(db, startDate, new Date(startDate.getTime() + 366 * 86400000));
      dueAt = addWorkMinutes(startDate, targetWorkingDays * MINUTES_PER_WORKDAY, span.isWorkingDay);
    }
  }

  // 4. Elapsed working days (hari kerja berjalan)
  const roundCompleted = roundAssignments.length > 0 && roundAssignments.every(a => a.status === 'COMPLETED');
  let endDate = now;
  if (roundCompleted) {
    const reviews = roundAssignments.flatMap(a => a.reviews || []);
    const sortedReviews = reviews
      .filter(r => r.completed_at)
      .sort((a, b) => new Date(b.completed_at) - new Date(a.completed_at));
    if (sortedReviews[0]?.completed_at) {
      endDate = new Date(sortedReviews[0].completed_at);
    }
  }

  let elapsedWorkingDays = 0;
  try {
    elapsedWorkingDays = await countWorkingDays(db, startDate, endDate, { applyCutoff: true });
  } catch {
    let cur = new Date(startDate);
    const end = new Date(endDate);
    while (cur <= end) {
      const day = cur.getUTCDay();
      if (day !== 0 && day !== 6) elapsedWorkingDays++;
      cur = new Date(cur.getTime() + 24 * 3600000);
    }
  }
  elapsedWorkingDays = Math.max(0, elapsedWorkingDays);

  // 5. Menit kerja (SLA LPMQ): target, terpakai, sisa; tenggat berjalan per menit.
  // Penilaian SLA sesuai template: target = HK tahap × 450 menit sejak mulai, bukan tenggat yang dipilih distributor.
  const slaDays = Number(dueMeta.sla_days) || 0;
  const calendarEnd = new Date(Math.max(endDate.getTime(), dueAt ? dueAt.getTime() : 0, now.getTime(), startDate.getTime() + (targetWorkingDays * 2 + 30) * 86400000));
  const calendar = await workingCalendar(db, startDate, calendarEnd);
  const targetMinutes = slaDays
    ? slaDays * MINUTES_PER_WORKDAY
    : Math.round(dueAt ? workMinutesBetween(startDate, dueAt, calendar.isWorkingDay) : targetWorkingDays * MINUTES_PER_WORKDAY);
  const slaDueAt = slaDays ? addWorkMinutes(startDate, targetMinutes, calendar.isWorkingDay) : dueAt;
  const usedMinutes = Math.round(workMinutesBetween(startDate, endDate, calendar.isWorkingDay));

  let slaStatus = 'ON_TIME';
  let statusLabel = 'Tepat Waktu';

  if (item.status === 'REVISION_REQUIRED') {
    slaStatus = 'PAUSED';
    statusLabel = 'Jeda SLA';
  } else if (slaDueAt && endDate.getTime() > slaDueAt.getTime()) {
    slaStatus = 'OVERDUE';
    statusLabel = 'Terlambat';
  } else if (slaDueAt && !roundCompleted && targetMinutes - usedMinutes <= MINUTES_PER_WORKDAY) {
    slaStatus = 'WARNING';
    statusLabel = 'Mendekati Tenggat';
  }

  return {
    elapsed_working_days: elapsedWorkingDays,
    target_working_days: targetWorkingDays,
    due_at: dueAt ? dueAt.toISOString() : null,
    sla_due_at: slaDueAt ? slaDueAt.toISOString() : null,
    sla_status: slaStatus,
    status_label: statusLabel,
    stage,
    started_at: startDate.toISOString(),
    completed_at: roundCompleted ? endDate.toISOString() : null,
    target_minutes: targetMinutes,
    used_minutes: usedMinutes,
    remaining_minutes: targetMinutes - usedMinutes,
    sla_ratio: slaRatio(targetMinutes, usedMinutes),
    holidays: calendar.holidays,
    workdays: calendar.workdays,
    total: await pentashihanTotal(db, assignments, now, item),
  };
}

// SLA total pentashihan (§4.5): total target vs total durasi seluruh tahap yang sudah berjalan
// (Awal/Revisi/Dumi). Jeda saat naskah di tangan penerbit tidak dihitung.
// HK tahap dari kalkulator verifikator, lalu durasi layanan, lalu bawaan.
function stageSlaDays(item, stage) {
  const days = item.fee_sla_snapshot?.[`sla_${stage.toLowerCase()}_days`]
    || (item.service_type && (stage === 'INITIAL' ? item.service_type.duration_initial
      : stage === 'REVISION' ? item.service_type.duration_revision : item.service_type.duration_dummy));
  return Number(days) || (stage === 'INITIAL' ? 15 : stage === 'REVISION' ? 7 : 3);
}

async function pentashihanTotal(db, assignments, now, item = {}) {
  const rounds = new Map();
  for (const a of assignments) {
    if (a.status === 'REVOKED') continue;
    if (!rounds.has(a.iteration)) rounds.set(a.iteration, []);
    rounds.get(a.iteration).push(a);
  }
  const stages = [];
  for (const [iteration, list] of [...rounds].sort((x, y) => (x[0] || 0) - (y[0] || 0))) {
    // Kelompok: banyak penugasan per iterasi, tidak semua membawa due_meta lengkap. Jangan sampai iterasinya hilang.
    const meta = (list.find(a => Number(a.due_meta?.sla_days)) || list.find(a => a.due_meta?.start) || {}).due_meta || {};
    const createdTimes = list.map(a => new Date(a.created_at).getTime()).filter(Number.isFinite);
    const start = meta.start || (createdTimes.length ? Math.min(...createdTimes) : null);
    if (!start) continue;
    const stage = list[0].stage;
    const days = Number(meta.sla_days) || stageSlaDays(item, stage);
    const done = list.every(a => a.status === 'COMPLETED');
    // Anggota kelompok yang digugurkan rekap/keputusan distributor tidak punya hasil telaah: pakai waktu penutupannya.
    const finished = Math.max(0, ...list.flatMap(a => a.reviews || []).filter(r => r.completed_at).map(r => new Date(r.completed_at).getTime()),
      ...(done ? list.filter(a => !(a.reviews || []).length && a.updated_at).map(a => new Date(a.updated_at).getTime()) : []));
    stages.push({ iteration, stage, start: new Date(start), end: done && finished ? new Date(finished) : now, done, target_minutes: days * MINUTES_PER_WORKDAY });
  }
  if (!stages.length) return null;
  const calendar = await workingCalendar(db, stages[0].start, now);
  for (const st of stages) st.used_minutes = Math.round(workMinutesBetween(st.start, st.end, calendar.isWorkingDay));
  const targetMinutes = stages.reduce((sum, st) => sum + st.target_minutes, 0);
  const usedMinutes = stages.reduce((sum, st) => sum + st.used_minutes, 0);
  const ratio = slaRatio(targetMinutes, usedMinutes);
  return {
    target_minutes: targetMinutes,
    used_minutes: usedMinutes,
    sla_ratio: ratio,
    status_label: usedMinutes <= targetMinutes ? 'Memenuhi SLA' : 'Melebihi Target',
    stages: stages.map(st => ({
      iteration: st.iteration, stage: st.stage, started_at: st.start.toISOString(), completed_at: st.done ? st.end.toISOString() : null,
      target_minutes: st.target_minutes, used_minutes: st.used_minutes, sla_ratio: slaRatio(st.target_minutes, st.used_minutes),
    })),
  };
}

// SLA verifikasi akun penerbit: tiap putaran pemeriksaan (pengajuan -> keputusan admin) bertarget 2 HK = 900 menit kerja.
// Saat PERLU_PERBAIKAN berkas di tangan penerbit (jeda, tidak dihitung). Semua putaran dijumlahkan seperti SLA total template.
export const ACCOUNT_SLA_DAYS = 2;
const GAP_MS = 60000;
export async function computeAccountSla(db, reg, now = new Date(), preloaded = {}) {
  // Hasil migrasi tidak punya waktu pemeriksaan (tanggal putusan = tanggal daftar); bila dihitung, tampak selesai 0 menit.
  if (!reg?.created_at || reg.registration_code?.startsWith('REG-PUB-LAMA-')) return null;
  const target = ACCOUNT_SLA_DAYS * MINUTES_PER_WORKDAY;
  const created = new Date(reg.created_at).getTime();
  // shortcut: 2 query per pendaftaran; batch bila daftar admin terasa lambat.
  const [logs, docs] = preloaded.logs || preloaded.documents
    ? [preloaded.logs || [], preloaded.documents || []]
    : reg.id && db?.auditLog?.findMany
    ? await Promise.all([
      db.auditLog.findMany({
        where: { subject_type: 'PublisherRegistration', subject_id: reg.id, action: { in: ['DECIDE_PUBLISHER_REGISTRATION', 'SUBMIT_PUBLISHER_REVISION'] } },
        select: { action: true, created_at: true },
      }),
      db.publisherRegistrationDocument?.findMany ? db.publisherRegistrationDocument.findMany({ where: { registration_id: reg.id }, select: { created_at: true } }) : [],
    ])
    : [[], []];
  const time = v => new Date(v).getTime();
  // Waktu pengajuan: awal + tiap perbaikan (audit; data lama: waktu unggah dokumen perbaikan).
  const submits = [created,
    ...logs.filter(l => l.action === 'SUBMIT_PUBLISHER_REVISION').map(l => time(l.created_at)),
    ...docs.map(d => time(d.created_at)).filter(t => t - created > GAP_MS)]
    .sort((x, y) => x - y)
    .filter((t, i, list) => i === 0 || t - list[i - 1] > GAP_MS);
  const decisions = logs.filter(l => l.action === 'DECIDE_PUBLISHER_REGISTRATION').map(l => time(l.created_at)).sort((x, y) => x - y);
  if (reg.decided_at && !decisions.some(d => Math.abs(d - time(reg.decided_at)) < GAP_MS)) decisions.push(time(reg.decided_at));
  decisions.sort((x, y) => x - y);

  const running = reg.status === 'DIAJUKAN';
  const rounds = [];
  submits.forEach((start, i) => {
    const next = submits[i + 1] ?? Infinity;
    const end = decisions.find(d => d >= start && d < next);
    const last = i === submits.length - 1;
    if (end) rounds.push({ start, end });
    else if (last && running) rounds.push({ start, end: null });
  });
  if (!rounds.length) return null;

  const current = rounds[rounds.length - 1];
  const calendar = preloaded.calendar || await workingCalendar(db, new Date(created), new Date(Math.max(now.getTime(), current.start + 30 * 86400000)));
  const detailed = rounds.map((r, i) => {
    const due = addWorkMinutes(new Date(r.start), target, calendar.isWorkingDay);
    const used = Math.round(workMinutesBetween(new Date(r.start), new Date(r.end ?? now.getTime()), calendar.isWorkingDay));
    return {
      round: i + 1,
      started_at: new Date(r.start).toISOString(),
      due_at: due.toISOString(),
      completed_at: r.end ? new Date(r.end).toISOString() : null,
      used_minutes: used,
      outcome: r.end ? determineVerificationSlaOutcome(due, new Date(r.end)) : null,
    };
  });
  const totalUsed = detailed.reduce((sum, r) => sum + r.used_minutes, 0);
  const totalTarget = target * detailed.length;
  const latest = detailed[detailed.length - 1];
  return {
    paused: reg.status === 'PERLU_PERBAIKAN',
    round: latest.round,
    started_at: latest.started_at,
    due_at: latest.due_at,
    completed_at: latest.completed_at,
    target_minutes: target,
    used_minutes: latest.used_minutes,
    outcome: latest.outcome,
    rounds: detailed,
    total: {
      rounds: detailed.length,
      target_minutes: totalTarget,
      used_minutes: totalUsed,
      sla_ratio: slaRatio(totalTarget, totalUsed),
      status_label: totalUsed <= totalTarget ? 'Memenuhi SLA' : 'Melebihi Target',
    },
    holidays: calendar.holidays,
    workdays: calendar.workdays,
  };
}

// Batas SLA tiap penugasan pentashihan = mulai tahap + (sla_days × 450) menit kerja, bukan tenggat pilihan distributor.
// Penugasan lama tanpa due_meta memakai due_at. Satu query kalender untuk seluruh daftar.
export async function attachSlaDueAt(db, assignments = []) {
  const metas = assignments.map(a => ({ start: a.due_meta?.start ? new Date(a.due_meta.start) : null, days: Number(a.due_meta?.sla_days) || 0 }));
  const starts = metas.filter(m => m.start && m.days).map(m => m.start.getTime());
  if (!starts.length) return assignments.map(a => ({ ...a, sla_due_at: a.due_at || null }));
  const maxDays = Math.max(...metas.map(m => m.days));
  const lastDue = Math.max(0, ...assignments.map(a => (a.due_at ? new Date(a.due_at).getTime() : 0)));
  const calendar = await workingCalendar(db, new Date(Math.min(...starts)), new Date(Math.max(Math.max(...starts) + (maxDays * 2 + 30) * 86400000, lastDue + 86400000)));
  return assignments.map((a, i) => {
    const has = metas[i].start && metas[i].days;
    if (!has) return { ...a, sla_due_at: a.due_at || null, sla_started_at: null, sla_target_minutes: null, sla_holidays: [], sla_workdays: [] };
    // SLA pentashih = tanggal target pilihan distributor (sampai jam kerja terakhir hari itu); SLA utama naskah tetap HK × 450.
    const chosen = a.due_at ? Math.round(workMinutesBetween(metas[i].start, new Date(a.due_at), calendar.isWorkingDay)) : 0;
    const target = chosen > 0 ? chosen : metas[i].days * MINUTES_PER_WORKDAY;
    return {
      ...a,
      sla_due_at: addWorkMinutes(metas[i].start, target, calendar.isWorkingDay),
      // Untuk badge "Tepat Waktu/Terlambat X%" yang dihitung langsung di frontend.
      sla_started_at: metas[i].start,
      sla_target_minutes: target,
      sla_holidays: calendar.holidays,
      sla_workdays: calendar.workdays,
    };
  });
}
