import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TRANSITION_POLICY,
  transitionStatus,
} from '../../src/services/registration.service.js';
import {
  createDocument,
  submitToTu,
  parafDocument,
  signDocument,
} from '../../src/services/official-document.service.js';
import {
  recordDocumentationArchive,
  getDocumentationDetail,
  createPrintingReport,
} from '../../src/services/documentation.service.js';
import { documentationArchiveSchema } from '../../src/validators/workflow.validator.js';
import { prisma } from '../../src/config/database.js';

test('B18-01: Transisi READY_FOR_STT ke STT_ISSUED via generic transition ditolak (penegakan domainAction: true)', async () => {
  const regId = 'reg-b18-01';

  // Periksa deklarasi di TRANSITION_POLICY
  assert.equal(
    TRANSITION_POLICY.READY_FOR_STT.STT_ISSUED.domainAction,
    true,
    'Transisi READY_FOR_STT -> STT_ISSUED harus memiliki domainAction: true'
  );

  const mockTx = {
    $queryRaw: async () => [{ id: regId }],
    registration: {
      findUnique: async () => ({
        id: regId,
        status: 'READY_FOR_STT',
        title: 'Mushaf Al-Qur\'an',
      }),
      updateMany: async () => ({ count: 1 }),
    },
    statusHistory: {
      create: async () => ({ id: 'hist-1' }),
    },
    auditLog: {
      create: async () => ({ id: 'audit-1' }),
    },
  };

  const origTx = prisma.$transaction;
  prisma.$transaction = async (fn) => fn(mockTx);

  try {
    // Mencoba generic transition status dari READY_FOR_STT ke STT_ISSUED
    await assert.rejects(
      async () => {
        await transitionStatus(
          regId,
          'STT_ISSUED',
          'Bypass TTE',
          { id: 'user-kepala', roles: ['KEPALA_LPMQ'] }
        );
      },
      (err) => {
        assert.equal(err.statusCode, 409);
        assert.match(err.message, /Gunakan aksi submit|dokumen resmi|transisi/i);
        return true;
      }
    );
  } finally {
    prisma.$transaction = origTx;
  }
});

const sttVolume = {
  kode: 'I1IA42024091', jenis_mushaf: 'Mushaf Al-Quran 30 Juz', jenis_mushaf_pegon: 'مصحف القران 30 جزء',
  penerbit: 'PT Pustaka Quran', penerbit_pegon: 'ڤت ڤوستاك قران', ukuran: '14,8 x 21 cm', ukuran_pegon: '14,8 x 21 چ م',
  tanggal_masehi: '2026-08-07', masehi_pegon: '7 اڬوستوس 2026 م', hijri_pegon: '23 صفر 1448 ه',
};

