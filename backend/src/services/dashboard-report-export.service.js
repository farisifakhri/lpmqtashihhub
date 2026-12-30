import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import { finished } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import {
  listDummyAssignments,
  listInitialAssignments,
  listOfficialDocuments,
  listPaymentRecords,
  listPentashihAssignments,
  listPentashihPerformance,
  listPhysicalExemplarReceipts,
  listPublisherRegistrations,
  listSttRecap,
  listRegistrations,
  listRevisionAssignments,
  listVerificationAssignments,
  getSlaDashboardFullReport,
} from './dashboard-report.service.js';
import {
  listCoachingActivities,
  listCoachingMaterials,
  listCoachingParticipants,
  listSupervisionActivities,
  listSupervisionFindings,
  listSupervisionInspections,
  listSupervisionInventory,
  listSupervisionSanctions,
} from './supervision-report.service.js';
import { listMyActivityRows, listMyTashihRows } from './tashih-recap.service.js';
import { fail, requireRole } from './workflow-utils.js';
import { drawRtlWords, pegonFontPath, wrapRtlLines } from './stt-pegon-pdf.service.js';

const REPORT_ROLES = ['ADMIN_INTERNAL', 'KEPALA_LPMQ', 'SUPERADMIN'];
const EXPORT_PAGE_SIZE = 100;
const TIME_ZONE = 'Asia/Jakarta';
const INSTITUTION = "Lajnah Pentashihan Mushaf Al-Qur'an";
const PDF_UNICODE_FONT = 'LpmqUnicode';
const PDF_UNICODE_FONT_PATH = fileURLToPath(new URL('../../assets/fonts/DejaVuSans.ttf', import.meta.url));
const PDF_PEGON_FONT = 'Pegon';
const PDF_PEGON_FONT_SIZE = 10; // huruf Arab terlalu kecil dibaca pada 7pt
const PDF_PEGON_LINE_HEIGHT = 15;
const GREEN_DARK = '#1A3017';
const GREEN_BRAND = '#60960A';
const GREEN_LIGHT = '#F2F8E9';
const GREEN_BORDER = '#C8D9B3';
const GOLD_ACCENT = '#D5B85A';

const STATUS_LABELS = {
  DIAJUKAN: 'Diajukan',
  PERLU_PERBAIKAN: 'Perlu perbaikan',
  DISETUJUI: 'Disetujui',
  DITOLAK: 'Ditolak',
  DRAFT: 'Draf',
  READY_FOR_VERIFICATION: 'Siap diverifikasi',
  VERIFICATION_ASSIGNED: 'Menunggu verifikator',
  IN_VERIFICATION: 'Sedang diverifikasi',
  REVISION_REQUIRED: 'Perlu perbaikan',
  REJECTED: 'Naskah ditolak',
  WAITING_VERIFICATION_APPROVAL: 'Menunggu persetujuan',
  VERIFICATION_APPROVED: 'Verifikasi disetujui',
  AWAITING_PAYMENT: 'Menunggu pembayaran',
  PAYMENT_VERIFICATION: 'Verifikasi pembayaran',
  WAITING_DISTRIBUTOR_RECEIPT: 'Menunggu serah terima',
  WAITING_DISTRIBUTION: 'Menunggu distribusi',
  TASHIH_IN_PROGRESS: 'Proses pentashihan',
  READY_FOR_STT: 'Siap diterbitkan',
  STT_ISSUED: 'STT diterbitkan',
  DOCUMENTATION_IN_PROGRESS: 'Dokumentasi berlangsung',
  COMPLETED: 'Selesai',
  CANCELLED: 'Dibatalkan',
  PHYSICAL_HANDOVER_CORRECTION_REQUIRED: 'Perlu koreksi serah terima',
  ASSIGNED: 'Ditugaskan',
  IN_PROGRESS: 'Sedang diproses',
  WAITING_APPROVAL: 'Menunggu persetujuan',
  WAITING_SIGNATURE: 'Menunggu tanda tangan',
  READY_TO_SEND: 'Siap dikirim',
  REVOKED: 'Dicabut',
  UNPAID: 'Belum dibayar',
  PAID: 'Sudah dibayar',
  VERIFIED: 'Terverifikasi',
  EXPIRED: 'Kedaluwarsa',
  OVERDUE: 'Terlambat',
  PASSED: 'Lulus',
  REJECTED: 'Ditolak',
  SIGNED: 'Ditandatangani',
  ISSUED: 'Diterbitkan',
  RECEIVED: 'Diterima',
  PENDING: 'Menunggu pemeriksaan',
  WAIVED: 'Dikecualikan',
  NOT_APPLICABLE: 'Tidak berlaku',
  INITIAL: 'Naskah awal',
  REVISION: 'Naskah perbaikan',
  DUMMY: 'Naskah dumi',
  CORRECTION: 'Perbaikan naskah',
  PEMBINAAN: 'Pembinaan',
  PENGAWASAN: 'Pengawasan',
  KETUA: 'Ketua',
  ANGGOTA: 'Anggota',
  DIKEMBALIKAN: 'Dikembalikan',
  BERLANGSUNG: 'Berlangsung',
  MENUNGGU_LAPORAN: 'Menunggu laporan',
  SELESAI: 'Selesai',
  DRAF: 'Draf',
  DIBATALKAN: 'Dibatalkan',
  PEMBINAAN_PENTASHIHAN: 'Pembinaan pentashihan',
  PELAKU_USAHA: 'Pembinaan pelaku usaha',
  PENGGUNA: 'Pembinaan pengguna',
  BIMBINGAN: 'Bimbingan prosedur dan materi',
  LURING: 'Luring',
  DARING: 'Daring',
  HIBRIDA: 'Hibrida',
  WILAYAH: 'Wilayah',
  REGIONAL: 'Regional',
  NASIONAL: 'Nasional',
  DIUNDANG: 'Belum konfirmasi',
  KONFIRMASI: 'Konfirmasi hadir',
  BERHALANGAN: 'Berhalangan',
  HADIR: 'Hadir',
  TIDAK_HADIR: 'Tidak hadir',
  USULAN: 'Usulan',
  BERLAKU: 'Berlaku',
  DITARIK: 'Ditarik',
  PENTASHIHAN: 'Pentashihan',
  PENERBITAN_PENCETAKAN: 'Penerbitan dan pencetakan',
  PEREDARAN: 'Peredaran',
  DALAM_NEGERI: 'Dalam negeri',
  LUAR_NEGERI: 'Luar negeri',
  DIGITAL: 'Digital',
  BARU: 'Baru',
  TERVERIFIKASI: 'Terverifikasi',
  MENUNGGU_PENERBIT: 'Menunggu penerbit',
  DIPERIKSA_ULANG: 'Diperiksa ulang',
  DITUTUP: 'Ditutup',
  KRITIS: 'Kritis',
  MAYOR: 'Mayor',
  MINOR: 'Minor',
  MENUNGGU: 'Menunggu keputusan',
  TEGURAN: 'Teguran',
  PERINGATAN: 'Peringatan',
  PENARIKAN_LARANGAN_EDAR: 'Penarikan dan pelarangan edar',
  PENCABUTAN_IZIN: 'Pencabutan STT atau Surat Izin Edar',
};

