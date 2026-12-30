import test from 'node:test';
import assert from 'node:assert/strict';
import { prisma } from '../../src/config/database.js';
import {
  getCoachingReportSummary,
  getDateOnlyRange,
  getSupervisionReportSummary,
  listCoachingActivities,
  listCoachingMaterials,
  listCoachingParticipants,
  listSupervisionActivities,
  listSupervisionFindings,
  listSupervisionInspections,
  listSupervisionInventory,
  listSupervisionSanctions,
} from '../../src/services/supervision-report.service.js';
import { dashboardReportExportMetadata } from '../../src/services/dashboard-report-export.service.js';
import {
  coachingActivityReportQuerySchema,
  coachingParticipantReportQuerySchema,
  dashboardReportExportSchema,
  supervisionFindingReportQuerySchema,
  supervisionInventoryReportQuerySchema,
  supervisionSanctionReportQuerySchema,
} from '../../src/validators/dashboard-report.validator.js';

async function withDelegates(delegates, fn) {
  const originals = Object.fromEntries(
    Object.keys(delegates).map((key) => [key, Object.getOwnPropertyDescriptor(prisma, key)])
  );
  try {
    for (const [key, value] of Object.entries(delegates)) {
      Object.defineProperty(prisma, key, { configurable: true, value });
    }
    return await fn();
  } finally {
    for (const [key, original] of Object.entries(originals)) {
      if (original) Object.defineProperty(prisma, key, original);
      else delete prisma[key];
    }
  }
}

const admin = { roles: ['SUPERADMIN'] };

test('validator laporan pembinaan dan pengawasan menerima id dan status yang sesuai', () => {
  assert.equal(
    dashboardReportExportSchema.params.safeParse({ reportId: 'coaching-activities' }).success,
    true
  );
  assert.equal(
    dashboardReportExportSchema.params.safeParse({ reportId: 'supervision-findings' }).success,
    true
  );
  assert.equal(
    coachingActivityReportQuerySchema.query.safeParse({ status: 'BERLANGSUNG' }).success,
    true
  );
  assert.equal(
    coachingParticipantReportQuerySchema.query.safeParse({ status: 'HADIR' }).success,
    true
  );
  assert.equal(
    supervisionFindingReportQuerySchema.query.safeParse({ status: 'MENUNGGU_PENERBIT' }).success,
    true
  );
  assert.equal(
    supervisionSanctionReportQuerySchema.query.safeParse({ status: 'DISETUJUI' }).success,
    true
  );
  assert.equal(
    supervisionInventoryReportQuerySchema.query.safeParse({ status: 'DALAM_NEGERI' }).success,
    true
  );
  assert.equal(
    supervisionInventoryReportQuerySchema.query.safeParse({ status: 'DITUTUP' }).success,
    false
  );
});

test('rentang tanggal DATE inklusif penuh untuk kolom @db.Date', () => {
  const range = getDateOnlyRange({ from: '2026-12-01', to: '2026-12-31' });
  assert.equal(range.gte.toISOString(), '2026-12-01T00:00:00.000Z');
  assert.equal(range.lte.toISOString(), '2026-12-31T00:00:00.000Z');
  assert.throws(() => getDateOnlyRange({ from: '2026-12-31', to: '2026-12-01' }), /400|berurutan/);
});

test('laporan pembinaan dan pengawasan menolak peran non-laporan', async () => {
  for (const user of [{ roles: ['PENERBIT'] }, { roles: ['PENTASHIH'] }, { roles: ['VERIFIKATOR'] }]) {
    await assert.rejects(getCoachingReportSummary({}, user), (err) => err.statusCode === 403);
    await assert.rejects(getSupervisionReportSummary({}, user), (err) => err.statusCode === 403);
    await assert.rejects(listCoachingActivities({ page: 1, limit: 20 }, user), (err) => err.statusCode === 403);
    await assert.rejects(listSupervisionFindings({ page: 1, limit: 20 }, user), (err) => err.statusCode === 403);
  }
});