test('B18-02: Distributor membuat draf STT per volume (createDocument) pada status READY_FOR_STT', async () => {
  const regId = 'reg-b18-02';
  let createdDocData = null;

  const mockTx = {
    $queryRaw: async () => [{ id: regId }],
    registration: {
      findUnique: async () => ({
        id: regId,
        registration_no: 'REG-202611-0088',
        title: 'Mushaf Utsmani Standar',
        status: 'READY_FOR_STT',
        created_at: new Date('2026-11-01'),
        foreign_metadata: {
          nomor_surat_permohonan: '01/PUB/XI/2026',
          sizes: [{ ukuran: 'A5', oplah: 5000 }],
        },
        publisher: { legal_name: 'PT Pustaka Quran' },
      }),
    },
    paymentRecord: {
      findFirst: async () => ({ id: 'pay-1', status: 'VERIFIED' }),
    },
    officialDocument: {
      findFirst: async () => null,
      create: async ({ data }) => {
        createdDocData = data;
        return { id: 'doc-stt-draft-01', ...data };
      },
    },
    auditLog: {
      create: async () => ({ id: 'audit-1' }),
    },
  };

  const origTx = prisma.$transaction;
  prisma.$transaction = async (fn) => fn(mockTx);

  try {
    const userDistributor = { id: 'user-dist-1', name: 'Distributor LPMQ', roles: ['DISTRIBUTOR'] };
    const userDokumentator = { id: 'user-dok-1', name: 'Dokumentator LPMQ', roles: ['DOKUMENTATOR'] };

    // Admin/Dokumentator tidak lagi menyusun draf STT; tabel volume wajib diisi
    await assert.rejects(() => createDocument(regId, { document_type: 'SURAT_TANDA_TASHIH', stt_volumes: [sttVolume] }, userDokumentator), { statusCode: 403 });
    await assert.rejects(() => createDocument(regId, { document_type: 'SURAT_TANDA_TASHIH' }, userDistributor), { statusCode: 422 });

    const doc = await createDocument(regId, { document_type: 'SURAT_TANDA_TASHIH', stt_volumes: [sttVolume, { ...sttVolume, kode: 'I2IA42024091' }] }, userDistributor);
    assert.ok(doc);
    assert.equal(createdDocData.document_type, 'SURAT_TANDA_TASHIH');
    assert.ok(createdDocData.document_no.startsWith('DRAFT-'));
    assert.equal(createdDocData.content_snapshot.title, 'Mushaf Utsmani Standar');
    assert.equal(createdDocData.content_snapshot.total_oplah, 5000);
    assert.deepEqual(createdDocData.content_snapshot.stt_volumes.map((v) => [v.volume, v.kode]), [[1, 'I1IA42024091'], [2, 'I2IA42024091']]);
  } finally {
    prisma.$transaction = origTx;
  }
});

test('B18-05: Kepala LPMQ menandatangani STT definitif (signDocument) setelah paraf 1 & 2 lengkap', async () => {
  const docId = 'doc-stt-draft-01';
  const regId = 'reg-b18-05';
  let regUpdatedStatus = null;
  let docUpdatedData = null;

  const mockTx = {
    $queryRaw: async () => [{ id: regId }],
    officialDocument: {
      findUnique: async () => ({
        id: docId,
        document_no: 'DRAFT-STT-123456',
        document_type: 'SURAT_TANDA_TASHIH',
        status: 'DRAFT',
        registration_id: regId,
        signatories: [
          { id: 'sig-1', name_position_snapshot: 'Paraf 1', signing_status: 'SIGNED' },
          { id: 'sig-2', name_position_snapshot: 'Paraf 2', signing_status: 'SIGNED' },
          { id: 'sig-3', name_position_snapshot: 'Kepala LPMQ', signing_status: 'PENDING' },
        ],
        content_snapshot: {
          tu_workflow: {
            paraf_1: { signed_at: '2026-11-08T10:00:00Z' },
            paraf_2: { signed_at: '2026-11-08T11:00:00Z' },
          },
        },
      }),
      update: async ({ data }) => {
        docUpdatedData = data;
        return { id: docId, ...data };
      },
    },
    documentSignatory: {
      update: async () => ({ id: 'sig-3', signing_status: 'SIGNED' }),
    },
    registration: {
      findUnique: async () => ({
        id: regId,
        registration_no: 'REG-202611-0088',
        title: 'Mushaf Al-Qur\'an',
        status: 'READY_FOR_STT',
        publisher_id: 'pub-1',
        core_documenter_id: 'dok-1',
      }),
      updateMany: async ({ data }) => {
        regUpdatedStatus = data.status;
        return { count: 1 };
      },
    },
    statusHistory: {
      create: async () => ({ id: 'hist-1' }),
    },
    publisher: {
      findUnique: async () => ({ user_id: 'u-pub-1' }),
    },
    notification: {
      create: async () => ({ id: 'notif-1' }),
    },
    auditLog: {
      create: async () => ({ id: 'audit-1' }),
    },
  };

  const origTx = prisma.$transaction;
  prisma.$transaction = async (fn) => fn(mockTx);

  try {
    const userKepala = {
      id: 'u-kepala',
      name: 'Dr. H. Abdul Aziz Sidqi, M.Ag.',
      roles: ['KEPALA_LPMQ'],
    };

    const signed = await signDocument(docId, userKepala);
    assert.ok(signed);
    assert.equal(docUpdatedData.status, 'ISSUED');
    assert.match(docUpdatedData.document_no, /^B-\d{4}\/LPMQ\.01\/TL\.02\.1\/\d{2}\/\d{4}$/);
    assert.equal(regUpdatedStatus, 'STT_ISSUED');
  } finally {
    prisma.$transaction = origTx;
  }
});