const column = (key, label, type = 'text') => ({ key, label, type });
const assignmentStatuses = ['ASSIGNED', 'IN_PROGRESS', 'COMPLETED', 'OVERDUE', 'REVOKED'];

const reports = {
  'publisher-registrations': {
    title: 'Pendaftaran Penerbit',
    fileSlug: 'laporan-pendaftaran-penerbit',
    statuses: ['DIAJUKAN', 'PERLU_PERBAIKAN', 'DISETUJUI', 'DITOLAK'],
    loader: listPublisherRegistrations,
    sections: [{ title: 'Detail Data', columns: [
      column('registration_code', 'Kode pendaftaran'),
      column('publisher_name', 'Nama penerbit'),
      column('created_at', 'Tanggal pendaftaran', 'date'),
      column('status', 'Status', 'status'),
      column('decided_at', 'Keputusan terakhir', 'date'),
      column('decided_by_name', 'Petugas pemeriksa'),
    ] }],
  },
  registrations: {
    title: 'Permohonan Surat Tanda Tashih (STT)',
    fileSlug: 'laporan-permohonan-stt',
    statuses: [
      'DRAFT', 'READY_FOR_VERIFICATION', 'VERIFICATION_ASSIGNED', 'IN_VERIFICATION',
      'REVISION_REQUIRED', 'WAITING_VERIFICATION_APPROVAL', 'VERIFICATION_APPROVED',
      'AWAITING_PAYMENT', 'PAYMENT_VERIFICATION', 'WAITING_DISTRIBUTOR_RECEIPT',
      'WAITING_DISTRIBUTION', 'TASHIH_IN_PROGRESS', 'READY_FOR_STT', 'STT_ISSUED',
      'DOCUMENTATION_IN_PROGRESS', 'COMPLETED', 'CANCELLED',
      'PHYSICAL_HANDOVER_CORRECTION_REQUIRED',
    ],
    loader: listRegistrations,
    sections: [{ title: 'Detail Data', columns: [
      column('registration_no', 'Kode registrasi'),
      column('publisher_name', 'Nama penerbit'),
      column('service_type', 'Jenis layanan'),
      column('manuscript_count', 'Jumlah mushaf', 'number'),
      column('created_at', 'Tanggal pengajuan', 'date'),
      column('status', 'Status/tahapan', 'status'),
      column('last_status_changed_at', 'Perubahan status terakhir', 'date'),
    ] }],
  },
  'verification-assignments': {
    title: 'Verifikasi Naskah',
    fileSlug: 'laporan-verifikasi-naskah',
    statuses: ['ASSIGNED', 'IN_PROGRESS', 'WAITING_APPROVAL', 'WAITING_SIGNATURE', 'READY_TO_SEND', 'COMPLETED', 'REVOKED'],
    loader: listVerificationAssignments,
    sections: [{ title: 'Detail Data', columns: [
      column('registration_no', 'Kode registrasi'),
      column('publisher_name', 'Nama penerbit'),
      column('verifier_name', 'Nama verifikator'),
      column('assigned_at', 'Tanggal penugasan', 'date'),
      column('started_at', 'Mulai verifikasi', 'date'),
      column('review_submitted_at', 'Hasil dikirim', 'date'),
      column('completed_at', 'Penyelesaian', 'date'),
      column('decision', 'Hasil verifikasi', 'status'),
      column('status', 'Status penugasan', 'status'),
    ] }],
  },
  payments: {
    title: 'Pembayaran PNBP',
    fileSlug: 'laporan-pembayaran-pnbp',
    statuses: ['UNPAID', 'PAID', 'VERIFIED', 'EXPIRED', 'CANCELLED'],
    loader: listPaymentRecords,
    sections: [{ title: 'Detail Data', columns: [
      column('registration_no', 'Kode registrasi'),
      column('publisher_name', 'Nama penerbit'),
      column('billing_no', 'Nomor tagihan'),
      column('amount', 'Nominal tagihan', 'currency'),
      column('paid_at', 'Tanggal pembayaran', 'date'),
      column('verified_at', 'Tanggal verifikasi', 'date'),
      column('status', 'Status pembayaran', 'status'),
      column('rejection_reason', 'Catatan pengembalian'),
    ] }],
  },
  'assignments-initial': {
    title: 'Sidang Naskah Awal',
    fileSlug: 'laporan-sidang-awal',
    statuses: assignmentStatuses,
    loader: listInitialAssignments,
    sections: [{ title: 'Detail Data', columns: [
      column('registration_no', 'Kode registrasi'),
      column('publisher_name', 'Nama penerbit'),
      column('pentashih_name', 'Nama pentashih'),
      column('team_name', 'Tim'),
      column('assigned_at', 'Tanggal penugasan', 'date'),
      column('review_completed_at', 'Penyelesaian review', 'date'),
      column('status', 'Status penugasan', 'status'),
      column('review_result', 'Hasil review', 'status'),
    ] }],
  },
  'assignments-revision': {
    title: 'Sidang Naskah Perbaikan',
    fileSlug: 'laporan-sidang-revisi',
    statuses: assignmentStatuses,
    loader: listRevisionAssignments,
    sections: [{ title: 'Detail Data', columns: [
      column('registration_no', 'Kode registrasi'),
      column('publisher_name', 'Nama penerbit'),
      column('pentashih_name', 'Nama pentashih'),
      column('revision_round', 'Iterasi', 'number'),
      column('revision_kind', 'Jenis perbaikan', 'status'),
      column('revision_requested_at', 'Permintaan perbaikan', 'date'),
      column('resubmitted_at', 'Pengiriman ulang', 'date'),
      column('review_completed_at', 'Penyelesaian review', 'date'),
      column('status', 'Status penugasan', 'status'),
      column('review_result', 'Hasil review', 'status'),
    ] }],
  },
  'assignments-dummy': {
    title: 'Sidang Naskah Dumi',
    fileSlug: 'laporan-sidang-dumi',
    statuses: assignmentStatuses,
    loader: listDummyAssignments,
    sections: [{ title: 'Detail Data', columns: [
      column('registration_no', 'Kode registrasi'),
      column('publisher_name', 'Nama penerbit'),
      column('pentashih_name', 'Nama pentashih'),
      column('team_name', 'Tim'),
      column('assigned_at', 'Tanggal penugasan', 'date'),
      column('review_completed_at', 'Penyelesaian review', 'date'),
      column('status', 'Status penugasan', 'status'),
      column('review_result', 'Hasil review', 'status'),
      column('review_notes', 'Catatan review'),
    ] }],
  },
  'pentashih-performance': {
    title: 'Kinerja Pentashih',
    fileSlug: 'laporan-kinerja-pentashih',
    statuses: assignmentStatuses,
    sections: [
      {
        title: 'Ringkasan Kinerja Pentashih',
        loader: listPentashihPerformance,
        columns: [
          column('pentashih_name', 'Nama pentashih'),
          column('total', 'Jumlah penugasan', 'number'),
          column('assigned', 'Ditugaskan', 'number'),
          column('in_progress', 'Sedang diproses', 'number'),
          column('completed', 'Selesai', 'number'),
          column('overdue', 'Terlambat', 'number'),
          column('revoked', 'Dicabut', 'number'),
          column('individual_review_count', 'Review individual', 'number'),
        ],
      },
      {
        title: 'Detail Penugasan Pentashih',
        loader: listPentashihAssignments,
        columns: [
          column('pentashih_name', 'Nama pentashih'),
          column('registration_no', 'Kode registrasi'),
          column('publisher_name', 'Nama penerbit'),
          column('stage', 'Tahap', 'status'),
          column('team_name', 'Tim'),
          column('assigned_at', 'Tanggal penugasan', 'date'),
          column('review_completed_at', 'Penyelesaian review', 'date'),
          column('status', 'Status penugasan', 'status'),
          column('review_result', 'Hasil review', 'status'),
        ],
      },
    ],
  },
  'official-documents': {
    title: 'Penerbitan Surat Tanda Tashih (STT)',
    fileSlug: 'laporan-penerbitan-stt',
    statuses: ['DRAFT', 'SIGNED', 'ISSUED', 'REVOKED', 'EXPIRED'],
    loader: listOfficialDocuments,
    sections: [{ title: 'Detail Data', columns: [
      column('document_no', 'Nomor STT'),
      column('registration_no', 'Kode registrasi'),
      column('publisher_name', 'Nama penerbit'),
      column('version', 'Versi', 'number'),
      column('issued_at', 'Tanggal terbit', 'date'),
      column('valid_until', 'Masa berlaku', 'date'),
      column('status', 'Status dokumen', 'status'),
      column('signatories', 'Penanda tangan'),
    ] }],
  },
  'stt-recap': {
    title: 'Rekap Surat Tanda Tashih (STT)',
    fileSlug: 'laporan-rekap-stt',
    statuses: [],
    loader: listSttRecap,
    sections: [{ title: 'Detail Data', columns: [
      column('publisher_name', 'Nama penerbit'),
      column('registration_no', 'Nomor registrasi'),
      column('volume', 'Volume', 'number'),
      column('kode', 'Kode (Latin)'),
      column('jenis_mushaf_pegon', 'Jenis Mushaf (Pegon)', 'pegon'),
      column('penerbit_pegon', 'Nama Penerbit (Pegon)', 'pegon'),
      column('ukuran_pegon', 'Ukuran (Pegon)', 'pegon'),
      column('masehi_pegon', 'Tanggal Masehi (Pegon)', 'pegon'),
      column('hijri_pegon', 'Tanggal Hijriah (Pegon)', 'pegon'),
    ] }],
  },
  'physical-exemplar-receipts': {
    title: 'Penerimaan Lima Eksemplar Fisik',
    fileSlug: 'laporan-penerimaan-lima-eksemplar',
    statuses: ['PENDING', 'RECEIVED', 'WAIVED', 'NOT_APPLICABLE'],
    loader: listPhysicalExemplarReceipts,
    sections: [{ title: 'Detail Data', columns: [
      column('registration_no', 'Kode registrasi'),
      column('publisher_name', 'Nama penerbit'),
      column('quantity_actual', 'Jumlah dikonfirmasi', 'number'),
      column('checked_at', 'Tanggal konfirmasi', 'date'),
      column('checked_by_name', 'Petugas pemeriksa'),
      column('status', 'Status penerimaan', 'status'),
    ] }],
  },
  'coaching-activities': {
    title: 'Kegiatan Pembinaan',
    fileSlug: 'laporan-kegiatan-pembinaan',
    statuses: ['DRAF', 'DIAJUKAN', 'DIKEMBALIKAN', 'DISETUJUI', 'BERLANGSUNG', 'MENUNGGU_LAPORAN', 'SELESAI', 'DIBATALKAN'],
    loader: listCoachingActivities,
    sections: [{ title: 'Detail Kegiatan Pembinaan', columns: [
      column('activity_no', 'Nomor kegiatan'),
      column('title', 'Judul kegiatan'),
      column('coaching_type', 'Jenis pembinaan', 'status'),
      column('method', 'Metode', 'status'),
      column('scale', 'Skala', 'status'),
      column('province', 'Provinsi'),
      column('starts_on', 'Tanggal mulai', 'date'),
      column('ends_on', 'Tanggal selesai', 'date'),
      column('lead_name', 'Ketua tim'),
      column('participant_count', 'Jumlah peserta', 'number'),
      column('attended_count', 'Peserta hadir', 'number'),
      column('status', 'Status', 'status'),
    ] }],
  },
  'coaching-participants': {
    title: 'Peserta & Evaluasi Pembinaan',
    fileSlug: 'laporan-peserta-pembinaan',
    statuses: ['DIUNDANG', 'KONFIRMASI', 'BERHALANGAN', 'HADIR', 'TIDAK_HADIR'],
    loader: listCoachingParticipants,
    sections: [{ title: 'Detail Peserta Pembinaan', columns: [
      column('activity_no', 'Nomor kegiatan'),
      column('activity_title', 'Judul kegiatan'),
      column('participant_name', 'Nama peserta / penerbit'),
      column('participant_kind', 'Sasaran'),
      column('starts_on', 'Tanggal kegiatan', 'date'),
      column('attendance', 'Kehadiran', 'status'),
      column('pre_score', 'Nilai awal', 'number'),
      column('post_score', 'Nilai akhir', 'number'),
      column('score_delta', 'Selisih nilai', 'number'),
    ] }],
  },
  'coaching-materials': {
    title: 'Bank Materi Pembinaan',
    fileSlug: 'laporan-bank-materi-pembinaan',
    statuses: ['USULAN', 'BERLAKU', 'DITARIK'],
    loader: listCoachingMaterials,
    sections: [{ title: 'Daftar Materi Pembinaan', columns: [
      column('title', 'Judul materi'),
      column('version', 'Versi', 'number'),
      column('created_by_name', 'Pengunggah'),
      column('valid_from', 'Berlaku mulai', 'date'),
      column('valid_until', 'Berlaku sampai', 'date'),
      column('usage_count', 'Dipakai kegiatan', 'number'),
      column('status', 'Status', 'status'),
    ] }],
  },
  'supervision-activities': {
    title: 'Kegiatan Pengawasan Mushaf',
    fileSlug: 'laporan-kegiatan-pengawasan',
    statuses: ['DRAF', 'DIAJUKAN', 'DIKEMBALIKAN', 'DISETUJUI', 'BERLANGSUNG', 'MENUNGGU_LAPORAN', 'SELESAI', 'DIBATALKAN'],
    loader: listSupervisionActivities,
    sections: [{ title: 'Detail Kegiatan Pengawasan', columns: [
      column('activity_no', 'Nomor kegiatan'),
      column('title', 'Judul kegiatan'),
      column('object_type', 'Objek pengawasan', 'status'),
      column('scale', 'Skala', 'status'),
      column('province', 'Provinsi'),
      column('starts_on', 'Tanggal mulai', 'date'),
      column('ends_on', 'Tanggal selesai', 'date'),
      column('lead_name', 'Ketua tim'),
      column('inspection_count', 'Jumlah pemeriksaan', 'number'),
      column('status', 'Status', 'status'),
    ] }],
  },
  'supervision-inspections': {
    title: 'Pemeriksaan Lapangan Pengawasan',
    fileSlug: 'laporan-pemeriksaan-lapangan',
    statuses: [],
    loader: listSupervisionInspections,
    sections: [{ title: 'Detail Pemeriksaan Lapangan', columns: [
      column('activity_no', 'Nomor kegiatan'),
      column('mushaf_title', 'Judul mushaf'),
      column('publisher_name', 'Nama penerbit'),
      column('origin', 'Asal mushaf', 'status'),
      column('place', 'Lokasi pemeriksaan'),
      column('province', 'Provinsi'),
      column('inspector_name', 'Petugas pemeriksa'),
      column('inspected_at', 'Tanggal pemeriksaan', 'date'),
      column('finding_count', 'Jumlah temuan', 'number'),
    ] }],
  },
  'supervision-findings': {
    title: 'Temuan Pengawasan',
    fileSlug: 'laporan-temuan-pengawasan',
    statuses: ['BARU', 'TERVERIFIKASI', 'MENUNGGU_PENERBIT', 'DIPERIKSA_ULANG', 'DITUTUP'],
    loader: listSupervisionFindings,
    sections: [{ title: 'Detail Temuan Pengawasan', columns: [
      column('finding_no', 'Nomor temuan'),
      column('publisher_name', 'Nama penerbit'),
      column('mushaf_title', 'Judul mushaf'),
      column('error_type', 'Jenis temuan'),
      column('severity', 'Tingkat', 'status'),
      column('province', 'Provinsi'),
      column('created_at', 'Tanggal dicatat', 'date'),
      column('due_on', 'Tenggat penerbit', 'date'),
      column('no_response_label', 'Respons penerbit'),
      column('status', 'Status', 'status'),
    ] }],
  },
  'supervision-sanctions': {
    title: 'Rekomendasi Sanksi Pengawasan',
    fileSlug: 'laporan-rekomendasi-sanksi',
    statuses: ['MENUNGGU', 'DISETUJUI', 'DITOLAK'],
    loader: listSupervisionSanctions,
    sections: [{ title: 'Detail Rekomendasi Sanksi', columns: [
      column('finding_no', 'Nomor temuan'),
      column('publisher_name', 'Nama penerbit'),
      column('mushaf_title', 'Judul mushaf'),
      column('form', 'Bentuk sanksi', 'status'),
      column('proposed_by_name', 'Diusulkan oleh'),
      column('created_at', 'Tanggal usulan', 'date'),
      column('decision', 'Keputusan', 'status'),
      column('decided_by_name', 'Pemutus'),
      column('decided_at', 'Tanggal keputusan', 'date'),
    ] }],
  },
  'supervision-inventory': {
    title: 'Inventaris Mushaf Beredar',
    fileSlug: 'laporan-inventaris-mushaf',
    statuses: ['DALAM_NEGERI', 'LUAR_NEGERI', 'DIGITAL'],
    loader: listSupervisionInventory,
    sections: [{ title: 'Detail Inventaris Mushaf', columns: [
      column('title', 'Judul mushaf'),
      column('publisher_name', 'Nama penerbit'),
      column('origin', 'Asal mushaf', 'status'),
      column('stt_number', 'Nomor STT tertera'),
      column('print_year', 'Tahun cetak', 'number'),
      column('inspection_count', 'Diperiksa', 'number'),
      column('finding_count', 'Temuan', 'number'),
      column('created_at', 'Tanggal dicatat', 'date'),
    ] }],
  },
};

