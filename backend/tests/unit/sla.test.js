import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateDueAt, jakartaDate, computeRegistrationSla, preloadCalendar } from '../../src/services/sla.service.js';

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

test('preloadCalendar: hasil SLA sama persis dengan baca langsung, kalender dibaca sekali untuk semua baris', async () => {
  const direct = fullCalendarDb();
  let reads = 0;
  const cached = await preloadCalendar({ workingDay: { findMany: async () => { reads++; return direct.workingDay.findMany({ where: {} }); } } });
  const now = new Date('2026-12-14T05:00:00Z');
  const start = new Date('2026-12-01T02:00:00Z');
  const rows = [
    { status: 'WAITING_DISTRIBUTION', stage_entered_at: start },
    { status: 'READY_FOR_STT', stage_entered_at: new Date('2026-11-07T10:00:00Z') }, // Sabtu lewat jam kerja
    { status: 'COMPLETED', stage_entered_at: new Date('2020-01-02T02:00:00Z') }, // sebelum kalender tercatat
    { status: 'TASHIH_IN_PROGRESS', assignments: [{ iteration: 1, stage: 'INITIAL', status: 'IN_PROGRESS', created_at: start, due_at: new Date('2026-12-08T09:00:00Z'), due_meta: { start: start.toISOString(), sla_days: 5 } }] },
  ];
  for (const row of rows) assert.deepEqual(await computeRegistrationSla(cached, row, now), await computeRegistrationSla(direct, row, now));
  assert.equal(reads, 1);
});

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

test('computeAccountSla: verifikasi akun penerbit 2 HK = 900 menit kerja, jeda saat perlu perbaikan', async () => {
  const { computeAccountSla } = await import('../../src/services/sla.service.js');
  const wib = s => new Date(`${s}+07:00`);
  const db = fullCalendarDb();
  const running = await computeAccountSla(db, { status: 'DIAJUKAN', version: 1, created_at: wib('2026-12-11T14:00') }, wib('2026-12-14T09:00'));
  assert.equal(running.due_at, wib('2026-12-15T13:30').toISOString(), 'Jumat 14.00 + 900 menit = Selasa 13.30');
  assert.equal(running.used_minutes, 240);
  assert.equal(running.completed_at, null);
  const done = await computeAccountSla(db, { status: 'DISETUJUI', version: 1, created_at: wib('2026-12-11T14:00'), decided_at: wib('2026-12-15T14:00') });
  assert.equal(done.outcome, 'LATE');
  assert.equal(done.used_minutes, 930);
  const paused = await computeAccountSla(db, { status: 'PERLU_PERBAIKAN', version: 1, created_at: wib('2026-12-11T14:00'), decided_at: wib('2026-12-14T10:00') });
  assert.equal(paused.paused, true);
  assert.equal(paused.used_minutes, 300);
});

test('computeAccountSla: perbaikan berulang tetap dihitung per putaran dan dijumlahkan (jeda di penerbit tidak dihitung)', async () => {
  const { computeAccountSla } = await import('../../src/services/sla.service.js');
  const wib = s => new Date(`${s}+07:00`);
  const logs = [
    { action: 'DECIDE_PUBLISHER_REGISTRATION', created_at: wib('2026-12-01T10:00') }, // putaran 1: 08.00-10.00 = 120
    { action: 'SUBMIT_PUBLISHER_REVISION', created_at: wib('2026-12-03T08:00') },
    { action: 'DECIDE_PUBLISHER_REGISTRATION', created_at: wib('2026-12-07T08:00') }, // putaran 2: Kamis 08.00 -> Senin 08.00 = 900 (tepat target)
  ];
  // Data lama tanpa audit pengajuan: waktu unggah dokumen perbaikan dipakai sebagai mulai putaran 3.
  const docs = [{ created_at: wib('2026-12-01T08:00') }, { created_at: wib('2026-12-08T09:00') }];
  const db = { ...fullCalendarDb(), auditLog: { findMany: async () => logs }, publisherRegistrationDocument: { findMany: async () => docs } };
  const sla = await computeAccountSla(db, { id: 'r', status: 'DIAJUKAN', version: 3, created_at: wib('2026-12-01T08:00'), decided_at: wib('2026-12-07T08:00') }, wib('2026-12-08T11:00'));
  assert.deepEqual(sla.rounds.map(r => r.used_minutes), [120, 900, 120]);
  assert.deepEqual(sla.rounds.map(r => r.outcome), ['EARLY', 'ON_TIME', null]);
  assert.equal(sla.round, 3);
  assert.equal(sla.due_at, wib('2026-12-10T09:00').toISOString());
  assert.equal(sla.total.used_minutes, 1140);
  assert.equal(sla.total.target_minutes, 2700);
  assert.equal(sla.total.status_label, 'Memenuhi SLA');
});