test('B18-07: Dokumentator mencatat penerimaan 5 eksemplar fisik dan kode rak arsip otomatis memindahkan status ke COMPLETED', async () => {
  const regId = 'reg-b18-07';
  let regUpdatedStatus = null;
  let savedArchiveMeta = null;

  const mockTx = {
    $queryRaw: async () => [{ id: regId }],
    registration: {
      findUnique: async () => ({
        id: regId,
        registration_no: 'REG-202611-0099',
        title: 'Mushaf Al-Qur\'an Standar',
        status: 'STT_ISSUED',
        publisher_id: 'pub-1',
        foreign_metadata: {},
      }),
      update: async ({ data }) => {
        savedArchiveMeta = data.foreign_metadata;
        return { id: regId, foreign_metadata: savedArchiveMeta };
      },
      updateMany: async ({ data }) => {
        regUpdatedStatus = data.status;
        return { count: 1 };
      },
    },
    documentationItem: {
      findFirst: async () => null,
      create: async ({ data }) => ({ id: 'item-1', ...data }),
    },
    statusHistory: {
      create: async () => ({ id: 'hist-1' }),
    },
    publisher: {
      findUnique: async () => ({ user_id: 'u-pub-1' }),
    },
    notification: {
      create: async () => ({ id: 'notif-1' }),
    },
    auditLog: {
      create: async () => ({ id: 'audit-1' }),
    },
  };

  const origTx = prisma.$transaction;
  prisma.$transaction = async (fn) => fn(mockTx);

  try {
    const userDokumentator = {
      id: 'u-dok-1',
      name: 'Dokumentator Arsip',
      roles: ['DOKUMENTATOR'],
    };

    const archivePayload = {
      has_master_documentation: true,
      has_received_5_exemplars: true,
      storage_location: {
        cabinet: 'Lemari A',
        shelf: 'Rak 3',
        archive_code: 'ARSIP-LPMQ-2026-0099',
      },
      survey: {
        print_quality: 'SANGAT_BAIK',
        paper_quality: 'BAIK',
        binding_quality: 'SANGAT_BAIK',
      },
    };

    const result = await recordDocumentationArchive(regId, archivePayload, userDokumentator);
    assert.ok(result);
    assert.equal(savedArchiveMeta.documentation_archive.storage_location.archive_code, 'ARSIP-LPMQ-2026-0099');
    assert.equal(regUpdatedStatus, 'COMPLETED', 'Status registrasi harus otomatis beralih ke COMPLETED');
  } finally {
    prisma.$transaction = origTx;
  }
});

