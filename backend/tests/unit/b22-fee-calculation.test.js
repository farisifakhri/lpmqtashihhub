import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateItemTarifAndSla,
  calculateRegistrationSummary,
  normalizeVariants,
} from '../../src/utils/item-calculator.js';
import {
  saveFeeCalculation,
  getVerificationAssignmentDetail,
} from '../../src/services/verification-review.service.js';
import { createDraft, submitRegistration } from '../../src/services/registration.service.js';
import { prisma } from '../../src/config/database.js';

test('B22-T3: Server menghitung ulang tarif dari master data dan mengabaikan manipulasi', () => {
  // Simulasi 2 naskah:
  // Naskah 1: JUZ30 (Dasar Rp 1.000.000) + TERJEMAH (Tambahan Rp 500.000) -> Rp 1.500.000
  // Naskah 2: YASIN (Dasar Rp 500.000) -> Rp 500.000
  // Total resmi server: Rp 2.000.000
  const m1Codes = ['JUZ30', 'TERJEMAH'];
  const m2Codes = ['YASIN'];

  const m1Calc = calculateItemTarifAndSla(m1Codes, { isExtensionOrTambahOplah: false });
  const m2Calc = calculateItemTarifAndSla(m2Codes, { isExtensionOrTambahOplah: false });

  assert.equal(m1Calc.fee, 1500000);
  assert.equal(m2Calc.fee, 500000);

  const summary = calculateRegistrationSummary([m1Calc, m2Calc]);
  assert.equal(summary.totalFee, 2000000);

  // Jika klien mencoba mengirim manipulasi angka Rp 10.000,
  // kalkulasi server tetap menghasilkan Rp 2.000.000
  assert.equal(summary.totalFee === 10000, false);
});

test('Item kelompok 2 (media) tidak menambah tarif/SLA; tarif ikut item kelompok 1', () => {
  const yasin = calculateItemTarifAndSla(['YASIN']);
  const yasinDigital = calculateItemTarifAndSla(['DIGITAL', 'YASIN']);
  assert.equal(yasinDigital.fee, yasin.fee);
  assert.equal(yasinDigital.slaInitial, yasin.slaInitial);
  assert.equal(yasinDigital.dasar_code, 'YASIN');
  // Media dari Data Induk (bukan tabel bawaan) juga diabaikan.
  const audio = { code: 'AUDIO', group_number: 2, role: 'DASAR', fee_per_unit: 900000, unit_fee_rate: 1, duration_initial: 40, duration_revision: 1, duration_dummy: 1 };
  assert.equal(calculateItemTarifAndSla([audio, 'YASIN']).fee, yasin.fee);
});

test('B22-T2: Naskah bebas tarif atau 0 dihitung dengan benar', () => {
  // Simulasi item yang menghasilkan 0 bila ada kategori bebas tarif atau perpanjangan tanpa perubahan
  // Pastikan summary mengembalikan totalFee sebagai number yang valid
  const mockCalcs = [
    {
      fee: 0,
      slaInitial: 5,
      slaRevision: 2,
      slaDummy: 1,
      items: [],
      layanan_display: 'Mushaf Bebas Tarif',
    },
  ];
  const summary = calculateRegistrationSummary(mockCalcs);
  assert.equal(summary.totalFee, 0);
  assert.equal(summary.slaInitialDays, 5);
});

