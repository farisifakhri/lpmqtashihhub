import { prisma } from '../config/database.js';
import { OPEN_DISTRIBUTION_PARAF } from './paraf.service.js';
import { logAudit } from './audit.service.js';
import { assertManuscriptAccess } from './file-access.service.js';
import { ownedFile, COVER_IMAGE_MIMES } from './storage.service.js';
import { fail, registration as lockRegistration, audit, requireStatus, requireOwner, resolveTashihRound, revisionResubmitted, revisionFileUploaded, rejectExtensionOfRevokedStt } from './workflow-utils.js';
import { publisherHistoryNote, statusLabel, roleLabel } from '../utils/user-messages.js';
import { ACTIVE_REGISTRATION_STATUSES, REGISTRATION_SEGMENTS, queuePagination, queueItems } from './queue-utils.js';
import { buildMasterIntakeQueueWhere } from './queue-filters.js';
import { syncRegistrationToExistingWebsite } from './external-sync.service.js';
import { sendOutboxEmail } from './email-provider.service.js';
import { sendWhatsAppNotification } from './whatsapp-provider.service.js';
import { renderRegistrationReceiptPdf, renderShippingLabelPdf } from './registration-receipt-pdf.service.js';
import { resolvePublisherShippingAddress } from './publisher-address.service.js';
import { computeRegistrationSla, preloadCalendar } from './sla.service.js';
import { normalizeSearch } from '../utils/search.js';
import { attachVerificationSla } from './verification-sla.service.js';
export {
  SLA_INITIAL_CAP_DAYS,
} from '../utils/item-calculator.js';
import {
  calculateItemTarifAndSla,
  calculateRegistrationSummary,
  normalizeLegacyToItemCodes,
  ITEM_DASAR_MAP,
  ITEM_TAMBAHAN_MAP,
  MEDIA_GROUP,
  SLA_INITIAL_CAP_DAYS,
} from '../utils/item-calculator.js';

// Canonical enum untuk jenis materi / naskah mushaf agar penentuan tarif dan jenis layanan
// tidak bergantung pada pencocokan teks bebas (label string matching) yang rentan berubah.
export const NASKAH_CONTENT_ENUM = Object.freeze({
  BRAILLE: 'BRAILLE',
  FOREIGN: 'FOREIGN',
  AUDIO_VISUAL: 'AUDIO_VISUAL',
  TAFSIR: 'TAFSIR',
  WORD_BY_WORD_TRANSLATION: 'WORD_BY_WORD_TRANSLATION',
  WORD_BY_WORD_TRANSLITERATION: 'WORD_BY_WORD_TRANSLITERATION',
  TRANSLITERATION: 'TRANSLITERATION',
  TRANSLATION: 'TRANSLATION',
  TAJWID_WARNA: 'TAJWID_WARNA',
  TAJWID_KODE: 'TAJWID_KODE',
  WAQAF_IBTIDA: 'WAQAF_IBTIDA',
  METODE_BACA_TULIS: 'METODE_BACA_TULIS',
  YASIN_TAHLIL: 'YASIN_TAHLIL',
  JUZ_AMMA: 'JUZ_AMMA',
  MAJMU_SYARIF: 'MAJMU_SYARIF',
  KALIGRAFI: 'KALIGRAFI',
  DIGITAL: 'DIGITAL',
  STANDARD_30_JUZ: 'STANDARD_30_JUZ',
  QIRAAT: 'QIRAAT',
});

export const CONTENT_TO_ENUM_MAP = [
  { enumCode: NASKAH_CONTENT_ENUM.BRAILLE, keywords: ['braille'], isAdditionalMateri: false },
  { enumCode: NASKAH_CONTENT_ENUM.FOREIGN, keywords: ['luar negeri', 'foreign'], isAdditionalMateri: false },
  { enumCode: NASKAH_CONTENT_ENUM.AUDIO_VISUAL, keywords: ['audio/visual', 'audio visual'], isAdditionalMateri: false },
  { enumCode: NASKAH_CONTENT_ENUM.TAFSIR, keywords: ['tafsir'], isAdditionalMateri: true },
  { enumCode: NASKAH_CONTENT_ENUM.WORD_BY_WORD_TRANSLATION, keywords: ['terjemah perkata', 'perkata'], isAdditionalMateri: true },
  { enumCode: NASKAH_CONTENT_ENUM.WORD_BY_WORD_TRANSLITERATION, keywords: ['transliterasi perkata'], isAdditionalMateri: true },
  { enumCode: NASKAH_CONTENT_ENUM.TRANSLITERATION, keywords: ['transliterasi'], isAdditionalMateri: true },
  { enumCode: NASKAH_CONTENT_ENUM.TRANSLATION, keywords: ['terjemah'], isAdditionalMateri: true },
  { enumCode: NASKAH_CONTENT_ENUM.TAJWID_WARNA, keywords: ['tajwid warna'], isAdditionalMateri: true },
  { enumCode: NASKAH_CONTENT_ENUM.TAJWID_KODE, keywords: ['kode tajwid', 'tajwid'], isAdditionalMateri: true },
  { enumCode: NASKAH_CONTENT_ENUM.WAQAF_IBTIDA, keywords: ['waqaf', 'ibtida'], isAdditionalMateri: true },
  { enumCode: NASKAH_CONTENT_ENUM.QIRAAT, keywords: ['qiraat', "qira'at", 'qiroat'], isAdditionalMateri: true },
  { enumCode: NASKAH_CONTENT_ENUM.METODE_BACA_TULIS, keywords: ['metode baca tulis', 'metode'], isAdditionalMateri: false },
  { enumCode: NASKAH_CONTENT_ENUM.YASIN_TAHLIL, keywords: ['yasin'], isAdditionalMateri: false },
  { enumCode: NASKAH_CONTENT_ENUM.JUZ_AMMA, keywords: ['juz \'amma', "juz 'amma", 'juz-juz pilihan', 'juz amma'], isAdditionalMateri: false },
  { enumCode: NASKAH_CONTENT_ENUM.MAJMU_SYARIF, keywords: ['majmu'], isAdditionalMateri: false },
  { enumCode: NASKAH_CONTENT_ENUM.KALIGRAFI, keywords: ['kaligrafi'], isAdditionalMateri: false },
  { enumCode: NASKAH_CONTENT_ENUM.DIGITAL, keywords: ['digital'], isAdditionalMateri: false },
  { enumCode: NASKAH_CONTENT_ENUM.STANDARD_30_JUZ, keywords: ['30 juz'], isAdditionalMateri: false },
];

export function resolveNaskahEnum(text) {
  if (!text || typeof text !== 'string') return null;
  const lower = text.toLowerCase();
  for (const entry of CONTENT_TO_ENUM_MAP) {
    if (entry.keywords.some(k => lower.includes(k))) return entry.enumCode;
  }
  return null;
}

/**
 * Menghitung jumlah unit materi tambahan (ADD-MATERI @ Rp 500.000)
 * berdasarkan pilihan checklist jenis naskah (Kelompok 3).
 *
 * Aturan hitung resmi (Adendum 12 Okt 2026 & B-01):
 * - Tiap materi tambahan satu unit (Rp 500.000).
 * - Perkata (terjemah/transliterasi perkata) dan Tafsir masing-masing dua unit (Rp 1.000.000).
 * - Qiraat satu unit (Rp 500.000).
 * - Terjemah diabaikan bila dipilih bersama Perkata atau Tafsir.
 * - Isian Bagian II (Asbabun Nuzul, Hadis, Do'a) tidak menambah biaya (Rp 0).
 */
export function calculateAddonMateriUnits(jenisNaskahList = []) {
  if (!Array.isArray(jenisNaskahList) || jenisNaskahList.length === 0) {
    return 0;
  }

  const detectedEnums = new Set();
  const unmappedGroup3 = new Set();

  for (const item of jenisNaskahList) {
    if (!item || typeof item !== 'string') continue;
    const enumCode = resolveNaskahEnum(item);
    if (enumCode) {
      const def = CONTENT_TO_ENUM_MAP.find((e) => e.enumCode === enumCode);
      if (def?.isAdditionalMateri) {
        detectedEnums.add(enumCode);
      }
    } else if (item.trim().startsWith('3.')) {
      unmappedGroup3.add(item.trim().toLowerCase());
    }
  }

  const hasTafsir = detectedEnums.has(NASKAH_CONTENT_ENUM.TAFSIR);
  const hasPerkata =
    detectedEnums.has(NASKAH_CONTENT_ENUM.WORD_BY_WORD_TRANSLATION) ||
    detectedEnums.has(NASKAH_CONTENT_ENUM.WORD_BY_WORD_TRANSLITERATION);
  const hasTranslation = detectedEnums.has(NASKAH_CONTENT_ENUM.TRANSLATION);
  const hasTransliteration = detectedEnums.has(NASKAH_CONTENT_ENUM.TRANSLITERATION);
  const hasTajwid =
    detectedEnums.has(NASKAH_CONTENT_ENUM.TAJWID_WARNA) ||
    detectedEnums.has(NASKAH_CONTENT_ENUM.TAJWID_KODE);
  const hasWaqaf = detectedEnums.has(NASKAH_CONTENT_ENUM.WAQAF_IBTIDA);
  const hasQiraat = detectedEnums.has(NASKAH_CONTENT_ENUM.QIRAAT);

  let units = 0;

  // Tafsir: 2 unit
  if (hasTafsir) units += 2;

  // Perkata: 2 unit
  if (hasPerkata) units += 2;

  // Terjemah: 1 unit, diabaikan bila dipilih bersama Perkata atau Tafsir
  if (hasTranslation && !hasPerkata && !hasTafsir) {
    units += 1;
  }

  // Transliterasi: 1 unit
  if (hasTransliteration) units += 1;

  // Tajwid: 1 unit
  if (hasTajwid) units += 1;

  // Waqaf Ibtida': 1 unit
  if (hasWaqaf) units += 1;

  // Qiraat: 1 unit
  if (hasQiraat) units += 1;

  // Item tambahan kelompok 3 lainnya yang tidak terpetakan
  units += unmappedGroup3.size;

  return units;
}

// Matriks Kebijakan Transisi Status Resmi Berbasis Peran (TRANSITION_POLICY)
export const TRANSITION_POLICY = {
  DRAFT: {
    READY_FOR_VERIFICATION: {
      allowedRoles: ['PENERBIT', 'SUPERADMIN'],
      ownershipGuard: true,
      description: 'Pengajuan disubmit untuk verifikasi administrasi & dokumen naskah',
    },
    CANCELLED: {
      allowedRoles: ['PENERBIT', 'SUPERADMIN'],
      ownershipGuard: true,
      description: 'Draf pengajuan dibatalkan oleh pemohon',
    },
  },
  READY_FOR_VERIFICATION: {
    VERIFICATION_ASSIGNED: {
      allowedRoles: ['ADMIN_INTERNAL', 'SUPERADMIN'],
      domainAction: true,
      description: 'Helper Admin menugaskan verifikator tim inti dan mencatat Nota Dinas Verifikasi',
    },
    CANCELLED: {
      allowedRoles: ['PENERBIT', 'SUPERADMIN'],
      ownershipGuard: true,
      description: 'Pengajuan ditarik kembali oleh pemohon',
    },
  },
  VERIFICATION_ASSIGNED: {
    IN_VERIFICATION: {
      allowedRoles: ['VERIFIKATOR'],
      domainAction: true,
      description: 'Verifikator yang ditugaskan memulai pemeriksaan',
    },
  },
  IN_VERIFICATION: {
    WAITING_VERIFICATION_APPROVAL: {
      allowedRoles: ['VERIFIKATOR', 'SUPERADMIN'],
      description: 'Verifikasi selesai, menunggu persetujuan verifikasi',
    },
  },
  REVISION_REQUIRED: {
    READY_FOR_VERIFICATION: {
      allowedRoles: ['PENERBIT', 'SUPERADMIN'],
      ownershipGuard: true,
      domainAction: true,
      description: 'Penerbit mengajukan ulang perbaikan dokumen/naskah verifikasi',
    },
    TASHIH_IN_PROGRESS: {
      allowedRoles: ['DISTRIBUTOR', 'SUPERADMIN'],
      domainAction: true,
      description: 'Distributor menetapkan penugasan kembali ke pentashih pada siklus revisi',
    },
    CANCELLED: {
      allowedRoles: ['PENERBIT', 'SUPERADMIN'],
      ownershipGuard: true,
      description: 'Pengajuan dibatalkan oleh pemohon',
    },
    WAITING_DISTRIBUTOR_RECEIPT: {
      allowedRoles: ['ADMIN_INTERNAL', 'SUPERADMIN'],
      domainAction: true,
      description: 'Helper Admin menerima naskah fisik perbaikan/dumi dan menyerahkan kepada Distributor',
    },
  },
  WAITING_VERIFICATION_APPROVAL: {
    VERIFICATION_APPROVED: {
      allowedRoles: ['KEPALA_LPMQ'],
      domainAction: true,
      description: 'Kepala LPMQ menyetujui dan menandatangani surat hasil verifikasi',
    },
    IN_VERIFICATION: {
      allowedRoles: ['KEPALA_LPMQ'],
      description: 'Kepala LPMQ mengembalikan draf surat hasil verifikasi kepada verifikator untuk diperbaiki',
    },
  },
  VERIFICATION_APPROVED: {
    AWAITING_PAYMENT: {
      allowedRoles: ['VERIFIKATOR'],
      domainAction: true,
      description: 'Verifikator mengirim surat hasil verifikasi (lolos) kepada penerbit',
    },
    REVISION_REQUIRED: {
      allowedRoles: ['VERIFIKATOR'],
      domainAction: true,
      description: 'Verifikator mengirim surat hasil verifikasi (perlu perbaikan) kepada penerbit',
    },
    REJECTED: {
      allowedRoles: ['VERIFIKATOR'],
      domainAction: true,
      description: 'Verifikator mengirim surat penolakan hasil verifikasi kepada penerbit',
    },
    PAYMENT_VERIFICATION: {
      allowedRoles: ['PENERBIT', 'SUPERADMIN'],
      ownershipGuard: true,
      description: 'Penerbit melakukan konfirmasi / unggah bukti bayar PNBP setelah verifikasi disetujui',
    },
  },
  AWAITING_PAYMENT: {
    PAYMENT_VERIFICATION: {
      allowedRoles: ['PENERBIT', 'SUPERADMIN'],
      ownershipGuard: true,
      description: 'Penerbit melakukan konfirmasi / unggah bukti bayar PNBP',
    },
  },
  PAYMENT_VERIFICATION: {
    WAITING_DISTRIBUTOR_RECEIPT: {
      allowedRoles: ['VERIFIKATOR'],
      domainAction: true,
      description: 'Pembayaran terverifikasi dan master fisik diserahkan kepada distributor',
    },
    AWAITING_PAYMENT: {
      allowedRoles: ['VERIFIKATOR'],
      domainAction: true,
      description: 'Verifikator mengembalikan bukti pembayaran yang tidak sesuai kepada penerbit',
    },
  },
  WAITING_DISTRIBUTOR_RECEIPT: {
    WAITING_DISTRIBUTION: {
      allowedRoles: ['DISTRIBUTOR'],
      domainAction: true,
      description: 'Distributor menerima master fisik dan menetapkan tenggat pentashihan',
    },
  },
  WAITING_DISTRIBUTION: {
    TASHIH_IN_PROGRESS: {
      allowedRoles: ['DISTRIBUTOR', 'SUPERADMIN'],
      domainAction: true,
      description: 'Distributor menetapkan tim pentashih dan memulai sidang pentashihan',
    },
  },
  TASHIH_IN_PROGRESS: {
    READY_FOR_STT: {
      allowedRoles: ['DISTRIBUTOR', 'SUPERADMIN'],
      domainAction: true,
      description: 'Distributor mengesahkan hasil sidang pentashihan dan merekomendasikan penerbitan STT',
    },
    REVISION_REQUIRED: {
      allowedRoles: ['DISTRIBUTOR', 'SUPERADMIN'],
      domainAction: true,
      description: 'Distributor menerbitkan surat pengembalian naskah dan meminta perbaikan kepada penerbit',
    },
  },
  READY_FOR_STT: {
    STT_ISSUED: {
      allowedRoles: ['KEPALA_LPMQ', 'SUPERADMIN'],
      domainAction: true,
      description: 'Kepala LPMQ menandatangani dan menerbitkan Surat Tanda Tashih melalui pengesahan dokumen resmi',
    },
  },
  STT_ISSUED: {
    DOCUMENTATION_IN_PROGRESS: {
      allowedRoles: ['DOKUMENTATOR', 'SUPERADMIN'],
      domainAction: true,
      description: 'Dokumentator memulai proses pencatatan dan dokumentasi arsip mushaf',
    },
    COMPLETED: {
      allowedRoles: ['DOKUMENTATOR', 'SUPERADMIN'],
      domainAction: true,
      description: 'Dokumentasi arsip dan 5 eksemplar fisik tuntas, pengajuan selesai sepenuhnya',
    },
  },
  DOCUMENTATION_IN_PROGRESS: {
    COMPLETED: {
      allowedRoles: ['DOKUMENTATOR', 'SUPERADMIN'],
      domainAction: true,
      description: 'Pendokumentasian arsip tuntas, pengajuan selesai sepenuhnya',
    },
  },
  COMPLETED: {},
  REJECTED: {},
  CANCELLED: {},
};

// Tahun & bulan menurut WIB: pengajuan 1 Januari 00.30 WIB sudah masuk tahun baru.
const wibYearMonth = (date = new Date()) => {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit' }).formatToParts(date);
  const get = type => parts.find(p => p.type === type).value;
  return { year: get('year'), month: get('month') };
};

const REG_NO_PATTERN = /^REG-(\d{4})(\d{2})-(\d+)$/;

/**
 * Nomor registrasi REG-YYYYMM-NNNN diberikan saat pengajuan pertama kali dikirim (bukan saat draf dibuat),
 * sehingga urutannya sama dengan urutan masuk tugas dan tidak ada nomor bolong dari draf yang dihapus.
 * Nomor urut berlanjut sepanjang tahun dan kembali ke 0001 setiap 1 Januari (WIB). Dua pengiriman yang
 * bersamaan dicegah memakai nomor sama oleh indeks unik; pemanggil mengulang transaksinya (P2002).
 */
export const generateRegistrationNo = async (tx, now = new Date()) => {
  const { year, month } = wibYearMonth(now);
  const sameYear = await tx.registration.findMany({
    where: { registration_no: { startsWith: `REG-${year}` } },
    select: { registration_no: true },
  });
  const lastSequence = sameYear.reduce((max, { registration_no: no }) => {
    const match = REG_NO_PATTERN.exec(no || '');
    return match && match[1] === year ? Math.max(max, Number(match[3])) : max;
  }, 0);
  return `REG-${year}${month}-${String(lastSequence + 1).padStart(4, '0')}`;
};