test('documentationArchiveSchema menerima payload frontend (shelf/archive_code + 5 indikator survei) dan alias rack/archive_box', () => {
  const frontendPayload = {
    has_master_documentation: true,
    has_received_5_exemplars: true,
    storage_location: {
      cabinet: 'Lemari A',
      shelf: 'Rak 2',
      archive_code: 'ARSIP-2026-001',
      notes: 'Boks 1',
    },
    survey: {
      print_quality: 'SANGAT_BAIK',
      paper_quality: 'BAIK',
      binding_quality: 'BAIK',
      font_clarity: 'SANGAT_BAIK',
      cover_finishing: 'BAIK',
      notes: 'Cetak bersih',
    },
  };
  const parsed = documentationArchiveSchema.body.safeParse(frontendPayload);
  assert.equal(parsed.success, true);

  const legacyAliasPayload = {
    has_master_documentation: true,
    has_received_5_exemplars: true,
    storage_location: {
      cabinet: 'Lemari B',
      rack: 'Rak 1',
      archive_box: 'BOX-12',
    },
  };
  assert.equal(documentationArchiveSchema.body.safeParse(legacyAliasPayload).success, true);

  const missingCodePayload = {
    has_master_documentation: true,
    has_received_5_exemplars: true,
    storage_location: {
      cabinet: 'Lemari B',
    },
  };
  assert.equal(documentationArchiveSchema.body.safeParse(missingCodePayload).success, false);
});

test('getDocumentationDetail mengembalikan dokumen verifikasi, status_histories, audit_logs, dan ringkasan cetak', async () => {
  const regId = 'reg-dok-detail-1';
  const origFindUnique = prisma.registration.findUnique;
  const origAuditFindMany = prisma.auditLog.findMany;

  prisma.registration.findUnique = async () => ({
    id: regId,
    registration_no: 'REG-2026-DOK-1',
    title: 'Mushaf Uji Detail',
    status: 'STT_ISSUED',
    registration_type: 'BARU',
    stage_entered_at: new Date('2026-11-10T08:00:00Z'),
    created_at: new Date('2026-11-01T08:00:00Z'),
    publisher: { id: 'pub-1', legal_name: 'PT Penerbit Uji', user: { email: 'pub@test.id' } },
    service_type: { id: 'svc-1', name: 'Mushaf Standar Usmani', duration_initial: 30 },
    manuscript_files: [{ id: 'mf-1', type: 'COVER', file_id: 'f-1', file_size: 1024, version: 2, mime_type: 'application/pdf', created_at: new Date() }],
    physical_master_intake: null,
    verification_documents: [{ id: 'vd-1', document_type: 'SURAT_HASIL_VERIFIKASI', document_no: 'B-01/LPMQ.01', version: 1, status: 'ISSUED' }],
    official_documents: [{ id: 'od-1', document_type: 'SURAT_TANDA_TASHIH', document_no: 'STT/LPMQ/2026/001', version: 1, status: 'ISSUED', content_snapshot: { total_oplah: 5000 } }],
    documentation_items: [],
    status_histories: [{ id: 'sh-1', from_status: 'READY_FOR_STT', to_status: 'STT_ISSUED', changed_at: new Date(), notes: 'Terbit', actor: { id: 'k-1', name: 'Kepala' } }],
    foreign_metadata: {
      printing_reports: [{ id: 'pr-1', batch_no: 1, print_date: '2026-11-11', oplah_printed: 2000, printer_name: 'Percetakan A', printer_location: 'Jakarta', exemplar_sent: true, exemplar_tracking_no: 'RESI-777' }],
    },
  });
  prisma.auditLog.findMany = async () => ([
    { id: 'al-1', action: 'SIGN_OFFICIAL_DOCUMENT', subject_type: 'OfficialDocument', subject_id: 'od-1', after_json: { document_no: 'STT/LPMQ/2026/001' }, actor: { id: 'k-1', name: 'Kepala' }, created_at: new Date() },
  ]);

  try {
    const detail = await getDocumentationDetail(regId, { id: 'dok-1', roles: ['DOKUMENTATOR'] });
    assert.equal(detail.verification_documents.length, 1);
    assert.equal(detail.status_histories.length, 1);
    assert.equal(detail.audit_logs.length, 1);
    assert.equal(detail.audit_logs[0].document_no, 'STT/LPMQ/2026/001');
    assert.equal(detail.printing_reports.length, 1);
    assert.equal(detail.printing_summary.total_oplah_printed, 2000);
    assert.equal(detail.printing_summary.exemplar_delivery_status, 'SENT');
  } finally {
    prisma.registration.findUnique = origFindUnique;
    prisma.auditLog.findMany = origAuditFindMany;
  }
});