// Rekap milik pentashih sendiri; sengaja di luar `reports` agar tidak ikut daftar laporan pimpinan.
const myRecapReport = {
  title: 'Rekap Pelaporan Pentashih',
  fileSlug: 'rekap-pelaporan-pentashih',
  sections: [
    { title: 'Penugasan Sidang Pentashihan', sheetName: 'Penugasan Sidang', loader: listMyTashihRows, columns: [
      column('registration_no', 'Kode registrasi'),
      column('title', 'Judul mushaf'),
      column('publisher_name', 'Nama penerbit'),
      column('stage', 'Tahap', 'status'),
      column('iteration', 'Putaran', 'number'),
      column('juz', 'Juz'),
      column('juz_count', 'Jumlah juz', 'number'),
      column('assigned_at', 'Tanggal penugasan', 'date'),
      column('due_at', 'Batas waktu', 'date'),
      column('completed_at', 'Selesai telaah', 'date'),
      column('timeliness', 'Ketepatan'),
      column('status', 'Status', 'status'),
      column('result', 'Hasil', 'status'),
    ] },
    { title: 'Kegiatan Pembinaan dan Pengawasan', sheetName: 'Pembinaan & Pengawasan', loader: listMyActivityRows, columns: [
      column('activity_no', 'Nomor kegiatan'),
      column('kind', 'Jenis', 'status'),
      column('title', 'Judul kegiatan'),
      column('role', 'Peran', 'status'),
      column('starts_on', 'Mulai', 'date'),
      column('ends_on', 'Selesai', 'date'),
      column('status', 'Status', 'status'),
    ] },
  ],
};