test('ringkasan laporan pembinaan menghitung statistik kegiatan, peserta, nilai, dan materi', async () => {
  const activityCounts = [5, 2, 3];
  const participantCounts = [20, 16];
  await withDelegates({
    supervisionActivity: { count: async () => activityCounts.shift() },
    supervisionParticipant: {
      count: async () => participantCounts.shift(),
      aggregate: async () => ({
        _avg: { pre_score: 64.25, post_score: 86.75 },
        _count: { pre_score: 12, post_score: 12 },
      }),
    },
    coachingMaterial: { count: async () => 4 },
  }, async () => {
    const res = await getCoachingReportSummary({ from: '2026-12-01', to: '2026-12-31' }, admin);
    assert.deepEqual(res.summary, {
      total_activities: 5,
      active_activities: 2,
      completed_activities: 3,
      total_participants: 20,
      attended_participants: 16,
      avg_pre_score: 64.3,
      avg_post_score: 86.8,
      active_materials: 4,
    });
  });
});

test('daftar kegiatan, peserta, dan materi pembinaan memetakan field dengan benar', async () => {
  await withDelegates({
    supervisionActivity: {
      count: async () => 1,
      findMany: async () => [{
        id: 'act-1',
        activity_no: 'PB-0001/LPMQ/XII/2026',
        title: 'Pembinaan Penerbit Jabodetabek',
        coaching_type: 'PELAKU_USAHA',
        method: 'LURING',
        scale: 'REGIONAL',
        province: 'DKI Jakarta',
        starts_on: new Date('2026-12-10T00:00:00.000Z'),
        ends_on: new Date('2026-12-11T00:00:00.000Z'),
        status: 'SELESAI',
        members: [{ user: { name: 'Ust. Ahmad' } }],
        participants: [{ attendance: 'HADIR' }, { attendance: 'TIDAK_HADIR' }],
      }],
    },
    supervisionParticipant: {
      count: async () => 1,
      findMany: async () => [{
        id: 'part-1',
        publisher_id: 'pub-1',
        name: 'PT Mushaf Jaya',
        attendance: 'HADIR',
        pre_score: 70,
        post_score: 90,
        activity: { activity_no: 'PB-0001/LPMQ/XII/2026', title: 'Pembinaan Penerbit Jabodetabek', starts_on: new Date('2026-12-10T00:00:00.000Z') },
        publisher: { legal_name: 'PT Mushaf Jaya' },
        user: null,
      }],
    },
    coachingMaterial: {
      count: async () => 1,
      findMany: async () => [{
        id: 'mat-1',
        title: 'Pedoman Rasm Usmani',
        version: 2,
        valid_from: new Date('2026-01-01T00:00:00.000Z'),
        valid_until: null,
        status: 'BERLAKU',
        created_by: { name: 'Admin LPMQ' },
        _count: { activities: 3 },
      }],
    },
  }, async () => {
    const acts = await listCoachingActivities({ page: 1, limit: 20 }, admin);
    assert.equal(acts.items[0].lead_name, 'Ust. Ahmad');
    assert.equal(acts.items[0].participant_count, 2);
    assert.equal(acts.items[0].attended_count, 1);

    const parts = await listCoachingParticipants({ page: 1, limit: 20 }, admin);
    assert.equal(parts.items[0].participant_kind, 'Penerbit');
    assert.equal(parts.items[0].score_delta, 20);

    const mats = await listCoachingMaterials({ page: 1, limit: 20 }, admin);
    assert.equal(mats.items[0].usage_count, 3);
    assert.equal(mats.items[0].created_by_name, 'Admin LPMQ');
  });
});

