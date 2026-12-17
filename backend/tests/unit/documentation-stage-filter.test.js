import test from 'node:test';
import assert from 'node:assert/strict';
import { prisma } from '../../src/config/database.js';
import {
  listRegistrations,
  matchesDocumentationStage,
  matchesArchiveRecordStage,
} from '../../src/services/registration.service.js';
import { listRegistrationsSchema } from '../../src/validators/registration.validator.js';

function create60Dataset() {
  const rows = [];
  const baseTime = new Date('2026-12-01T01:00:00.000Z').getTime();

  for (let i = 1; i <= 60; i += 1) {
    const pad = String(i).padStart(4, '0');
    const updatedAt = new Date(baseTime + i * 3600_000);
    let status = 'READY_FOR_STT';
    let officialDocuments = [];
    let foreignMetadata = {};

    if (i <= 25) {
      status = 'READY_FOR_STT';
    } else if (i <= 35) {
      status = 'READY_FOR_STT';
      officialDocuments = [{
        id: `doc-draft-${i}`,
        document_type: 'SURAT_TANDA_TASHIH',
        document_no: `DRAFT-${pad}`,
        version: 1,
        status: 'DRAFT',
      }];
    } else if (i <= 45) {
      // STT Terbit & Belum Arsip (kecuali #45 diarsipkan sebagian)
      status = i % 2 === 0 ? 'DOCUMENTATION_IN_PROGRESS' : 'STT_ISSUED';
      officialDocuments = [{
        id: `doc-issued-${i}`,
        document_type: 'SURAT_TANDA_TASHIH',
        document_no: `${pad}/LPMQ.01/TL.00/12/2026`,
        version: 1,
        status: 'ISSUED',
      }];
    } else if (i <= 57) {
      status = 'COMPLETED';
      officialDocuments = [{
        id: `doc-done-${i}`,
        document_type: 'SURAT_TANDA_TASHIH',
        document_no: `${pad}/LPMQ.01/TL.00/12/2026`,
        version: 1,
        status: 'ISSUED',
      }];
      foreignMetadata = {
        documentation_archive: {
          has_master_documentation: true,
          has_received_5_exemplars: true,
          storage_location: { cabinet: 'Lemari A', shelf: 'Rak 1', archive_code: `ARC-${pad}` },
        },
      };
    } else if (i === 58) {
      // Naskah urutan ke-58 (di luar batas 50 item lama!): Mushaf Jaelani baru terbit STT & belum diarsipkan
      status = 'STT_ISSUED';
      officialDocuments = [{
        id: 'doc-jaelani',
        document_type: 'SURAT_TANDA_TASHIH',
        document_no: '058/LPMQ.01/TL.00/12/2026',
        version: 1,
        status: 'ISSUED',
      }];
    } else {
      // 59 & 60: READY_FOR_STT paling baru
      status = 'READY_FOR_STT';
    }

    rows.push({
      id: `reg-${pad}`,
      registration_no: `REG-202612-${pad}`,
      title: i === 58 ? 'Mushaf Jaelani' : `Mushaf Uji ${pad}`,
      status,
      registration_type: 'NEW',
      registration_category: i % 5 === 0 ? 'EXTENSION' : 'NEW',
      created_at: new Date('2026-12-01T00:00:00.000Z'),
      updated_at: updatedAt,
      stage_entered_at: updatedAt,
      core_verifier_id: null,
      core_distributor_id: null,
      core_documenter_id: 'dok-1',
      foreign_metadata: foreignMetadata,
      publisher: { id: `pub-${i}`, legal_name: `PT Penerbit ${pad}`, entity_type: 'PT', address: 'Jakarta' },
      service_type: {
        id: 'svc-1',
        name: i === 58 ? 'Mushaf Standar Usmani' : 'Mushaf Standar Braille',
        service_kind: i % 5 === 0 ? 'PERPANJANGAN' : 'REGULAR',
        duration_initial: 15,
        duration_revision: 10,
        duration_dummy: 5,
      },
      official_documents: officialDocuments,
      verification_assignments: [],
      physical_master_intake: null,
      physical_handovers: [],
      assignments: [],
    });
  }
  return rows;
}

test('listRegistrationsSchema menerima parameter filter tahap dokumentator & arsip', () => {
  const parsed = listRegistrationsSchema.query.parse({
    stage: 'STT_ISSUED',
    archive_stage: 'UNSEEN',
    sort: 'latest',
    year: '2026',
    month: '12',
    standard: 'Usmani',
    category: 'BARU',
    jenis: 'NEW',
    date_from: '2026-12-01',
    date_to: '2026-12-31',
    include_stage_counts: 'true',
    page: '2',
    limit: '20',
  });
  assert.equal(parsed.stage, 'STT_ISSUED');
  assert.equal(parsed.archive_stage, 'UNSEEN');
  assert.equal(parsed.sort, 'latest');
  assert.equal(parsed.include_stage_counts, 'true');
  assert.equal(parsed.page, 2);
});

