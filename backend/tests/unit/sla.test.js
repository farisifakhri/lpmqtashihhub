import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateDueAt, jakartaDate, computeRegistrationSla } from '../../src/services/sla.service.js';

test('SLA calculateDueAt: Monday 17:00 WIB with 2 business days lands on Wednesday 16:00 (after hours counts from next day)', async () => {
  // Calendar covering Monday 2026-09-14 to Thursday 2026-09-17
  const calendarDays = [
    { date: new Date('2026-09-14T00:00:00Z'), is_working_day: true }, // Senin
    { date: new Date('2026-09-15T00:00:00Z'), is_working_day: true }, // Selasa
    { date: new Date('2026-09-16T00:00:00Z'), is_working_day: true }, // Rabu
    { date: new Date('2026-09-17T00:00:00Z'), is_working_day: true }, // Kamis
  ];

  const db = {
    workingDay: {
      findMany: async ({ where }) => {
        const gteDate = where.date?.gte;
        return calendarDays.filter(d => d.date >= gteDate);
      },
    },
  };

  // 17:00 WIB = 10:00 UTC
  const mondayPastCutoff = new Date('2026-09-14T10:00:00Z');
  const due = await calculateDueAt(db, mondayPastCutoff, 2);

  // 900 menit kerja: Selasa + Rabu penuh, habis Rabu 16.00 WIB
  assert.equal(due.toISOString(), '2026-09-16T09:00:00.000Z');
  assert.equal(jakartaDate(due), '2026-09-16');
});

test('SLA calculateDueAt: Monday 10:00 WIB with 2 business days lands on Wednesday 10:00', async () => {
  const calendarDays = [
    { date: new Date('2026-09-14T00:00:00Z'), is_working_day: true }, // Senin
    { date: new Date('2026-09-15T00:00:00Z'), is_working_day: true }, // Selasa
    { date: new Date('2026-09-16T00:00:00Z'), is_working_day: true }, // Rabu
  ];

  const db = {
    workingDay: {
      findMany: async ({ where }) => {
        const gteDate = where.date?.gte;
        return calendarDays.filter(d => d.date >= gteDate);
      },
    },
  };

  // 10:00 WIB = 03:00 UTC
  const mondayMorning = new Date('2026-09-14T03:00:00Z');
  const due = await calculateDueAt(db, mondayMorning, 2);

  // Senin 300 + Selasa 450 + Rabu 150 menit = Rabu 10.00 WIB
  assert.equal(due.toISOString(), '2026-09-16T03:00:00.000Z');
  assert.equal(jakartaDate(due), '2026-09-16');
});

test('SLA calculateDueAt: Friday 17:00 WIB with 2 business days skips weekend and lands on Tuesday', async () => {
  const calendarDays = [
    { date: new Date('2026-09-18T00:00:00Z'), is_working_day: true },  // Jumat
    { date: new Date('2026-09-19T00:00:00Z'), is_working_day: false }, // Sabtu
    { date: new Date('2026-09-20T00:00:00Z'), is_working_day: false }, // Minggu
    { date: new Date('2026-09-21T00:00:00Z'), is_working_day: true },  // Senin (Hari ke-1)
    { date: new Date('2026-09-22T00:00:00Z'), is_working_day: true },  // Selasa (Hari ke-2)
  ];

  const db = {
    workingDay: {
      findMany: async ({ where }) => {
        const gteDate = where.date?.gte;
        return calendarDays.filter(d => d.date >= gteDate);
      },
    },
  };

  // Jumat 17:00 WIB
  const fridayEvening = new Date('2026-09-18T10:00:00Z');
  const due = await calculateDueAt(db, fridayEvening, 2);

  assert.equal(due.toISOString(), '2026-09-22T09:00:00.000Z');
  assert.equal(jakartaDate(due), '2026-09-22');
});

