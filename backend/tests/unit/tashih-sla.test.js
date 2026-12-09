import test from 'node:test';
import assert from 'node:assert/strict';
import { attachTashihSla, computeTashihSla, tashihStageFor } from '../../src/services/tashih-sla.service.js';

// Kalender kerja palsu: Senin-Jumat hari kerja.
const calendar = {
  workingDay: {
    count: async ({ where }) => {
      let n = 0;
      for (let d = new Date(where.date.gte); d <= where.date.lte; d = new Date(d.getTime() + 86400000)) {
        const day = d.getUTCDay();
        if (!where.is_working_day || (day !== 0 && day !== 6)) n += 1;
      }
      return n;
    },
  },
};

const snapshot = { sla_initial_days: 29, sla_revision_days: 7, sla_dummy_days: 3 };
const reg = (over = {}) => ({ id: 'r1', status: 'TASHIH_IN_PROGRESS', registration_type: 'NEW', fee_sla_snapshot: snapshot, ...over });
// Diterima distributor Senin 2 Nov 2026 09.00 WIB; batas maksimal ditetapkan saat penerimaan.
const handover = {
  created_at: new Date('2026-11-02T01:00:00Z'), received_at: new Date('2026-11-02T02:00:00Z'), tashih_due_at: new Date('2026-12-10T09:00:00Z'),
};

test('Sidang perdana: batas maksimal SLA layanan (29 HK) sejak naskah fisik diterima distributor', async () => {
  const sla = await computeTashihSla(calendar, { registration: reg(), handover, now: new Date('2026-11-13T03:00:00Z') });
  assert.equal(sla.stage, 'INITIAL');
  assert.equal(sla.stage_label, 'Sidang Perdana');
  assert.equal(sla.target_working_days, 29);
  assert.equal(sla.due_at, '2026-12-10T09:00:00.000Z');
  assert.equal(sla.working_days_used, 10);
  assert.equal(sla.status, 'IN_PROGRESS');
  assert.match(sla.summary, /^Berjalan 10\/29 hari kerja, sisa \d+ hari kerja\.$/);
});

test('Mendekati dan melewati batas maksimal', async () => {
  const near = await computeTashihSla(calendar, { registration: reg(), handover, now: new Date('2026-12-09T03:00:00Z') });
  assert.equal(near.status, 'NEAR_DUE');
  const late = await computeTashihSla(calendar, { registration: reg(), handover, now: new Date('2026-12-14T03:00:00Z') });
  assert.equal(late.status, 'OVERDUE');
  assert.equal(late.status_label, 'Terlambat');
  assert.equal(late.days_late, 2); // Jumat 11 & Senin 14 Des
});

test('Iterasi perbaikan/dumi mengikuti Surat Pengembalian terakhir sebelum naskah iterasi itu diserahkan', () => {
  const letters = [
    { created_at: new Date('2026-10-01T00:00:00Z'), version: 1, content_snapshot: { revision_kind: 'NASKAH_PERBAIKAN', revision_round: 1 } },
    { created_at: new Date('2026-10-20T00:00:00Z'), version: 2, content_snapshot: { revision_kind: 'NASKAH_DUMI', revision_round: 2 } },
  ];
  assert.deepEqual(tashihStageFor({ created_at: new Date('2026-10-10T00:00:00Z') }, letters), { stage: 'REVISION', round: 1 });
  assert.deepEqual(tashihStageFor({ created_at: new Date('2026-11-01T00:00:00Z') }, letters), { stage: 'DUMMY', round: 2 });
  assert.deepEqual(tashihStageFor({ created_at: new Date('2026-09-01T00:00:00Z') }, letters, 'EXTENSION'), { stage: 'DUMMY', round: null });
});

test('Tidak tampil di luar sidang tashih atau sebelum naskah fisik diterima distributor', async () => {
  const now = new Date('2026-11-13T03:00:00Z');
  assert.equal(await computeTashihSla(calendar, { registration: reg({ status: 'REVISION_REQUIRED' }), handover, now }), null);
  assert.equal(await computeTashihSla(calendar, { registration: reg({ status: 'READY_FOR_STT' }), handover, now }), null);
  assert.equal(await computeTashihSla(calendar, { registration: reg(), handover: { ...handover, received_at: null }, now }), null);
});

test('attachTashihSla memakai serah terima terakhir dan tidak memakai tanggal target pentashih', async () => {
  const db = {
    ...calendar,
    physicalManuscriptHandover: {
      findMany: async () => [
        { registration_id: 'r1', ...handover },
        { registration_id: 'r1', created_at: new Date('2026-12-01T01:00:00Z'), received_at: new Date('2026-12-01T02:00:00Z'), tashih_due_at: new Date('2026-12-10T09:00:00Z') },
      ],
    },
    officialDocument: {
      findMany: async () => [{ registration_id: 'r1', created_at: new Date('2026-11-25T00:00:00Z'), version: 1, content_snapshot: { revision_kind: 'NASKAH_PERBAIKAN', revision_round: 1 } }],
    },
    registration: { findMany: async () => [{ id: 'r1', fee_sla_snapshot: snapshot, registration_type: 'NEW' }] },
    assignment: { findMany: async () => { throw new Error('tanggal target pentashih tidak boleh dibaca untuk penerbit'); } },
  };
  const map = await attachTashihSla(db, [{ id: 'r1', status: 'TASHIH_IN_PROGRESS' }, { id: 'r2', status: 'DRAFT' }], new Date('2026-12-03T03:00:00Z'));
  const sla = map.get('r1');
  assert.equal(sla.stage, 'REVISION');
  assert.equal(sla.revision_round, 1);
  assert.equal(sla.target_working_days, 7);
  assert.equal(sla.started_at, '2026-12-01T02:00:00.000Z');
  assert.equal(map.has('r2'), false);
});
