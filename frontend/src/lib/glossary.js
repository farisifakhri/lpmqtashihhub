/**
 * Glosarium & Formatters Istilah Resmi Layanan Pentashihan Mushaf Al-Qur'an (LPMQ)
 * Acuan: Glosarium Narasi Resmi Kemenag RI, SOP Pentashihan Mushaf Al-Qur'an,
 * dan Dokumen Standar Terminologi Antarmuka Pengguna LPMQ.
 *
 * Modul ini menghilangkan "bahasa sistem" (raw database enum / istilah teknis asing)
 * dari antarmuka pengguna dan memastikan konsistensi istilah di seluruh aplikasi.
 */

// 1. Kamus Dokumen Resmi Kedinasan
export const DOCUMENT_TYPE_LABELS = {
  SURAT_PERMOHONAN: 'Surat Permohonan Tanda Tashih',
  NOTA_DINAS_VERIFIKASI: 'Disposisi / Nota Dinas Verifikasi',
  SURAT_HASIL_VERIFIKASI: 'Surat Hasil Verifikasi Berkas & Naskah',
  SURAT_PEMBERITAHUAN_HASIL_VERIFIKASI: 'Surat Pemberitahuan Hasil Verifikasi',
  BERITA_ACARA_VERIFIKASI: 'Berita Acara Verifikasi Berkas',
  BERITA_ACARA_TASHIH: 'Berita Acara Pentashihan',
  SURAT_TANDA_TASHIH: 'Surat Tanda Tashih (STT)',
  REVISION_RETURN_LETTER: 'Surat Hasil Sidang Perbaikan',
  DUMMY_RESULT_LETTER: 'Surat Penerbitan Surat Tanda Tashih',
  DECREE_OF_ASSIGNMENT: 'Surat Penugasan Tim Pentashih',
  SURAT_TUGAS: 'Surat Tugas Verifikasi',
  TANDA_TERIMA_FISIK: 'Tanda Terima Master Fisik',
  BUKTI_PERMOHONAN: 'Tanda Terima Permohonan',
  KWITANSI_PNBP: 'Bukti Setor PNBP SIMPONI',
};

// 2. Kamus Status Dokumen Resmi
export const DOCUMENT_STATUS_LABELS = {
  DRAFT: 'Draf Dokumen',
  PENDING_APPROVAL: 'Menunggu Persetujuan',
  SUBMITTED: 'Diajukan',
  IN_REVIEW: 'Sedang Ditinjau',
  APPROVED: 'Disetujui',
  SIGNING: 'Proses Tanda Tangan',
  SIGNED: 'Ditandatangani',
  ISSUED: 'Resmi Diterbitkan',
  ARCHIVED: 'Diarsipkan',
  SUPERSEDED: 'Digantikan Versi Baru',
  REVOKED: 'Dicabut',
  REJECTED: 'Ditolak',
  VALID: 'Sah & Berlaku',
  EXPIRED: 'Kedaluwarsa',
  // Status pengiriman surat hasil verifikasi ke penerbit
  RETURNED: 'Dikembalikan',
  EMAIL_QUEUED: 'Sedang Dikirim ke Penerbit',
  SENT: 'Terkirim ke Penerbit',
  EMAIL_FAILED: 'Gagal Terkirim ke Penerbit',
};

// 3. Kamus Status Permohonan / Naskah
export const REGISTRATION_STATUS_LABELS = {
  DRAFT: 'Draf Permohonan',
  READY_FOR_VERIFICATION: 'Menunggu Penugasan Verifikator',
  VERIFICATION_ASSIGNED: 'Verifikator Ditugaskan',
  IN_VERIFICATION: 'Sedang Diverifikasi',
  REVISION_REQUIRED: 'Perlu Perbaikan Berkas',
  REJECTED: 'Naskah Ditolak',
  WAITING_VERIFICATION_APPROVAL: 'Menunggu Persetujuan Kepala',
  VERIFICATION_APPROVED: 'Siap Dikirim',
  AWAITING_PAYMENT: 'Menunggu Pembayaran PNBP',
  PAYMENT_VERIFICATION: 'Verifikasi Pembayaran',
  WAITING_DISTRIBUTOR_RECEIPT: 'Menunggu Konfirmasi Distributor',
  PHYSICAL_HANDOVER_CORRECTION_REQUIRED: 'Perlu Koreksi Master Fisik',
  WAITING_DISTRIBUTION: 'Siap Penugasan Tim Sidang',
  TASHIH_IN_PROGRESS: 'Sidang Tashih Berjalan',
  READY_FOR_STT: 'Siap Penetapan STT',
  STT_ISSUED: 'STT Ditetapkan',
  DOCUMENTATION: 'Pemberkasan Dokumentasi',
  DOCUMENTATION_IN_PROGRESS: 'Pemberkasan Dokumentasi',
  COMPLETED: 'Selesai (Surat Terbit)',
  CANCELLED: 'Dibatalkan',
};

