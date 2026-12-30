import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeVerificationSla,
  attachVerificationSla,
  pickVerificationAssignment,
} from '../../src/services/verification-sla.service.js';

// Kalender kerja Senin 2026-09-14 s.d. Rabu 2026-10-14 (Sabtu/Minggu libur).
const calendar = [];
for (let t = Date.UTC(2026, 8, 14); t <= Date.UTC(2026, 9, 14); t += 86400000) {
  const date = new Date(t);
  calendar.push({ date, is_working_day: ![0, 6].includes(date.getUTCDay()) });
}
const workingDay = {
  count: async ({ where }) => calendar.filter(d =>
    d.date >= where.date.gte && d.date <= where.date.lte
    && (where.is_working_day === undefined || d.is_working_day === where.is_working_day)).length,
};

// Senin 14 Sep 09:00 WIB, tenggat 2 HK = Selasa 15 Sep 23:59:59 WIB.
const assignedAt = new Date('2026-09-14T02:00:00Z');
const dueAt = new Date('2026-09-15T16:59:59.999Z');
const baseAssignment = {
  id: 'va-1', status: 'IN_PROGRESS', decision: null, assigned_at: assignedAt, started_at: assignedAt, due_at: dueAt,
  review_submitted_at: null, completed_at: null, result_sent_at: null, sla_outcome: null, sla_working_days_used: null,
};

test('SLA verifikasi terkunci saat TTD Kepala LPMQ: tetap Tepat Waktu walau lama menunggu PNBP & serah terima', async () => {
  const signedAt = new Date('2026-09-15T08:00:00Z'); // Selasa 15:00 WIB, dalam tenggat
  const assignment = {
    ...baseAssignment, status: 'COMPLETED', decision: 'PASSED',
    review_submitted_at: new Date('2026-09-15T03:00:00Z'), completed_at: signedAt, result_sent_at: signedAt,
    sla_outcome: 'ON_TIME', sla_working_days_used: 2,
  };
  const db = { workingDay };
  // "Sekarang" tiga minggu kemudian, pembayaran baru diverifikasi & menunggu konfirmasi distributor.
  const now = new Date('2026-10-07T03:00:00Z');
  const sla = await computeVerificationSla(db, {
    assignment,
    paraf: { signed_at: new Date('2026-09-15T05:00:00Z') },
    payment: { status: 'VERIFIED', verified_at: new Date('2026-10-01T03:00:00Z') },
    handover: { stage: 'VERIFICATION_TO_DISTRIBUTION', status: 'PENDING', handed_over_at: new Date('2026-10-06T03:00:00Z') },
    now,
  });

  assert.equal(sla.status, 'ON_TIME');
  assert.equal(sla.status_label, 'Tepat Waktu');
  assert.equal(sla.locked, true);
  assert.equal(sla.working_days_used, 2, 'Hari kerja terpakai berhenti di tanggal TTD');
  assert.equal(sla.cutoff_at, signedAt.toISOString());
  assert.equal(sla.days_late, 0);
  assert.equal(sla.used_minutes, 750, 'Senin 09.00–16.00 (360) + Selasa s.d. 15.00 (390)');
  assert.equal(sla.outcome, 'ON_TIME');
  assert.match(sla.summary, /^Target 2 HK · Selesai dalam 1 HK 5 jam · lebih cepat 2 jam 30 menit \(Tepat Waktu\)\.$/);

  // Hasil tidak bergantung pada "now": dihitung ulang setahun kemudian tetap sama.
  const later = await computeVerificationSla(db, { assignment, now: new Date('2027-09-01T00:00:00Z') });
  assert.equal(later.status, 'ON_TIME');
  assert.equal(later.working_days_used, 2);
});

test('SLA verifikasi dihitung dari penugasan (acuan due_at), bukan dari klik Mulai Pemeriksaan', async () => {
  // Ditugaskan Senin 09:00, baru mulai Selasa 09:00 WIB; "sekarang" Selasa 10:00 WIB.
  const assignment = { ...baseAssignment, started_at: new Date('2026-09-15T02:00:00Z') };
  const sla = await computeVerificationSla({ workingDay }, { assignment, now: new Date('2026-09-15T03:00:00Z') });
  assert.equal(sla.started_at, assignedAt.toISOString());
  assert.equal(sla.used_minutes, 510, 'Senin 09.00–16.00 (360) + Selasa 07.30–10.00 (150)');
});

test('SLA verifikasi terkunci walau sla_working_days_used belum tersimpan (hitung sampai TTD, bukan sekarang)', async () => {
  const signedAt = new Date('2026-09-15T08:00:00Z');
  const sla = await computeVerificationSla({ workingDay }, {
    assignment: { ...baseAssignment, decision: 'PASSED', completed_at: signedAt },
    now: new Date('2026-10-07T03:00:00Z'),
  });
  assert.equal(sla.status, 'ON_TIME');
  assert.equal(sla.working_days_used, 2);
});