const formatDate = (value) => {
  if (!value) return 'Belum tercatat';
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) return 'Tidak tersedia';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: TIME_ZONE,
  }).format(date);
};

const formatTimestamp = (value) => new Intl.DateTimeFormat('id-ID', {
  dateStyle: 'long',
  timeStyle: 'short',
  timeZone: TIME_ZONE,
}).format(value);

const formatPeriod = ({ from, to }) => (
  from && to ? `${formatDate(`${from}T00:00:00+07:00`)} – ${formatDate(`${to}T00:00:00+07:00`)} WIB` : 'Semua waktu'
);

const normalizedText = (value) => String(value)
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
  .replace(/\r\n?/g, '\n');

const normalizedValue = (value, definition) => {
  if (value === null || value === undefined || value === '') return 'Belum tercatat';
  if (definition.type === 'date') return formatDate(value);
  if (definition.type === 'status') return STATUS_LABELS[value] || normalizedText(value);
  if (definition.type === 'number' || definition.type === 'currency' || definition.type === 'percent') {
    const number = Number(value);
    return Number.isFinite(number) ? number : 'Tidak tersedia';
  }
  if (Array.isArray(value)) return value.length ? value.map(normalizedText).join('; ') : 'Belum tercatat';
  return normalizedText(value);
};