export function stripHtmlAndScripts(str) {
  if (typeof str !== 'string') return '';
  return str
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '')
    .replace(/<[^>]*>?/gm, '')
    .trim();
}

export const ALLOWED_METADATA_KEYS = new Set([
  'penulis_nama',
  'penerjemah_nama',
  'tahun_terbit',
  'edisi',
  'jumlah_halaman',
  'audio_durasi_menit',
  'font_arab',
  'deskripsi',
  'penanggung_jawab_produk',
  'nama_produk',
  'nama_mushaf',
  'penanggung_jawab_wa',
  'penanggung_jawab_email',
  'nomor_pendaftaran_lama',
  'nomor_kode_ukuran_lama',
  'surat_permohonan_file_id',
  'cover_file_id',
  'contoh_halaman_file_id',
  'surat_pernyataan_file_id',
  'surat_pernyataan_perubahan_file_id',
  'bukti_tashih_file_id',
  'sudah_tashih_internal',
  'bukti_tashih_internal_file_id',
  'apk_file_id',
  'surat_rekomendasi_file_id',
  'nama_percetakan',
  'alamat_percetakan',
  'rencana_pencetakan',
  'jenis_mushaf',
  'kategori_pendaftaran',
  'sizes',
  'jenis_naskah',
  'materi_tambahan',
  'penanggung_jawab_materi',
  'penanggung_jawab_materi_tambahan',
  'deskripsi_mushaf',
  'apk_url',
  'country_of_origin',
  'negara_asal_mushaf',
  'foreign_publisher_name',
  'penerbit_asal_mushaf',
  'foreign_tashih_institution',
  'lembaga_pentashih_asal_mushaf',
  'catatan',
  'documentation_archive',
]);

export const sanitizeManuscriptMetadata = (raw = {}) => {
  if (!raw || typeof raw !== 'object') return {};
  const cleaned = {};
  for (const [key, val] of Object.entries(raw)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
    if (!ALLOWED_METADATA_KEYS.has(key)) continue;
    if (typeof val === 'string') {
      cleaned[key] = stripHtmlAndScripts(val);
    } else if (typeof val === 'number' || typeof val === 'boolean' || val === null) {
      cleaned[key] = val;
    } else if (Array.isArray(val)) {
      if (key === 'sizes') {
        cleaned[key] = val
          .map((item) => {
            if (typeof item === 'string') return stripHtmlAndScripts(item);
            if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
            const size = {};
            if (typeof item.ukuran === 'string' && item.ukuran.length <= 50) {
              size.ukuran = stripHtmlAndScripts(item.ukuran);
            }
            if (
              (typeof item.oplah === 'number' && Number.isInteger(item.oplah) && item.oplah >= 0 && item.oplah <= 10_000_000) ||
              (typeof item.oplah === 'string' && /^\d{0,8}$/.test(item.oplah) && Number(item.oplah) <= 10_000_000)
            ) {
              size.oplah = item.oplah;
            }
            return size;
          })
          .filter((size) => size !== null && (typeof size === 'string' || Object.keys(size).length > 0));
      } else {
        cleaned[key] = val.map((item) => {
          if (typeof item === 'string') return stripHtmlAndScripts(item);
          if (typeof item === 'object' && item !== null) return sanitizeManuscriptMetadata(item);
          return item;
        });
      }
    }
  }
  return cleaned;
};

export const calculateManuscriptTarifAndSla = (items = [], options = {}) => {
  if (!items || items.length === 0) {
    return {
      fee: 0,
      slaInitial: 0,
      rawSlaInitial: 0,
      slaRevision: 0,
      slaDummy: 0,
      items: [],
    };
  }

  const calc = calculateItemTarifAndSla(items, options);

  const itemMap = new Map();
  if (Array.isArray(items)) {
    for (const it of items) {
      if (it && typeof it === 'object') {
        if (it.code) itemMap.set(it.code.toUpperCase(), it);
        if (it.id) itemMap.set(it.id, it);
      }
    }
  }

  const enrichedItems = calc.items.map((ci) => {
    const orig = itemMap.get(ci.code);
    return {
      ...ci,
      id: orig?.id || null,
      service_kind: orig?.service_kind || calc.service_kind || 'CETAK',
      duration_initial: ci.delta_initial,
      duration_revision: ci.delta_revision,
      duration_dummy: ci.delta_dummy,
    };
  });

  return {
    ...calc,
    items: enrichedItems,
  };
};

export const calculateRegistrationTarifAndSla = (manuscriptCalculations = []) => {
  const totalFee = manuscriptCalculations.reduce((sum, m) => sum + (m.fee || 0), 0);
  const maxSlaInitial = manuscriptCalculations.length > 0
    ? Math.max(...manuscriptCalculations.map((m) => m.slaInitial || 0))
    : 0;
  const maxSlaRevision = manuscriptCalculations.length > 0
    ? Math.max(...manuscriptCalculations.map((m) => m.slaRevision || 0))
    : 0;
  const maxSlaDummy = manuscriptCalculations.length > 0
    ? Math.max(...manuscriptCalculations.map((m) => m.slaDummy || 0))
    : 0;

  return {
    totalFee,
    slaInitial: maxSlaInitial,
    slaRevision: maxSlaRevision,
    slaDummy: maxSlaDummy,
  };
};

export const resolveLegacyItemsForManuscript = async (manuscriptTitle, data, serviceType) => {
  const jenisNaskah = [
    ...(Array.isArray(data.foreign_metadata?.jenis_naskah) ? data.foreign_metadata.jenis_naskah : []),
    ...(Array.isArray(data.mushaf_details?.jenis_naskah) ? data.mushaf_details.jenis_naskah : []),
    ...(Array.isArray(data.jenis_naskah) ? data.jenis_naskah : []),
  ];
  const jenisMushaf = data.foreign_metadata?.jenis_mushaf || data.mushaf_details?.jenis_mushaf || data.jenis_mushaf;
  const detectedEnums = jenisNaskah.map(resolveNaskahEnum).filter(Boolean);

  let dasarCode = 'JUZ30';
  if (jenisMushaf === 'Mushaf Standar Braille' || detectedEnums.includes(NASKAH_CONTENT_ENUM.BRAILLE) || serviceType?.service_kind === 'BRAILLE') {
    dasarCode = 'BRAILLE';
  } else if (detectedEnums.includes(NASKAH_CONTENT_ENUM.AUDIO_VISUAL) || serviceType?.service_kind === 'AUDIO_VISUAL') {
    dasarCode = 'AV';
  } else if (detectedEnums.includes(NASKAH_CONTENT_ENUM.DIGITAL) || serviceType?.service_kind === 'DIGITAL') {
    dasarCode = 'DIGITAL';
  } else if (serviceType?.name?.includes('Yasin') || detectedEnums.includes(NASKAH_CONTENT_ENUM.YASIN_TAHLIL)) {
    dasarCode = 'YASIN';
  } else if (serviceType?.name?.includes("Juz 'Amma") || detectedEnums.includes(NASKAH_CONTENT_ENUM.JUZ_AMMA)) {
    dasarCode = 'AMMA';
  } else if (serviceType?.name?.includes('Majmu') || detectedEnums.includes(NASKAH_CONTENT_ENUM.MAJMU_SYARIF)) {
    dasarCode = 'MAJMU';
  } else if (serviceType?.name?.includes('Kaligrafi') || detectedEnums.includes(NASKAH_CONTENT_ENUM.KALIGRAFI)) {
    dasarCode = 'KALIGRAFI';
  } else if (serviceType?.name?.includes('Metode') || detectedEnums.includes(NASKAH_CONTENT_ENUM.METODE_BACA_TULIS)) {
    dasarCode = 'METODE';
  }

  const itemCodes = [dasarCode];
  if (detectedEnums.includes(NASKAH_CONTENT_ENUM.TRANSLATION)) itemCodes.push('TERJEMAH');
  if (detectedEnums.includes(NASKAH_CONTENT_ENUM.TRANSLITERATION)) itemCodes.push('TRANSLITERASI');
  if (detectedEnums.includes(NASKAH_CONTENT_ENUM.TAJWID_WARNA)) itemCodes.push('TAJWID_WARNA');
  if (detectedEnums.includes(NASKAH_CONTENT_ENUM.TAJWID_KODE)) itemCodes.push('TAJWID_KODE');
  if (detectedEnums.includes(NASKAH_CONTENT_ENUM.WAQAF_IBTIDA)) itemCodes.push('WAQAF');
  if (detectedEnums.includes(NASKAH_CONTENT_ENUM.QIRAAT)) itemCodes.push('QIRAAT');
  if (detectedEnums.includes(NASKAH_CONTENT_ENUM.WORD_BY_WORD_TRANSLATION) || detectedEnums.includes(NASKAH_CONTENT_ENUM.WORD_BY_WORD_TRANSLITERATION)) itemCodes.push('PERKATA');
  if (detectedEnums.includes(NASKAH_CONTENT_ENUM.TAFSIR)) itemCodes.push('TAFSIR');

  return prisma.jenisNaskahItem.findMany({
    where: { code: { in: [...new Set(itemCodes)] }, status: 'ACTIVE' },
  });
};

export const resolveLegacyVariantsForManuscript = (data) => {
  const meta = { ...(data.foreign_metadata || {}), ...(data.mushaf_details || {}) };
  const rows = Array.isArray(meta.sizes)
    ? meta.sizes
    : meta.ukuran || meta.oplah
      ? [{ ukuran: meta.ukuran, oplah: meta.oplah }]
      : [];

  return rows
    .filter((row) => {
      const ukuran = typeof row?.ukuran === 'string' ? row.ukuran.trim() : '';
      const oplah = Number(String(row?.oplah ?? '').trim());
      return ukuran.length > 0 && Number.isInteger(oplah) && oplah >= 1 && oplah <= 10_000_000;
    })
    .map((row) => ({
      ukuran: stripHtmlAndScripts(row.ukuran),
      oplah: Number(row.oplah),
    }));
};

export const validateRegistrationRequiredFieldsForSubmit = (registration) => {
  const metadata =
    registration.foreign_metadata &&
    typeof registration.foreign_metadata === 'object' &&
    !Array.isArray(registration.foreign_metadata)
      ? registration.foreign_metadata
      : {};
  const manuscripts = Array.isArray(registration.manuscripts) ? registration.manuscripts : [];
  const failValidation = (message) => fail(400, message);
  const hasText = (value) => typeof value === 'string' && value.trim().length > 0;
  const hasMetadataOrLinkedFile = (metadataKey, fileTypes) =>
    hasText(metadata[metadataKey]) ||
    (registration.manuscript_files || []).some(
      (file) => fileTypes.includes(file.type) && hasText(file.file_id)
    );
  const assertLinkedFileMime = (metadataKey, fileTypes, allowedMimes, label) => {
    const linked = (registration.manuscript_files || []).find(file => fileTypes.includes(file.type));
    const fileId = metadata[metadataKey] || linked?.file_id;
    if (!fileId) return;
    const stored = registration.uploaded_files_by_id?.[fileId] || linked?.uploaded_file;
    if (registration.uploaded_files_by_id && !stored) {
      failValidation(`${label} tidak ditemukan di penyimpanan. Unggah kembali dokumen tersebut.`);
    }
    const mime = stored?.mime_type || linked?.mime_type;
    if (mime && !allowedMimes.includes(mime)) {
      failValidation(`${label} memiliki format berkas yang tidak sesuai. Unggah berkas dengan format ${allowedMimes.join(' atau ')}.`);
    }
  };
  const hasValidSize = (variant) => {
    const amount = Number(variant?.oplah);
    return (
      hasText(variant?.ukuran) &&
      Number.isInteger(amount) &&
      amount >= 1 &&
      amount <= 10_000_000
    );
  };

  if (!hasText(registration.title) || registration.title.trim().length < 3) {
    failValidation('Nama mushaf wajib diisi minimal 3 karakter.');
  }
  if (!hasText(metadata.penanggung_jawab_produk)) {
    failValidation('Nama penanggung jawab produk/mushaf wajib diisi.');
  }
  if (!['Mushaf Standar Usmani', 'Mushaf Standar Bahriyyah', 'Mushaf Standar Braille', 'Mushaf Standar Isyarat'].includes(metadata.jenis_mushaf)) {
    failValidation('Standar mushaf LPMQ wajib dipilih.');
  }
  if (!['NEW', 'EXTENSION', 'FOREIGN_MANUSCRIPT'].includes(registration.registration_category)) {
    failValidation('Kategori pendaftaran wajib dipilih.');
  }
  if (
    manuscripts.length === 0 &&
    (!Array.isArray(metadata.jenis_naskah) || metadata.jenis_naskah.length === 0)
  ) {
    failValidation('Pilih minimal satu jenis naskah mushaf yang didaftarkan.');
  }
  if (
    manuscripts.some(
      (manuscript) => !Array.isArray(manuscript.items) || manuscript.items.length === 0
    )
  ) {
    failValidation('Setiap naskah harus memiliki minimal satu jenis naskah.');
  }

  if (manuscripts.length > 0) {
    if (manuscripts.some((manuscript) =>
      !Array.isArray(manuscript.variants) ||
      manuscript.variants.length === 0 ||
      manuscript.variants.some((variant) => !hasValidSize(variant))
    )) {
      failValidation('Setiap naskah wajib memiliki ukuran dan oplah yang valid.');
    }
  } else {
    const variants = resolveLegacyVariantsForManuscript({
      mushaf_details: metadata,
    });
    const rawSizes = Array.isArray(metadata.sizes) ? metadata.sizes : [];
    if (variants.length === 0 || variants.length !== rawSizes.length) {
      failValidation('Ukuran dan oplah wajib diisi lengkap pada setiap entri.');
    }
  }

  if (!hasMetadataOrLinkedFile('surat_permohonan_file_id', ['SURAT_PERMOHONAN'])) {
    failValidation('Surat permohonan tanda tashih wajib diunggah.');
  }
  if (!hasMetadataOrLinkedFile('cover_file_id', ['COVER'])) {
    failValidation('Gambar cover/sampul mushaf wajib diunggah.');
  }
  if (!hasMetadataOrLinkedFile('contoh_halaman_file_id', ['SAMPLE_PAGE_1_5', 'SAMPLE_PAGE'])) {
    failValidation('Contoh halaman mushaf wajib diunggah.');
  }
  assertLinkedFileMime('surat_permohonan_file_id', ['SURAT_PERMOHONAN'], ['application/pdf'], 'Surat permohonan');
  assertLinkedFileMime('cover_file_id', ['COVER'], COVER_IMAGE_MIMES, 'Cover mushaf');
  assertLinkedFileMime('contoh_halaman_file_id', ['SAMPLE_PAGE_1_5', 'SAMPLE_PAGE'], ['application/pdf'], 'Contoh halaman');
  assertLinkedFileMime('bukti_tashih_internal_file_id', ['INTERNAL_TASHIH_PROOF'], ['application/pdf'], 'Bukti tashih internal');
  if (registration.registration_type === 'EXTENSION' || registration.registration_category === 'EXTENSION') {
    assertLinkedFileMime('surat_pernyataan_file_id', ['SURAT_PERNYATAAN'], ['application/pdf'], 'Surat pernyataan');
  }
  if (registration.registration_type === 'FOREIGN_MANUSCRIPT' || registration.registration_category === 'FOREIGN_MANUSCRIPT') {
    assertLinkedFileMime('bukti_tashih_file_id', ['FOREIGN_TASHIH_CERTIFICATE'], ['application/pdf'], 'Bukti tanda tashih asal');
  }

  const itemRecords = manuscripts.flatMap((manuscript) =>
    (manuscript.items || []).map((manuscriptItem) => manuscriptItem.item || manuscriptItem)
  );
  const selectedTypes = Array.isArray(metadata.jenis_naskah) ? metadata.jenis_naskah : [];
  const isDigital =
    registration.service_type?.service_kind === 'DIGITAL' ||
    itemRecords.some((item) => item.service_kind === 'DIGITAL') ||
    selectedTypes.some((type) => typeof type === 'string' && type.toLowerCase().includes('digital'));
  const isAudioVisual =
    registration.service_type?.service_kind === 'AUDIO_VISUAL' ||
    itemRecords.some((item) => item.service_kind === 'AUDIO_VISUAL') ||
    selectedTypes.some((type) => typeof type === 'string' && type.toLowerCase().includes('audio'));
  const apkUrl = registration.apk_url || metadata.apk_url;
  let hasHttpsUrl = false;
  if (hasText(apkUrl)) {
    try {
      hasHttpsUrl = new URL(apkUrl.trim()).protocol === 'https:';
    } catch {
      hasHttpsUrl = false;
    }
  }
  if (isDigital) {
    if (!hasMetadataOrLinkedFile('apk_file_id', ['APK']) && !hasHttpsUrl) {
      failValidation('Berkas APK atau tautan unduhan HTTPS aplikasi mushaf digital wajib disediakan.');
    }
    assertLinkedFileMime('apk_file_id', ['APK'], ['application/vnd.android.package-archive'], 'Berkas APK');
  } else if (isAudioVisual && !hasHttpsUrl) {
    failValidation('Tautan HTTPS naskah audio/visual wajib disediakan.');
  }

  if (registration.registration_type === 'EXTENSION' || registration.registration_category === 'EXTENSION') {
    if (!registration.previous_registration_id && !hasText(metadata.nomor_pendaftaran_lama)) {
      failValidation('Nomor pendaftaran lama wajib diisi untuk pengajuan perpanjangan.');
    }
    if (!hasMetadataOrLinkedFile('surat_pernyataan_file_id', ['SURAT_PERNYATAAN'])) {
      failValidation('Surat pernyataan tidak ada perubahan wajib diunggah.');
    }
  }

  if (
    registration.registration_category === 'FOREIGN_MANUSCRIPT' ||
    registration.registration_type === 'FOREIGN_MANUSCRIPT'
  ) {
    if (!hasText(metadata.country_of_origin || metadata.negara_asal_mushaf)) {
      failValidation('Negara asal mushaf wajib diisi.');
    }
    if (!hasText(metadata.foreign_publisher_name || metadata.penerbit_asal_mushaf)) {
      failValidation('Penerbit asal mushaf wajib diisi.');
    }
    if (!hasText(metadata.foreign_tashih_institution || metadata.lembaga_pentashih_asal_mushaf)) {
      failValidation('Lembaga pentashih asal mushaf wajib diisi.');
    }
    if (!hasMetadataOrLinkedFile('bukti_tashih_file_id', ['FOREIGN_TASHIH_CERTIFICATE'])) {
      failValidation('Bukti tanda tashih dari lembaga asal wajib diunggah.');
    }
  }
};