// 4. Kamus Status Serah-Terima Fisik (BAST)
export const HANDOVER_STATUS_LABELS = {
  PENDING: 'Menunggu Konfirmasi Serah-Terima',
  CONFIRMED: 'Dikonfirmasi / Selesai',
  RETURNED: 'Perlu Perbaikan Fisik',
  CANCELLED: 'Dibatalkan',
};

// 5. Kamus Jenis Revisi & Siklus Naskah
export const REVISION_KIND_LABELS = {
  NASKAH_PERBAIKAN: 'Naskah Perbaikan',
  NASKAH_DUMI: 'Naskah Dumi (Pra-Cetak)',
};

// 6. Kamus Tahap Sidang Tashih (Stage)
export const STAGE_LABELS = {
  INITIAL: 'Tashih Tahap Awal',
  REVISION: 'Tashih Tahap Perbaikan',
  DUMMY: 'Tashih Tahap Dumi (Pra-Cetak)',
};

// Kondisi master fisik (penerimaan & serah terima); sama dengan CONDITION_LABELS di PDF tanda terima dan BAST.
export const PHYSICAL_CONDITION_LABELS = {
  BAIK: 'Baik & lengkap',
  LENGKAP: 'Lengkap',
  LENGKAP_CATATAN: 'Ada catatan',
  CUKUP: 'Cukup, dapat disidangkan',
  CACAT: 'Cacat / buram',
};

// 7. Kamus Cakupan Rekap Koreksi Pentashih
export const RECAP_SCOPE_LABELS = {
  TEAM: 'Mewakili Tim (Kolektif)',
  SELF: 'Perorangan (Mandiri)',
};

// 8. Kamus Ekspedisi / Metode Penyerahan
export const COURIER_LABELS = {
  LOKET_LPMQ: 'Serah Langsung ke Kantor LPMQ',
  POS_INDONESIA: 'Pos Indonesia',
  JNE: 'JNE Express',
  TIKI: 'TIKI',
  SICEPAT: 'SiCepat Ekspres',
  JNT: 'J&T Express',
  ANTERAJA: 'Anteraja',
  LAINNYA: 'Ekspedisi Lainnya',
  OTHER: 'Ekspedisi Lainnya',
};

// 9. Kamus Jenis Berkas Unggahan
export const FILE_TYPE_LABELS = {
  COVER: 'Sampul / Cover Naskah',
  SAMPLE_PAGE_1_5: 'Sampel Halaman Naskah (Hal 1–3)',
  FULL_MANUSCRIPT: 'Naskah Lengkap Digital (PDF)',
  SURAT_PERMOHONAN: 'Surat Permohonan Resmi',
  SURAT_TUGAS: 'Surat Tugas / Kuasa',
  AKTA_NOTARIS: 'Akta Notaris & SK Kemenkumham',
  NIB: 'Nomor Induk Berusaha (NIB)',
  NPWP: 'NPWP Perusahaan',
  RECAP_FILE: 'Berkas Rekapitulasi Koreksi Sidang',
  REVISION_RECAP: 'Berkas Rekap Perbaikan Penerbit',
  BUKTI_BAYAR: 'Bukti Setor Bayar PNBP (NTPN)',
  DUMMY_MANUSCRIPT: 'Naskah Dumi Fisik Pra-Cetak',
};

// 10. Kamus Peran Pengguna (Role)
export const ROLE_LABELS = {
  SUPERADMIN: 'Super Admin',
  ADMIN_INTERNAL: 'Helper Admin',
  VERIFIKATOR: 'Verifikator Dokumen',
  VERIFICATOR: 'Verifikator Dokumen',
  DISTRIBUTOR: 'Koordinator Distribusi',
  PENTASHIH: 'Pentashih Naskah',
  TASHIH_MEMBER: 'Pentashih Naskah',
  DOKUMENTATOR: 'Administrator Dokumen',
  DOCUMENTATOR: 'Administrator Dokumen',
  KEPALA_LPMQ: 'Kepala LPMQ',
  PEMARAF: 'Pemaraf',
  HEAD_OF_LPMQ: 'Kepala LPMQ',
  PENERBIT: 'Penerbit Terverifikasi',
  PUBLISHER: 'Penerbit Terverifikasi',
};

// 11. Kamus Status Akun / Pengguna
export const USER_STATUS_LABELS = {
  ACTIVE: 'Aktif',
  INACTIVE: 'Nonaktif',
  SUSPENDED: 'Ditangguhkan',
  PENDING: 'Menunggu Verifikasi',
  VERIFIED: 'Terverifikasi',
  REJECTED: 'Ditolak',
};