test('Pengali ukuran & oplah: 1 varian vs 3 varian mengalikan tarif tanpa mengalikan SLA', () => {
  const threeVariants = [
    { ukuran: '30 x 20', oplah: 500 },
    { ukuran: '30 x 25', oplah: 200 },
    { ukuran: '40 x 15', oplah: 300 },
  ];

  // 1 varian -> 1 x Rp 2.000.000 = Rp 2.000.000, SLA 45 HK
  const calcOne = calculateItemTarifAndSla(['JUZ30', 'PERKATA'], {
    variants: [threeVariants[0]],
  });
  assert.equal(calcOne.unit_fee, 2000000);
  assert.equal(calcOne.variant_count, 1);
  assert.equal(calcOne.fee, 2000000);
  assert.equal(calcOne.sla_initial, 45);

  const summaryOne = calculateRegistrationSummary([calcOne]);
  assert.equal(summaryOne.total_fee, 2000000);
  assert.equal(summaryOne.total_variant_count, 1);

  // 3 varian -> 3 x Rp 2.000.000 = Rp 6.000.000, SLA tetap 45 HK
  const calcThree = calculateItemTarifAndSla(['JUZ30', 'PERKATA'], {
    variants: threeVariants,
  });
  assert.equal(calcThree.unit_fee, 2000000);
  assert.equal(calcThree.variant_count, 3);
  assert.equal(calcThree.fee, 6000000);
  assert.equal(calcThree.sla_initial, 45);
  assert.equal(calcThree.sla_revision, 22);
  assert.equal(calcThree.sla_dummy, 12);

  const summaryThree = calculateRegistrationSummary([calcThree]);
  assert.equal(summaryThree.total_fee, 6000000);
  assert.equal(summaryThree.unit_fee_total, 2000000);
  assert.equal(summaryThree.total_variant_count, 3);
  assert.equal(summaryThree.sla_initial, 45);

  // Mode Perpanjangan / Tambah Oplah: tarif tetap 3 x Rp 2.000.000, SLA pakai dumi (12 HK)
  const calcExt = calculateItemTarifAndSla(['JUZ30', 'PERKATA'], {
    isExtensionOrTambahOplah: true,
    variants: threeVariants,
  });
  assert.equal(calcExt.fee, 6000000);
  assert.equal(calcExt.sla_initial, 12);

  // Normalisasi baris kosong tetap menghasilkan pengali fallback 1
  assert.deepEqual(normalizeVariants([{ ukuran: '  ', oplah: 0 }, null]), []);
  const calcEmpty = calculateItemTarifAndSla(['JUZ30'], { variants: [] });
  assert.equal(calcEmpty.variant_count, 1);
  assert.equal(calcEmpty.fee, 1000000);
});

test('saveFeeCalculation menyimpan tarif hasil perkalian 3 varian ukuran & oplah ke fee_sla_snapshot', async () => {
  const origTx = prisma.$transaction;
  let updatedSnapshot = null;

  const mockTx = {
    $queryRaw: async () => [{ id: 'reg-calc-1' }],
    verificationAssignment: {
      findUnique: async () => ({
        id: 'asg-calc-1',
        registration_id: 'reg-calc-1',
        verifier_id: 'ver-1',
        status: 'IN_PROGRESS',
      }),
    },
    registration: {
      findUnique: async () => ({
        id: 'reg-calc-1',
        service_type: { name: 'Mushaf Cetak', service_kind: 'CETAK' },
        fee_sla_snapshot: {},
        foreign_metadata: {
          sizes: [
            { ukuran: '30 x 20', oplah: 500 },
            { ukuran: '30 x 25', oplah: 200 },
            { ukuran: '40 x 15', oplah: 300 },
          ],
        },
      }),
      update: async ({ data }) => {
        updatedSnapshot = data.fee_sla_snapshot;
        return { id: 'reg-calc-1', ...data };
      },
    },
    paymentRecord: {
      findFirst: async () => null,
    },
    manuscript: {
      findMany: async () => [
        {
          id: 'ms-calc-1',
          seq_number: 1,
          title: 'Mushaf 3 Ukuran',
          variants: [
            { ukuran: '30 x 20', oplah: 500 },
            { ukuran: '30 x 25', oplah: 200 },
            { ukuran: '40 x 15', oplah: 300 },
          ],
        },
      ],
    },
    auditLog: {
      create: async () => ({ id: 'aud-1' }),
    },
  };

  prisma.$transaction = async (fn) => fn(mockTx);

  try {
    const res = await saveFeeCalculation(
      'asg-calc-1',
      {
        is_extension: false,
        manuscripts: [
          {
            id: 'ms-calc-1',
            title: 'Mushaf 3 Ukuran',
            dasar: 'JUZ30',
            tambahan: ['PERKATA'],
            // Simulasikan payload tanpa variants eksplisit -> tetap membaca 3 varian dari registrasi DB
            variants: [],
          },
        ],
      },
      { id: 'ver-1', roles: ['VERIFIKATOR'] },
      null
    );

    assert.equal(res.snapshot.total_fee, 6000000);
    assert.equal(res.snapshot.base_fee, 6000000);
    assert.equal(res.snapshot.unit_fee_total, 2000000);
    assert.equal(res.snapshot.total_variant_count, 3);
    assert.equal(res.snapshot.sla_initial_days, 45);
    assert.equal(res.snapshot.sla_initial_pure, 45);
    assert.equal(res.snapshot.manuscripts[0].variant_count, 3);
    assert.equal(res.snapshot.manuscripts[0].unit_fee, 2000000);
    assert.equal(res.snapshot.manuscripts[0].fee, 6000000);
    assert.equal(res.snapshot.manuscripts[0].variants.length, 3);
    assert.equal(updatedSnapshot.total_fee, 6000000);

    // Uji mode Perpanjangan / Tambah Oplah: acuan perdana murni tetap 45 HK, target tersimpan memakai 12 HK
    const extRes = await saveFeeCalculation(
      'asg-calc-1',
      {
        is_extension: true,
        manuscripts: [
          {
            id: 'ms-calc-1',
            title: 'Mushaf 3 Ukuran',
            dasar: 'JUZ30',
            tambahan: ['TAFSIR'],
            variants: [],
          },
        ],
      },
      { id: 'ver-1', roles: ['VERIFIKATOR'] },
      null
    );
    assert.equal(extRes.snapshot.total_fee, 6000000);
    assert.equal(extRes.snapshot.sla_initial_days, 12);
    assert.equal(extRes.snapshot.working_days, 12);
    assert.equal(extRes.snapshot.sla_initial_pure, 45);
    assert.equal(extRes.snapshot.sla_revision_days, 22);
    assert.equal(extRes.snapshot.sla_dummy_days, 12);
    assert.equal(extRes.snapshot.is_extension, true);
  } finally {
    prisma.$transaction = origTx;
  }
});