export const createDraft = async (data, user, req, registrationId = null) => {
  let existingDraft = null;
  if (registrationId) {
    existingDraft = await prisma.registration.findUnique({
      where: { id: registrationId },
      include: {
        manuscripts: { include: { items: { include: { item: true } }, variants: true, files: true }, orderBy: { seq_number: 'asc' } },
        manuscript_files: true,
        addons: true,
      },
    });
    if (!existingDraft) fail(404, 'Draft permohonan tidak ditemukan.');
    if (!user.roles.includes('SUPERADMIN') && existingDraft.publisher_id !== user.publisherId) fail(403, 'Akses ditolak. Draft ini bukan milik penerbit Anda.');
    if (existingDraft.status !== 'DRAFT') fail(409, 'Hanya permohonan berstatus Draft yang dapat diperbarui.');
    const oldMetadata = existingDraft.foreign_metadata || {};
    const fileIdFor = (type, metadataKey) => {
      if (Object.prototype.hasOwnProperty.call(data, metadataKey)) return data[metadataKey];
      if (data.foreign_metadata?.[metadataKey] !== undefined) return data.foreign_metadata[metadataKey];
      if (data.mushaf_details?.[metadataKey] !== undefined) return data.mushaf_details[metadataKey];
      return oldMetadata[metadataKey] || existingDraft.manuscript_files.find(file => file.type === type)?.file_id;
    };
    const metadata = { ...oldMetadata, ...(data.foreign_metadata || {}), ...(data.mushaf_details || {}) };
    for (const key of ['cover_file_id', 'surat_permohonan_file_id', 'contoh_halaman_file_id', 'surat_pernyataan_file_id', 'surat_pernyataan_perubahan_file_id', 'apk_file_id', 'bukti_tashih_file_id', 'bukti_tashih_internal_file_id']) {
      if ((Object.prototype.hasOwnProperty.call(data, key) && data[key] === null) ||
          data.foreign_metadata?.[key] === null || data.mushaf_details?.[key] === null) delete metadata[key];
    }
    // Nomor lama diganti atau kategori bukan lagi perpanjangan: rujukan lama tidak boleh ikut terbawa.
    const keepsPrevious = (data.registration_type || existingDraft.registration_type) === 'EXTENSION'
      && metadata.nomor_pendaftaran_lama === oldMetadata.nomor_pendaftaran_lama;
    data = {
      ...data,
      title: data.title || existingDraft.title,
      registration_type: data.registration_type || existingDraft.registration_type,
      registration_category: data.registration_category || existingDraft.registration_category,
      service_type_id: data.service_type_id || existingDraft.service_type_id,
      statement_accepted: data.statement_accepted ?? existingDraft.statement_accepted,
      previous_registration_id: data.previous_registration_id ?? (keepsPrevious ? existingDraft.previous_registration_id : undefined),
      apk_url: data.apk_url ?? existingDraft.apk_url,
      cover_file_id: fileIdFor('COVER', 'cover_file_id'),
      surat_permohonan_file_id: fileIdFor('SURAT_PERMOHONAN', 'surat_permohonan_file_id'),
      contoh_halaman_file_id: fileIdFor('SAMPLE_PAGE_1_5', 'contoh_halaman_file_id'),
      surat_pernyataan_file_id: fileIdFor('SURAT_PERNYATAAN', 'surat_pernyataan_file_id'),
      apk_file_id: fileIdFor('APK', 'apk_file_id'),
      bukti_tashih_file_id: fileIdFor('FOREIGN_TASHIH_CERTIFICATE', 'bukti_tashih_file_id'),
      bukti_tashih_internal_file_id: fileIdFor('INTERNAL_TASHIH_PROOF', 'bukti_tashih_internal_file_id'),
      foreign_metadata: metadata,
      mushaf_details: metadata,
      manuscripts: data.manuscripts || existingDraft.manuscripts.map(m => ({
        seq_number: m.seq_number, title: m.title,
        items: m.items.map(item => item.item.code),
        variants: m.variants.map(({ ukuran, oplah }) => ({ ukuran, oplah })),
        sample_file_id: m.files.find(file => file.type === 'SAMPLE_PAGE_1_5')?.file_id || null,
      })),
      addon_ids: data.addon_ids || data.addons || existingDraft.addons.map(addon => addon.addon_id),
    };
  }
  let publisherId = user.publisherId;
  let submissionSource = 'PUBLISHER_PORTAL';

  // Jika dibuat oleh SUPERADMIN atas nama penerbit tertentu
  if (user.roles.includes('SUPERADMIN') && data.publisher_id) {
    publisherId = data.publisher_id;
    submissionSource = 'INTERNAL_ADMIN';
  }

  if (!publisherId) {
    const error = new Error('Penerbit wajib ditentukan untuk membuat pengajuan.');
    error.statusCode = 400;
    throw error;
  }

  const jenisNaskahList = [
    ...(Array.isArray(data.foreign_metadata?.jenis_naskah) ? data.foreign_metadata.jenis_naskah : []),
    ...(Array.isArray(data.mushaf_details?.jenis_naskah) ? data.mushaf_details.jenis_naskah : []),
    ...(Array.isArray(data.jenis_naskah) ? data.jenis_naskah : []),
  ];

  const registrationType = data.registration_type || 'NEW';
  const isExtensionReg = registrationType === 'EXTENSION';
  const metadataForNormalization = {
    ...data,
    ...(data.foreign_metadata || {}),
    ...(data.mushaf_details || {}),
  };
  const normalizedItemCodes = normalizeLegacyToItemCodes(jenisNaskahList, metadataForNormalization);
  const itemCalc = calculateItemTarifAndSla(normalizedItemCodes, { isExtensionOrTambahOplah: isExtensionReg });

  let serviceTypeId = data.service_type_id;
  if (!serviceTypeId) {
    let matched = null;
    if (data.registration_type === 'FOREIGN_MANUSCRIPT') {
      matched = await prisma.serviceType.findFirst({ where: { status: 'ACTIVE', name: { contains: 'Luar Negeri' } } });
    } else {
      matched = await prisma.serviceType.findFirst({
        where: { status: 'ACTIVE', name: itemCalc.service_type_name },
      });
    }

    if (!matched) {
      matched = await prisma.serviceType.findFirst({
        where: { status: 'ACTIVE', service_kind: itemCalc.service_kind },
      });
    }

    if (!matched) {
      matched = (await prisma.serviceType.findFirst({
        where: { status: 'ACTIVE', name: { contains: '30 Juz' } },
      })) || (await prisma.serviceType.findFirst({
        where: { status: 'ACTIVE' },
        orderBy: { created_at: 'asc' },
      }));
    }
    serviceTypeId = matched?.id;
  }

  // Verifikasi service type aktif
  let serviceType = await prisma.serviceType.findUnique({
    where: { id: serviceTypeId },
    include: { category: true },
  });

  // Koreksi U-01: jika frontend lama mengirim service_type_id yang keliru (mis. Juz 'Amma)
  // sementara naskah sebenarnya adalah 30 Juz
  if (serviceType && itemCalc.dasar_code === 'JUZ30' && serviceType.name?.includes("Juz 'Amma")) {
    const corrected = await prisma.serviceType.findFirst({
      where: { status: 'ACTIVE', name: itemCalc.service_type_name },
      include: { category: true },
    });
    if (corrected) {
      serviceType = corrected;
      serviceTypeId = corrected.id;
    }
  }

  if (!serviceType || serviceType.status !== 'ACTIVE') {
    const error = new Error('Jenis layanan tidak ditemukan atau sedang tidak aktif.');
    error.statusCode = 400;
    throw error;
  }

  // Validasi Pengajuan Perpanjangan (EXTENSION)
  if (registrationType === 'EXTENSION') {
    const legacyNo = data.foreign_metadata?.nomor_pendaftaran_lama || data.mushaf_details?.nomor_pendaftaran_lama;
    if (!data.previous_registration_id && !legacyNo) {
      const error = new Error('Pengajuan perpanjangan wajib menyertakan nomor pendaftaran lama.');
      error.statusCode = 400;
      throw error;
    }

    // Jika nomor pendaftaran lama diisi, cari dan pastikan tidak membajak pengajuan milik penerbit lain
    if (!data.previous_registration_id && legacyNo) {
      const matchedLegacy = await prisma.registration.findFirst({
        // Penerbit kadang mengisi nomor STT, bukan nomor pendaftaran.
        where: { OR: [{ registration_no: legacyNo.trim() }, { official_documents: { some: { document_type: 'SURAT_TANDA_TASHIH', document_no: legacyNo.trim() } } }] },
        select: { id: true, publisher_id: true, status: true, registration_no: true },
      });
      if (matchedLegacy) {
        if (matchedLegacy.publisher_id !== publisherId && !user.roles.includes('SUPERADMIN')) {
          const error = new Error(`Nomor permohonan lama ${legacyNo} terdaftar sebagai milik penerbit lain. Anda tidak dapat mengajukan perpanjangan atas naskah penerbit lain.`);
          error.statusCode = 403;
          throw error;
        }
        data.previous_registration_id = matchedLegacy.id;
      }
    }

    if (data.previous_registration_id) {
      const prevReg = await prisma.registration.findUnique({
        where: { id: data.previous_registration_id },
        select: { id: true, publisher_id: true, status: true, registration_no: true },
      });

      if (!prevReg) {
        const error = new Error('Pengajuan sebelumnya tidak ditemukan.');
        error.statusCode = 404;
        throw error;
      }

      // Pastikan milik penerbit yang sama
      if (prevReg.publisher_id !== publisherId && !user.roles.includes('SUPERADMIN')) {
        const error = new Error('Pengajuan sebelumnya bukan milik penerbit ini.');
        error.statusCode = 403;
        throw error;
      }

      // Pastikan pengajuan sebelumnya telah memiliki STT yang sah
      const validPreviousStatuses = ['STT_ISSUED', 'DOCUMENTATION_IN_PROGRESS', 'COMPLETED'];
      if (!validPreviousStatuses.includes(prevReg.status)) {
        const error = new Error(
          `Pengajuan sebelumnya (${prevReg.registration_no}) berstatus "${statusLabel(prevReg.status)}" dan belum memiliki Surat Tanda Tashih (STT) yang sah untuk diperpanjang.`
        );
        error.statusCode = 400;
        throw error;
      }
      await rejectExtensionOfRevokedStt(prisma, prevReg.id);
    }
  } else if (registrationType === 'NEW') {
    if (data.previous_registration_id) {
      const error = new Error('Pengajuan mushaf baru tidak boleh merujuk ke permohonan sebelumnya.');
      error.statusCode = 400;
      throw error;
    }
  }

  // Validasi dan Resolusi Naskah & Varian B-01
  const validatedManuscripts = [];
  const rawManuscriptList = Array.isArray(data.manuscripts) && data.manuscripts.length > 0
    ? data.manuscripts.filter((m) => m && (m.title || (Array.isArray(m.items) && m.items.length > 0)))
    : null;

  if (rawManuscriptList && rawManuscriptList.length > 0) {
    if (rawManuscriptList.length > 20) {
      const error = new Error('Maksimal 20 naskah dalam satu pengajuan.');
      error.statusCode = 400;
      throw error;
    }

    for (let i = 0; i < rawManuscriptList.length; i++) {
      const m = rawManuscriptList[i];
      const mTitle = stripHtmlAndScripts(m.title || data.title || "");
      if (!mTitle || mTitle.length < 3) {
        const error = new Error(`Judul naskah ke-${i + 1} minimal 3 karakter.`);
        error.statusCode = 400;
        throw error;
      }

      let itemRecords = [];
      if (Array.isArray(m.items) && m.items.length > 0) {
        itemRecords = await prisma.jenisNaskahItem.findMany({
          where: {
            OR: [
              { id: { in: m.items } },
              { code: { in: m.items } },
            ],
            status: 'ACTIVE',
          },
        });

        if (itemRecords.length !== m.items.length) {
          const error = new Error(`Satu atau lebih item jenis naskah pada "${mTitle}" tidak ditemukan atau tidak aktif.`);
          error.statusCode = 400;
          throw error;
        }

        // Tepat satu jenis naskah (Data Induk kelompok 1) per naskah: itulah yang menentukan tarif & SLA.
        // Media (kelompok 2) juga berperan DASAR tetapi tidak bertarif, jadi tidak dihitung di sini.
        const jenisNaskah = itemRecords.filter((it) => it.role === 'DASAR' && it.group_number !== MEDIA_GROUP);
        if (jenisNaskah.length === 0) {
          const error = new Error(`Naskah "${mTitle}" wajib memilih satu jenis naskah pada bagian Mushaf Al-Qur'an dan Bacaan Lainnya.`);
          error.statusCode = 400;
          throw error;
        }
        if (jenisNaskah.length > 1) {
          const error = new Error(`Naskah "${mTitle}" hanya boleh memiliki satu jenis naskah (dipilih: ${jenisNaskah.map((it) => it.name).join(', ')}).`);
          error.statusCode = 400;
          throw error;
        }
        const media = itemRecords.filter((it) => it.group_number === MEDIA_GROUP);
        if (media.length > 1) {
          const error = new Error(`Naskah "${mTitle}" hanya boleh memiliki satu media penerbitan (dipilih: ${media.map((it) => it.name).join(', ')}).`);
          error.statusCode = 400;
          throw error;
        }
      } else {
        // Tidak menebak dari teks: item naskah wajib dikirim sebagai kode Data Induk.
        const error = new Error(`Naskah "${mTitle}" wajib memilih satu jenis naskah pada bagian Mushaf Al-Qur'an dan Bacaan Lainnya.`);
        error.statusCode = 400;
        throw error;
      }

      // Validasi peran DASAR
      const hasDasar = itemRecords.some((it) => it.role === 'DASAR');
      if (!hasDasar) {
        const error = new Error(`Naskah "${mTitle}" wajib memiliki minimal satu item jenis naskah dengan peran DASAR.`);
        error.statusCode = 400;
        throw error;
      }

      const rawVariants = Array.isArray(m.variants) ? m.variants : [];
      const variants = rawVariants.map((v) => ({
        ukuran: stripHtmlAndScripts(v.ukuran),
        oplah: Number(v.oplah),
      }));

      if (variants.length > 10) {
        const error = new Error(`Maksimal 10 varian per naskah ("${mTitle}").`);
        error.statusCode = 400;
        throw error;
      }

      const mCalc = calculateManuscriptTarifAndSla(itemRecords, {
        isExtensionOrTambahOplah: registrationType === 'EXTENSION',
        variants,
      });

      validatedManuscripts.push({
        seq_number: m.seq_number || (i + 1),
        title: mTitle,
        resolvedItems: itemRecords,
        variants,
        metadata: sanitizeManuscriptMetadata(m.metadata || {}),
        sample_file_id: m.sample_file_id || null,
        calc: mCalc,
      });
    }
  } else {
    // Single legacy manuscript fallback
    const singleTitle = (data.title || '').trim();
    if (!singleTitle || singleTitle.length < 3) {
      const error = new Error('Judul naskah mushaf minimal 3 karakter.');
      error.statusCode = 400;
      throw error;
    }

    const itemRecords = await resolveLegacyItemsForManuscript(singleTitle, data, serviceType);
    const hasDasar = itemRecords.some((it) => it.role === 'DASAR');
    if (!hasDasar) {
      const error = new Error(`Naskah "${singleTitle}" wajib memiliki minimal satu item jenis naskah dengan peran DASAR.`);
      error.statusCode = 400;
      throw error;
    }

    const variants = resolveLegacyVariantsForManuscript(data);
    const mCalc = calculateManuscriptTarifAndSla(itemRecords, {
      isExtensionOrTambahOplah: registrationType === 'EXTENSION',
      variants,
    });

    validatedManuscripts.push({
      seq_number: 1,
      title: singleTitle,
      resolvedItems: itemRecords,
      variants,
      metadata: { ...(data.foreign_metadata || {}), ...(data.mushaf_details || {}) },
      sample_file_id: data.contoh_halaman_file_id || null,
      calc: mCalc,
    });
  }

  // Hitung total tarif & SLA akumulatif
  const totalManuscriptsFee = validatedManuscripts.reduce((sum, m) => sum + m.calc.fee, 0);
  const unitFeeTotal = validatedManuscripts.reduce((sum, m) => sum + (m.calc.unitFee ?? m.calc.fee ?? 0), 0);
  const totalVariantCount = validatedManuscripts.reduce((sum, m) => sum + (m.calc.variantCount || 1), 0);
  const hasItemizedTambahan = validatedManuscripts.some((m) =>
    (m.calc.items || []).some((it) => it.role === 'TAMBAHAN' && !it.is_covered)
  );
  const cappedInitialSla = validatedManuscripts.length > 0
    ? Math.max(...validatedManuscripts.map((m) => m.calc.slaInitial || 0))
    : 0;
  const rawRevisionSla = Math.max(...validatedManuscripts.map((m) => m.calc.slaRevision || 0));
  const rawDummySla = Math.max(...validatedManuscripts.map((m) => m.calc.slaDummy || 0));

  // Normalisasi daftar addon
  const requestedAddonIds = Array.isArray(data.addons || data.addon_ids) ? [...(data.addons || data.addon_ids)] : [];

  // Validasi kepemilikan berkas lampiran (P0)
  const fileIdsToCheck = [
    data.cover_file_id,
    data.surat_permohonan_file_id,
    data.contoh_halaman_file_id,
    data.surat_pernyataan_file_id,
    data.surat_pernyataan_perubahan_file_id,
    data.apk_file_id,
    data.bukti_tashih_file_id,
    data.bukti_tashih_internal_file_id,
    data.surat_rekomendasi_file_id,
    ...validatedManuscripts.map((m) => m.sample_file_id).filter(Boolean),
  ].filter(Boolean);

  if (fileIdsToCheck.length > 0) {
    const files = await prisma.storedFile.findMany({
      where: { id: { in: fileIdsToCheck } },
      select: { id: true, owner_id: true, mime_type: true },
    });
    const foundIds = new Set(files.map((f) => f.id));
    const filesById = new Map(files.map(file => [file.id, file]));
    for (const fId of fileIdsToCheck) {
      if (!foundIds.has(fId)) {
        const error = new Error(`Berkas lampiran dengan ID ${fId} tidak ditemukan di sistem.`);
        error.statusCode = 400;
        throw error;
      }
    }
    for (const f of files) {
      if (!user.roles.includes('SUPERADMIN') && f.owner_id !== user.id) {
        const error = new Error('Akses ditolak: Satu atau lebih berkas lampiran bukan milik akun Anda.');
        error.statusCode = 403;
        throw error;
      }
    }
    const typedFiles = [
      [data.surat_permohonan_file_id, ['application/pdf'], 'Surat permohonan'],
      [data.cover_file_id, COVER_IMAGE_MIMES, 'Cover mushaf'],
      [data.contoh_halaman_file_id, ['application/pdf'], 'Contoh halaman mushaf'],
      [data.surat_pernyataan_file_id || data.surat_pernyataan_perubahan_file_id, ['application/pdf'], 'Surat pernyataan'],
      [data.apk_file_id, ['application/vnd.android.package-archive'], 'Berkas APK'],
      [data.bukti_tashih_file_id, ['application/pdf'], 'Bukti tanda tashih asal'],
      [data.bukti_tashih_internal_file_id, ['application/pdf'], 'Bukti tashih internal'],
      ...validatedManuscripts.map(manuscript => [manuscript.sample_file_id, ['application/pdf'], 'Contoh halaman mushaf']),
    ];
    for (const [fileId, allowedMimes, label] of typedFiles) {
      if (!fileId) continue;
      const file = filesById.get(fileId);
      if (file && !allowedMimes.includes(file.mime_type)) fail(400, `${label} harus berformat ${allowedMimes.join(' atau ')}.`);
    }
  }

  const regCategory =
    data.registration_category ||
    (registrationType === 'EXTENSION'
      ? 'EXTENSION'
      : (serviceType.name || '').toLowerCase().includes('luar negeri')
      ? 'FOREIGN_MANUSCRIPT'
      : 'NEW');

  const maxRetries = 3;
  let lastError = null;

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const createdResult = await prisma.$transaction(async (tx) => {
        const activeAddons =
          requestedAddonIds.length > 0
            ? await tx.serviceAddon.findMany({
                where: { id: { in: requestedAddonIds }, status: 'ACTIVE' },
              })
            : [];

        if (requestedAddonIds.length > 0 && activeAddons.length !== requestedAddonIds.length) {
          const error = new Error('Satu atau lebih layanan tambahan (add-on) tidak ditemukan atau tidak aktif.');
          error.statusCode = 400;
          throw error;
        }

        if (existingDraft) {
          const lockedDraft = await lockRegistration(tx, existingDraft.id);
          if (lockedDraft.status !== 'DRAFT') fail(409, 'Hanya permohonan berstatus Draft yang dapat diperbarui.');
          if (!user.roles.includes('SUPERADMIN') && lockedDraft.publisher_id !== user.publisherId) fail(403, 'Akses ditolak. Draft ini bukan milik penerbit Anda.');
        }

        // Draf belum bernomor; nomor registrasi diberikan saat pengajuan dikirim (submitRegistration).
        const regNo = existingDraft?.registration_no ?? null;

        const combinedMetadata = {
          ...sanitizeManuscriptMetadata(data.foreign_metadata || {}),
          ...sanitizeManuscriptMetadata(data.mushaf_details || {}),
          ...(data.cover_file_id ? { cover_file_id: data.cover_file_id } : {}),
          ...(data.surat_permohonan_file_id ? { surat_permohonan_file_id: data.surat_permohonan_file_id } : {}),
          ...(data.contoh_halaman_file_id ? { contoh_halaman_file_id: data.contoh_halaman_file_id } : {}),
          ...((data.surat_pernyataan_file_id || data.surat_pernyataan_perubahan_file_id) ? {
            surat_pernyataan_file_id: data.surat_pernyataan_file_id || data.surat_pernyataan_perubahan_file_id,
            surat_pernyataan_perubahan_file_id: data.surat_pernyataan_perubahan_file_id || data.surat_pernyataan_file_id,
          } : {}),
          ...(data.apk_file_id ? { apk_file_id: data.apk_file_id } : {}),
          ...(data.apk_url ? { apk_url: data.apk_url } : {}),
          ...(data.bukti_tashih_file_id ? { bukti_tashih_file_id: data.bukti_tashih_file_id } : {}),
          ...(data.bukti_tashih_internal_file_id ? { bukti_tashih_internal_file_id: data.bukti_tashih_internal_file_id } : {}),
          ...(data.surat_rekomendasi_file_id ? { surat_rekomendasi_file_id: data.surat_rekomendasi_file_id } : {}),
        };

        const regTitle = stripHtmlAndScripts(data.title || validatedManuscripts[0].title);

        let totalAddonsFee = 0;
        for (const add of activeAddons) {
          if (hasItemizedTambahan && add.code === 'ADD-MATERI') continue;
          totalAddonsFee += Number(add.fee || 0);
        }

        const totalEstimatedFee = totalManuscriptsFee + totalAddonsFee;
        const resolvedSlaInitialDays = cappedInitialSla > 0 ? cappedInitialSla : (serviceType.duration_initial || 15);

        const initialFeeSlaSnapshot = {
          service_name: serviceType.name,
          service_kind: serviceType.service_kind,
          layanan_display: validatedManuscripts.length === 1
            ? (validatedManuscripts[0].calc.layanan_display || validatedManuscripts[0].calc.layananDisplay || serviceType.name)
            : `${validatedManuscripts.length} Naskah: ${validatedManuscripts.map((m) => m.title).join(', ')}`,
          base_service_code: validatedManuscripts[0].calc.dasar_code || 'JUZ30',
          base_fee: totalManuscriptsFee > 0 ? totalManuscriptsFee : Number(serviceType.base_fee || 0),
          unit_fee_total: unitFeeTotal,
          total_variant_count: totalVariantCount,
          addons_fee: totalAddonsFee,
          total_fee: totalEstimatedFee,
          sla_initial_days: resolvedSlaInitialDays,
          working_days: resolvedSlaInitialDays,
          sla_revision_days: rawRevisionSla > 0 ? rawRevisionSla : (serviceType.duration_revision || 7),
          sla_dummy_days: rawDummySla > 0 ? rawDummySla : (serviceType.duration_dummy || 3),
          items: validatedManuscripts.length === 1 ? validatedManuscripts[0].calc.items : [],
          manuscripts: validatedManuscripts.map((m) => ({
            seq_number: m.seq_number,
            title: m.title,
            unit_fee: m.calc.unitFee ?? m.calc.fee,
            variant_count: m.calc.variantCount || 1,
            fee: m.calc.fee,
            sla_initial: m.calc.slaInitial,
            sla_revision: m.calc.slaRevision,
            sla_dummy: m.calc.slaDummy,
            items: m.calc.items,
            variants: m.variants,
          })),
        };

        const registrationData = {
            registration_no: regNo,
            publisher_id: publisherId,
            service_type_id: serviceTypeId,
            title: regTitle,
            submission_source: submissionSource,
            registration_type: registrationType,
            registration_category: regCategory,
            foreign_metadata: Object.keys(combinedMetadata).length > 0 ? combinedMetadata : null,
            statement_accepted: Boolean(data.statement_accepted),
            previous_registration_id: registrationType === 'EXTENSION' && data.previous_registration_id ? data.previous_registration_id : null,
            status: 'DRAFT',
            apk_url: data.apk_url || null,
            fee_sla_snapshot: initialFeeSlaSnapshot,
          };
        if (existingDraft) {
          await tx.manuscriptFile.deleteMany({ where: { registration_id: existingDraft.id } });
          await tx.manuscript.deleteMany({ where: { registration_id: existingDraft.id } });
          await tx.registrationAddon.deleteMany({ where: { registration_id: existingDraft.id } });
        }
        const createdReg = existingDraft
          ? await tx.registration.update({ where: { id: existingDraft.id }, data: registrationData })
          : await tx.registration.create({ data: registrationData });

        const createdManuscripts = [];

        for (let i = 0; i < validatedManuscripts.length; i++) {
          const m = validatedManuscripts[i];
          const seqNo = m.seq_number || (i + 1);

          const createdM = await tx.manuscript.create({
            data: {
              registration_id: createdReg.id,
              seq_number: seqNo,
              title: m.title,
            },
          });

          // Simpan ManuscriptItems dengan snapshot tarif & SLA
          for (const itemRecord of m.resolvedItems) {
            const detail = m.calc?.items?.find((ci) => ci.id === itemRecord.id || ci.code === itemRecord.code);
            const media = itemRecord.group_number === MEDIA_GROUP; // media tidak bertarif/ber-SLA
            await tx.manuscriptItem.create({
              data: {
                manuscript_id: createdM.id,
                item_id: itemRecord.id,
                role: itemRecord.role,
                fee_snapshot: media ? 0 : detail ? detail.fee : Number(itemRecord.fee_per_unit || 0),
                initial_days_snapshot: media ? 0 : detail ? detail.duration_initial : Number(itemRecord.duration_initial || 0),
                revision_days_snapshot: media ? 0 : detail ? detail.duration_revision : Number(itemRecord.duration_revision || 0),
                dummy_days_snapshot: media ? 0 : detail ? detail.duration_dummy : Number(itemRecord.duration_dummy || 0),
              },
            });
          }

          // Simpan ManuscriptVariants
          const createdVariants = [];
          for (const v of m.variants) {
            const createdV = await tx.manuscriptVariant.create({
              data: {
                manuscript_id: createdM.id,
                ukuran: v.ukuran,
                oplah: Number(v.oplah),
              },
            });
            createdVariants.push(createdV);
          }

          // Tautkan sample_file_id jika ada
          if (m.sample_file_id) {
            try {
              await tx.manuscriptFile.create({
                data: {
                  registration_id: createdReg.id,
                  manuscript_id: createdM.id,
                  type: 'SAMPLE_PAGE_1_5',
                  file_id: m.sample_file_id,
                  version: 1,
                },
              });
            } catch {}
          }

          createdManuscripts.push({
            ...createdM,
            items: m.resolvedItems,
            variants: createdVariants,
          });
        }

        // Tautkan berkas lampiran tingkat registrasi
        if (data.surat_permohonan_file_id) {
          try {
            await tx.manuscriptFile.create({
              data: {
                registration_id: createdReg.id,
                type: 'SURAT_PERMOHONAN',
                file_id: data.surat_permohonan_file_id,
                version: 1,
              },
            });
          } catch {}
        }

        if (data.cover_file_id) {
          try {
            await tx.manuscriptFile.create({
              data: {
                registration_id: createdReg.id,
                type: 'COVER',
                file_id: data.cover_file_id,
                version: 1,
              },
            });
          } catch {}
        }

        const samplePageFileId = data.contoh_halaman_file_id;
        if (samplePageFileId && !validatedManuscripts.some((m) => m.sample_file_id === samplePageFileId)) {
          try {
            await tx.manuscriptFile.create({
              data: {
                registration_id: createdReg.id,
                manuscript_id: createdManuscripts[0]?.id || null,
                type: 'SAMPLE_PAGE_1_5',
                file_id: samplePageFileId,
                version: 1,
              },
            });
          } catch {}
        }

        const pernyataanFileId = data.surat_pernyataan_file_id || data.surat_pernyataan_perubahan_file_id;
        if (pernyataanFileId) {
          try {
            await tx.manuscriptFile.create({
              data: {
                registration_id: createdReg.id,
                type: 'SURAT_PERNYATAAN',
                file_id: pernyataanFileId,
                version: 1,
              },
            });
          } catch {}
        }

        if (data.apk_file_id) {
          try {
            await tx.manuscriptFile.create({
              data: {
                registration_id: createdReg.id,
                type: 'APK',
                file_id: data.apk_file_id,
                version: 1,
              },
            });
          } catch {}
        }

        if (data.bukti_tashih_file_id) {
          try {
            await tx.manuscriptFile.create({
              data: {
                registration_id: createdReg.id,
                type: 'FOREIGN_TASHIH_CERTIFICATE',
                file_id: data.bukti_tashih_file_id,
                version: 1,
              },
            });
          } catch {}
        }

        // Bukti tashih internal penerbit: opsional untuk semua kategori pendaftaran.
        if (data.bukti_tashih_internal_file_id) {
          await tx.manuscriptFile.create({
            data: {
              registration_id: createdReg.id,
              type: 'INTERNAL_TASHIH_PROOF',
              file_id: data.bukti_tashih_internal_file_id,
              version: 1,
            },
          });
        }

        for (const add of activeAddons) {
          const feeSnapshot = Number(add.fee);
          await tx.registrationAddon.create({
            data: {
              registration_id: createdReg.id,
              addon_id: add.id,
              fee_snapshot: feeSnapshot,
              quantity: 1,
            },
          });
        }

        if (!existingDraft) await tx.statusHistory.create({
          data: {
            registration_id: createdReg.id,
            from_status: 'NONE',
            to_status: 'DRAFT',
            actor_id: user.id,
            notes: 'Draf permohonan dibuat',
          },
        });

        return {
          registration: createdReg,
          manuscripts: createdManuscripts,
          totalEstimatedFee,
          cappedInitialSla,
        };
      });

      const primaryRegistration = {
        ...createdResult.registration,
        estimated_fee: createdResult.totalEstimatedFee,
        estimated_sla: createdResult.cappedInitialSla,
        manuscripts: createdResult.manuscripts,
        batch: createdResult.manuscripts.map((item) => ({
          id: createdResult.registration.id,
          manuscript_id: item.id,
          registration_no: createdResult.registration.registration_no,
          title: item.title,
          seq_number: item.seq_number,
        })),
      };

      await logAudit({
        actorId: user.id,
        action: existingDraft ? 'UPDATE_REGISTRATION_DRAFT' : 'CREATE_REGISTRATION_DRAFT',
        subjectType: 'Registration',
        subjectId: createdResult.registration.id,
        afterJson: primaryRegistration,
        req,
      });

      // Sinkronisasi pendaftaran otomatis dengan website existing
      syncRegistrationToExistingWebsite(createdResult.registration.id).catch(() => {});

      return primaryRegistration;
    } catch (err) {
      if (err.code === 'P2002' && attempt < maxRetries) {
        lastError = err;
        await new Promise((resolve) => setTimeout(resolve, 25 * attempt));
        continue;
      }
      throw err;
    }
  }

  throw lastError || new Error('Gagal membuat draf pengajuan.');
};