test('SLA calculateDueAt: Monday 17:00 WIB with Tuesday Holiday lands on Thursday', async () => {
  const calendarDays = [
    { date: new Date('2026-09-14T00:00:00Z'), is_working_day: true },  // Senin
    { date: new Date('2026-09-15T00:00:00Z'), is_working_day: false }, // Selasa (Libur Nasional)
    { date: new Date('2026-09-16T00:00:00Z'), is_working_day: true },  // Rabu (Hari ke-1)
    { date: new Date('2026-09-17T00:00:00Z'), is_working_day: true },  // Kamis (Hari ke-2)
  ];

  const db = {
    workingDay: {
      findMany: async ({ where }) => {
        const gteDate = where.date?.gte;
        return calendarDays.filter(d => d.date >= gteDate);
      },
    },
  };

  const mondayPastCutoff = new Date('2026-09-14T10:00:00Z');
  const due = await calculateDueAt(db, mondayPastCutoff, 2);

  assert.equal(due.toISOString(), '2026-09-17T09:00:00.000Z');
  assert.equal(jakartaDate(due), '2026-09-17');
});

test('computeRegistrationSla: calculates target, elapsed, due_at, and ON_TIME status', async () => {
  const calendarDays = [
    { date: new Date('2026-09-14T00:00:00Z'), is_working_day: true }, // Senin
    { date: new Date('2026-09-15T00:00:00Z'), is_working_day: true }, // Selasa
    { date: new Date('2026-09-16T00:00:00Z'), is_working_day: true }, // Rabu
    { date: new Date('2026-09-17T00:00:00Z'), is_working_day: true }, // Kamis
    { date: new Date('2026-09-18T00:00:00Z'), is_working_day: true }, // Jumat
  ];

  const db = {
    workingDay: {
      findMany: async ({ where }) => {
        const gteDate = where.date?.gte;
        return calendarDays.filter(d => d.date >= gteDate);
      },
      count: async () => calendarDays.length,
    },
  };

  const reg = {
    id: 'reg-sla-1',
    status: 'TASHIH_IN_PROGRESS',
    stage_entered_at: new Date('2026-09-14T02:00:00Z'), // Senin 09:00 WIB
    fee_sla_snapshot: {
      sla_initial_days: 5,
    },
    physical_handovers: [
      { status: 'RECEIVED', received_at: new Date('2026-09-14T02:00:00Z') },
    ],
    assignments: [
      { stage: 'INITIAL', status: 'IN_PROGRESS', due_at: new Date('2026-09-18T16:59:59.999Z') },
    ],
  };

  const now = new Date('2026-09-15T05:00:00Z'); // Selasa 12:00 WIB (hari ke-2)
  const result = await computeRegistrationSla(db, reg, now);

  assert.equal(result.target_working_days, 5);
  assert.equal(result.sla_status, 'ON_TIME');
  assert.equal(result.status_label, 'Tepat Waktu');
  assert.equal(result.due_at, '2026-09-18T16:59:59.999Z');
});

test('computeRegistrationSla: status OVERDUE when now is past due_at', async () => {
  const db = {
    workingDay: {
      findMany: async () => [],
      count: async () => 0,
    },
  };

  const reg = {
    id: 'reg-sla-overdue',
    status: 'TASHIH_IN_PROGRESS',
    assignments: [
      { stage: 'INITIAL', status: 'OVERDUE', due_at: new Date('2026-09-10T16:59:59.999Z') },
    ],
  };

  const now = new Date('2026-09-15T05:00:00Z');
  const result = await computeRegistrationSla(db, reg, now);

  assert.equal(result.sla_status, 'OVERDUE');
  assert.equal(result.status_label, 'Terlambat');
});

test('computeRegistrationSla: status PAUSED when registration is REVISION_REQUIRED (B-08)', async () => {
  const db = {
    workingDay: {
      findMany: async () => [],
      count: async () => 0,
    },
  };

  const reg = {
    id: 'reg-sla-paused',
    status: 'REVISION_REQUIRED',
    assignments: [
      { stage: 'INITIAL', status: 'COMPLETED', due_at: new Date('2026-09-20T16:59:59.999Z') },
    ],
  };

  const now = new Date('2026-09-15T05:00:00Z');
  const result = await computeRegistrationSla(db, reg, now);

  assert.equal(result.sla_status, 'PAUSED');
  assert.equal(result.status_label, 'Jeda SLA');
});