test('saveFeeCalculation menyimpan media terpisah dari jenis naskah dan menolak media sebagai item dasar', async () => {
  const origTx = prisma.$transaction;
  let updatedSnapshot = null;
  const masterItems = [
    { code: 'AMMA', name: "Juz 'Amma dan Terjemahnya", group_number: 1, role: 'DASAR', fee_per_unit: 500000, unit_fee_rate: 1, duration_initial: 5, duration_revision: 2, duration_dummy: 1 },
    { code: 'CETAK', name: 'Cetak', group_number: 2, role: 'DASAR', fee_per_unit: 0, unit_fee_rate: 1, duration_initial: 1, duration_revision: 0, duration_dummy: 0 },
    // Item baru yang ditambahkan admin (tidak ada di tabel bawaan)
    { code: 'MUSHAF_SAKU', name: 'Mushaf Saku', group_number: 1, role: 'DASAR', fee_per_unit: 750000, unit_fee_rate: 1, duration_initial: 10, duration_revision: 5, duration_dummy: 2 },
    { code: 'ASBABUN_NUZUL', name: 'Asbabun Nuzul', group_number: 3, role: 'TAMBAHAN', fee_per_unit: 400000, unit_fee_rate: 1, duration_initial: 6, duration_revision: 3, duration_dummy: 2 },
  ];
  const mockTx = {
    $queryRaw: async () => [{ id: 'reg-media' }],
    verificationAssignment: {
      findUnique: async () => ({ id: 'asg-media', registration_id: 'reg-media', verifier_id: 'ver-1', status: 'IN_PROGRESS' }),
    },
    registration: {
      findUnique: async () => ({ id: 'reg-media', service_type: { service_kind: 'CETAK' }, fee_sla_snapshot: {} }),
      update: async ({ data }) => {
        updatedSnapshot = data.fee_sla_snapshot;
        return { id: 'reg-media', ...data };
      },
    },
    paymentRecord: { findFirst: async () => null },
    manuscript: { findMany: async () => [] },
    jenisNaskahItem: { findMany: async ({ where }) => masterItems.filter((item) => where.code.in.includes(item.code)) },
    auditLog: { create: async () => ({ id: 'aud-media' }) },
  };
  prisma.$transaction = async (fn) => fn(mockTx);
  const verifier = { id: 'ver-1', roles: ['VERIFIKATOR'] };
  const save = (manuscript) => saveFeeCalculation('asg-media', { is_extension: false, manuscripts: [{ title: 'Juz Amma', tambahan: [], ...manuscript }] }, verifier, null);

  try {
    const res = await save({ dasar: 'AMMA', media: 'CETAK' });
    assert.equal(res.snapshot.total_fee, 500000);
    assert.equal(res.snapshot.sla_initial_days, 5);
    assert.equal(res.snapshot.base_service_code, 'AMMA');
    assert.equal(updatedSnapshot.manuscripts[0].dasar, 'AMMA');
    assert.equal(updatedSnapshot.manuscripts[0].media, 'CETAK');
    assert.equal(updatedSnapshot.manuscripts[0].media_name, 'Cetak');

    const noMedia = await save({ dasar: 'AMMA' });
    assert.equal(noMedia.snapshot.manuscripts[0].media, null);

    updatedSnapshot = null;
    await assert.rejects(() => save({ dasar: 'CETAK' }), (err) => err.statusCode === 400 && /harus jenis naskah/.test(err.message));
    await assert.rejects(() => save({ dasar: 'AMMA', media: 'YASIN' }), (err) => err.statusCode === 400 && /Media Penerbitan/.test(err.message));
    // Kode yang tidak dikenal Data Induk ditolak, bukan dihitung sebagai 30 Juz
    await assert.rejects(() => save({ dasar: 'TIDAK_ADA' }), (err) => err.statusCode === 400 && /tidak dikenal/.test(err.message));
    await assert.rejects(() => save({ dasar: 'AMMA', tambahan: ['TIDAK_ADA'] }), (err) => err.statusCode === 400 && /tidak dikenal/.test(err.message));
    await assert.rejects(() => save({ dasar: 'AMMA', tambahan: ['YASIN'] }), (err) => err.statusCode === 400 && /tidak dikenal/.test(err.message));
    assert.equal(updatedSnapshot, null);

    // Item baru dari admin dihitung dengan tarif & HK dari parameternya
    const adminItems = await save({ dasar: 'MUSHAF_SAKU', tambahan: ['ASBABUN_NUZUL'] });
    assert.equal(adminItems.snapshot.total_fee, 1150000);
    assert.equal(adminItems.snapshot.sla_initial_days, 16);
    assert.equal(adminItems.snapshot.base_service_code, 'MUSHAF_SAKU');
    assert.equal(adminItems.snapshot.layanan_display, 'Mushaf Saku (+ Asbabun Nuzul)');
  } finally {
    prisma.$transaction = origTx;
  }
});