export const dispatchPhysical = async (id, data, user, req) => {
  const updated = await prisma.$transaction(async (tx) => {
    const reg = await lockRegistration(tx, id);
    requireOwner(reg, user);
    requireStatus(reg, ['READY_FOR_VERIFICATION', 'REVISION_REQUIRED']);

    const previousIntake = await tx.physicalMasterIntake.findUnique({
      where: { registration_id: id },
    });

    if (previousIntake?.status === 'RECEIVED') {
      fail(409, 'Master fisik sudah diterima oleh LPMQ. Hubungi petugas Helper Admin bila data pengiriman perlu diperbaiki.');
    }

    // B-16, B-17 & B-19a: Kewajiban unggah dokumen rekapitulasi revisi penerbit HANYA untuk naskah hasil revisi tashih
    const roundInfo = await resolveTashihRound(tx, reg);
    if (reg.status === 'REVISION_REQUIRED' && roundInfo.isTashihRevision) {
      const { roundNumber, revisionKind } = roundInfo;

      if (data.recap_file_id) {
        if (tx.storedFile?.findUnique) {
          const recapFile = await tx.storedFile.findUnique({
            where: { id: data.recap_file_id },
          });
          if (!recapFile) {
            fail(400, 'Berkas rekapitulasi perbaikan tidak ditemukan pada sistem penyimpanan.');
          }
          if (recapFile.file_size !== undefined && recapFile.file_size <= 0) {
            fail(400, 'Berkas rekapitulasi perbaikan tidak boleh berupa berkas kosong (0 byte).');
          }
          if (recapFile.owner_id && recapFile.owner_id !== user.id) {
            fail(403, 'Berkas rekapitulasi bukan milik akun penerbit Anda.');
          }
          if (recapFile.mime_type && !['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/zip'].some(m => recapFile.mime_type.includes(m) || recapFile.mime_type === m)) {
            fail(400, 'Format berkas rekapitulasi tidak didukung. Unggah berkas dokumen PDF/Word/ZIP.');
          }
        }

        if (tx.publisherRevisionRecap?.upsert) {
          await tx.publisherRevisionRecap.upsert({
            where: {
              registration_id_round_number: {
                registration_id: id,
                round_number: roundNumber,
              },
            },
            create: {
              registration_id: id,
              round_number: roundNumber,
              revision_kind: revisionKind,
              recap_file_id: data.recap_file_id,
            },
            update: {
              revision_kind: revisionKind,
              recap_file_id: data.recap_file_id,
            },
          });
        }
      } else {
        const existingRecap = tx.publisherRevisionRecap?.findUnique
          ? await tx.publisherRevisionRecap.findUnique({
              where: {
                registration_id_round_number: {
                  registration_id: id,
                  round_number: roundNumber,
                },
              },
            })
          : null;
        if (!existingRecap || !existingRecap.recap_file_id) {
          fail(400, 'Dokumen rekapitulasi perbaikan dari penerbit wajib diunggah untuk pengiriman fisik revisi/dumi.');
        }
      }
    }

    const dispatchDate = data.dispatch_date ? new Date(data.dispatch_date) : new Date();
    const courier = data.courier || 'LOKET_LPMQ';
    // Antar langsung tanpa resi diisi "-" oleh validator; jangan dicatat sebagai resi.
    const trackingNo = data.tracking_no?.trim() && !(courier === 'LOKET_LPMQ' && data.tracking_no.trim() === '-') ? data.tracking_no.trim() : null;
    const notes = data.notes || (trackingNo ? `No. Resi: ${trackingNo}` : null);

    const updatedRegistration = await tx.registration.update({
      where: { id },
      data: {
        physical_dispatch_status: 'DISPATCHED',
        dispatch_courier: courier,
        dispatch_tracking_no: trackingNo,
        dispatch_date: dispatchDate,
      },
    });

    // Sinkronisasi status intake berkas fisik PENDING
    await tx.physicalMasterIntake.upsert({
      where: { registration_id: id },
      create: {
        registration_id: id,
        format: 'A4',
        binding_method: 'PER_JUZ',
        // Jumlah jilid dari form penerbit; 30 (standar per juz) hanya bila tidak dikirim.
        volume_count: data.volume_count || 30,
        sent_at: dispatchDate,
        delivery_method: courier,
        notes,
        status: 'PENDING',
      },
      update: {
        ...(data.volume_count ? { volume_count: data.volume_count } : {}),
        sent_at: dispatchDate,
        delivery_method: courier,
        notes: notes || undefined,
      },
    });

    await audit(tx, user, 'DISPATCH_PHYSICAL_MANUSCRIPT', 'Registration', id, updatedRegistration, req, reg);

    return updatedRegistration;
  });

  // Sinkronisasi otomatis ke website existing (setelah transaksi commit)
  syncRegistrationToExistingWebsite(id).catch(() => {});

  return updated;
};