const displayValue = (value, definition) => {
  const normalized = normalizedValue(value, definition);
  if (typeof normalized !== 'number') return normalized;
  if (definition.type === 'currency') {
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      maximumFractionDigits: 0,
    }).format(normalized);
  }
  if (definition.type === 'percent') {
    return `${new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 }).format(normalized)}%`;
  }
  return new Intl.NumberFormat('id-ID').format(normalized);
};

const filenameFor = (report, filters, format) => {
  const periodSuffix = filters.from && filters.to ? `-${filters.from}-sampai-${filters.to}` : '';
  return `${report.fileSlug}${periodSuffix}.${format}`;
};

const setDownloadHeaders = (response, report, filters, format) => {
  const mimeType = format === 'xlsx'
    ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    : 'application/pdf';
  response.status(200);
  response.set({
    'Content-Type': mimeType,
    'Content-Disposition': `attachment; filename="${filenameFor(report, filters, format)}"`,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  response.flushHeaders();
};

const prepareSections = async (report, filters, user) => {
  const sections = [];
  for (const definition of report.sections) {
    const loader = definition.loader || report.loader;
    const firstPage = await loader({
      ...filters,
      page: 1,
      limit: EXPORT_PAGE_SIZE,
    }, user);
    if (!Array.isArray(firstPage?.items) || !firstPage.pagination) {
      fail(500, 'Data laporan tidak dapat disiapkan untuk diekspor.');
    }
    sections.push({
      ...definition,
      loader,
      firstPage,
      totalPages: firstPage.pagination.totalPages,
    });
  }
  return sections;
};

async function* rowsForSection(section, filters, user) {
  for (let page = 1; page <= section.totalPages; page += 1) {
    const result = page === 1
      ? section.firstPage
      : await section.loader({
        ...filters,
        page,
        limit: EXPORT_PAGE_SIZE,
        skipCount: true,
      }, user);
    for (const row of result.items) yield row;
  }
}

const exportColumns = (section) => [
  column('__row_number', 'No.', 'number'),
  ...section.columns,
];

const excelValue = (row, definition, rowNumber) => (
  definition.key === '__row_number'
    ? rowNumber
    : normalizedValue(row[definition.key], definition)
);

const addExcelMetadata = (worksheet, report, section, filters, generatedAt, columns) => {
  const addMetadataRow = (text, fontSize, bold = false) => {
    const row = worksheet.addRow([text]);
    row.font = { name: 'Arial', size: fontSize, bold, color: { argb: bold ? 'FF1A3017' : 'FF526476' } };
    row.commit();
  };
  addMetadataRow(INSTITUTION, 11, true);
  addMetadataRow(`Laporan ${report.title}`, 14, true);
  addMetadataRow(`Bagian: ${section.title}`, 10, true);
  addMetadataRow(`Periode: ${formatPeriod(filters)}`, 10);
  addMetadataRow(`Dibuat: ${formatTimestamp(generatedAt)} WIB`, 10);

  const header = worksheet.addRow(columns.map((item) => item.label));
  header.height = 26;
  header.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
  header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1A3017' } };
  header.alignment = { vertical: 'middle', wrapText: true };
  header.eachCell((cell) => {
    cell.border = { bottom: { style: 'medium', color: { argb: 'FF60960A' } } };
  });
  header.commit();

};

const writeExcel = async (response, report, sections, filters, generatedAt, user) => {
  const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({
    stream: response,
    useStyles: true,
    useSharedStrings: false,
  });
  workbook.creator = INSTITUTION;
  workbook.created = generatedAt;
  workbook.subject = `Laporan ${report.title}`;
  workbook.title = `Laporan ${report.title}`;

  for (let sectionIndex = 0; sectionIndex < sections.length; sectionIndex += 1) {
    const section = sections[sectionIndex];
    const columns = exportColumns(section);
    const worksheetName = section.sheetName || (sections.length > 1
      ? (sectionIndex === 0 ? 'Ringkasan' : 'Detail Penugasan')
      : 'Data');
    const columnWidths = columns.map((item) => (
      Math.min(38, Math.max(item.type === 'date' ? 16 : 12, item.label.length + 4))
    ));
    const worksheet = workbook.addWorksheet(worksheetName, {
      properties: { defaultRowHeight: 18 },
      views: [{ state: 'frozen', ySplit: 6 }],
      autoFilter: {
        from: { row: 6, column: 1 },
        to: { row: 6, column: columns.length },
      },
      pageSetup: {
        paperSize: 9,
        orientation: columns.length >= 8 ? 'landscape' : 'portrait',
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 0,
        printTitlesRow: '6:6',
      },
    });
    worksheet.columns = columnWidths.map((width) => ({ width }));
    addExcelMetadata(worksheet, report, section, filters, generatedAt, columns);

    let rowNumber = 0;
    for await (const data of rowsForSection(section, filters, user)) {
      rowNumber += 1;
      const row = worksheet.addRow(columns.map((item) => excelValue(data, item, rowNumber)));
      row.alignment = { vertical: 'top', wrapText: true };
      if (rowNumber % 2 === 0) {
        row.eachCell((cell) => {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF2F8E9' } };
        });
      }
      row.eachCell((cell, columnNumber) => {
        const definition = columns[columnNumber - 1];
        if (definition.type === 'number') cell.numFmt = '#,##0';
        if (definition.type === 'percent') cell.numFmt = '0.0"%"';
        if (definition.type === 'currency') cell.numFmt = '"Rp" #,##0;[Red]-"Rp" #,##0';
        if (definition.type === 'pegon') cell.alignment = { vertical: 'top', wrapText: true, horizontal: 'right', readingOrder: 'rtl' };
        cell.border = { bottom: { style: 'hair', color: { argb: 'FFC8D9B3' } } };
      });
      row.commit();
    }

    if (rowNumber === 0) {
      const emptyRow = worksheet.addRow(['Tidak ada data pada periode ini']);
      emptyRow.font = { name: 'Arial', size: 10, italic: true, color: { argb: 'FF5F6F7D' } };
      emptyRow.commit();
    }
    worksheet.commit();
  }

  const responseDone = finished(response);
  await workbook.commit();
  await responseDone;
};

const pdfPageLayout = (report) => report.sections.some((section) => section.columns.length >= 7)
  ? 'landscape'
  : 'portrait';

const pdfPageBottom = (doc) => doc.page.height - 44;
const pdfPageWidth = (doc) => doc.page.width - doc.page.margins.left - doc.page.margins.right;

const drawPdfPageHeading = (doc, report, filters, generatedAt) => {
  const left = doc.page.margins.left;
  const width = pdfPageWidth(doc);
  doc.fillColor('#60960A').font('Helvetica-Bold').fontSize(8)
    .text(INSTITUTION, left, 25, { width });
  doc.fillColor('#1A3017').font('Helvetica-Bold').fontSize(14)
    .text(`Laporan ${report.title}`, left, 39, { width });
  doc.fillColor('#35495C').font('Helvetica').fontSize(8)
    .text(`Periode: ${formatPeriod(filters)}`, left, 59, { width });
  doc.text(`Dibuat: ${formatTimestamp(generatedAt)} WIB`, left, 72, { width });
  doc.strokeColor('#60960A').lineWidth(1)
    .moveTo(left, 88).lineTo(left + width, 88).stroke();
  return 98;
};

const drawPdfFooter = (doc, pageNumber) => {
  const left = doc.page.margins.left;
  const width = pdfPageWidth(doc);
  const y = doc.page.height - 27;
  const originalBottomMargin = doc.page.margins.bottom;
  doc.strokeColor('#C8D9B3').lineWidth(0.5)
    .moveTo(left, y - 5).lineTo(left + width, y - 5).stroke();
  doc.page.margins.bottom = 12;
  try {
    doc.fillColor('#526476').font('Helvetica').fontSize(7)
      .text(`${INSTITUTION} · Halaman ${pageNumber}`, left, y, { width, align: 'center', lineBreak: false });
  } finally {
    doc.page.margins.bottom = originalBottomMargin;
  }
};

const getColumnWidths = (columns, width) => {
  const weights = columns.map((item) => {
    const base = item.type === 'number' ? 0.7 : item.type === 'date' || item.type === 'currency' ? 0.95 : 1.15;
    return Math.max(base, Math.min(1.7, item.label.length / 14));
  });
  const totalWeight = weights.reduce((sum, item) => sum + item, 0);
  return weights.map((weight) => (width * weight) / totalWeight);
};

const drawPdfSectionTitle = (doc, title, left, top, width) => {
  doc.fillColor('#1A3017').font('Helvetica-Bold').fontSize(9)
    .text(title, left, top, { width });
  return top + 18;
};

const drawPdfTableHeader = (doc, columns, widths, left, top, fillColor = '#1A3017', textColor = '#FFFFFF') => {
  const padding = 4;
  doc.font('Helvetica-Bold').fontSize(7);
  const height = pdfTableHeaderHeight(doc, columns, widths);
  let x = left;
  columns.forEach((item, index) => {
    doc.rect(x, top, widths[index], height).fillAndStroke(fillColor, '#60960A');
    doc.fillColor(textColor).font('Helvetica-Bold').fontSize(7)
      .text(item.label, x + padding, top + padding, {
        width: widths[index] - padding * 2,
        height: height - padding,
      });
    x += widths[index];
  });
  return top + height;
};

const pdfTableHeaderHeight = (doc, columns, widths) => {
  const padding = 4;
  doc.font('Helvetica-Bold').fontSize(7);
  return Math.max(22, ...columns.map((item, index) => (
    doc.heightOfString(item.label, { width: widths[index] - padding * 2, fontSize: 7 })
  ) + padding * 2));
};

const heightForText = (doc, value, width, font, fontSize) => {
  doc.font(font).fontSize(fontSize);
  return doc.heightOfString(value, { width, fontSize, lineGap: 0, paragraphGap: 0 });
};

const splitTextToFit = (doc, text, width, maxHeight, font, fontSize) => {
  if (!text) return { part: '', rest: '' };
  if (heightForText(doc, text, width, font, fontSize) <= maxHeight) return { part: text, rest: '' };

  let part = '';
  const chunks = text.match(/\s+|[^\s]+/gu) || Array.from(text);
  for (const chunk of chunks) {
    if (heightForText(doc, part + chunk, width, font, fontSize) > maxHeight) break;
    part += chunk;
  }
  if (!part) {
    const characters = Array.from(text);
    let low = 1;
    let high = characters.length;
    let fittingLength = 0;
    while (low <= high) {
      const middle = Math.floor((low + high) / 2);
      const candidate = characters.slice(0, middle).join('');
      if (heightForText(doc, candidate, width, font, fontSize) <= maxHeight) {
        fittingLength = middle;
        low = middle + 1;
      } else {
        high = middle - 1;
      }
    }
    part = characters.slice(0, fittingLength).join('');
  }
  if (!part) part = Array.from(text)[0] || '';
  return { part, rest: text.slice(part.length) };
};

const drawPdfDataRow = (doc, values, columns, widths, left, top, rowNumber, nextPage, rowFill = null) => {
  const padding = 4;
  const fontSize = 7;
  const font = PDF_UNICODE_FONT;
  const remaining = values.map(normalizedText);
  // Sel Pegon (kanan-ke-kiri) digambar per kata oleh drawRtlWords; selnya pendek, jadi tidak dipecah antarhalaman.
  const pegonLines = columns.map((item, index) => {
    if (item.type !== 'pegon' || values[index] === normalizedValue(null, item)) return null; // kosong: tampil "Belum tercatat" biasa
    doc.font(PDF_PEGON_FONT).fontSize(PDF_PEGON_FONT_SIZE);
    return wrapRtlLines(doc, values[index], widths[index] - padding * 2);
  });
  let y = top;

  while (remaining.some(Boolean)) {
    const availableHeight = pdfPageBottom(doc) - y - padding * 2;
    if (availableHeight < fontSize * 2) {
      y = nextPage();
      continue;
    }
    const parts = remaining.map((value, index) => (pegonLines[index]
      ? { part: value, rest: '' }
      : splitTextToFit(doc, value, widths[index] - padding * 2, availableHeight, font, fontSize)
    ));
    const heights = parts.map((part, index) => (pegonLines[index]
      ? (part.part ? pegonLines[index].length * PDF_PEGON_LINE_HEIGHT : 0)
      : heightForText(doc, part.part, widths[index] - padding * 2, font, fontSize)
    ));
    const rowHeight = Math.max(fontSize + padding * 2, ...heights.map((height) => height + padding * 2));
    let x = left;
    columns.forEach((item, index) => {
      const fill = rowFill || (rowNumber % 2 === 0 ? '#F2F8E9' : '#FFFFFF');
      doc.rect(x, y, widths[index], rowHeight).fillAndStroke(fill, '#C8D9B3');
      if (pegonLines[index]) {
        if (parts[index].part) {
          doc.fillColor('#243746').font(PDF_PEGON_FONT).fontSize(PDF_PEGON_FONT_SIZE);
          pegonLines[index].forEach((line, lineIndex) => (
            drawRtlWords(doc, line, x + widths[index] - padding, y + padding + lineIndex * PDF_PEGON_LINE_HEIGHT)));
        }
        x += widths[index];
        return;
      }
      doc.fillColor('#243746').font(font).fontSize(fontSize)
        .text(parts[index].part, x + padding, y + padding, {
          width: widths[index] - padding * 2,
          height: rowHeight - padding,
          lineGap: 0,
          paragraphGap: 0,
        });
      x += widths[index];
    });
    y += rowHeight;
    parts.forEach((part, index) => { remaining[index] = part.rest; });
    if (remaining.some(Boolean)) y = nextPage();
  }
  return y;
};

const writePdf = async (response, report, sections, filters, generatedAt, user) => {
  const layout = pdfPageLayout(report);
  const margins = { top: 24, right: 32, bottom: 40, left: 32 };
  const doc = new PDFDocument({ size: 'A4', layout, margins, compress: true });
  doc.registerFont(PDF_UNICODE_FONT, PDF_UNICODE_FONT_PATH);
  doc.registerFont(PDF_PEGON_FONT, pegonFontPath());
  const responseDone = finished(response);
  let pageNumber = 1;
  doc.pipe(response);
  let y = drawPdfPageHeading(doc, report, filters, generatedAt);

  const startNewPage = (section, columns, widths) => {
    drawPdfFooter(doc, pageNumber);
    doc.addPage({ size: 'A4', layout, margins });
    pageNumber += 1;
    y = doc.page.margins.top;
    y = drawPdfSectionTitle(doc, section.title, doc.page.margins.left, y, pdfPageWidth(doc));
    y = drawPdfTableHeader(doc, columns, widths, doc.page.margins.left, y, section.pdfHeaderFill, section.pdfHeaderTextColor);
    return y;
  };

  for (const section of sections) {
    const columns = exportColumns(section);
    const widths = getColumnWidths(columns, pdfPageWidth(doc));
    const headerHeight = pdfTableHeaderHeight(doc, columns, widths);
    if (section.pageBreakBefore) {
      y = startNewPage(section, columns, widths);
    } else if (y + 18 + headerHeight + 15 > pdfPageBottom(doc)) {
      startNewPage(section, columns, widths);
    } else {
      y = drawPdfSectionTitle(doc, section.title, doc.page.margins.left, y, pdfPageWidth(doc));
      y = drawPdfTableHeader(doc, columns, widths, doc.page.margins.left, y, section.pdfHeaderFill, section.pdfHeaderTextColor);
    }
    let rowNumber = 0;

    const nextPage = () => startNewPage(section, columns, widths);
    for await (const data of rowsForSection(section, filters, user)) {
      rowNumber += 1;
      const values = columns.map((item) => (
        item.key === '__row_number'
          ? String(rowNumber)
          : displayValue(data[item.key], item)
      ));
      y = drawPdfDataRow(doc, values, columns, widths, doc.page.margins.left, y, rowNumber, nextPage, section.pdfRowFill);
    }

    if (rowNumber === 0) {
      const emptyText = 'Tidak ada data pada periode ini.';
      if (y + 22 > pdfPageBottom(doc)) startNewPage(section, columns, widths);
      doc.fillColor('#526476').font('Helvetica-Oblique').fontSize(9)
        .text(emptyText, doc.page.margins.left + 4, y + 6, { width: pdfPageWidth(doc) - 8 });
      y += 24;
    }
    y += 14;
  }

  drawPdfFooter(doc, pageNumber);
  doc.end();
  await responseDone;
};

export const exportDashboardReport = async (reportId, query, user, response) => {
  requireRole(user, REPORT_ROLES);
  const report = reports[reportId];
  if (!report) fail(404, 'Jenis laporan tidak ditemukan.');
  if (query.status && !report.statuses.includes(query.status)) {
    fail(400, 'Status tidak tersedia untuk jenis laporan ini.');
  }

  const { format, ...filters } = query;
  const sections = await prepareSections(report, filters, user);
  const generatedAt = new Date();
  setDownloadHeaders(response, report, filters, format);

  if (format === 'xlsx') {
    await writeExcel(response, report, sections, filters, generatedAt, user);
    return;
  }
  await writePdf(response, report, sections, filters, generatedAt, user);
};

export const exportMyTashihRecap = async ({ format, ...filters }, user, response) => {
  requireRole(user, ['PENTASHIH']);
  const report = { ...myRecapReport, title: `${myRecapReport.title}: ${user.name}` };
  const sections = await prepareSections(report, filters, user);
  const generatedAt = new Date();
  setDownloadHeaders(response, report, filters, format);
  await (format === 'xlsx' ? writeExcel : writePdf)(response, report, sections, filters, generatedAt, user);
};

export const exportSlaDashboardReport = async (query, user, response) => {
  requireRole(user, REPORT_ROLES);
  const { format, ...filters } = query;
  const slaReport = await getSlaDashboardFullReport(filters, user);
  const generatedAt = new Date();
  const categoryDefinitions = [
    { key: 'publisher_verification', label: 'SLA Verifikasi Penerbit', sectionTitle: 'Rincian Verifikasi Penerbit', sheetName: 'Verif. Penerbit' },
    { key: 'master_physical', label: 'SLA Master Fisik', sectionTitle: 'Rincian Master Fisik', sheetName: 'Master Fisik' },
    { key: 'initial', label: 'SLA Naskah Awal', sectionTitle: 'Rincian Naskah Awal', sheetName: 'Naskah Awal' },
    { key: 'revision', label: 'SLA Naskah Perbaikan', sectionTitle: 'Rincian Naskah Perbaikan', sheetName: 'Perbaikan' },
    { key: 'dummy', label: 'SLA Naskah Dumi', sectionTitle: 'Rincian Naskah Dumi', sheetName: 'Dumi' },
  ];
  const summaryRows = categoryDefinitions.map(({ key, label }) => {
    const metric = key === 'initial' || key === 'revision' || key === 'dummy'
      ? slaReport.summary.stages[key]
      : slaReport.summary[key];
    return {
      category: label,
      calculation_basis: key === 'publisher_verification'
        ? 'Per pendaftaran; seluruh putaran dijumlahkan'
        : key === 'master_physical'
          ? 'Per registrasi; seluruh tahap tercatat dijumlahkan'
          : 'Per putaran pada tahap ini',
      count: metric.count,
      average_sla_percent: metric.average_sla_percent,
      meets_sla: metric.meets_sla,
      exceeds_sla: metric.exceeds_sla,
      meets_sla_percent: metric.meets_sla_percent,
      exceeds_sla_percent: metric.exceeds_sla_percent,
    };
  });
  const quality = slaReport.data_quality;
  const methodRows = [
    {
      item: 'Hari kerja efektif',
      value: `${slaReport.definitions.workday}`,
      description: 'Durasi aktual dihitung pada jam kerja WIB dan mengikuti kalender kerja LPMQ.',
    },
    {
      item: 'Rata-rata capaian SLA',
      value: 'Rata-rata MIN(100%, target menit ÷ menit kerja aktual)',
      description: 'Capaian tiap proses dibatasi maksimum 100%.',
    },
    {
      item: 'Kriteria memenuhi SLA',
      value: 'Menit kerja aktual ≤ target menit',
      description: 'Selain itu diklasifikasikan sebagai melebihi SLA.',
    },
    {
      item: 'SLA verifikasi penerbit',
      value: '2 hari kerja per putaran',
      description: 'Waktu menunggu berkas perbaikan di pihak penerbit dijeda.',
    },
    {
      item: 'Pendaftaran penerbit tanpa putaran SLA',
      value: String(quality.publisher_without_sla_data),
      description: 'Tidak masuk denominator verifikasi penerbit.',
    },
    {
      item: 'Putaran tanpa target SLA',
      value: String(quality.stage_rounds_without_sla_target),
      description: 'Dikeluarkan dari rekap tahap dan master fisik.',
    },
    {
      item: 'Putaran tanpa waktu mulai',
      value: String(quality.stage_rounds_without_start_time),
      description: 'Dikeluarkan dari rekap tahap dan master fisik.',
    },
    {
      item: 'Rekap master fisik dengan data SLA tidak lengkap',
      value: String(quality.master_processes_excluded_for_incomplete_sla_data),
      description: 'Dikeluarkan dari rekap total master fisik.',
    },
  ];
  const report = {
    title: 'Kepatuhan SLA Layanan LPMQ',
    fileSlug: 'laporan-sla-layanan-lpmq',
    sections: [
      {
        title: 'Ringkasan Kepatuhan SLA',
        sheetName: 'Ringkasan SLA',
        columns: [
          column('category', 'Kategori SLA'),
          column('calculation_basis', 'Basis hitung'),
          column('count', 'Jumlah proses', 'number'),
          column('average_sla_percent', 'Rata-rata capaian SLA', 'percent'),
          column('meets_sla', 'Memenuhi SLA', 'number'),
          column('exceeds_sla', 'Melebihi SLA', 'number'),
          column('meets_sla_percent', 'Memenuhi SLA (%)', 'percent'),
          column('exceeds_sla_percent', 'Melebihi SLA (%)', 'percent'),
        ],
      },
      {
        title: 'Metode dan Kualitas Data',
        sheetName: 'Metode',
        columns: [
          column('item', 'Keterangan'),
          column('value', 'Nilai'),
          column('description', 'Catatan'),
        ],
      },
      ...categoryDefinitions.map(({ key, sectionTitle, sheetName }) => ({
        title: sectionTitle,
        sheetName,
        columns: [
          column('sla_category', 'Kategori SLA'),
          column('registration_no', 'Nomor registrasi'),
          column('publisher_name', 'Nama penerbit'),
          column('manuscript_title', 'Nama naskah'),
          column('iteration_label', 'Putaran / rincian'),
          column('started_at', 'Waktu mulai', 'date'),
          column('completed_at', 'Waktu selesai', 'date'),
          column('target_minutes', 'Target (menit)', 'number'),
          column('used_minutes', 'Aktual (menit kerja)', 'number'),
          column('sla_percent', 'Capaian SLA', 'percent'),
          column('status', 'Status SLA'),
        ],
      })),
    ],
  };
  const sections = [
    { ...report.sections[0], totalPages: 1, firstPage: { items: summaryRows } },
    { ...report.sections[1], totalPages: 1, firstPage: { items: methodRows } },
    ...categoryDefinitions.map(({ key }, index) => {
      const items = (slaReport.detail_rows[key] || []).map((row) => ({
        sla_category: categoryDefinitions[index].label,
        ...row,
      }));
      return {
        ...report.sections[index + 2],
        totalPages: items.length ? 1 : 0,
        firstPage: { items },
      };
    }),
  ];

  setDownloadHeaders(response, report, filters, format);
  if (format === 'xlsx') {
    await writeExcel(response, report, sections, filters, generatedAt, user);
    return;
  }
  const stageSections = new Set(['Naskah Awal', 'Perbaikan', 'Dumi']);
  const pdfSections = sections
    .filter((section) => section.title !== 'Metode dan Kualitas Data')
    .map((section) => ({
      ...section,
      pdfRowFill: '#FFFFFF',
      pdfHeaderFill: '#1A3017',
      pdfHeaderTextColor: '#FFFFFF',
      pageBreakBefore: stageSections.has(section.sheetName),
    }));
  await writePdf(response, report, pdfSections, filters, generatedAt, user);
};

export const dashboardReportExportMetadata = Object.fromEntries(
  Object.entries(reports).map(([id, report]) => [id, {
    title: report.title,
    fileSlug: report.fileSlug,
    sections: report.sections.map(({ title, columns }) => ({
      title,
      columns: columns.map(({ key, label, type }) => ({ key, label, type })),
    })),
  }])
);