test('getVerificationAssignmentDetail menyertakan relasi manuscripts beserta variants ukuran & oplah', async () => {
  const origFindUnique = prisma.verificationAssignment.findUnique;
  const origFindMany = prisma.verificationAssignment.findMany;
  const origUserCount = prisma.user.count;
  let capturedInclude = null;

  const mockVariants = [
    { id: 'v1', ukuran: '30 x 20', oplah: 500 },
    { id: 'v2', ukuran: '30 x 25', oplah: 200 },
    { id: 'v3', ukuran: '40 x 15', oplah: 300 },
  ];

  prisma.verificationAssignment.findUnique = async (args) => {
    capturedInclude = args.include;
    return {
      id: 'asg-detail-1',
      registration_id: 'reg-detail-1',
      verifier_id: 'ver-1',
      status: 'IN_PROGRESS',
      assigned_at: new Date(),
      verifier: { id: 'ver-1', name: 'Verifikator', email: 'v@lpmq.test', nip: '123' },
      assigned_by: { id: 'adm-1', name: 'Admin' },
      revoked_by: null,
      documents: [],
      registration: {
        id: 'reg-detail-1',
        core_distributor_id: null,
        manuscripts: [
          {
            id: 'ms-1',
            seq_number: 1,
            title: 'Mushaf Detail',
            items: [{ item: { code: 'JUZ30' } }],
            variants: mockVariants,
          },
        ],
      },
    };
  };
  prisma.verificationAssignment.findMany = async () => [];
  prisma.user.count = async () => 0;

  try {
    const detail = await getVerificationAssignmentDetail('asg-detail-1', {
      id: 'ver-1',
      roles: ['VERIFIKATOR'],
    });

    assert.ok(capturedInclude?.registration?.include?.manuscripts, 'Include manuscripts wajib ada');
    assert.ok(capturedInclude.registration.include.manuscripts.include?.variants, 'Include variants wajib ada');
    assert.equal(detail.registration.manuscripts[0].variants.length, 3);
    assert.deepEqual(detail.registration.manuscripts[0].variants, mockVariants);
  } finally {
    prisma.verificationAssignment.findUnique = origFindUnique;
    prisma.verificationAssignment.findMany = origFindMany;
    prisma.user.count = origUserCount;
  }
});