export const uploadPublisherRevisionRecap = async (id, data, user, req) => {
  return prisma.$transaction(async (tx) => {
    const reg = await lockRegistration(tx, id);
    requireOwner(reg, user);

    // B-19a N1: Izinkan upload selama status REVISION_REQUIRED, WAITING_DISTRIBUTOR_RECEIPT, atau WAITING_DISTRIBUTION
    requireStatus(reg, ['REVISION_REQUIRED', 'WAITING_DISTRIBUTOR_RECEIPT', 'WAITING_DISTRIBUTION']);

    // B-19a N3: Guard asal revisi tashih
    const roundInfo = await resolveTashihRound(tx, reg);
    if (!roundInfo.isTashihRevision) {
      fail(400, 'Pengunggahan rekapitulasi perbaikan hanya berlaku untuk naskah hasil revisi pentashihan.');
    }
    if (reg.status === 'REVISION_REQUIRED' && reg.revision_source !== 'TASHIH_REVISION') {
      fail(400, 'Pengunggahan rekapitulasi perbaikan hanya berlaku untuk naskah hasil revisi pentashihan.');
    }

    // B-19a N1 Lock: Jika penugasan iterasi ini sudah dibuat oleh Distributor, kunci unggahan
    if (roundInfo.hasAssignmentsForRound) {
      fail(409, 'Penugasan pentashih untuk iterasi ini telah dibuat; berkas rekapitulasi perbaikan terkunci.');
    }

    if (!data.recap_file_id) {
      fail(400, 'Dokumen rekapitulasi perbaikan dari penerbit wajib diunggah.');
    }

    // B-19a N5: Validasi kepemilikan dan tipe berkas
    if (tx.storedFile?.findUnique) {
      const recapFile = await tx.storedFile.findUnique({
        where: { id: data.recap_file_id },
      });
      if (!recapFile) {
        fail(400, 'Berkas rekapitulasi perbaikan tidak ditemukan pada sistem penyimpanan.');
      }
      if (recapFile.file_size !== undefined && recapFile.file_size <= 0) {
        fail(400, 'Berkas rekapitulasi perbaikan tidak boleh berupa berkas kosong (0 byte).');
      }
      if (recapFile.owner_id && recapFile.owner_id !== user.id) {
        fail(403, 'Berkas rekapitulasi bukan milik akun penerbit Anda.');
      }
      if (recapFile.mime_type && !['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/zip'].some(m => recapFile.mime_type.includes(m) || recapFile.mime_type === m)) {
        fail(400, 'Format berkas rekapitulasi tidak didukung. Unggah berkas dokumen PDF/Word/ZIP.');
      }
    }

    const { roundNumber, revisionKind } = roundInfo;

    let recapRecord = null;
    if (tx.publisherRevisionRecap?.upsert) {
      recapRecord = await tx.publisherRevisionRecap.upsert({
        where: {
          registration_id_round_number: {
            registration_id: id,
            round_number: roundNumber,
          },
        },
        create: {
          registration_id: id,
          round_number: roundNumber,
          revision_kind: revisionKind,
          recap_file_id: data.recap_file_id,
        },
        update: {
          revision_kind: revisionKind,
          recap_file_id: data.recap_file_id,
        },
      });
    }

    await audit(tx, user, 'UPLOAD_PUBLISHER_REVISION_RECAP', 'Registration', id, {
      round_number: roundNumber,
      revision_kind: revisionKind,
      recap_file_id: data.recap_file_id,
      notes: data.notes || null,
    }, req);

    return recapRecord || {
      registration_id: id,
      round_number: roundNumber,
      revision_kind: revisionKind,
      recap_file_id: data.recap_file_id,
    };
  });
};

export const submitRegistration = async (id, user, req) => {
  const reg = await prisma.registration.findUnique({
    where: { id },
    include: {
      service_type: true,
      addons: { include: { addon: true } },
      manuscript_files: true,
      publisher: true,
      manuscripts: {
        include: {
          items: { include: { item: true } },
          variants: true,
        },
        orderBy: { seq_number: 'asc' },
      },
    },
  });

  if (!reg) {
    const error = new Error('Pengajuan tidak ditemukan.');
    error.statusCode = 404;
    throw error;
  }

  // Verifikasi kepemilikan bila aktor adalah penerbit
  if (!user.roles.includes('SUPERADMIN') && reg.publisher_id !== user.publisherId) {
    const error = new Error('Akses ditolak. Anda tidak memiliki izin untuk pengajuan ini.');
    error.statusCode = 403;
    throw error;
  }

  if (reg.status !== 'DRAFT' && reg.status !== 'REVISION_REQUIRED') {
    const error = new Error(`Pengajuan berstatus "${statusLabel(reg.status)}" belum dapat diajukan ulang. Pengajuan hanya dapat dikirim saat masih draf atau setelah petugas meminta perbaikan kepada penerbit.`);
    error.statusCode = 400;
    throw error;
  }
  // Sudah disidang (ada Surat Hasil Sidang): perbaikan dikirim sebagai naskah fisik ke Admin lalu Distributor, bukan diajukan ulang ke verifikator.
  if (reg.status === 'REVISION_REQUIRED' && (await resolveTashihRound(prisma, reg)).isTashihRevision) {
    fail(409, 'Naskah sudah disidang. Kirim naskah fisik perbaikan melalui bagian Master Fisik & Resi; tidak perlu ajukan ulang.');
  }
  if (reg.status === 'REVISION_REQUIRED' && await revisionResubmitted(prisma, id)) {
    fail(409, 'Perbaikan sudah diajukan ulang. Tunggu naskah fisik diterima LPMQ.');
  }
  // STT lama bisa saja dicabut setelah draf perpanjangan ini disimpan.
  await rejectExtensionOfRevokedStt(prisma, reg.previous_registration_id);

  // Validasi status verifikasi profil penerbit
  if (reg.publisher && reg.publisher.verification_status !== 'VERIFIED') {
    const error = new Error(
      'Pengajuan belum dapat dikirim karena akun penerbit Anda belum diverifikasi LPMQ. Hubungi Sekretariat LPMQ untuk menyelesaikan verifikasi akun.'
    );
    error.statusCode = 400;
    throw error;
  }

  // Hitung snapshot tarif dan SLA (B-01 §4.3 & BR-04/05)
  const metadataFileKeys = ['cover_file_id', 'surat_permohonan_file_id', 'contoh_halaman_file_id', 'surat_pernyataan_file_id', 'surat_pernyataan_perubahan_file_id', 'apk_file_id', 'bukti_tashih_file_id', 'bukti_tashih_internal_file_id'];
  const metadataFileIds = metadataFileKeys.map(key => reg.foreign_metadata?.[key]).filter(value => typeof value === 'string' && value.length > 0);
  const linkedFileIds = [...new Set([...(reg.manuscript_files || []).map(file => file.file_id), ...metadataFileIds].filter(Boolean))];
  const storedFiles = linkedFileIds.length
    ? await prisma.storedFile.findMany({
        where: { id: { in: linkedFileIds } },
        select: { id: true, file_name: true, mime_type: true, file_size: true, checksum: true },
      })
    : [];
  const filesById = new Map(storedFiles.map(file => [file.id, file]));
  reg.uploaded_files_by_id = Object.fromEntries(filesById);
  reg.manuscript_files = (reg.manuscript_files || []).map(file => ({ ...file, uploaded_file: filesById.get(file.file_id) || null }));

  const manuscripts = Array.isArray(reg.manuscripts) ? reg.manuscripts : [];
  let totalBaseFee = 0;
  let unitFeeTotal = 0;
  let totalVariantCount = 0;
  let maxInitial = 0;
  let maxRevision = 0;
  let maxDummy = 0;
  let hasItemizedTambahan = false;
  const manuscriptSnapshots = [];
  const isExt = reg.registration_type === 'EXTENSION';

  if (manuscripts.length > 0) {
    for (const m of manuscripts) {
      const items = (m.items || []).map((mi) => mi.item).filter(Boolean);
      const variants = (m.variants || []).map((v) => ({ ukuran: v.ukuran, oplah: v.oplah }));
      const mCalc = calculateManuscriptTarifAndSla(items, {
        isExtensionOrTambahOplah: isExt,
        variants,
      });
      totalBaseFee += mCalc.fee;
      unitFeeTotal += mCalc.unitFee ?? mCalc.fee ?? 0;
      totalVariantCount += mCalc.variantCount || 1;
      if ((mCalc.items || []).some((it) => it.role === 'TAMBAHAN' && !it.is_covered)) {
        hasItemizedTambahan = true;
      }
      if (mCalc.slaInitial > maxInitial) maxInitial = mCalc.slaInitial;
      if (mCalc.slaRevision > maxRevision) maxRevision = mCalc.slaRevision;
      if (mCalc.slaDummy > maxDummy) maxDummy = mCalc.slaDummy;
      manuscriptSnapshots.push({
        manuscript_id: m.id,
        seq_number: m.seq_number,
        title: m.title,
        unit_fee: mCalc.unitFee ?? mCalc.fee,
        variant_count: mCalc.variantCount || 1,
        fee: mCalc.fee,
        sla_initial: mCalc.slaInitial,
        sla_revision: mCalc.slaRevision,
        sla_dummy: mCalc.slaDummy,
        items: mCalc.items,
        variants,
      });
    }

    validateRegistrationRequiredFieldsForSubmit(reg);
  } else {
    // Fallback pengajuan lama yang belum memiliki relasi manuscript
    const jenisNaskahList = [
      ...(Array.isArray(reg.foreign_metadata?.jenis_naskah) ? reg.foreign_metadata.jenis_naskah : []),
      ...(Array.isArray(reg.mushaf_details?.jenis_naskah) ? reg.mushaf_details.jenis_naskah : []),
    ];
    const itemCodes = normalizeLegacyToItemCodes(jenisNaskahList, { ...reg, ...reg.foreign_metadata });
    const legacyVariants = resolveLegacyVariantsForManuscript(reg);
    const masterItems = prisma.jenisNaskahItem?.findMany
      ? await prisma.jenisNaskahItem.findMany({ where: { code: { in: itemCodes } } })
      : [];
    const legacyCalc = calculateItemTarifAndSla(itemCodes, {
      isExtensionOrTambahOplah: isExt,
      variants: legacyVariants,
      masterItems,
    });
    totalBaseFee = legacyCalc.fee;
    unitFeeTotal = legacyCalc.unitFee ?? legacyCalc.fee ?? 0;
    totalVariantCount = legacyCalc.variantCount || 1;
    hasItemizedTambahan = (legacyCalc.items || []).some((it) => it.role === 'TAMBAHAN' && !it.is_covered);
    maxInitial = legacyCalc.sla_initial;
    maxRevision = legacyCalc.sla_revision;
    maxDummy = legacyCalc.sla_dummy;
  }

  const baseFee = totalBaseFee > 0 ? totalBaseFee : Number(reg.service_type?.base_fee || 0);
  const addonsTotal = reg.addons.reduce((sum, item) => {
    if (hasItemizedTambahan && item.addon?.code === 'ADD-MATERI') return sum;
    const feeSnapshot = Number(item.fee_snapshot || 0);
    const quantity = Number(item.quantity || 1);
    const unitFee = item.addon ? Number(item.addon.fee || 0) : 0;
    if (quantity > 1 && unitFee > 0 && feeSnapshot === unitFee) {
      return sum + (unitFee * quantity);
    }
    return sum + feeSnapshot;
  }, 0);
  const totalFee = baseFee + addonsTotal;
  const resolvedSlaInitialDays = maxInitial > 0 ? maxInitial : (reg.service_type?.duration_initial || 15);

  const feeSlaSnapshot = {
    submitted_at: new Date().toISOString(),
    service_name: reg.service_type?.name,
    service_kind: reg.service_type?.service_kind,
    layanan_display: manuscriptSnapshots.length === 1
      ? (manuscriptSnapshots[0].items?.filter(i => i.role === 'TAMBAHAN' && !i.is_covered).length > 0
          ? `${manuscriptSnapshots[0].items.find(i => i.role === 'DASAR')?.name || reg.service_type?.name} (+ ${manuscriptSnapshots[0].items.filter(i => i.role === 'TAMBAHAN' && !i.is_covered).map(i => i.name).join(', ')})`
          : (manuscriptSnapshots[0].items?.find(i => i.role === 'DASAR')?.name || reg.service_type?.name))
      : (manuscriptSnapshots.length > 1
          ? `${manuscriptSnapshots.length} Naskah: ${manuscriptSnapshots.map((m) => m.title).join(', ')}`
          : reg.service_type?.name),
    base_service_code: manuscriptSnapshots[0]?.items?.find(i => i.role === 'DASAR')?.code || 'JUZ30',
    base_fee: baseFee,
    unit_fee_total: unitFeeTotal > 0 ? unitFeeTotal : baseFee,
    total_variant_count: totalVariantCount > 0 ? totalVariantCount : 1,
    addons_fee: addonsTotal,
    total_fee: totalFee,
    sla_initial_days: resolvedSlaInitialDays,
    working_days: resolvedSlaInitialDays,
    sla_revision_days: maxRevision > 0 ? maxRevision : (reg.service_type?.duration_revision || 7),
    sla_dummy_days: maxDummy > 0 ? maxDummy : (reg.service_type?.duration_dummy || 3),
    items: manuscriptSnapshots.length === 1 ? manuscriptSnapshots[0].items : [],
    manuscripts: manuscriptSnapshots,
  };

  const hasVerifiedPayment = reg.status === 'REVISION_REQUIRED' && await prisma.paymentRecord.findFirst({ where: { registration_id: id, status: 'VERIFIED' } });
  let submitStatus = 'READY_FOR_VERIFICATION';
  if (hasVerifiedPayment) {
    const intake = await prisma.physicalMasterIntake.findUnique({ where: { registration_id: id } });
    submitStatus = intake?.status === 'RECEIVED' ? 'WAITING_DISTRIBUTOR_RECEIPT' : 'REVISION_REQUIRED';
  }

  // Lock registration; a failed submit rolls the status change back. Pengiriman pertama memberi nomor
  // registrasi; bila dua pengiriman bersamaan mendapat nomor yang sama (P2002), transaksi diulang.
  const runSubmit = () => prisma.$transaction(async (tx) => {
    const current = await lockRegistration(tx, id);
    if (current.status !== reg.status) fail(409, 'Status pengajuan telah berubah. Muat ulang dan coba kembali.');
    if (current.status === 'REVISION_REQUIRED' && !current.core_team_number) {
      fail(409, 'Pengajuan lama ini perlu pemetaan tim inti yang ditinjau admin sebelum diajukan ulang.');
    }
    const updateResult = await tx.registration.updateMany({
      where: {
        id,
        status: reg.status,
      },
      data: {
        status: submitStatus,
        stage_entered_at: new Date(),
        fee_sla_snapshot: hasVerifiedPayment ? (reg.fee_sla_snapshot || feeSlaSnapshot) : feeSlaSnapshot,
        ...(current.registration_no ? {} : { registration_no: await generateRegistrationNo(tx) }),
      },
    });

    if (updateResult.count === 0) {
      const conflictError = new Error(
        'Gagal submit pengajuan: terjadi konflik konkuren atau status pengajuan telah berubah.'
      );
      conflictError.statusCode = 409;
      throw conflictError;
    }

    await tx.statusHistory.create({
      data: {
        registration_id: id,
        from_status: reg.status,
        to_status: submitStatus,
        actor_id: user.id,
        notes: hasVerifiedPayment
          ? (submitStatus === 'WAITING_DISTRIBUTOR_RECEIPT'
            ? 'Pengajuan perbaikan disubmit penerbit; master fisik telah diterima Helper Admin'
            : 'Pengajuan perbaikan disubmit penerbit; menunggu naskah fisik diterima Helper Admin')
          : 'Pengajuan disubmit untuk verifikasi',
      },
    });

    return tx.registration.findUnique({
      where: { id },
      include: {
        publisher: true,
        service_type: true,
        addons: true,
      },
    });
  }, { isolationLevel: 'ReadCommitted' });

  let updated;
  for (let attempt = 1; ; attempt++) {
    try {
      updated = await runSubmit();
      break;
    } catch (err) {
      if (!['P2002', 'P2034'].includes(err.code) || attempt >= 5) throw err;
      await new Promise((resolve) => setTimeout(resolve, 25 * attempt));
    }
  }

  await logAudit({
    actorId: user.id,
    action: 'SUBMIT_REGISTRATION',
    subjectType: 'Registration',
    subjectId: id,
    beforeJson: reg,
    afterJson: updated,
    req,
  });

  // Kirim notifikasi konfirmasi pendaftaran melalui email dan WhatsApp
  sendSubmissionNotifications(updated, user, req).catch(() => {});
  // Nomor registrasi baru terbit saat pengiriman pertama; draf tidak disinkronkan ke website existing.
  if (!reg.registration_no) syncRegistrationToExistingWebsite(id).catch(() => {});

  return updated;
};