// 12. Helper Functions dengan Fallback Manusiawi

/**
 * Format jenis dokumen resmi ke teks bahasa Indonesia yang ramah pengguna.
 */
const SIDANG_STAGE_LETTER = { INITIAL: 'Surat Hasil Sidang Naskah Awal', REVISION: 'Surat Hasil Sidang Perbaikan', DUMMY: 'Surat Hasil Sidang Dumi' };

// Judul surat hasil sidang mengikuti tahap sidang yang baru selesai (content_snapshot.sidang_stage).
// snapshot boleh berupa content_snapshot surat atau string revision_kind (pemanggil lama).
export function formatDocumentType(type, snapshot) {
  if (!type) return '-';
  if (type === 'REVISION_RETURN_LETTER') {
    const snap = typeof snapshot === 'string' ? { revision_kind: snapshot } : (snapshot || {});
    // shortcut: surat lama tanpa sidang_stage; surat ke-1 yang meminta dumi dianggap hasil sidang naskah awal (salah untuk permohonan perpanjangan lama).
    const stage = snap.sidang_stage
      || (snap.revision_kind === 'NASKAH_DUMI' ? (Number(snap.revision_round) === 1 ? 'INITIAL' : 'DUMMY') : null);
    if (SIDANG_STAGE_LETTER[stage]) return SIDANG_STAGE_LETTER[stage];
  }
  return DOCUMENT_TYPE_LABELS[type] || String(type).replace(/_/g, ' ');
}

/**
 * Format status dokumen ke label bahasa Indonesia.
 */
export function formatDocumentStatus(status) {
  if (!status) return '-';
  return DOCUMENT_STATUS_LABELS[status] || String(status).replace(/_/g, ' ');
}

/**
 * Format status registrasi / naskah ke label bahasa Indonesia resmi.
 */
export function formatRegistrationStatus(status) {
  if (!status) return 'Proses Verifikasi';
  return REGISTRATION_STATUS_LABELS[status] || String(status).replace(/_/g, ' ');
}

/**
 * Format status serah terima fisik (BAST) ke label bahasa Indonesia.
 */
export function formatHandoverStatus(status) {
  if (!status) return '-';
  return HANDOVER_STATUS_LABELS[status] || String(status).replace(/_/g, ' ');
}

/**
 * Format jenis revisi naskah (Perbaikan vs Dumi).
 */
export function formatRevisionKind(kind) {
  if (!kind) return '-';
  return REVISION_KIND_LABELS[kind] || String(kind).replace(/_/g, ' ');
}

/**
 * Format tahapan sidang pentashihan.
 */
export function formatStage(stage) {
  if (!stage) return 'Tashih Awal';
  return STAGE_LABELS[stage] || String(stage).replace(/_/g, ' ');
}

/**
 * Format kondisi master fisik mushaf.
 */
export function formatPhysicalCondition(condition) {
  if (!condition) return '-';
  return PHYSICAL_CONDITION_LABELS[condition] || condition;
}

/**
 * Format cakupan rekap koreksi pentashih.
 */
export function formatRecapScope(scope) {
  if (!scope) return 'Mandiri';
  return RECAP_SCOPE_LABELS[scope] || String(scope).replace(/_/g, ' ');
}

/**
 * Format ekspedisi pengiriman ke teks bahasa Indonesia.
 */
export function formatCourier(courier) {
  if (!courier) return '-';
  return COURIER_LABELS[courier] || String(courier).replace(/_/g, ' ');
}

/**
 * Format jenis berkas yang diunggah.
 */
export function formatFileType(type) {
  if (!type) return 'Berkas';
  return FILE_TYPE_LABELS[type] || String(type).replace(/_/g, ' ');
}

/**
 * Format peran pengguna.
 */
export function formatRole(role) {
  if (!role) return 'Petugas';
  return ROLE_LABELS[role] || String(role).replace(/_/g, ' ');
}

/**
 * Format status akun pengguna / verifikasi penerbit.
 */
export function formatUserStatus(status) {
  if (!status) return '-';
  return USER_STATUS_LABELS[status] || String(status).replace(/_/g, ' ');
}


// Label layanan yang konsisten di semua halaman: hasil kalkulasi (mis. "Al-Qur'an 30 Juz (+ Qiraat)") lebih dulu,
// lalu nama jenis layanan saat pengajuan.
export const layananLabel = (reg, fallback = '-') =>
  reg?.fee_sla_snapshot?.layanan_display || reg?.fee_sla_snapshot?.service_name || reg?.service_type?.name || fallback;