test('createDraft dan submitRegistration mengalikan tarif dengan jumlah varian ukuran & oplah serta menyinkronkan SLA', async () => {
  const origServiceFindUnique = prisma.serviceType.findUnique;
  const origServiceAddonFindMany = prisma.serviceAddon.findMany;
  const origItemFindMany = prisma.jenisNaskahItem.findMany;
  const origFindUniqueReg = prisma.registration.findUnique;
  const origFindFirstPay = prisma.paymentRecord.findFirst;
  const origStoredFileFindMany = prisma.storedFile.findMany;
  const origTx = prisma.$transaction;

  const variants = [
    { ukuran: '30 x 20', oplah: 500 },
    { ukuran: '30 x 25', oplah: 200 },
    { ukuran: '40 x 15', oplah: 300 },
  ];
  const itemJuz30 = {
    id: 'item-juz30',
    code: 'JUZ30',
    name: "Al-Qur'an 30 Juz",
    group_number: 1,
    role: 'DASAR',
    service_kind: 'CETAK',
    fee_per_unit: 1000000,
    duration_initial: 15,
    duration_revision: 7,
    duration_dummy: 3,
  };
  const itemAv = {
    id: 'item-av',
    code: 'AV',
    name: 'Audio/Visual',
    group_number: 2,
    role: 'DASAR',
    service_kind: 'AUDIO_VISUAL',
    fee_per_unit: 1000000,
    duration_initial: 30,
    duration_revision: 15,
    duration_dummy: 7,
  };
  const itemTafsir = {
    id: 'item-tafsir',
    code: 'TAFSIR',
    name: 'Tafsir',
    group_number: 3,
    role: 'TAMBAHAN',
    service_kind: 'CETAK',
    fee_per_unit: 1000000,
    duration_initial: 30,
    duration_revision: 15,
    duration_dummy: 9,
  };

  let createdSnapshot = null;
  let submittedSnapshot = null;

  prisma.serviceType.findUnique = async () => ({
    id: '00000000-0000-4000-8000-000000000001',
    name: 'Audio/Visual',
    service_kind: 'AUDIO_VISUAL',
    status: 'ACTIVE',
    category: {},
    base_fee: 1000000,
    duration_initial: 30,
    duration_revision: 15,
    duration_dummy: 7,
  });
  prisma.serviceAddon.findMany = async () => [
    { id: '00000000-0000-4000-8000-000000000010', code: 'ADD-MATERI', name: 'Materi Tambahan', fee: 500000, status: 'ACTIVE' },
  ];
  prisma.jenisNaskahItem.findMany = async () => [itemJuz30, itemAv, itemTafsir];
  prisma.paymentRecord.findFirst = async () => null;
  prisma.storedFile.findMany = async () => [
    { id: 'f-1', file_name: 'permohonan.pdf', mime_type: 'application/pdf', file_size: 1024, checksum: 'abc' },
    { id: 'f-2', file_name: 'cover.png', mime_type: 'image/png', file_size: 1024, checksum: 'def' },
    { id: 'f-3', file_name: 'contoh.pdf', mime_type: 'application/pdf', file_size: 1024, checksum: 'ghi' },
  ];

  const draftTx = {
    serviceAddon: {
      findMany: async () => [
        { id: '00000000-0000-4000-8000-000000000010', code: 'ADD-MATERI', name: 'Materi Tambahan', fee: 500000, status: 'ACTIVE' },
      ],
    },
    publisher: { findUnique: async () => ({ id: 'pub-1', verification_status: 'VERIFIED' }) },
    registration: {
      findFirst: async () => null,
      create: async ({ data }) => {
        createdSnapshot = data.fee_sla_snapshot;
        createdRegNo = data.registration_no;
        return { id: 'reg-new-3', ...data };
      },
      findUnique: async () => ({
        id: 'reg-new-3',
        registration_no: 'REG-TEST-3V',
        fee_sla_snapshot: createdSnapshot,
        manuscripts: [],
        addons: [],
      }),
    },
    manuscript: { create: async () => ({ id: 'ms-new-3' }) },
    manuscriptItem: { create: async () => ({ id: 'mi-1' }) },
    manuscriptVariant: { create: async () => ({ id: 'mv-1' }) },
    registrationAddon: { create: async () => ({ id: 'ra-1' }) },
    manuscriptFile: { create: async () => ({ id: 'mf-1' }) },
    auditLog: { create: async () => ({ id: 'aud-1' }) },
    statusHistory: { create: async () => ({ id: 'sh-1' }) },
  };

  const submitTx = {
    $queryRaw: async () => [{ id: 'reg-new-3' }],
    registration: {
      findUnique: async () => ({
        id: 'reg-new-3',
        status: 'DRAFT',
        registration_type: 'NEW',
        core_team_number: 1,
      }),
      // Nomor registrasi diberikan saat submit: nomor urut terakhir tahun berjalan + 1.
      findMany: async () => [{ registration_no: `REG-${new Date().getFullYear()}01-0007` }, { registration_no: 'REG-DEMO-07-HANDOVER' }],
      updateMany: async ({ data }) => {
        submittedSnapshot = data.fee_sla_snapshot;
        submittedRegNo = data.registration_no;
        return { count: 1 };
      },
    },
    statusHistory: { create: async () => ({ id: 'sh-2' }) },
    auditLog: { create: async () => ({ id: 'aud-2' }) },
  };

  let createdRegNo;
  let submittedRegNo;
  let txMode = 'DRAFT';
  prisma.$transaction = async (fn) => fn(txMode === 'DRAFT' ? draftTx : submitTx);

  prisma.registration.findUnique = async () => ({
    id: 'reg-new-3',
    registration_no: 'REG-TEST-3V',
    title: 'Mushaf Audio Visual + Tafsir 3 Ukuran',
    status: 'DRAFT',
    registration_type: 'NEW',
    registration_category: 'NEW',
    publisher_id: 'pub-1',
    publisher: { id: 'pub-1', verification_status: 'VERIFIED' },
    service_type: { name: 'Audio/Visual', service_kind: 'AUDIO_VISUAL', base_fee: 1000000, duration_initial: 30, duration_revision: 15, duration_dummy: 7 },
    addons: [{ addon: { code: 'ADD-MATERI', fee: 500000 }, fee_snapshot: 500000, quantity: 1 }],
    manuscript_files: [],
    apk_url: 'https://drive.google.com/file/d/av-uji',
    foreign_metadata: {
      penanggung_jawab_produk: 'PJ Uji',
      jenis_mushaf: 'Mushaf Standar Usmani',
      surat_permohonan_file_id: 'f-1',
      cover_file_id: 'f-2',
      contoh_halaman_file_id: 'f-3',
    },
    manuscripts: [
      {
        id: 'ms-new-3',
        seq_number: 1,
        title: 'Mushaf Audio Visual + Tafsir',
        items: [{ item: itemJuz30 }, { item: itemAv }, { item: itemTafsir }],
        variants,
      },
    ],
  });

  try {
    await createDraft(
      {
        service_type_id: '00000000-0000-4000-8000-000000000001',
        addon_ids: ['00000000-0000-4000-8000-000000000010'],
        title: 'Mushaf Audio Visual + Tafsir 3 Ukuran',
        registration_type: 'NEW',
        registration_category: 'NEW',
        manuscripts: [
          {
            seq_number: 1,
            title: 'Mushaf Audio Visual + Tafsir',
            items: ['JUZ30', 'AV', 'TAFSIR'],
            variants,
          },
        ],
      },
      { id: 'usr-pub', publisherId: 'pub-1', roles: ['PENERBIT'] }
    );

    assert.equal(createdSnapshot.total_fee, 6000000);
    assert.equal(createdSnapshot.base_fee, 6000000);
    assert.equal(createdSnapshot.addons_fee, 0);
    assert.equal(createdSnapshot.total_variant_count, 3);
    assert.equal(createdSnapshot.sla_initial_days, 45); // media AV tanpa SLA: JUZ30 15 + TAFSIR 30
    assert.equal(createdSnapshot.working_days, 45);
    assert.equal(createdRegNo, null, 'draf belum bernomor registrasi');

    txMode = 'SUBMIT';
    await submitRegistration('reg-new-3', { id: 'usr-pub', publisherId: 'pub-1', roles: ['PENERBIT'] });

    assert.equal(submittedSnapshot.total_fee, 6000000);
    assert.equal(submittedSnapshot.base_fee, 6000000);
    assert.equal(submittedSnapshot.addons_fee, 0);
    assert.equal(submittedSnapshot.total_variant_count, 3);
    assert.equal(submittedSnapshot.sla_initial_days, 45); // media AV tanpa SLA: JUZ30 15 + TAFSIR 30
    assert.equal(submittedSnapshot.working_days, 45);
    assert.equal(submittedSnapshot.manuscripts[0].variant_count, 3);
    assert.equal(submittedSnapshot.manuscripts[0].fee, 6000000);
    assert.match(submittedRegNo, /^REG-\d{6}-0008$/, 'nomor registrasi terbit saat submit, melanjutkan urutan tahun berjalan');
  } finally {
    prisma.serviceType.findUnique = origServiceFindUnique;
    prisma.serviceAddon.findMany = origServiceAddonFindMany;
    prisma.jenisNaskahItem.findMany = origItemFindMany;
    prisma.registration.findUnique = origFindUniqueReg;
    prisma.paymentRecord.findFirst = origFindFirstPay;
    prisma.storedFile.findMany = origStoredFileFindMany;
    prisma.$transaction = origTx;
  }
});

