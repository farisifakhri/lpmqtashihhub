// Kode aksi audit menjadi kalimat untuk laporan aktivitas.
// Bentuk kode: KATAKERJA_OBJEK (CREATE_USER) atau OBJEK_KATAKERJA (MASTER_LETTER_SIGNED).
const verbs = {
  ACTIVATE: 'Mengaktifkan', ADD: 'Menambahkan', ADDED: 'Menambahkan', ALLOCATE: 'Menetapkan', ANSWERED: 'Menjawab',
  APPOINTED: 'Menunjuk', APPROVE: 'Menyetujui', ASSIGNED: 'Menugaskan', CANCEL: 'Membatalkan', CHANGE: 'Mengubah',
  CONFIGURE: 'Mengatur', CONFIRM: 'Mengonfirmasi', CREATE: 'Membuat', CREATED: 'Membuat', DEACTIVATE: 'Menonaktifkan',
  DECIDE: 'Memutuskan', DECIDED: 'Memutuskan', DECLARE: 'Menyatakan', DELETE: 'Menghapus', DELETED: 'Menghapus',
  DISPATCH: 'Mengirim', DOWNLOADED: 'Mengunduh', DUPLICATE: 'Menyalin', LINKED: 'Menautkan', OVERRIDE: 'Memberi dispensasi',
  PARAF: 'Memaraf', PROPOSED: 'Mengusulkan', REASSIGN: 'Mengalihkan', RECEIVE: 'Menerima', RECORD: 'Mencatat',
  RECORDED: 'Mencatat', REGISTER: 'Mendaftarkan', REJECTED: 'Menolak', REMOVE: 'Menghapus', REMOVED: 'Menghapus', REORDER: 'Mengurutkan',
  REORDERED: 'Mengurutkan', REQUEST: 'Meminta', RESET: 'Mengatur ulang', RETURN: 'Mengembalikan', REVISED: 'Merevisi', REVOKE: 'Mencabut',
  SAVE: 'Menyimpan', SAVED: 'Menyimpan', SEND: 'Mengirim', SENT: 'Mengirim', SET: 'Mengatur', SIGN: 'Menandatangani',
  SIGNED: 'Menandatangani', START: 'Memulai', SUBMIT: 'Mengajukan', SUBMITTED: 'Mengajukan', SYNC: 'Menyelaraskan',
  UPDATE: 'Memperbarui', UPDATED: 'Memperbarui', UPLOAD: 'Mengunggah', VERIFY: 'Memverifikasi', VIEWED: 'Melihat', WITHDRAWN: 'Menarik',
};
const subjects = {
  ASSIGNMENT: 'penugasan', ASSIGNMENT_SLA: 'tenggat penugasan', BILLING: 'tagihan', COACHING_MATERIAL: 'materi pembinaan',
  COMPLAINT: 'pengaduan', COMPLAINT_ATTACHMENT: 'lampiran pengaduan', COMPLAINT_CATEGORY: 'kategori pengaduan',
  COMPLAINT_FOLLOW_UP: 'tindak lanjut pengaduan', CORE_TEAM: 'tim inti', CORE_TEAMS: 'tim inti', CORE_TEAM_PERIOD: 'periode tim inti',
  DISTRIBUTION_TEAM: 'tim distribusi', DISTRIBUTOR_REVIEW: 'keputusan sidang', DOCUMENTATION_ARCHIVE: 'arsip dokumentasi',
  DOCUMENT_DRAFT: 'draf surat resmi', EXEMPLARS: 'eksemplar cetak', FEE_CALCULATION: 'perhitungan tarif', FINDING: 'temuan',
  FINDING_EVIDENCE: 'bukti temuan', FINDING_VERIFIER: 'verifikator temuan', INFORMATION_GUIDE: 'panduan informasi',
  INFORMATION_GUIDE_IMAGE: 'gambar panduan informasi', INSPECTION: 'pemeriksaan pengawasan', INSTRUMENT: 'instrumen pengawasan',
  INTERNAL_VERIFICATION_MEMO: 'nota dinas verifikasi', JENIS_NASKAH_ITEM: 'jenis naskah', JENIS_NASKAH_ITEMS: 'jenis naskah',
  LANDING_PAGE_FAQ: 'tanya jawab beranda', LANDING_PAGE_FAQ_CATEGORY: 'kategori tanya jawab beranda',
  LANDING_PAGE_QUICK_LINK: 'tautan cepat beranda', LANDING_PAGE_SERVICE_CONTENT: 'isi layanan beranda', LANDING_PAGE_SLIDE: 'gambar utama beranda', MANUSCRIPT_FILE: 'berkas naskah',
  MASTER_CATALOG_ITEM: 'katalog master', MASTER_LETTER: 'surat persetujuan master', MASTER_REQUEST: 'permohonan master',
  MASTER_REQUEST_DOCUMENT: 'dokumen permohonan master', NATIONAL_HOLIDAYS: 'hari libur nasional', NEXT_CORE_TEAM: 'giliran tim inti',
  OFFICIAL_DOCUMENT: 'surat resmi', PARAF_EMERGENCY: 'paraf', PASSWORD: 'kata sandi', PAYMENT: 'pembayaran', PAYMENT_PROOF: 'bukti pembayaran',
  PENTASHIH_ASSIGNMENT: 'penugasan pentashih', PHYSICAL_HANDOVER: 'serah terima naskah fisik', PHYSICAL_MANUSCRIPT: 'naskah fisik',
  PHYSICAL_MASTER: 'master fisik', PRINTING_REPORT: 'laporan pencetakan', PROFILE_IMAGE: 'foto profil', PUBLISHER: 'penerbit', PUBLISHER_PROFILE: 'profil penerbit',
  PUBLISHER_REGISTRATION: 'pendaftaran akun penerbit', PUBLISHER_REMINDER: 'pengingat ke penerbit', PUBLISHER_REVISION: 'perbaikan pendaftaran penerbit',
  PUBLISHER_REVISION_RECAP: 'rekap perbaikan penerbit', REGISTRATION: 'permohonan tashih', REGISTRATION_DRAFT: 'draf permohonan tashih',
  REGULATION: 'regulasi', SANCTION: 'sanksi', SERVICE_DOCUMENT: 'dokumen layanan', STT: 'Surat Tanda Tashih', STT_PEMARAF: 'pemaraf Surat Tanda Tashih',
  SUBMISSION_NOTIFICATION: 'pemberitahuan permohonan', SUPERVISION: 'kegiatan pengawasan', SUPERVISION_ATTENDANCE: 'kehadiran kegiatan pengawasan',
  SUPERVISION_DOCUMENTATION: 'dokumentasi pengawasan', SUPERVISION_INVITATION: 'undangan pengawasan', SUPERVISION_MATERIALS: 'materi pengawasan',
  SUPERVISION_PARTICIPANT: 'peserta pengawasan', SUPERVISION_PARTICIPANTS: 'peserta pengawasan', SUPERVISION_REPORT: 'laporan pengawasan',
  SURVEY: 'survei', SURVEY_ITEMS: 'pertanyaan survei', SURVEY_QUESTION: 'pertanyaan survei', SURVEY_RESPONSE: 'jawaban survei', SURVEY_UNSUR: 'unsur survei',
  TASHIH_REVIEW: 'hasil pentashihan', USER: 'pengguna', VERIFICATION: 'verifikasi', VERIFICATION_ASSIGNMENT: 'penugasan verifikasi',
  VERIFICATION_DOCUMENT: 'dokumen verifikasi', VERIFICATION_DRAFT: 'draf hasil verifikasi', VERIFICATION_RESULT: 'surat hasil verifikasi',
  WORKING_CALENDAR: 'kalender kerja',
};
// Kode yang tidak mengikuti pola kata kerja + objek.
const phrases = {
  ACCEPT_POLICY: 'Menyetujui syarat dan kebijakan privasi',
  ADMIN_EDIT_PUBLISHER: 'Memperbarui data penerbit', ADMIN_EDIT_REGISTRATION: 'Memperbarui pendaftaran akun penerbit', ADMIN_RESET_PASSWORD: 'Mengatur ulang kata sandi pengguna',
  ALLOCATE_CORE_TEAM_SKIPPED: 'Melewati penetapan tim inti', CANCEL_DISTRIBUTOR_REVIEW_PARAF: 'Membatalkan paraf keputusan sidang',
  COMPLAINT_LINKED_TO_FINDING: 'Menautkan pengaduan ke temuan', CORE_TEAM_MEMBER_LEAVE: 'Mencatat cuti anggota tim inti',
  CORE_TEAM_MEMBER_RETURN: 'Mengaktifkan kembali anggota tim inti', DEACTIVATED: 'Menonaktifkan data', DELETED: 'Menghapus data',
  DELETE_USER_KEEP_HISTORY: 'Menonaktifkan pengguna', DISTRIBUTOR_OUTGOING_DISPATCH: 'Mengirim naskah ke penerbit',
  DISTRIBUTOR_REVIEW: 'Menetapkan keputusan sidang', DISTRIBUTOR_REVIEW_WAITING_PARAF: 'Mengajukan paraf keputusan sidang',
  FINDING_COACHING_LINKED: 'Menautkan temuan ke pembinaan', GRANT_ALL_ROLES: 'Memberi semua peran', HARD_DELETE_USER: 'Menghapus permanen pengguna',
  HEAD_APPROVE_DISTRIBUTOR_REVIEW: 'Menyetujui keputusan sidang', LOGIN: 'Masuk ke sistem', LOGIN_2FA_FAILED: 'Gagal memasukkan kode verifikasi dua langkah',
  ENABLE_2FA: 'Mengaktifkan verifikasi dua langkah', DISABLE_2FA: 'Mematikan verifikasi dua langkah', MASTER_LETTER_SENT_TO_PUBLISHER: 'Mengirim surat persetujuan master ke penerbit',
  MASTER_LETTER_SUBMITTED_FOR_TTE: 'Mengajukan tanda tangan surat persetujuan master', PARAF_APPROVAL: 'Memaraf dokumen',
  PERMIT_PUBLISHER_PROFILE_EDIT: 'Membuka izin ubah profil penerbit', RESEND_PUBLISHER_REVISION_TOKEN: 'Mengirim ulang tautan perbaikan pendaftaran',
  REVOKE_PUBLISHER_PROFILE_EDIT: 'Menutup izin ubah profil penerbit', VIEW_SENSITIVE_KTP: 'Melihat KTP penanggung jawab penerbit',
  REQUEST_STT_FROM_ADMIN: 'Meminta draf Surat Tanda Tashih', REVOKE_FOR_REASSIGNMENT: 'Mencabut penugasan untuk dialihkan',
  SEND_STT_DRAFT_TO_DISTRIBUTOR: 'Mengirim draf Surat Tanda Tashih ke distributor', SEND_VERIFICATION_EMAIL_FAILED: 'Email hasil verifikasi gagal terkirim',
  SLA_OVERDUE: 'Penugasan melewati tenggat', STATUS_TRANSITION: 'Mengubah status permohonan', SUBMIT_STT_TO_PEMARAF: 'Mengajukan paraf Surat Tanda Tashih',
  SURVEY_QUESTION_SEED_STANDARD: 'Memuat pertanyaan survei standar', SURVEY_UNSUR_RESTORE_STANDARD: 'Memulihkan unsur survei standar',
  TASHIH_REVIEW: 'Mengisi hasil pentashihan', TRANSITION_REGISTRATION_STATUS: 'Mengubah status permohonan', UPLOAD: 'Mengunggah berkas',
};

export function auditActionLabel(action) {
  if (phrases[action]) return phrases[action];
  const words = String(action || '').split('_');
  const verbFirst = verbs[words[0]] && subjects[words.slice(1).join('_')];
  if (verbFirst) return `${verbs[words[0]]} ${verbFirst}`;
  const verbLast = verbs[words.at(-1)] && subjects[words.slice(0, -1).join('_')];
  return verbLast ? `${verbs[words.at(-1)]} ${verbLast}` : 'Tindakan lain pada sistem';
}