// Kalender Senin-Jumat lengkap untuk rentang 2026-11-01 s.d. 2027-01-31
const fullCalendarDb = () => {
  const days = [];
  for (let t = Date.UTC(2026, 10, 1); t <= Date.UTC(2027, 0, 31); t += 86400000) {
    const d = new Date(t);
    days.push({ date: d, is_working_day: d.getUTCDay() !== 0 && d.getUTCDay() !== 6 });
  }
  const inRange = (d, w) => (!w?.gte || d.date >= w.gte) && (!w?.gt || d.date > w.gt) && (!w?.lte || d.date <= w.lte);
  return {
    workingDay: {
      findMany: async ({ where }) => days.filter(d => inRange(d, where.date)),
      count: async ({ where }) => days.filter(d => inRange(d, where.date) && (where.is_working_day === undefined || d.is_working_day === where.is_working_day)).length,
    },
  };
};

test('computeRegistrationSla: penugasan tak berurutan tetap memakai iterasi terbaru dan SLA due_meta', async () => {
  const reg = {
    status: 'TASHIH_IN_PROGRESS',
    fee_sla_snapshot: { sla_initial_days: 22, sla_revision_days: 12 },
    physical_handovers: [{ status: 'RECEIVED', received_at: new Date('2026-12-01T02:00:00Z') }],
    assignments: [
      { iteration: 2, stage: 'REVISION', status: 'IN_PROGRESS', due_at: new Date('2026-12-16T16:59:59.999Z'), due_meta: { start: '2026-12-01T02:00:00Z', sla_days: 12 } },
      { iteration: 1, stage: 'INITIAL', status: 'COMPLETED', due_at: new Date('2026-11-20T16:59:59.999Z'), reviews: [{ completed_at: new Date('2026-11-19T02:00:00Z') }] },
    ].reverse(),
  };
  const result = await computeRegistrationSla(fullCalendarDb(), reg, new Date('2026-12-02T05:00:00Z'));
  assert.equal(result.target_working_days, 12);
  assert.equal(result.elapsed_working_days, 2);
  assert.equal(result.due_at, '2026-12-16T16:59:59.999Z');
  assert.equal(result.sla_status, 'ON_TIME');
});

test('computeRegistrationSla: iterasi perbaikan menunggu penugasan memakai tenggat serah-terima baru, bukan iterasi lama', async () => {
  const db = fullCalendarDb();
  const receivedAt = new Date('2026-12-01T02:00:00Z');
  const tashihDueAt = await calculateDueAt(db, receivedAt, 12);
  const reg = {
    status: 'WAITING_DISTRIBUTION',
    fee_sla_snapshot: { sla_initial_days: 22, sla_revision_days: 12 },
    physical_handovers: [
      { status: 'RECEIVED', received_at: new Date('2026-10-20T02:00:00Z'), tashih_due_at: new Date('2026-11-20T16:59:59.999Z') },
      { status: 'RECEIVED', received_at: receivedAt, tashih_due_at: tashihDueAt },
    ],
    assignments: [
      { iteration: 1, stage: 'INITIAL', status: 'COMPLETED', due_at: new Date('2026-11-20T16:59:59.999Z'), reviews: [{ completed_at: new Date('2026-11-19T02:00:00Z') }] },
    ],
  };
  const result = await computeRegistrationSla(db, reg, new Date('2026-12-02T05:00:00Z'));
  assert.equal(result.due_at, tashihDueAt.toISOString());
  assert.equal(result.target_working_days, 12);
  assert.equal(result.elapsed_working_days, 2);
  assert.equal(result.sla_status, 'ON_TIME');
});