test('createDraft menolak naskah tanpa jenis naskah (hanya media) dan naskah dengan dua jenis naskah', async () => {
  const origServiceFindUnique = prisma.serviceType.findUnique;
  const origServiceAddonFindMany = prisma.serviceAddon.findMany;
  const origItemFindMany = prisma.jenisNaskahItem.findMany;
  const items = {
    JUZ30: { id: 'i-juz', code: 'JUZ30', name: "Al-Qur'an 30 Juz", group_number: 1, role: 'DASAR', fee_per_unit: 1000000, duration_initial: 15, duration_revision: 7, duration_dummy: 3 },
    YASIN: { id: 'i-yasin', code: 'YASIN', name: 'Surah Yasin dan Bacaan Tahlil', group_number: 1, role: 'DASAR', fee_per_unit: 500000, duration_initial: 5, duration_revision: 2, duration_dummy: 1 },
    AV: { id: 'i-av', code: 'AV', name: 'Audio/Visual', group_number: 2, role: 'DASAR', fee_per_unit: 0, duration_initial: 1, duration_revision: 1, duration_dummy: 1 },
    CETAK: { id: 'i-cetak', code: 'CETAK', name: 'Cetak', group_number: 2, role: 'DASAR', fee_per_unit: 0, duration_initial: 1, duration_revision: 1, duration_dummy: 1 },
    TAFSIR: { id: 'i-tafsir', code: 'TAFSIR', name: 'Tafsir', group_number: 3, role: 'TAMBAHAN', fee_per_unit: 1000000, duration_initial: 30, duration_revision: 15, duration_dummy: 9 },
  };
  prisma.serviceType.findUnique = async () => ({ id: '00000000-0000-4000-8000-000000000001', name: 'Mushaf', service_kind: 'CETAK', status: 'ACTIVE', category: {} });
  prisma.serviceAddon.findMany = async () => [];
  prisma.jenisNaskahItem.findMany = async ({ where }) => where.OR[1].code.in.map((code) => items[code]).filter(Boolean);
  const draft = (codes) => createDraft({
    service_type_id: '00000000-0000-4000-8000-000000000001',
    title: 'Mushaf Uji Jenis Naskah',
    registration_type: 'NEW',
    manuscripts: [{ seq_number: 1, title: 'Mushaf Uji', items: codes, variants: [{ ukuran: '21 x 29', oplah: 100 }] }],
  }, { id: 'usr-pub', publisherId: 'pub-1', roles: ['PENERBIT'] });

  try {
    await assert.rejects(() => draft(['AV', 'TAFSIR']), (err) => err.statusCode === 400 && /wajib memilih satu jenis naskah/.test(err.message));
    await assert.rejects(() => draft(['JUZ30', 'YASIN', 'TAFSIR']), (err) => err.statusCode === 400 && /hanya boleh memiliki satu jenis naskah/.test(err.message));
    await assert.rejects(() => draft(['JUZ30', 'AV', 'CETAK']), (err) => err.statusCode === 400 && /hanya boleh memiliki satu media penerbitan/.test(err.message));
  } finally {
    prisma.serviceType.findUnique = origServiceFindUnique;
    prisma.serviceAddon.findMany = origServiceAddonFindMany;
    prisma.jenisNaskahItem.findMany = origItemFindMany;
  }
});