export async function sendSubmissionNotifications(reg, user, req) {
  try {
    const meta = reg.foreign_metadata || {};
    const recipientEmail = meta.penanggung_jawab_email || reg.publisher?.email || user.email;
    const recipientName = meta.penanggung_jawab_produk || reg.publisher?.legal_name || reg.publisher?.name || user.name;
    const recipientPhone = meta.penanggung_jawab_wa || user.whatsapp_number || reg.publisher?.phone;
    const namaMushaf = meta.nama_mushaf || reg.title;
    const jenisMushaf = meta.jenis_mushaf || 'Mushaf Standar Usmani';
    const message = `Assalamu'alaikum Wr. Wb.\n\n` +
      `Yth. Bpk/Ibu ${recipientName},\n\n` +
      `Permohonan surat tanda tashih untuk mushaf "${reg.title}" dengan Nomor Registrasi ${reg.registration_no} telah berhasil diterima oleh Lajnah Pentashihan Mushaf Al-Qur'an (LPMQ) Kementerian Agama RI.\n\n` +
      `Jenis Standar: ${jenisMushaf}\n` +
      `Status: ${statusLabel(reg.status || 'READY_FOR_VERIFICATION')}\n\n` +
      `Tanda terima permohonan resmi dan perkembangan status verifikasi dapat dipantau melalui portal Sistem Informasi Layanan Surat Tanda Tashih LPMQ.\n\n` +
      `Wassalamu'alaikum Wr. Wb.\n` +
      `LPMQ Kemenag RI`;

    // 1. Kirim Email Tanda Terima via Email Outbox
    if (recipientEmail && recipientEmail.includes('@')) {
      const idempotencyKey = `submit_${reg.id}_${Date.now()}`;
      try {
        await sendOutboxEmail(prisma, {
          registrationId: reg.id,
          idempotencyKey,
          recipientEmail,
          recipientName,
          subject: `[LPMQ] Tanda Terima Permohonan Surat Tanda Tashih - ${reg.registration_no}`,
          template: 'REGISTRATION_SUBMITTED',
          payload: {
            registration_no: reg.registration_no,
            title: reg.title,
            nama_mushaf: namaMushaf,
            jenis_mushaf: jenisMushaf,
            penanggung_jawab: recipientName,
            penanggung_jawab_wa: recipientPhone,
            penanggung_jawab_email: recipientEmail,
            submitted_at: new Date().toISOString(),
            message,
          },
        });
      } catch (emailErr) {
        console.warn(`[RegistrationService] Pengiriman email outbox tercatat/gagal: ${emailErr.message}`);
      }
    }

    // 2. Kirim Pesan WhatsApp via WhatsApp Provider
    if (recipientPhone) {
      await sendWhatsAppNotification({
        registrationId: reg.id,
        recipientPhone,
        recipientName,
        message,
        payload: {
          registration_no: reg.registration_no,
          title: reg.title,
          template: 'REGISTRATION_SUBMITTED',
        },
      });
    }

    // 3. Buat In-app Notification untuk Penerbit
    try {
      await prisma.notification.create({
        data: {
          user_id: user.id,
          registration_id: reg.id,
          type: 'REGISTRATION_SUBMITTED',
          title: `Pengajuan ${reg.registration_no} Berhasil Disubmit`,
          payload: {
            registration_no: reg.registration_no,
            title: reg.title,
            link: `/publisher/registrations/${reg.id}`,
          },
        },
      });
    } catch {}

    // 4. Log Audit Event
    await logAudit({
      actorId: user.id,
      action: 'SEND_SUBMISSION_NOTIFICATION',
      subjectType: 'Registration',
      subjectId: reg.id,
      afterJson: {
        registration_no: reg.registration_no,
        recipientEmail,
        recipientPhone,
        notified_at: new Date().toISOString(),
      },
      req,
    });
  } catch (err) {
    console.error('[RegistrationService] notifyRegistrationSubmission error:', err.message);
  }
}

export const transitionStatus = async (id, toStatus, notes, user, req, expectedFromStatus) => {
  if (['READY_FOR_VERIFICATION', 'PAYMENT_VERIFICATION', 'WAITING_DISTRIBUTION', 'TASHIH_IN_PROGRESS', 'READY_FOR_STT', 'STT_ISSUED'].includes(toStatus)) {
    fail(409, 'Gunakan aksi submit, pembayaran, distribusi, sidang, atau dokumen resmi untuk transisi ini.');
  }
  const reg = await prisma.registration.findUnique({
    where: { id },
    include: { publisher: true },
  });

  if (!reg) {
    const error = new Error('Pengajuan tidak ditemukan.');
    error.statusCode = 404;
    throw error;
  }

  const fromStatus = reg.status;
  if (expectedFromStatus && expectedFromStatus !== fromStatus) fail(409, 'Status pengajuan telah berubah sejak halaman dimuat.');
  if (fromStatus === 'TASHIH_IN_PROGRESS' || (toStatus === 'CANCELLED' && await prisma.paymentRecord.count({ where: { registration_id: id } }))) {
    fail(409, 'Transisi ini memerlukan keputusan domain; pembatalan setelah billing belum tersedia.');
  }
  const policyForFrom = TRANSITION_POLICY[fromStatus];
  const rule = policyForFrom ? policyForFrom[toStatus] : null;

  if (!rule) {
    const error = new Error(
      `Pengajuan tidak dapat diubah dari "${statusLabel(fromStatus)}" ke "${statusLabel(toStatus)}". Ikuti tahapan pada detail pengajuan; muat ulang halaman jika status baru saja berubah.`
    );
    error.statusCode = 409;
    throw error;
  }

  if (rule.domainAction) {
    fail(409, `Perubahan ke "${statusLabel(toStatus)}" memerlukan aksi khusus beserta dokumen dan catatan kewenangan. Gunakan halaman tugas sesuai peran.`);
  }

  const isSuperadmin = user.roles.includes('SUPERADMIN');

  // Pengecekan Otorisasi Role Spesifik
  // Persetujuan Kepala LPMQ tidak diwariskan kepada administrator teknis.
  const hasAllowedRole = user.roles.some((r) => rule.allowedRoles.includes(r));
  if (!hasAllowedRole) {
    const error = new Error(
      `Perubahan dari "${statusLabel(fromStatus)}" ke "${statusLabel(toStatus)}" hanya dapat dilakukan oleh ${rule.allowedRoles.map(roleLabel).join(' atau ')}. Hubungi petugas tersebut untuk melanjutkan pengajuan.`
    );
    error.statusCode = 403;
    throw error;
  }

  if (fromStatus === 'IN_VERIFICATION') {
    const assignment = await prisma.verificationAssignment.findFirst({
      where: { registration_id: id, verifier_id: user.id, status: { in: ['ASSIGNED', 'IN_PROGRESS'] } },
    });
    if (!assignment) fail(403, 'Hanya verifikator yang ditugaskan dapat memproses pemeriksaan ini.');
  }

  if (fromStatus === 'WAITING_VERIFICATION_APPROVAL' && toStatus === 'IN_VERIFICATION' && !notes?.trim()) {
    fail(400, 'Alasan pengembalian draf kepada verifikator wajib diisi.');
  }

  // Pengecekan Kepemilikan Penerbit
  if (rule.ownershipGuard && !isSuperadmin) {
    if (reg.publisher_id !== user.publisherId) {
      const error = new Error('Akses ditolak: Anda tidak memiliki izin untuk pengajuan ini.');
      error.statusCode = 403;
      throw error;
    }
  }

  // Optimistic concurrency update: pastikan status saat ini masih match
  const updated = await prisma.$transaction(async (tx) => {
    const updateResult = await tx.registration.updateMany({
      where: {
        id,
        status: fromStatus,
      },
      data: {
        status: toStatus,
        stage_entered_at: new Date(),
      },
    });

    if (updateResult.count === 0) {
      const conflictError = new Error(
        'Gagal melakukan transisi: status pengajuan telah berubah oleh proses lain (konflik transisi).'
      );
      conflictError.statusCode = 409;
      throw conflictError;
    }

    await tx.statusHistory.create({
      data: {
        registration_id: id,
        from_status: fromStatus,
        to_status: toStatus,
        actor_id: user.id,
        notes: notes || rule.description || null,
      },
    });

    await tx.auditLog.create({
      data: {
        actor_id: user.id,
        action: 'TRANSITION_REGISTRATION_STATUS',
        subject_type: 'Registration',
        subject_id: id,
        before_json: { status: fromStatus },
        after_json: { status: toStatus, notes: notes || null },
        ip_address: req?.ip || req?.headers?.['x-forwarded-for'] || req?.socket?.remoteAddress || null,
        user_agent: req?.headers?.['user-agent'] || null,
      },
    });

    if (['AWAITING_PAYMENT', 'REVISION_REQUIRED'].includes(toStatus)) {
      await tx.verificationAssignment.updateMany({
        where: { registration_id: id, status: { in: ['ASSIGNED', 'IN_PROGRESS'] } },
        data: { status: 'COMPLETED', completed_at: new Date(), decision: toStatus === 'AWAITING_PAYMENT' ? 'PASSED' : 'REVISION_REQUIRED', notes },
      });
    }

    return tx.registration.findUnique({
      where: { id },
      include: {
        publisher: true,
        service_type: true,
      },
    });
  });

  return updated;
};

// Cakupan permohonan yang boleh dilihat tiap peran; dipakai bersama oleh daftar permohonan dan badge sidebar.
export const buildRegistrationScopeWhere = (user) => {
  const where = {};
  const publisherScope = user.roles.includes('PENERBIT') && !user.roles.includes('SUPERADMIN');
  if (publisherScope) {
    if (!user.publisherId) fail(403, 'Akun Anda belum terhubung ke penerbit. Hubungi pengelola layanan.');
    where.publisher_id = user.publisherId;
  }
  // Dokumentator ikut dibatasi ke tim intinya, sama seperti verifikator dan distributor.
  if (!publisherScope && !user.roles.some(role => ['ADMIN_INTERNAL', 'SUPERADMIN', 'KEPALA_LPMQ'].includes(role))) {
    if (user.roles.includes('VERIFIKATOR')) where.core_verifier_id = user.id;
    else if (user.roles.includes('DISTRIBUTOR')) where.core_distributor_id = user.id;
    else if (user.roles.includes('DOKUMENTATOR')) where.core_documenter_id = user.id;
    else if (user.roles.includes('PENTASHIH')) where.assignments = { some: { assignee_id: user.id } };
  }
  return where;
};

const JAKARTA_OFFSET_MS = 7 * 60 * 60 * 1000;

const DOCUMENTATION_STAGE_KEYS = [
  'READY_FOR_STT',
  'WAITING_TU',
  'STT_ISSUED',
  'PENDING',
  'ARCHIVED',
  'COMPLETED',
];

const DOC_STAGE_ALIASES = {
  ALL: 'ALL',
  READY_FOR_STT: 'READY_FOR_STT',
  READY_FOR_STT_DRAFT: 'READY_FOR_STT',
  WAITING_TU: 'WAITING_TU',
  IN_APPROVAL: 'WAITING_TU',
  STT_ISSUED: 'STT_ISSUED',
  PENDING: 'PENDING',
  UNARCHIVED: 'PENDING',
  ARCHIVED: 'ARCHIVED',
  COMPLETED: 'COMPLETED',
};

const ARCHIVE_STAGE_ALIASES = {
  ALL: 'ALL',
  UNSEEN: 'UNSEEN',
  DONE: 'DONE',
};

const parseForeignMetadata = (raw) => {
  if (typeof raw === 'object' && raw !== null) return raw;
  if (typeof raw === 'string') {
    try { return JSON.parse(raw || '{}'); } catch { return {}; }
  }
  return {};
};

const getDocumentationArchiveCode = (reg) => {
  const meta = parseForeignMetadata(reg?.foreign_metadata);
  const code = meta?.documentation_archive?.storage_location?.archive_code;
  if (typeof code === 'string') return code.trim();
  return code ? String(code) : '';
};

const isDocumentationArchiveFilled = (reg) => Boolean(parseForeignMetadata(reg?.foreign_metadata)?.documentation_archive);

const getRegistrationJenis = (reg) => {
  const kind = reg?.registration_category || reg?.registration_type;
  return ['NEW', 'EXTENSION', 'FOREIGN_MANUSCRIPT'].includes(kind) ? kind : 'NEW';
};

const toJakartaParts = (value) => {
  if (!value) return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  const shifted = new Date(parsed.getTime() + JAKARTA_OFFSET_MS);
  const year = String(shifted.getUTCFullYear());
  const month = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const day = shifted.toISOString().slice(0, 10);
  return { year, month, day };
};

export function normalizeDocumentationStage(stage) {
  if (!stage) return 'ALL';
  return DOC_STAGE_ALIASES[String(stage).trim().toUpperCase()] || 'ALL';
}

export function normalizeArchiveRecordStage(archiveStage) {
  if (!archiveStage) return 'ALL';
  return ARCHIVE_STAGE_ALIASES[String(archiveStage).trim().toUpperCase()] || 'ALL';
}

export function matchesDocumentationStage(reg, stage = 'ALL') {
  const key = normalizeDocumentationStage(stage);
  if (key === 'ALL') return true;
  const sttDoc = reg?.official_documents?.find((d) => d.document_type === 'SURAT_TANDA_TASHIH') || null;
  const isArchived = Boolean(getDocumentationArchiveCode(reg));
  if (key === 'READY_FOR_STT') return reg.status === 'READY_FOR_STT' && !sttDoc;
  if (key === 'WAITING_TU') {
    return Boolean(sttDoc)
      && sttDoc.status !== 'ISSUED'
      && !['STT_ISSUED', 'DOCUMENTATION_IN_PROGRESS', 'COMPLETED'].includes(reg.status);
  }
  if (key === 'STT_ISSUED') return reg.status === 'STT_ISSUED' || reg.status === 'DOCUMENTATION_IN_PROGRESS';
  if (key === 'COMPLETED') return reg.status === 'COMPLETED';
  if (key === 'ARCHIVED') return isArchived;
  if (key === 'PENDING') return ['STT_ISSUED', 'DOCUMENTATION_IN_PROGRESS'].includes(reg.status) && !isArchived;
  return true;
}

export function matchesArchiveRecordStage(reg, archiveStage = 'ALL') {
  const key = normalizeArchiveRecordStage(archiveStage);
  if (key === 'UNSEEN') return !isDocumentationArchiveFilled(reg);
  if (key === 'DONE') return isDocumentationArchiveFilled(reg);
  return true;
}

const buildDocumentationFilterConditions = ({ standard, category }) => {
  const conditions = [];
  const cleanStandard = normalizeSearch(standard);
  if (cleanStandard && cleanStandard.toUpperCase() !== 'ALL') {
    conditions.push({
      OR: [
        { service_type: { name: { contains: cleanStandard } } },
        { title: { contains: cleanStandard } },
      ],
    });
  }

  const cleanCategory = normalizeSearch(category).toUpperCase();
  if (cleanCategory === 'BARU') {
    conditions.push({
      OR: [
        { service_type: { name: { contains: 'baru' } } },
        { service_type: { service_kind: 'REGULAR' } },
      ],
    });
  } else if (cleanCategory === 'PERPANJANGAN') {
    conditions.push({
      OR: [
        { service_type: { name: { contains: 'perpanjangan' } } },
        { service_type: { service_kind: 'PERPANJANGAN' } },
      ],
    });
  } else if (cleanCategory === 'LUAR_NEGERI') {
    conditions.push({
      OR: [
        { service_type: { name: { contains: 'luar negeri' } } },
        { service_type: { service_kind: 'LUAR_NEGERI' } },
      ],
    });
  }
  return conditions;
};

const buildDateRangeConditions = ({ year, month, dateFrom, dateTo }) => {
  const conditions = [];
  const cleanYear = normalizeSearch(year);
  const cleanMonth = normalizeSearch(month);
  if (/^\d{4}$/.test(cleanYear)) {
    const yr = Number(cleanYear);
    if (/^(0[1-9]|1[0-2])$/.test(cleanMonth)) {
      const m = Number(cleanMonth);
      const start = new Date(`${cleanYear}-${cleanMonth}-01T00:00:00+07:00`);
      const nextYear = m === 12 ? yr + 1 : yr;
      const nextMonth = m === 12 ? '01' : String(m + 1).padStart(2, '0');
      const end = new Date(`${nextYear}-${nextMonth}-01T00:00:00+07:00`);
      conditions.push({ created_at: { gte: start, lt: end } });
    } else {
      conditions.push({
        created_at: {
          gte: new Date(`${yr}-01-01T00:00:00+07:00`),
          lt: new Date(`${yr + 1}-01-01T00:00:00+07:00`),
        },
      });
    }
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateFrom || '')) {
    conditions.push({ created_at: { gte: new Date(`${dateFrom}T00:00:00+07:00`) } });
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateTo || '')) {
    conditions.push({ created_at: { lte: new Date(`${dateTo}T23:59:59.999+07:00`) } });
  }
  return conditions;
};

const matchesDocumentationDropdownFilters = (
  reg,
  { year, month, standard, category, jenis, dateFrom, dateTo },
  { ignoreYearMonth = false } = {}
) => {
  const parts = toJakartaParts(reg.created_at);
  if (!ignoreYearMonth) {
    if (year && year !== 'ALL' && parts?.year !== String(year)) return false;
    if (month && month !== 'ALL' && parts?.month !== String(month).padStart(2, '0')) return false;
  }
  if (dateFrom && (!parts || parts.day < dateFrom)) return false;
  if (dateTo && (!parts || parts.day > dateTo)) return false;

  if (standard && standard !== 'ALL') {
    const std = String(standard).toLowerCase();
    const serviceName = (reg.service_type?.name || '').toLowerCase();
    const title = (reg.title || '').toLowerCase();
    if (!serviceName.includes(std) && !title.includes(std)) return false;
  }

  if (category && category !== 'ALL') {
    const kind = reg.service_type?.service_kind || '';
    const name = (reg.service_type?.name || '').toLowerCase();
    if (category === 'BARU' && !name.includes('baru') && kind !== 'REGULAR') return false;
    if (category === 'PERPANJANGAN' && !name.includes('perpanjangan') && kind !== 'PERPANJANGAN') return false;
    if (category === 'LUAR_NEGERI' && !name.includes('luar negeri') && kind !== 'LUAR_NEGERI') return false;
  }

  if (jenis && jenis !== 'ALL' && getRegistrationJenis(reg) !== jenis) return false;
  return true;
};

const buildRegistrationListInclude = (publisherScope) => ({
  official_documents: publisherScope
    ? {
        where: { document_type: 'SURAT_TANDA_TASHIH', status: 'ISSUED' },
        select: { id: true, document_no: true, document_type: true, status: true, file_id: true, issued_at: true, valid_until: true },
        orderBy: { version: 'desc' },
      }
    : {
        select: {
          id: true,
          document_no: true,
          document_type: true,
          version: true,
          status: true,
          file_id: true,
          issued_at: true,
          valid_until: true,
          content_snapshot: true,
          signatories: {
            select: { id: true, name_position_snapshot: true, signing_status: true, signed_at: true },
          },
        },
        orderBy: { version: 'desc' },
      },
  publisher: { select: { id: true, legal_name: true, entity_type: true, address: true } },
  service_type: { select: { id: true, name: true, service_kind: true, duration_initial: true, duration_revision: true, duration_dummy: true } },
  verification_assignments: {
    take: 1,
    orderBy: { assigned_at: 'desc' },
    include: { verifier: { select: { id: true, name: true } } },
  },
  physical_master_intake: { select: { status: true, format: true, binding_method: true, volume_count: true, sent_at: true, delivery_method: true, receipt_no: true, received_at: true } },
  physical_handovers: {
    where: { status: 'RECEIVED' },
    orderBy: { received_at: 'desc' },
    take: 3,
    include: {
      to_user: { select: { id: true, name: true, email: true } },
      from_user: { select: { id: true, name: true, email: true } },
    },
  },
  assignments: {
    select: {
      id: true,
      stage: true,
      iteration: true,
      status: true,
      due_at: true,
      due_meta: true,
      period: true,
      created_at: true,
      updated_at: true,
      revoked_at: true,
      revocation_reason: true,
      assignee_id: true,
      assignee: { select: { id: true, name: true, email: true } },
      juz_items: { select: { juz_number: true }, orderBy: { juz_number: 'asc' } },
      reviews: {
        select: { id: true, result: true, notes: true, completed_at: true },
        orderBy: { completed_at: 'desc' },
      },
    },
  },
});