test('computeRegistrationSla: tenggat pilihan distributor tidak mengubah penilaian SLA (target HK × 450 menit)', async () => {
  const wib = s => new Date(`${s}+07:00`);
  const reg = {
    status: 'TASHIH_IN_PROGRESS',
    fee_sla_snapshot: { sla_initial_days: 5 },
    assignments: [{ iteration: 1, stage: 'INITIAL', status: 'COMPLETED', due_at: wib('2026-11-17T23:59:59.999'),
      due_meta: { start: wib('2026-11-16T08:00'), sla_days: 5 }, reviews: [{ completed_at: wib('2026-11-19T10:00') }] }],
  };
  const result = await computeRegistrationSla(fullCalendarDb(), reg, wib('2026-12-02T09:00'));
  assert.equal(result.target_minutes, 2250);
  assert.equal(result.sla_due_at, wib('2026-11-23T08:00').toISOString());
  assert.equal(result.sla_status, 'ON_TIME', 'lewat tenggat pilihan 17 Nov, tetapi masih dalam target 5 HK');
});

test('attachSlaDueAt: SLA pentashih memakai tanggal target pilihan distributor, bukan SLA utama', async () => {
  const { attachSlaDueAt } = await import('../../src/services/sla.service.js');
  const wib = s => new Date(`${s}+07:00`);
  const [withMeta, legacy] = await attachSlaDueAt(fullCalendarDb(), [
    { id: 'a', due_at: wib('2026-11-17T23:59:59.999'), due_meta: { start: wib('2026-11-16T08:00').toISOString(), sla_days: 5 } },
    { id: 'b', due_at: wib('2026-11-20T23:59:59.999') },
  ]);
  // Mulai Senin 08.00, target Selasa: sisa Senin 420 menit + Selasa 450 menit, berakhir Selasa 16.00.
  assert.equal(withMeta.sla_due_at.toISOString(), wib('2026-11-17T16:00').toISOString());
  assert.equal(legacy.sla_due_at.toISOString(), wib('2026-11-20T23:59:59.999').toISOString());
  assert.equal(withMeta.sla_target_minutes, 870);
  assert.equal(withMeta.sla_started_at.toISOString(), wib('2026-11-16T08:00').toISOString());
  assert.equal(legacy.sla_target_minutes, null);
});

test('computeRegistrationSla: iterasi perbaikan kelompok tetap muncul di SLA total walau anggota tanpa due_meta/hasil telaah', async () => {
  const wib = s => new Date(`${s}+07:00`);
  const reg = {
    status: 'TASHIH_IN_PROGRESS',
    fee_sla_snapshot: { sla_initial_days: 19, sla_revision_days: 12, sla_dummy_days: 9 },
    assignments: [
      { iteration: 1, stage: 'INITIAL', status: 'COMPLETED', due_meta: { start: wib('2026-11-02T08:10'), sla_days: 19 }, reviews: [{ completed_at: wib('2026-11-24T14:00') }] },
      // Kelompok perbaikan: pemegang rekap + anggota yang digugurkan (tanpa hasil, tanpa due_meta).
      { iteration: 2, stage: 'REVISION', status: 'COMPLETED', team_id: 't1', created_at: wib('2026-11-26T09:05'), updated_at: wib('2026-11-27T10:00'), due_meta: null, reviews: [] },
      { iteration: 2, stage: 'REVISION', status: 'COMPLETED', team_id: 't1', created_at: wib('2026-11-26T09:00'), due_meta: { start: wib('2026-11-26T09:00'), sla_days: 12 }, reviews: [{ recap_scope: 'TEAM', completed_at: wib('2026-11-27T10:00') }] },
      { iteration: 3, stage: 'DUMMY', status: 'IN_PROGRESS', due_meta: { start: wib('2026-12-01T09:00'), sla_days: 9 }, reviews: [] },
    ],
  };
  const result = await computeRegistrationSla(fullCalendarDb(), reg, wib('2026-12-02T09:00'));
  assert.deepEqual(result.total.stages.map(s => [s.iteration, s.stage, s.target_minutes]), [[1, 'INITIAL', 19 * 450], [2, 'REVISION', 12 * 450], [3, 'DUMMY', 9 * 450]]);
  const revision = result.total.stages[1];
  assert.equal(revision.completed_at, wib('2026-11-27T10:00').toISOString());
  assert.equal(revision.used_minutes, 360 + 150, 'Kamis 09.00–16.00 (360) + Jumat 07.30–10.00 (150)');
});

test('computeRegistrationSla: iterasi lama tanpa due_meta tetap dihitung (mulai = dibuat, target = HK tahap)', async () => {
  const wib = s => new Date(`${s}+07:00`);
  const reg = {
    status: 'TASHIH_IN_PROGRESS',
    fee_sla_snapshot: { sla_initial_days: 19, sla_revision_days: 12 },
    assignments: [
      { iteration: 1, stage: 'INITIAL', status: 'COMPLETED', team_id: 't1', created_at: wib('2026-11-02T08:10'), reviews: [{ completed_at: wib('2026-11-03T08:10') }] },
      { iteration: 2, stage: 'REVISION', status: 'IN_PROGRESS', due_meta: { start: wib('2026-11-26T09:00'), sla_days: 12 }, reviews: [] },
    ],
  };
  const result = await computeRegistrationSla(fullCalendarDb(), reg, wib('2026-11-27T09:00'));
  assert.deepEqual(result.total.stages.map(s => [s.iteration, s.target_minutes]), [[1, 19 * 450], [2, 12 * 450]]);
});