test('ringkasan dan daftar pengawasan memetakan kegiatan, pemeriksaan, temuan, sanksi, dan inventaris', async () => {
  const activityCounts = [4, 2];
  const findingCounts = [7, 3, 2, 1];
  const sanctionCounts = [3, 1];

  await withDelegates({
    supervisionActivity: {
      count: async () => activityCounts.shift(),
      findMany: async () => [{
        id: 'sup-1',
        activity_no: 'PW-0001/LPMQ/XII/2026',
        title: 'Pengawasan Pasar Tanah Abang',
        object_type: 'PEREDARAN',
        scale: 'WILAYAH',
        province: 'DKI Jakarta',
        starts_on: new Date('2026-12-12T00:00:00.000Z'),
        ends_on: new Date('2026-12-12T00:00:00.000Z'),
        status: 'BERLANGSUNG',
        members: [{ user: { name: 'Ketua Tim' } }],
        _count: { inspections: 6 },
      }],
    },
    inspection: {
      count: async () => 6,
      findMany: async () => [{
        id: 'ins-1',
        place: 'Toko Kitab A',
        province: 'DKI Jakarta',
        inspected_at: new Date('2026-12-12T04:00:00.000Z'),
        activity: { activity_no: 'PW-0001/LPMQ/XII/2026' },
        mushaf: { title: 'Mushaf Al-Kamil', publisher_name: 'CV Terang', origin: 'DALAM_NEGERI', publisher: { legal_name: 'CV Terang Jaya' } },
        inspector: { name: 'Pemeriksa 1' },
        _count: { findings: 1 },
      }],
    },
    mushafInventory: {
      count: async () => 5,
      findMany: async () => [{
        id: 'inv-1',
        title: 'Mushaf Al-Kamil',
        publisher_name: 'CV Terang',
        origin: 'DALAM_NEGERI',
        stt_number: 'B-001/2026',
        print_year: 2026,
        created_at: new Date('2026-12-12T04:00:00.000Z'),
        publisher: { legal_name: 'CV Terang Jaya' },
        _count: { inspections: 2, findings: 1 },
      }],
    },
    finding: {
      count: async () => findingCounts.shift(),
      findMany: async () => [{
        id: 'fin-1',
        finding_no: 'TM-0001/LPMQ/XII/2026',
        error_type: 'Ayat hilang atau salah',
        severity: 'KRITIS',
        status: 'MENUNGGU_PENERBIT',
        created_at: new Date('2026-12-12T05:00:00.000Z'),
        due_on: new Date('2026-12-20T00:00:00.000Z'),
        no_response: true,
        mushaf: { title: 'Mushaf Al-Kamil', publisher_name: 'CV Terang' },
        publisher: { legal_name: 'CV Terang Jaya' },
        inspection: { province: 'DKI Jakarta' },
      }],
    },
    sanctionRecommendation: {
      count: async () => sanctionCounts.shift(),
      findMany: async () => [{
        id: 'san-1',
        form: 'PERINGATAN',
        decision: 'DISETUJUI',
        created_at: new Date('2026-12-13T05:00:00.000Z'),
        decided_at: new Date('2026-12-14T05:00:00.000Z'),
        finding: {
          finding_no: 'TM-0001/LPMQ/XII/2026',
          mushaf: { title: 'Mushaf Al-Kamil', publisher_name: 'CV Terang' },
          publisher: { legal_name: 'CV Terang Jaya' },
        },
        proposed_by: { name: 'Ketua Tim' },
        decided_by: { name: 'Kepala LPMQ' },
      }],
    },
  }, async () => {
    const summary = await getSupervisionReportSummary({}, admin);
    assert.deepEqual(summary.summary, {
      total_activities: 4,
      completed_activities: 2,
      total_inspections: 6,
      mushaf_inventoried: 5,
      total_findings: 7,
      open_findings: 3,
      critical_findings: 2,
      no_response_findings: 1,
      proposed_sanctions: 3,
      approved_sanctions: 1,
    });

    assert.equal((await listSupervisionActivities({ page: 1, limit: 20 }, admin)).items[0].inspection_count, 6);
    assert.equal((await listSupervisionInspections({ page: 1, limit: 20 }, admin)).items[0].publisher_name, 'CV Terang Jaya');
    assert.equal((await listSupervisionFindings({ page: 1, limit: 20 }, admin)).items[0].no_response_label, 'Tidak menanggapi');
    assert.equal((await listSupervisionSanctions({ page: 1, limit: 20 }, admin)).items[0].decided_by_name, 'Kepala LPMQ');
    assert.equal((await listSupervisionInventory({ page: 1, limit: 20 }, admin)).items[0].publisher_name, 'CV Terang Jaya');
  });
});

test('metadata ekspor menyertakan seluruh laporan pembinaan dan pengawasan', () => {
  for (const id of [
    'coaching-activities',
    'coaching-participants',
    'coaching-materials',
    'supervision-activities',
    'supervision-inspections',
    'supervision-findings',
    'supervision-sanctions',
    'supervision-inventory',
  ]) {
    assert.ok(dashboardReportExportMetadata[id], `Metadata ekspor ${id} harus terdaftar`);
  }
});