export const listRegistrations = async ({
  user,
  myTasks = false,
  status,
  search,
  segment,
  queueOnly = false,
  stage,
  archiveStage,
  sort,
  year,
  month,
  standard,
  category,
  jenis,
  dateFrom,
  dateTo,
  includeStageCounts = false,
  page = 1,
  limit = 10,
}) => {
  const where = buildRegistrationScopeWhere(user);
  const publisherScope = user.roles.includes('PENERBIT') && !user.roles.includes('SUPERADMIN');

  // Filter Tugas Saya (Assignment-based, bukan status)
  if (myTasks === 'true' || myTasks === true) {
    if (user.roles.includes('VERIFIKATOR')) {
      where.verification_assignments = {
        some: { verifier_id: user.id, status: { in: ['ASSIGNED', 'IN_PROGRESS'] } },
      };
    } else if (user.roles.includes('PENTASHIH')) {
      where.assignments = {
        some: { assignee_id: user.id, status: { in: ['ASSIGNED', 'IN_PROGRESS', 'OVERDUE'] } },
      };
    }
  }

  const summaryWhere = { ...where };
  if (segment === 'PUBLISHER_DOCUMENTS') {
    where.OR = [
      { official_documents: { some: {} } },
      { verification_documents: { some: {} } },
    ];
  } else if (status) {
    where.status = status;
  } else if (segment === 'MASTER_INTAKE') {
    Object.assign(where, buildMasterIntakeQueueWhere());
  } else if (segment === 'TASHIH_HISTORY') {
    // Riwayat penugasan sidang: naskah yang sudah pernah ditugaskan, termasuk yang sidangnya selesai.
    where.assignments = { some: {} };
  } else if (segment && segment !== 'DOCUMENTATION_ARCHIVE' && REGISTRATION_SEGMENTS[segment]) {
    where.status = { in: REGISTRATION_SEGMENTS[segment] };
  } else if (queueOnly === true || queueOnly === 'true') {
    where.status = { in: ACTIVE_REGISTRATION_STATUSES };
  }

  const andConditions = [];
  const cleanSearch = normalizeSearch(search);
  if (cleanSearch) {
    andConditions.push({ OR: [
      { registration_no: { contains: cleanSearch } },
      { title: { contains: cleanSearch } },
      { publisher: { legal_name: { contains: cleanSearch } } },
      { publisher: { user: { is: { name: { contains: cleanSearch } } } } },
      { service_type: { name: { contains: cleanSearch } } },
      { manuscripts: { some: { title: { contains: cleanSearch } } } },
      { official_documents: { some: { document_no: { contains: cleanSearch } } } },
      { physical_master_intake: { is: { receipt_no: { contains: cleanSearch } } } },
      { physical_handovers: { some: { receipt_no: { contains: cleanSearch } } } },
      { payment_records: { some: { billing_no: { contains: cleanSearch } } } },
      { verification_documents: { some: { document_no: { contains: cleanSearch } } } },
      ...(!publisherScope ? [
        { verification_assignments: { some: { verifier: { name: { contains: cleanSearch } } } } },
        { assignments: { some: { assignee: { name: { contains: cleanSearch } } } } },
        { assignments: { some: { team: { is: { name: { contains: cleanSearch } } } } } },
        { physical_handovers: { some: { to_user: { is: { name: { contains: cleanSearch } } } } } },
      ] : []),
    ] });
  }

  const docFilterConditions = buildDocumentationFilterConditions({ standard, category });
  if (docFilterConditions.length > 0) {
    andConditions.push(...docFilterConditions);
  }
  const searchAndDocWhere = andConditions.length > 0 ? { ...where, AND: andConditions } : { ...where };

  const dateRangeConditions = buildDateRangeConditions({ year, month, dateFrom, dateTo });
  const fullAndConditions = [...andConditions, ...dateRangeConditions];
  if (fullAndConditions.length > 0) {
    where.AND = fullAndConditions;
  }

  const useDocumentationMode = Boolean(
    stage
    || archiveStage
    || includeStageCounts === true
    || includeStageCounts === 'true'
    || segment === 'DOCUMENTATION_ARCHIVE'
  );

  const paging = queuePagination({ page, limit });
  const { skip, limit: take } = paging;
  // Riwayat & dokumentasi dibaca dari progres terbaru; antrean kerja tetap FIFO.
  const latestOrder = sort === 'latest' || useDocumentationMode || ['TASHIH_HISTORY', 'DISTRIBUTION_ARCHIVE'].includes(segment);
  const fifo = sort === 'fifo' || (!latestOrder && (!user.roles.includes('PENERBIT') || user.roles.includes('SUPERADMIN')));
  const includeSpec = buildRegistrationListInclude(publisherScope);

  let total = 0;
  let items = [];
  let stageCounts = null;
  let archiveCounts = null;
  let availableYears = null;

  if (useDocumentationMode) {
    // Klasifikasi & rekap per tahap dihitung dari SELURUH data yang lolos filter aktif di database (tanpa terpotong limit halaman).
    const allMetaRows = await prisma.registration.findMany({
      where: searchAndDocWhere,
      orderBy: [{ updated_at: 'desc' }, { stage_entered_at: 'desc' }, { created_at: 'desc' }, { id: 'asc' }],
      select: {
        id: true,
        status: true,
        title: true,
        created_at: true,
        updated_at: true,
        stage_entered_at: true,
        registration_type: true,
        registration_category: true,
        foreign_metadata: true,
        service_type: { select: { name: true, service_kind: true } },
        official_documents: {
          where: { document_type: 'SURAT_TANDA_TASHIH' },
          select: { id: true, status: true, version: true },
          orderBy: { version: 'desc' },
          take: 1,
        },
      },
    });

    const filterParams = { year, month, standard, category, jenis, dateFrom, dateTo };
    const yearPoolRows = allMetaRows.filter((row) =>
      matchesDocumentationDropdownFilters(row, filterParams, { ignoreYearMonth: true })
    );
    const yearSet = new Set([String(toJakartaParts(new Date())?.year || new Date().getFullYear())]);
    for (const row of yearPoolRows) {
      const parts = toJakartaParts(row.created_at);
      if (parts?.year) yearSet.add(parts.year);
    }
    availableYears = [...yearSet].sort((a, b) => Number(b) - Number(a));

    const filteredMetaRows = yearPoolRows.filter((row) =>
      matchesDocumentationDropdownFilters(row, filterParams)
    );

    stageCounts = {
      ALL: filteredMetaRows.length,
      READY_FOR_STT: 0,
      WAITING_TU: 0,
      STT_ISSUED: 0,
      PENDING: 0,
      ARCHIVED: 0,
      COMPLETED: 0,
    };
    archiveCounts = {
      ALL: filteredMetaRows.length,
      UNSEEN: 0,
      DONE: 0,
    };

    for (const row of filteredMetaRows) {
      for (const key of DOCUMENTATION_STAGE_KEYS) {
        if (matchesDocumentationStage(row, key)) {
          stageCounts[key] += 1;
        }
      }
      if (isDocumentationArchiveFilled(row)) {
        archiveCounts.DONE += 1;
      } else {
        archiveCounts.UNSEEN += 1;
      }
    }

    const stageRows = filteredMetaRows.filter(
      (row) => matchesDocumentationStage(row, stage) && matchesArchiveRecordStage(row, archiveStage)
    );
    total = stageRows.length;
    const pagedIds = stageRows.slice(skip, skip + take).map((row) => row.id);

    if (pagedIds.length > 0) {
      const hydrated = await prisma.registration.findMany({
        where: { id: { in: pagedIds } },
        include: includeSpec,
      });
      const hydratedMap = new Map(hydrated.map((row) => [row.id, row]));
      items = pagedIds.map((id) => hydratedMap.get(id)).filter(Boolean);
    }
  }

  const summaryWhereScoped = {
    ...summaryWhere,
    ...(fullAndConditions.length > 0 ? { AND: fullAndConditions } : {}),
  };

  const [standardTotal, standardItems, counts, issuedSTT] = await Promise.all([
    useDocumentationMode ? Promise.resolve(total) : prisma.registration.count({ where }),
    useDocumentationMode
      ? Promise.resolve(items)
      : prisma.registration.findMany({
          where,
          skip,
          take,
          include: includeSpec,
          orderBy: sort === 'latest'
            ? [{ updated_at: 'desc' }, { created_at: 'desc' }, { id: 'asc' }]
            : (fifo ? [{ stage_entered_at: 'asc' }, { id: 'asc' }] : [{ created_at: 'desc' }, { id: 'asc' }]),
        }),
    prisma.registration.groupBy({ by: ['status'], where: summaryWhereScoped, _count: true }),
    publisherScope ? prisma.registration.count({ where: { ...summaryWhereScoped, official_documents: { some: { document_type: 'SURAT_TANDA_TASHIH', status: 'ISSUED' } } } }) : Promise.resolve(null),
  ]);

  total = standardTotal;
  items = standardItems;

  const teamUserIds = [...new Set(
    items.flatMap(item => [item.core_verifier_id, item.core_distributor_id, item.core_documenter_id]).filter(Boolean)
  )];

  const teamUsers = teamUserIds.length > 0 && prisma.user?.findMany
    ? await prisma.user.findMany({
        where: { id: { in: teamUserIds } },
        select: { id: true, name: true },
      })
    : [];
  const teamUserMap = new Map(teamUsers.map(u => [u.id, u]));

  // Keputusan distributor yang sudah dikirim dan masih menunggu paraf Pemaraf (kartu menampilkan "Menunggu Paraf"),
  // atau parafnya sudah lengkap dan menunggu pengesahan Kepala (signed_at terisi).
  const parafPending = !publisherScope && items.length > 0 && prisma.approvalParaf?.findMany
    ? new Map((await prisma.approvalParaf.findMany({
        where: { ...OPEN_DISTRIBUTION_PARAF, subject_id: { in: items.map(item => item.id) } },
        select: { subject_id: true, signed_at: true, payload: true },
      })).map(paraf => [paraf.subject_id, paraf]))
    : new Map();

  // Portal Penerbit: SLA verifikasi (terkunci saat TTD Kepala LPMQ) + progres sampai serah terima distributor.
  const verificationSlaById = publisherScope ? await attachVerificationSla(prisma, items) : new Map();

  const calendar = items.length > 0 ? await preloadCalendar(prisma) : null;
  const enrichedItems = await Promise.all(items.map(async item => {
    const assignedVerifier = item.verification_assignments?.[0]?.verifier || teamUserMap.get(item.core_verifier_id) || null;
    const coreDistributor = teamUserMap.get(item.core_distributor_id) || null;
    const coreVerifier = teamUserMap.get(item.core_verifier_id) || null;
    const coreDocumenter = teamUserMap.get(item.core_documenter_id) || null;

    const handoverDistributor = item.physical_handovers?.find(
      h => h.stage === 'VERIFICATION_TO_DISTRIBUTION' && h.to_user
    )?.to_user || item.physical_handovers?.[0]?.to_user || null;

    const resolvedDistributor = coreDistributor || handoverDistributor || null;
    const assignedDistributor = {
      id: resolvedDistributor?.id || null,
      name: resolvedDistributor?.name || 'Belum ditentukan',
      role: 'Distributor',
      email: resolvedDistributor?.email || null,
    };

    const slaInfo = await computeRegistrationSla(calendar, item);

    return {
      ...item,
      assigned_verifier: assignedVerifier,
      distribution_paraf_pending: parafPending.has(item.id),
      distribution_paraf_awaiting_head: Boolean(parafPending.get(item.id)?.signed_at),
      distribution_paraf_result: parafPending.get(item.id)?.payload?.result || null,
      core_verifier: coreVerifier,
      core_distributor: coreDistributor,
      core_documenter: coreDocumenter,
      assigned_distributor: assignedDistributor,
      distributor: assignedDistributor,
      sla: slaInfo,
      ...(publisherScope ? { verification_sla: verificationSlaById.get(item.id) || null } : {}),
      elapsed_working_days: slaInfo.elapsed_working_days,
      target_working_days: slaInfo.target_working_days,
      due_at: slaInfo.due_at,
      sla_status: slaInfo.sla_status,
      sla_status_label: slaInfo.status_label,
      core_team: item.core_team_number ? {
        teamNumber: item.core_team_number,
        rotationVersion: item.core_team_version,
        verifier: coreVerifier,
        distributor: coreDistributor,
        documenter: coreDocumenter,
      } : null,
    };
  }));

  return {
    items: queueItems(
      publisherScope
        ? enrichedItems.map(item => ({
            ...item,
            assignments: item.assignments?.map(a => ({
              id: a.id,
              stage: a.stage,
              iteration: a.iteration,
              status: a.status,
              due_at: a.due_at,
            })) || [],
          }))
        : enrichedItems,
      item => item.stage_entered_at,
      skip,
      fifo
    ),
    summary: { by_status: Object.fromEntries(counts.map(item => [item.status, item._count])), ...(issuedSTT !== null ? { issued_stt: issuedSTT } : {}) },
    pagination: {
      total,
      page: paging.page,
      limit: take,
      totalPages: Math.ceil(total / take),
    },
    ...(stageCounts ? { stage_counts: stageCounts } : {}),
    ...(archiveCounts ? { archive_counts: archiveCounts } : {}),
    ...(availableYears ? { available_years: availableYears } : {}),
  };
};