test('SLA verifikasi melewati target sebelum TTD Kepala LPMQ tercatat Terlambat sesuai selisih HK sampai TTD', async () => {
  const signedAt = new Date('2026-09-18T04:00:00Z'); // Jumat 11:00 WIB, tenggat Selasa
  const sla = await computeVerificationSla({ workingDay }, {
    assignment: { ...baseAssignment, status: 'COMPLETED', decision: 'PASSED', completed_at: signedAt },
    now: new Date('2026-10-07T03:00:00Z'),
  });
  assert.equal(sla.status, 'OVERDUE');
  assert.equal(sla.status_label, 'Terlambat');
  assert.equal(sla.locked, true);
  assert.equal(sla.working_days_used, 5, 'Senin s.d. Jumat');
  assert.equal(sla.days_late, 3, 'Rabu, Kamis, Jumat sesudah tenggat Selasa');
  assert.equal(sla.used_minutes, 1920);
  assert.match(sla.summary, /terlambat 2 HK 2 jam\./);
});

test('SLA verifikasi yang belum disahkan berjalan sampai saat ini: Dalam Batas / Mendekati / Terlambat', async () => {
  const db = { workingDay };
  const running = await computeVerificationSla(db, { assignment: baseAssignment, now: new Date('2026-09-14T05:00:00Z') });
  assert.equal(running.status, 'IN_PROGRESS');
  assert.equal(running.locked, false);
  assert.equal(running.cutoff_at, null);
  assert.match(running.summary, /^Target 2 HK · Berjalan [\dHK jamenit]+\.$/);

  const near = await computeVerificationSla(db, { assignment: baseAssignment, now: new Date('2026-09-15T03:00:00Z') });
  assert.equal(near.status, 'NEAR_DUE');
  assert.equal(near.status_label, 'Mendekati Batas Waktu');

  const late = await computeVerificationSla(db, { assignment: baseAssignment, now: new Date('2026-09-17T03:00:00Z') });
  assert.equal(late.status, 'OVERDUE');
  assert.equal(late.days_late, 2);
  assert.match(late.summary, /^Target 2 HK · Berjalan .+ · terlambat .+\.$/);
  assert.equal(late.working_days_used, 4);
});

test('Progres pasca-verifikasi sampai Serah Terima ke Distributor', async () => {
  const signedAt = new Date('2026-09-15T08:00:00Z');
  const assignment = {
    ...baseAssignment, status: 'COMPLETED', decision: 'PASSED',
    review_submitted_at: new Date('2026-09-15T03:00:00Z'), completed_at: signedAt, result_sent_at: signedAt,
  };
  const waitingPayment = await computeVerificationSla({ workingDay }, { assignment, payment: { status: 'UNPAID' } });
  const keys = waitingPayment.progress.steps.map(s => s.key);
  assert.deepEqual(keys, ['SUBMITTED', 'PARAF', 'APPROVED', 'SENT', 'PAYMENT', 'HANDOVER']);
  assert.equal(waitingPayment.progress.steps[1].state, 'SKIPPED', 'Tanpa paraf: tahap dilewati');
  assert.equal(waitingPayment.progress.current_step, 'PAYMENT');
  assert.equal(waitingPayment.progress.current_label, 'Menunggu pembayaran PNBP');

  const received = await computeVerificationSla({ workingDay }, {
    assignment,
    payment: { status: 'VERIFIED', verified_at: new Date('2026-09-20T03:00:00Z') },
    handover: { stage: 'VERIFICATION_TO_DISTRIBUTION', status: 'RECEIVED', received_at: new Date('2026-09-22T03:00:00Z') },
  });
  assert.equal(received.progress.completed, true);
  assert.equal(received.progress.current_label, 'Sudah diserahterimakan ke distributor');

  const revision = await computeVerificationSla({ workingDay }, { assignment: { ...assignment, decision: 'REVISION_REQUIRED' } });
  assert.equal(revision.progress.steps.find(s => s.key === 'PAYMENT').state, 'SKIPPED');
});

test('Tanpa penugasan verifikasi: Belum Dimulai; penugasan dicabut diabaikan', async () => {
  const sla = await computeVerificationSla({ workingDay }, { assignment: null });
  assert.equal(sla.status, 'NOT_STARTED');
  assert.equal(pickVerificationAssignment([{ ...baseAssignment, status: 'REVOKED', assigned_at: new Date('2026-09-20') }, baseAssignment]).id, 'va-1');
});

test('attachVerificationSla memetakan data batch per permohonan', async () => {
  let calendarReads = 0;
  const db = {
    // Kalender hanya boleh dibaca sekali per daftar, bukan sekali per permohonan.
    workingDay: { findMany: async () => { calendarReads++; return calendar; } },
    verificationAssignment: { findMany: async () => [{ ...baseAssignment, registration_id: 'reg-1' }] },
    paymentRecord: { findMany: async () => [] },
    physicalManuscriptHandover: { findMany: async () => [] },
    approvalParaf: { findMany: async () => [] },
  };
  const map = await attachVerificationSla(db, [{ id: 'reg-1' }, { id: 'reg-2' }], new Date('2026-09-14T05:00:00Z'));
  assert.equal(map.get('reg-1').status, 'IN_PROGRESS');
  assert.equal(map.get('reg-2').status, 'NOT_STARTED');
  assert.equal(calendarReads, 1);
});