test('createPrintingReport mengirim tautan notifikasi ke /internal/documents?id=<id>', async () => {
  const regId = 'reg-pr-notif-1';
  const createdNotifs = [];
  const mockTx = {
    $queryRaw: async () => [{ id: regId }],
    registration: {
      findUnique: async () => ({ id: regId, registration_no: 'REG-PR-1', status: 'STT_ISSUED', publisher_id: 'pub-1', core_documenter_id: 'dok-1', foreign_metadata: {} }),
      update: async () => ({ id: regId }),
    },
    officialDocument: {
      findFirst: async () => ({ id: 'stt-1', status: 'ISSUED' }),
    },
    documentationItem: {
      findFirst: async () => null,
      create: async ({ data }) => ({ id: 'di-1', ...data }),
    },
    userRole: {
      findMany: async () => [{ user_id: 'dok-1' }],
    },
    notification: {
      create: async ({ data }) => {
        createdNotifs.push(data);
        return data;
      },
    },
    auditLog: {
      create: async () => ({ id: 'audit-pr-1' }),
    },
  };

  const origTx = prisma.$transaction;
  prisma.$transaction = async (fn) => fn(mockTx);

  try {
    await createPrintingReport(
      regId,
      {
        batch_no: 1,
        print_date: '2026-11-12',
        oplah_printed: 1000,
        printer_name: 'Percetakan B',
        printer_location: 'Kudus',
        exemplar_sent: true,
        exemplar_tracking_no: 'JNE-123',
      },
      { id: 'pub-user-1', name: 'Penerbit Uji', roles: ['PENERBIT'], publisherId: 'pub-1' }
    );
    assert.equal(createdNotifs.length, 1);
    assert.equal(createdNotifs[0].payload.link, `/internal/documents?id=${regId}`);
  } finally {
    prisma.$transaction = origTx;
  }
});

test('createPrintingReport menolak (422) oplah yang membuat total melebihi izin STT; tepat sama dengan sisa diterima', async () => {
  const regId = 'reg-pr-quota-1';
  let updated = 0;
  const mockTx = {
    $queryRaw: async () => [{ id: regId }],
    registration: {
      findUnique: async () => ({
        id: regId, registration_no: 'REG-PR-Q', status: 'STT_ISSUED', publisher_id: 'pub-1', core_documenter_id: 'dok-1',
        foreign_metadata: { printing_reports: [{ id: 'r1', oplah_printed: 16 }] },
      }),
      update: async () => { updated += 1; return { id: regId }; },
    },
    officialDocument: { findFirst: async () => ({ id: 'stt-1', document_type: 'SURAT_TANDA_TASHIH', status: 'ISSUED', content_snapshot: { total_oplah: 5000 } }) },
    documentationItem: { findFirst: async () => null, create: async ({ data }) => ({ id: 'di-1', ...data }) },
    userRole: { findMany: async () => [] },
    notification: { create: async ({ data }) => data },
    auditLog: { create: async () => ({ id: 'audit-q' }) },
  };
  const origTx = prisma.$transaction;
  prisma.$transaction = async (fn) => fn(mockTx);
  const report = (oplah) => createPrintingReport(regId, {
    batch_no: 2, print_date: '2026-12-16', oplah_printed: oplah, printer_name: 'PT Grafika', printer_location: 'Cirebon',
  }, { id: 'pub-user-1', name: 'Penerbit', roles: ['PENERBIT'], publisherId: 'pub-1' });
  try {
    await assert.rejects(report(4999), (err) => err.statusCode === 422 && /Sisa kuota: 4\.984/.test(err.message));
    assert.equal(updated, 0);
    await report(4984);
    assert.equal(updated, 1);
  } finally {
    prisma.$transaction = origTx;
  }
});