export const getDetail = async (id, user) => {
  const reg = await prisma.registration.findUnique({
    where: { id },
    include: {
      publisher: true,
      service_type: { include: { category: true } },
      addons: { include: { addon: true } },
      manuscript_files: true,
      manuscripts: {
        include: {
          items: {
            include: {
              item: true,
            },
          },
          variants: {
            orderBy: { id: 'asc' },
          },
          files: true,
        },
        orderBy: { seq_number: 'asc' },
      },
      status_histories: {
        include: { actor: { select: { id: true, name: true } } },
        orderBy: { changed_at: 'asc' },
      },
      verification_assignments: {
        include: { verifier: { select: { id: true, name: true, nip: true } } },
      },
      physical_master_intake: true,
      physical_handovers: {
        include: {
          from_user: { select: { id: true, name: true, nip: true } },
          to_user: { select: { id: true, name: true, nip: true } },
        },
        orderBy: { created_at: 'desc' },
      },
      payment_records: true,
      publisher_revision_recaps: {
        include: { recap_file: true },
        orderBy: { round_number: 'desc' },
      },
      assignments: {
        include: {
          assignee: { select: { id: true, name: true } },
          reviews: true,
          juz_items: { orderBy: { juz_number: 'asc' } },
        },
      },
      documentation_items: true,
      official_documents: {
        include: { signatories: { include: { signer: { select: { id: true, name: true } } } } },
      },
    },
  });

  if (!reg) {
    const error = new Error('Pengajuan tidak ditemukan.');
    error.statusCode = 404;
    throw error;
  }

  // Cross-tenant permission check
  if (
    user.roles.includes('PENERBIT') &&
    !user.roles.includes('SUPERADMIN') &&
    reg.publisher_id !== user.publisherId
  ) {
    const error = new Error('Akses ditolak.');
    error.statusCode = 403;
    throw error;
  }

  if (!user.roles.some(role => ['ADMIN_INTERNAL', 'SUPERADMIN', 'KEPALA_LPMQ'].includes(role))
      && reg.publisher_id !== user.publisherId
      && ![reg.core_verifier_id, reg.core_distributor_id, reg.core_documenter_id].includes(user.id)
      && !reg.assignments.some(item => item.assignee_id === user.id)
      && !reg.verification_assignments.some(item => item.verifier_id === user.id)) {
    fail(403, 'Pengajuan ini bukan tugas Anda.');
  }

  if (reg.core_team_number) {
    const members = await prisma.user.findMany({
      where: { id: { in: [reg.core_verifier_id, reg.core_distributor_id, reg.core_documenter_id].filter(Boolean) } },
      select: { id: true, name: true },
    });
    const memberById = new Map(members.map(member => [member.id, member]));
    reg.core_team = {
      teamNumber: reg.core_team_number,
      rotationVersion: reg.core_team_version,
      verifier: memberById.get(reg.core_verifier_id) || null,
      distributor: memberById.get(reg.core_distributor_id) || null,
      documenter: memberById.get(reg.core_documenter_id) || null,
    };
  }
  reg.assigned_verifier = reg.verification_assignments?.[0]?.verifier || reg.core_team?.verifier || null;
  reg.core_distributor = reg.core_team?.distributor || null;

  const handoverDist = reg.physical_handovers?.find(
    h => h.stage === 'VERIFICATION_TO_DISTRIBUTION' && h.to_user
  )?.to_user || reg.physical_handovers?.[0]?.to_user || null;
  const resolvedDist = reg.core_distributor || handoverDist || null;
  reg.assigned_distributor = {
    id: resolvedDist?.id || null,
    name: resolvedDist?.name || 'Belum ditentukan',
    role: 'Distributor',
    email: resolvedDist?.email || null,
  };
  reg.distributor = reg.assigned_distributor;
  const detailSla = await computeRegistrationSla(prisma, reg);
  reg.sla = detailSla;
  reg.elapsed_working_days = detailSla.elapsed_working_days;
  reg.target_working_days = detailSla.target_working_days;
  reg.due_at = detailSla.due_at;
  reg.sla_status = detailSla.sla_status;
  reg.sla_status_label = detailSla.status_label;
  reg.verification_sla = (await attachVerificationSla(prisma, [reg])).get(reg.id) || null;

  let canReadManuscriptFiles = true;
  try { await assertManuscriptAccess(reg, user); }
  catch (error) {
    if (error.statusCode !== 403) throw error;
    canReadManuscriptFiles = false;
    reg.manuscript_files = [];
  }
  if (user.roles.includes('PENERBIT') && !user.roles.includes('SUPERADMIN')) {
    reg.official_documents = (reg.official_documents || [])
      .filter(document => ['ISSUED', 'REVOKED'].includes(document.status) || document.document_type === 'REVISION_RETURN_LETTER')
      // Token QR dan kode STT (isi label) hanya keluar lewat berkas STT/label yang dijaga gerbang survei.
      .map(({ qr_token, ...doc }) => {
        if (!doc.content_snapshot) return doc;
        let snap = doc.content_snapshot;
        if (typeof snap === 'string') {
          try { snap = JSON.parse(snap); } catch { snap = {}; }
        }
        if (snap && snap.assignments && Array.isArray(snap.assignments)) {
          snap = {
            ...snap,
            assignments: snap.assignments.map(a => ({
              stage: a.stage,
              iteration: a.iteration,
              status: a.status,
              due_at: a.due_at,
            })),
          };
        }
        const { comparison_notes, stt_volumes, ...restSnap } = snap || {};
        return { ...doc, content_snapshot: restSnap };
      });
    delete reg.distributor_comparisons;
    reg.status_histories = (reg.status_histories || []).map(({ actor, actor_id, ...history }) => ({ ...history, notes: publisherHistoryNote(history) }));
    if (reg.verification_assignments) {
      reg.verification_assignments = reg.verification_assignments.map(a => ({
        id: a.id,
        status: a.status,
        juz_numbers: a.juz_items?.map(item => item.juz_number) || [],
        assigned_at: a.assigned_at,
        // SLA telaah verifikasi untuk penerbit: batas dari due_at (2 hari kerja sejak penugasan),
        // hasilnya sudah dihitung sistem saat Kepala LPMQ mengesahkan.
        due_at: a.due_at,
        completed_at: a.completed_at,
        sla_outcome: a.sla_outcome,
        sla_working_days_used: a.sla_working_days_used,
        verifier: a.verifier ? { name: a.verifier.name } : null,
      }));
    }
    if (reg.physical_handovers) {
      reg.physical_handovers = reg.physical_handovers.map(h => ({
        id: h.id,
        receipt_no: h.receipt_no,
        status: h.status,
        stage: h.stage,
        created_at: h.created_at,
        handed_over_at: h.handed_over_at,
        received_at: h.received_at,
      }));
    }
    if (reg.assignments) {
      reg.assignments = reg.assignments.map(a => ({
        id: a.id,
        stage: a.stage,
        iteration: a.iteration,
        status: a.status,
      }));
    }
  }

  let operational_state = null;
  if (reg.status === 'READY_FOR_VERIFICATION') {
    if (reg.physical_master_intake?.status === 'RECEIVED' && reg.physical_master_intake?.receipt_no) {
      operational_state = 'READY_FOR_ASSIGNMENT';
    } else {
      operational_state = 'WAITING_PHYSICAL_MASTER';
    }
  } else if (reg.status === 'VERIFICATION_ASSIGNED') {
    operational_state = 'VERIFICATION_ASSIGNED';
  }
  reg.operational_state = operational_state;

  const metadataFileKeys = ['cover_file_id', 'surat_permohonan_file_id', 'contoh_halaman_file_id', 'surat_pernyataan_file_id', 'surat_pernyataan_perubahan_file_id', 'apk_file_id', 'bukti_tashih_file_id', 'bukti_tashih_internal_file_id'];
  const metadataFileIds = canReadManuscriptFiles
    ? metadataFileKeys.map(key => reg.foreign_metadata?.[key]).filter(value => typeof value === 'string' && value.length > 0)
    : [];
  const linkedFileIds = canReadManuscriptFiles
    ? [...new Set([...(reg.manuscript_files || []).map(file => file.file_id), ...metadataFileIds].filter(Boolean))]
    : [];
  const storedFileRecords = linkedFileIds.length
    ? await prisma.storedFile.findMany({
        where: { id: { in: linkedFileIds } },
        select: { id: true, file_name: true, mime_type: true, file_size: true, created_at: true },
      })
    : [];
  const storedFileById = new Map(storedFileRecords.map(file => [file.id, file]));
  reg.manuscript_files = (reg.manuscript_files || []).map(file => ({ ...file, uploaded_file: storedFileById.get(file.file_id) || null }));
  reg.uploaded_files = Object.fromEntries(storedFileRecords.map(file => [file.id, file]));
  for (const manuscript of reg.manuscripts || []) {
    manuscript.files = (manuscript.files || []).map(file => ({ ...file, uploaded_file: storedFileById.get(file.file_id) || null }));
  }

  // Nama & ukuran asli berkas rekapan pentashih (penerbit tidak menerima `reviews`, jadi tidak ikut terkirim).
  const recapReviews = (reg.assignments || []).flatMap(a => a.reviews || []).filter(review => review.recap_file_id);
  if (recapReviews.length) {
    const recapFiles = await prisma.storedFile.findMany({
      where: { id: { in: [...new Set(recapReviews.map(review => review.recap_file_id))] } },
      select: { id: true, file_name: true, mime_type: true, file_size: true },
    });
    for (const review of recapReviews) review.recap_file = recapFiles.find(file => file.id === review.recap_file_id) || null;
  }

  const displayLayanan =
    reg.fee_sla_snapshot?.layanan_display ||
    reg.fee_sla_snapshot?.service_name ||
    reg.service_type?.name ||
    "Mushaf Al-Qur'an Standar Usmani";
  reg.layanan_display = displayLayanan;
  // Hasil verifikasi yang sudah disahkan Kepala, untuk penerbit: hanya checklist & konten mushaf, tanpa data internal.
  const resultDoc = await prisma.verificationDocument.findFirst({
    where: {
      registration_id: reg.id,
      document_type: { in: ['SURAT_HASIL_VERIFIKASI', 'SURAT_PEMBERITAHUAN_HASIL_VERIFIKASI'] },
      status: { in: ['APPROVED', 'SIGNING', 'SIGNED', 'EMAIL_QUEUED', 'SENT', 'EMAIL_FAILED', 'ISSUED'] },
    },
    orderBy: [{ approved_at: 'desc' }, { version: 'desc' }],
    select: { document_no: true, approved_at: true, content_snapshot: true },
  });
  const resultSnapshot = resultDoc?.content_snapshot || {};
  reg.verification_result = resultDoc ? {
    document_no: resultDoc.document_no,
    approved_at: resultDoc.approved_at,
    decision: resultSnapshot.decision || null,
    checklist: Array.isArray(resultSnapshot.checklist) ? resultSnapshot.checklist : [],
    mushaf_content_review: resultSnapshot.mushaf_content_review || null,
  } : null;
  // Alamat tujuan label pengiriman ke penerbit, otomatis dari data penerbit yang tersedia.
  reg.publisher_shipping_address = await resolvePublisherShippingAddress(reg);
  // Penerbit sudah "Ajukan ulang perbaikan" dan fisik belum diterima: kartu ajukan ulang & unggah berkas disembunyikan.
  reg.revision_resubmitted = reg.status === 'REVISION_REQUIRED' && await revisionResubmitted(prisma, reg.id);
  // Berkas perbaikan sudah dikirim pada putaran ini: form unggah perbaikan disembunyikan.
  reg.revision_file_uploaded = reg.status === 'REVISION_REQUIRED' && await revisionFileUploaded(prisma, reg.id);

  return reg;
};


export const addManuscriptFile = async (registrationId, data, user, req) => {
  const reg = await prisma.registration.findUnique({
    where: { id: registrationId },
  });

  if (!reg) {
    const error = new Error('Pengajuan tidak ditemukan.');
    error.statusCode = 404;
    throw error;
  }

  if (
    user.roles.includes('PENERBIT') &&
    !user.roles.includes('SUPERADMIN') &&
    reg.publisher_id !== user.publisherId
  ) {
    const error = new Error('Akses ditolak. Anda tidak memiliki izin untuk pengajuan ini.');
    error.statusCode = 403;
    throw error;
  }

  const manuscript = await prisma.$transaction(async tx => {
    const current = await lockRegistration(tx, registrationId);
    await assertManuscriptAccess(current, user, true, tx);
    if (current.status === 'REVISION_REQUIRED' && await revisionFileUploaded(tx, registrationId)) {
      fail(409, 'Berkas perbaikan sudah dikirim. Berkas perbaikan hanya dapat diunggah satu kali.');
    }
    const file = await ownedFile(tx, data.file_id, user);
    if (data.manuscript_id) {
      const manuscriptRecord = await tx.manuscript.findFirst({
        where: {
          id: data.manuscript_id,
          registration_id: registrationId,
        },
      });
      if (!manuscriptRecord) {
        const error = new Error('Naskah tidak ditemukan pada pengajuan ini.');
        error.statusCode = 404;
        throw error;
      }
    }
    const manuscriptType = data.type === 'SAMPLE_PAGE' ? 'SAMPLE_PAGE_1_5' : data.type;
    const last = await tx.manuscriptFile.findFirst({ where: { registration_id: registrationId, type: manuscriptType }, orderBy: { version: 'desc' } });
    const created = await tx.manuscriptFile.create({
      data: {
        registration_id: registrationId,
        manuscript_id: data.manuscript_id || null,
        type: manuscriptType,
        file_id: data.file_id,
        version: (last?.version || 0) + 1,
        checksum: file.checksum,
        file_size: file.file_size,
        mime_type: file.mime_type,
      },
    });
    await audit(tx, user, 'ADD_MANUSCRIPT_FILE', 'ManuscriptFile', created.id, created);
    return created;
  }, { isolationLevel: 'ReadCommitted' });

  return manuscript;
};

export const listManuscriptFiles = async (registrationId, user) => {
  const reg = await prisma.registration.findUnique({
    where: { id: registrationId },
  });

  if (!reg) {
    const error = new Error('Pengajuan tidak ditemukan.');
    error.statusCode = 404;
    throw error;
  }

  if (
    user.roles.includes('PENERBIT') &&
    !user.roles.includes('SUPERADMIN') &&
    reg.publisher_id !== user.publisherId
  ) {
    const error = new Error('Akses ditolak. Anda tidak memiliki izin untuk pengajuan ini.');
    error.statusCode = 403;
    throw error;
  }

  await assertManuscriptAccess(reg, user);
  return prisma.manuscriptFile.findMany({
    where: { registration_id: registrationId },
    orderBy: { created_at: 'desc' },
  });
};

export const deleteRegistration = async (id, user, req) => {
  const reg = await prisma.registration.findUnique({
    where: { id },
    include: { publisher: true },
  });

  if (!reg) {
    const error = new Error('Pengajuan tidak ditemukan.');
    error.statusCode = 404;
    throw error;
  }

  const isSuperadmin = user.roles.includes('SUPERADMIN');
  const isPublisher = user.roles.includes('PENERBIT');

  if (isPublisher && !isSuperadmin) {
    if (reg.publisher_id !== user.publisherId) {
      const error = new Error('Akses ditolak. Anda tidak memiliki izin untuk menghapus pengajuan ini.');
      error.statusCode = 403;
      throw error;
    }
    if (reg.status !== 'DRAFT') {
      const error = new Error('Hanya draf permohonan yang dapat dihapus. Permohonan yang telah disubmit ke LPMQ tidak dapat dihapus.');
      error.statusCode = 400;
      throw error;
    }
  } else if (!isSuperadmin) {
    const error = new Error('Akses ditolak. Anda tidak memiliki izin untuk menghapus pengajuan.');
    error.statusCode = 403;
    throw error;
  }

  await prisma.$transaction(async (tx) => {
    // Putuskan relasi sirkular pengajuan
    await tx.registration.updateMany({
      where: { previous_registration_id: id },
      data: { previous_registration_id: null },
    });

    await tx.auditLog.create({
      data: {
        actor_id: user.id,
        action: 'DELETE_REGISTRATION',
        subject_type: 'Registration',
        subject_id: id,
        before_json: {
          registration_no: reg.registration_no,
          title: reg.title,
          status: reg.status,
          publisher_id: reg.publisher_id,
        },
        after_json: null,
        ip_address: req?.ip || req?.headers?.['x-forwarded-for'] || req?.socket?.remoteAddress || null,
        user_agent: req?.headers?.['user-agent'] || null,
      },
    });

    await tx.registration.delete({
      where: { id },
    });
  });

  return {
    success: true,
    message: isPublisher && reg.status === 'DRAFT'
      ? 'Draf permohonan berhasil dihapus.'
      : 'Pengajuan pentashihan berhasil dihapus dari sistem.',
  };
};

export const generateReceiptPdf = async (id, user) => {
  const reg = await prisma.registration.findUnique({
    where: { id },
    include: {
      publisher: true,
      service_type: true,
      manuscripts: {
        include: {
          items: { include: { item: true } },
          variants: true,
        },
        orderBy: { seq_number: 'asc' },
      },
    },
  });

  if (!reg) {
    const error = new Error('Pengajuan tidak ditemukan.');
    error.statusCode = 404;
    throw error;
  }

  const isInternal = user.roles.some((r) =>
    ['SUPERADMIN', 'ADMIN_INTERNAL', 'VERIFIKATOR', 'DOKUMENTATOR', 'KEPALA_LPMQ'].includes(r)
  );
  if (!isInternal && reg.publisher_id !== user.publisherId) {
    const error = new Error('Akses ditolak. Anda tidak memiliki izin untuk mengunduh bukti permohonan ini.');
    error.statusCode = 403;
    throw error;
  }

  // Nama berkas asli yang diunggah penerbit untuk bagian "Informasi Dokumen Mushaf".
  const metaFileIds = ['surat_permohonan_file_id', 'cover_file_id', 'contoh_halaman_file_id', 'bukti_tashih_internal_file_id']
    .map((key) => reg.foreign_metadata?.[key]).filter((value) => typeof value === 'string' && value);
  const storedFiles = metaFileIds.length
    ? await prisma.storedFile.findMany({ where: { id: { in: metaFileIds } }, select: { id: true, file_name: true } })
    : [];
  reg.uploaded_files = Object.fromEntries(storedFiles.map((file) => [file.id, file]));

  const buffer = await renderRegistrationReceiptPdf(reg);
  const safeRegNo = (reg.registration_no || id).replace(/[^a-zA-Z0-9_-]/g, '-');
  const filename = `Tanda-Terima-${safeRegNo}.pdf`;

  return { buffer, filename };
};

export const generateShippingLabelPdf = async (id, user, options = {}) => {
  const reg = await prisma.registration.findUnique({
    where: { id },
    include: {
      publisher: true,
      service_type: { include: { category: true } },
      physical_master_intake: true,
    },
  });

  if (!reg) {
    const error = new Error('Pengajuan tidak ditemukan.');
    error.statusCode = 404;
    throw error;
  }

  const isInternal = user.roles.some((r) =>
    ['SUPERADMIN', 'ADMIN_INTERNAL', 'VERIFIKATOR', 'DOKUMENTATOR', 'KEPALA_LPMQ', 'DISTRIBUTOR'].includes(r)
  );
  if (!isInternal && reg.publisher_id !== user.publisherId) {
    const error = new Error('Akses ditolak. Anda tidak memiliki izin untuk mengunduh label pengiriman ini.');
    error.statusCode = 403;
    throw error;
  }

  // Catat metadata unduh label pengiriman untuk validasi U-09
  try {
    const existingMeta =
      typeof reg.foreign_metadata === 'object' && reg.foreign_metadata !== null
        ? reg.foreign_metadata
        : typeof reg.foreign_metadata === 'string'
        ? JSON.parse(reg.foreign_metadata || '{}')
        : {};

    if (!existingMeta.shipping_label_downloaded_at) {
      await prisma.registration.update({
        where: { id },
        data: {
          foreign_metadata: {
            ...existingMeta,
            shipping_label_downloaded_at: new Date().toISOString(),
          },
        },
      });
    }
  } catch (err) {
    // Non-blocking metadata recording
  }

  const lastRevLetter = await prisma.officialDocument.findFirst({
    where: { registration_id: id, document_type: 'REVISION_RETURN_LETTER' },
    orderBy: { created_at: 'desc' },
  });
  const revisionKind = lastRevLetter?.content_snapshot?.revision_kind || reg.revision_kind;
  const revisionRound = lastRevLetter?.content_snapshot?.revision_round || reg.revision_round || (lastRevLetter ? 1 : 0);
  const detectedVariant = (options.variant || (revisionKind === 'NASKAH_DUMI' ? 'dumi' : (reg.status === 'REVISION_REQUIRED' || lastRevLetter ? 'perbaikan' : 'perdana'))).toString().toLowerCase();

  // Label arah LPMQ -> penerbit tidak berguna tanpa alamat tujuan. Alamat diambil otomatis
  // dari data penerbit; petugas hanya mengisi/menyesuaikannya dari dialog bila perlu.
  const addressOverride = typeof options.publisherAddress === 'string' ? options.publisherAddress.trim() : '';
  // Staf LPMQ memulangkan naskah perbaikan/dumi ke penerbit; penerbit sendiri mengirimnya ke LPMQ.
  const isOutgoingToPublisher = isInternal && (detectedVariant === 'dumi' || detectedVariant === 'perbaikan');
  const storedAddress = (await resolvePublisherShippingAddress(reg)).address;
  if (isOutgoingToPublisher && !storedAddress && !addressOverride) {
    const error = new Error('Alamat penerbit belum terdata. Isi alamat tujuan terlebih dahulu sebelum mengunduh label pengiriman.');
    error.statusCode = 422;
    error.code = 'PUBLISHER_ADDRESS_REQUIRED';
    throw error;
  }

  const buffer = await renderShippingLabelPdf(reg, { ...options, publisherAddress: addressOverride || storedAddress, variant: detectedVariant, revisionRound, revisionKind, toPublisher: isOutgoingToPublisher });
  const safeRegNo = (reg.registration_no || id).replace(/[^a-zA-Z0-9_-]/g, '-');
  const variantPrefix = detectedVariant === 'eksemplar' ? 'Label-Pengiriman-Eksemplar'
    : detectedVariant === 'dumi' ? 'Label-Pengiriman-Dumi' : (detectedVariant === 'perbaikan' ? 'Label-Pengiriman-Perbaikan' : 'Label-Pengiriman');
  const roundSuffix = (detectedVariant === 'dumi' || detectedVariant === 'perbaikan') && revisionRound ? `-Iterasi-${revisionRound}` : '';
  const filename = `${variantPrefix}-${safeRegNo}${roundSuffix}.pdf`;

  return { buffer, filename };
};

export default {
  createDraft,
  submitRegistration,
  dispatchPhysical,
  uploadPublisherRevisionRecap,
  transitionStatus,
  listRegistrations,
  getDetail,
  addManuscriptFile,
  listManuscriptFiles,
  deleteRegistration,
  generateReceiptPdf,
  generateShippingLabelPdf,
  TRANSITION_POLICY,
  SLA_INITIAL_CAP_DAYS,
  calculateManuscriptTarifAndSla,
  calculateRegistrationTarifAndSla,
  sanitizeManuscriptMetadata,
  stripHtmlAndScripts,
};