test('simulasi >50 data: REG-202612-0058 (Mushaf Jaelani) langsung tampil pada filter STT_ISSUED dengan stage_counts akurat dan update progres', async (t) => {
  const dataset = create60Dataset();

  const origFindMany = prisma.registration.findMany;
  const origGroupBy = prisma.registration.groupBy;
  const origUserFindMany = prisma.user?.findMany;
  const origParafFindMany = prisma.approvalParaf?.findMany;
  const origWorkingDayFindMany = prisma.workingDay?.findMany;
  const origWorkingDayCount = prisma.workingDay?.count;

  prisma.registration.findMany = async (args) => {
    let result = [...dataset];
    if (args?.where?.id?.in) {
      const idSet = new Set(args.where.id.in);
      result = result.filter((r) => idSet.has(r.id));
    }
    if (args?.orderBy) {
      result.sort((a, b) => b.updated_at - a.updated_at);
    }
    return result;
  };
  prisma.registration.groupBy = async () => [];
  if (prisma.user) prisma.user.findMany = async () => [];
  if (prisma.approvalParaf) prisma.approvalParaf.findMany = async () => [];
  if (prisma.workingDay) {
    prisma.workingDay.findMany = async () => [];
    prisma.workingDay.count = async () => 0;
  }

  t.after(() => {
    prisma.registration.findMany = origFindMany;
    prisma.registration.groupBy = origGroupBy;
    if (prisma.user && origUserFindMany) prisma.user.findMany = origUserFindMany;
    if (prisma.approvalParaf && origParafFindMany) prisma.approvalParaf.findMany = origParafFindMany;
    if (prisma.workingDay && origWorkingDayFindMany) prisma.workingDay.findMany = origWorkingDayFindMany;
    if (prisma.workingDay && origWorkingDayCount) prisma.workingDay.count = origWorkingDayCount;
  });

  const superAdmin = { id: 'sup-1', roles: ['SUPERADMIN'] };

  // 1. Tanpa keyword search, buka filter STT_ISSUED (limit 20): Mushaf Jaelani (#58) wajib langsung muncul di atas!
  const sttResult = await listRegistrations({
    user: superAdmin,
    stage: 'STT_ISSUED',
    includeStageCounts: true,
    sort: 'latest',
    page: 1,
    limit: 20,
  });

  assert.equal(sttResult.stage_counts.ALL, 60, 'ALL harus menghitung seluruh 60 naskah, bukan mentok 50');
  assert.equal(sttResult.stage_counts.READY_FOR_STT, 27); // 1..25 + 59..60
  assert.equal(sttResult.stage_counts.WAITING_TU, 10); // 26..35
  assert.equal(sttResult.stage_counts.STT_ISSUED, 11); // 36..45 + 58
  assert.equal(sttResult.stage_counts.PENDING, 11); // 36..45 + 58
  assert.equal(sttResult.stage_counts.ARCHIVED, 12); // 46..57
  assert.equal(sttResult.stage_counts.COMPLETED, 12); // 46..57
  assert.equal(sttResult.items[0].registration_no, 'REG-202612-0058');
  assert.equal(sttResult.items[0].title, 'Mushaf Jaelani');
  assert.equal(sttResult.pagination.total, 11);

  // 2. Pagination tahap ALL (> 50 naskah): halaman 2 mengembalikan 20 item berikutnya
  const page2All = await listRegistrations({
    user: superAdmin,
    stage: 'ALL',
    includeStageCounts: true,
    page: 2,
    limit: 20,
  });
  assert.equal(page2All.items.length, 20);
  assert.equal(page2All.pagination.total, 60);
  assert.equal(page2All.pagination.totalPages, 3);

  // 3. Alias nama tahap (UNARCHIVED -> PENDING, IN_APPROVAL -> WAITING_TU, READY_FOR_STT_DRAFT -> READY_FOR_STT)
  assert.equal(matchesDocumentationStage(dataset[57], 'UNARCHIVED'), true);
  assert.equal(matchesDocumentationStage(dataset[25], 'IN_APPROVAL'), true);
  assert.equal(matchesDocumentationStage(dataset[0], 'READY_FOR_STT_DRAFT'), true);

  // 4. Simulasi update progres Mushaf Jaelani (#58): pencatatan arsip & status COMPLETED
  const jaelani = dataset.find((r) => r.id === 'reg-0058');
  jaelani.status = 'COMPLETED';
  jaelani.updated_at = new Date('2026-12-17T10:00:00.000Z');
  jaelani.foreign_metadata = {
    documentation_archive: {
      has_master_documentation: true,
      has_received_5_exemplars: true,
      storage_location: { cabinet: 'Lemari B', shelf: 'Rak 2', archive_code: 'ARC-0058' },
    },
  };

  const afterArchive = await listRegistrations({
    user: superAdmin,
    stage: 'ARCHIVED',
    includeStageCounts: true,
    page: 1,
    limit: 20,
  });

  assert.equal(afterArchive.stage_counts.STT_ISSUED, 10);
  assert.equal(afterArchive.stage_counts.PENDING, 10);
  assert.equal(afterArchive.stage_counts.ARCHIVED, 13);
  assert.equal(afterArchive.stage_counts.COMPLETED, 13);
  assert.equal(afterArchive.items[0].registration_no, 'REG-202612-0058');

  // 5. archive_counts untuk Arsip Dokumen (UNSEEN vs DONE)
  const archiveView = await listRegistrations({
    user: superAdmin,
    archiveStage: 'DONE',
    includeStageCounts: true,
    page: 1,
    limit: 20,
  });
  assert.equal(archiveView.archive_counts.ALL, 60);
  assert.equal(archiveView.archive_counts.DONE, 13);
  assert.equal(archiveView.archive_counts.UNSEEN, 47);
  assert.equal(matchesArchiveRecordStage(jaelani, 'DONE'), true);
});