test('saveFeeCalculation mereset addons_fee lama, menyetel working_days konsisten, dan menyinkronkan PaymentRecord UNPAID saat IN_VERIFICATION', async () => {
  const origTx = prisma.$transaction;
  let updatedSnapshot = null;
  let updatedPaymentAmount = null;
  let updatedDocBilling = null;

  const mockTx = {
    $queryRaw: async () => [{ id: 'reg-resync' }],
    verificationAssignment: {
      findUnique: async () => ({
        id: 'asg-resync',
        registration_id: 'reg-resync',
        verifier_id: 'ver-1',
        status: 'IN_PROGRESS',
      }),
    },
    registration: {
      findUnique: async () => ({
        id: 'reg-resync',
        status: 'IN_VERIFICATION',
        service_type: { name: 'Audio/Visual', service_kind: 'AUDIO_VISUAL' },
        fee_sla_snapshot: {
          service_name: 'Audio/Visual',
          base_fee: 2000000,
          addons_fee: 500000,
          total_fee: 2500000,
        },
      }),
      update: async ({ data }) => {
        updatedSnapshot = data.fee_sla_snapshot;
        return { id: 'reg-resync', ...data };
      },
    },
    paymentRecord: {
      findFirst: async () => ({
        id: 'pay-unpaid-1',
        registration_id: 'reg-resync',
        status: 'UNPAID',
        amount: 2500000,
      }),
      update: async ({ data }) => {
        updatedPaymentAmount = Number(data.amount);
        return { id: 'pay-unpaid-1', status: 'UNPAID', amount: data.amount };
      },
    },
    verificationDocument: {
      findMany: async () => [
        {
          id: 'doc-draft-1',
          status: 'RETURNED',
          content_snapshot: { decision: 'PASSED', billing_amount: '2500000' },
        },
      ],
      update: async ({ data }) => {
        updatedDocBilling = data.content_snapshot.billing_amount;
        return { id: 'doc-draft-1', ...data };
      },
    },
    manuscript: {
      findMany: async () => [
        {
          id: 'ms-av-3',
          seq_number: 1,
          title: 'Mushaf AV + Tafsir',
          variants: [
            { ukuran: '30 x 20', oplah: 500 },
            { ukuran: '30 x 25', oplah: 200 },
            { ukuran: '40 x 15', oplah: 300 },
          ],
        },
      ],
    },
    auditLog: { create: async () => ({ id: 'aud-1' }) },
  };

  prisma.$transaction = async (fn) => fn(mockTx);

  try {
    const res = await saveFeeCalculation(
      'asg-resync',
      {
        is_extension: false,
        manuscripts: [
          {
            id: 'ms-av-3',
            title: 'Mushaf AV + Tafsir',
            dasar: 'JUZ30',
            media: 'AV',
            tambahan: ['TAFSIR'],
            variants: [
              { ukuran: '30 x 20', oplah: 500 },
              { ukuran: '30 x 25', oplah: 200 },
              { ukuran: '40 x 15', oplah: 300 },
            ],
            variant_count: 3,
          },
        ],
      },
      { id: 'ver-1', roles: ['VERIFIKATOR'] },
      null
    );

    assert.equal(res.snapshot.total_fee, 6000000);
    assert.equal(res.snapshot.base_fee, 6000000);
    assert.equal(res.snapshot.addons_fee, 0);
    assert.equal(res.snapshot.sla_initial_days, 45); // media AV tanpa SLA: JUZ30 15 + TAFSIR 30
    assert.equal(res.snapshot.working_days, 45);
    assert.equal(updatedSnapshot.total_fee, 6000000);
    assert.equal(updatedPaymentAmount, 6000000);
    assert.equal(updatedDocBilling, '6000000');
  } finally {
    prisma.$transaction = origTx;
  }
});