test('computeRegistrationSla: sidang selesai sebelum tenggat tidak menjadi Terlambat saat menunggu reviu', async () => {
  const reg = {
    status: 'TASHIH_IN_PROGRESS',
    fee_sla_snapshot: { sla_initial_days: 5 },
    assignments: [
      { iteration: 1, stage: 'INITIAL', status: 'COMPLETED', due_at: new Date('2026-11-20T16:59:59.999Z'), due_meta: { start: '2026-11-16T02:00:00Z', sla_days: 5 }, reviews: [{ completed_at: new Date('2026-11-19T02:00:00Z') }] },
    ],
  };
  const result = await computeRegistrationSla(fullCalendarDb(), reg, new Date('2026-12-02T05:00:00Z'));
  assert.equal(result.sla_status, 'ON_TIME');
  assert.equal(result.elapsed_working_days, 4);
});

test('computeRegistrationSla: tahap iterasi menunggu dibaca dari surat pengembalian (dumi)', async () => {
  const db = fullCalendarDb();
  const receivedAt = new Date('2026-12-01T02:00:00Z');
  const tashihDueAt = await calculateDueAt(db, receivedAt, 4);
  const reg = {
    status: 'WAITING_DISTRIBUTION',
    fee_sla_snapshot: { sla_initial_days: 22, sla_revision_days: 12, sla_dummy_days: 4 },
    official_documents: [
      { document_type: 'REVISION_RETURN_LETTER', version: 1, content_snapshot: { revision_kind: 'NASKAH_PERBAIKAN' } },
      { document_type: 'REVISION_RETURN_LETTER', version: 2, content_snapshot: { revision_kind: 'NASKAH_DUMI' } },
    ],
    physical_handovers: [{ status: 'RECEIVED', received_at: receivedAt, tashih_due_at: tashihDueAt }],
    assignments: [
      { iteration: 2, stage: 'REVISION', status: 'COMPLETED', due_at: new Date('2026-11-25T16:59:59.999Z') },
    ],
  };
  const result = await computeRegistrationSla(db, reg, new Date('2026-12-02T05:00:00Z'));
  assert.equal(result.target_working_days, 4);
  assert.equal(result.due_at, tashihDueAt.toISOString());
});

test('SLA calculateDueAt: Rabu 9 Des 08.21 WIB + 900 menit kerja = Jumat 11 Des 08.21 WIB', async () => {
  const calendarDays = ['09', '10', '11', '12'].map((d, i) => ({ date: new Date(`2026-12-${d}T00:00:00Z`), is_working_day: i < 3 }));
  const db = { workingDay: { findMany: async ({ where }) => calendarDays.filter(d => d.date >= where.date.gte) } };
  const due = await calculateDueAt(db, new Date('2026-12-09T01:21:41Z'), 2);
  assert.equal(due.toISOString(), '2026-12-11T01:21:41.000Z');
});

test('computeRegistrationSla: SLA total pentashihan = total target vs total durasi menit kerja (TSH-2026-003)', async () => {
  const wib = s => new Date(`${s}+07:00`);
  const reg = {
    status: 'READY_FOR_STT',
    fee_sla_snapshot: { sla_initial_days: 19, sla_dummy_days: 9 },
    assignments: [
      { iteration: 1, stage: 'INITIAL', status: 'COMPLETED', due_meta: { start: wib('2026-11-02T08:10'), sla_days: 19 }, reviews: [{ completed_at: wib('2026-11-24T14:00') }] },
      { iteration: 2, stage: 'DUMMY', status: 'COMPLETED', due_meta: { start: wib('2026-11-26T09:00'), sla_days: 9 }, reviews: [{ completed_at: wib('2026-12-11T15:30') }] },
    ],
  };
  const result = await computeRegistrationSla(fullCalendarDb(), reg, wib('2026-12-14T09:00'));
  assert.deepEqual(result.total.stages.map(s => s.used_minutes), [7490, 5250]);
  assert.equal(result.total.target_minutes, 12600);
  assert.equal(result.total.used_minutes, 12740);
  assert.equal(result.total.sla_ratio.toFixed(4), '0.9890');
  assert.equal(result.total.status_label, 'Melebihi Target');
  assert.equal(result.used_minutes, 5250, 'tahap berjalan = Dumi');
  assert.equal(result.remaining_minutes, 9 * 450 - 5250);
});
