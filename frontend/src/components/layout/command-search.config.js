import {
  FileText,
  CheckSquare,
  CreditCard,
  Award,
  PackageCheck,
  Users,
  Settings,
  PlusCircle,
  Library,
  AlertTriangle,
  Clock,
  BookOpen,
  RotateCcw,
  FolderCheck,
  PanelsTopLeft,
  ClipboardList,
  BarChart3,
  Stamp,
  PenTool,
  ShieldCheck,
  History,
  UserCheck,
  FileSignature,
  LayoutDashboard,
} from 'lucide-react';

const ROLE_ALIASES = {
  PUBLISHER: 'PENERBIT',
  VERIFICATOR: 'VERIFIKATOR',
  TASHIH_MEMBER: 'PENTASHIH',
  DOCUMENTATOR: 'DOKUMENTATOR',
  HEAD_OF_LPMQ: 'KEPALA_LPMQ',
};

export function resolveCommandActiveRole(currentUser) {
  const raw = (currentUser?.activeRole || currentUser?.role || currentUser?.roles?.[0] || '')
    .toString()
    .trim()
    .toUpperCase();
  if (!raw) return '';
  return ROLE_ALIASES[raw] || raw;
}

const ADMIN_AND_SUPERADMIN_LANDING_TABS = [
  { label: 'Kelola Landing Page · Regulasi', desc: 'Dokumen regulasi resmi pada landing page publik', path: '/internal/landing-page?tab=informasi&sub=regulasi', icon: PanelsTopLeft, category: 'Tab · Konten', keywords: ['regulasi', 'pma', 'sk', 'landing page'], isTab: true },
  { label: 'Kelola Landing Page · Panduan Permohonan', desc: 'Kelola panduan permohonan Surat Tanda Tashih', path: '/internal/landing-page?tab=informasi&sub=panduan', icon: PanelsTopLeft, category: 'Tab · Konten', keywords: ['panduan', 'stt', 'tata cara'], isTab: true },
  { label: 'Kelola Landing Page · SOP Pelayanan', desc: 'Kelola SOP pelayanan pentashihan', path: '/internal/landing-page?tab=informasi&sub=sop', icon: PanelsTopLeft, category: 'Tab · Konten', keywords: ['sop', 'standar operasional'], isTab: true },
  { label: 'Kelola Landing Page · Pengaduan Publik', desc: 'Kelola pengaduan kesalahan cetak & pelayanan', path: '/internal/landing-page?tab=pengaduan&sub=kesalahan-cetak', icon: AlertTriangle, category: 'Tab · Konten', keywords: ['pengaduan', 'aduan', 'kesalahan cetak'], isTab: true },
  { label: 'Kelola Landing Page · FAQ', desc: 'Kelola pertanyaan yang sering diajukan', path: '/internal/landing-page?tab=faq', icon: PanelsTopLeft, category: 'Tab · Konten', keywords: ['faq', 'tanya jawab'], isTab: true },
  { label: 'Kelola Landing Page · Slideshow', desc: 'Kelola gambar slider beranda publik', path: '/internal/landing-page?tab=slideshow', icon: PanelsTopLeft, category: 'Tab · Konten', keywords: ['slide', 'slideshow', 'banner'], isTab: true },
];

const KEPALA_AND_PEMARAF_REPORTS = [
  { label: 'Dashboard Laporan', desc: 'Rekap aktivitas pelayanan LPMQ dan ekspor laporan', path: '/internal/reports', icon: BarChart3, category: 'Laporan', keywords: ['laporan', 'statistik', 'ekspor', 'kinerja'] },
  { label: 'Laporan · Aktivitas Pengguna', desc: 'Pantau aktivitas pengguna dan petugas internal', path: '/internal/reports?view=user-activity', icon: BarChart3, category: 'Tab · Laporan', keywords: ['aktivitas', 'user', 'pengguna', 'log'], isTab: true },
  { label: 'Dashboard Laporan SLA', desc: 'Capaian dan persentase kepatuhan SLA tiap proses', path: '/internal/reports/sla', icon: BarChart3, category: 'Laporan', keywords: ['sla', 'kepatuhan', 'memenuhi', 'melebihi'] },
];

const SUPERVISION_ITEMS = [
  { label: 'Pembinaan Pentashihan', desc: 'Rencana, peserta, materi, dan laporan pembinaan', path: '/internal/pembinaan', icon: Users, category: 'Pembinaan & Pengawasan', keywords: ['pembinaan', 'bimbingan', 'undangan'] },
  { label: 'Riwayat Binaan', desc: 'Pembinaan per penerbit dan pentashih', path: '/internal/riwayat-binaan', icon: Clock, category: 'Pembinaan & Pengawasan', keywords: ['riwayat', 'binaan', 'pembinaan'] },
  { label: 'Kepatuhan Penerbit', desc: 'STT, temuan, sanksi, dan pembinaan penerbit', path: '/internal/kepatuhan-penerbit', icon: ShieldCheck, category: 'Pembinaan & Pengawasan', keywords: ['kepatuhan', 'profil', 'penerbit'] },
  { label: 'Bank Materi', desc: 'Materi pembinaan yang berlaku', path: '/internal/materi-pembinaan', icon: Library, category: 'Pembinaan & Pengawasan', keywords: ['materi', 'pembinaan'] },
  { label: 'Pengawasan Mushaf', desc: 'Penugasan dan pemeriksaan lapangan', path: '/internal/pengawasan', icon: ShieldCheck, category: 'Pembinaan & Pengawasan', keywords: ['pengawasan', 'pemeriksaan', 'lapangan', 'surat tugas'] },
  { label: 'Temuan Pengawasan', desc: 'Verifikasi dan tindak lanjut temuan', path: '/internal/temuan', icon: AlertTriangle, category: 'Pembinaan & Pengawasan', keywords: ['temuan', 'sanksi', 'pelanggaran'] },
  { label: 'Instrumen Pengawasan', desc: 'Daftar periksa lapangan', path: '/internal/instrumen-pengawasan', icon: ClipboardList, category: 'Pembinaan & Pengawasan', keywords: ['instrumen', 'daftar periksa'] },
  { label: 'Inventaris Mushaf', desc: 'Mushaf beredar yang tercatat', path: '/internal/inventaris-mushaf', icon: BookOpen, category: 'Pembinaan & Pengawasan', keywords: ['inventaris', 'mushaf beredar'] },
  { label: 'Peta Pengawasan', desc: 'Sebaran pemeriksaan dan penerbit', path: '/internal/peta-pengawasan', icon: PanelsTopLeft, category: 'Pembinaan & Pengawasan', keywords: ['peta', 'sebaran'] },
];

const PUBLISHER_ITEMS = [
  { label: 'Beranda', desc: 'Kembali ke ringkasan tugas & proses aktif penerbit', path: '/publisher', icon: LayoutDashboard, category: 'Portal Penerbit', keywords: ['dashboard', 'home', 'beranda', 'ringkasan'] },
  { label: 'Permohonan Saya', desc: 'Portofolio naskah & permohonan yang perlu tindakan', path: '/publisher/registrations?view=actions', icon: FileText, category: 'Portal Penerbit', keywords: ['permohonan', 'naskah', 'status', 'riwayat', 'tindakan'] },
  { label: 'Permohonan Saya · Semua Permohonan', desc: 'Lihat seluruh riwayat permohonan tanda tashih', path: '/publisher/registrations', icon: FileText, category: 'Tab · Permohonan', keywords: ['semua', 'daftar', 'riwayat'], isTab: true },
  { label: 'Lacak Status & Progres', desc: 'Pantau naskah yang sedang diproses di LPMQ', path: '/publisher/progress', icon: Clock, category: 'Portal Penerbit', keywords: ['progres', 'lacak', 'status', 'sla', 'diproses'] },
  { label: 'Perbaikan Naskah', desc: 'Naskah yang dikembalikan untuk revisi atau perbaikan', path: '/publisher/revisions', icon: AlertTriangle, category: 'Portal Penerbit', keywords: ['revisi', 'perbaikan', 'dumi', 'catatan'] },
  { label: 'Pendaftaran Naskah Baru', desc: 'Ajukan permohonan tanda tashih naskah mushaf baru', path: '/publisher/new-registration', icon: PlusCircle, category: 'Aksi Cepat', keywords: ['daftar', 'baru', 'ajukan', 'registrasi'] },
  { label: 'Permohonan Master', desc: 'Ajukan master mushaf & unduh surat persetujuan', path: '/publisher/master-requests', icon: FileSignature, category: 'Portal Penerbit', keywords: ['master', 'mushaf', 'unduh'] },
  { label: 'Ajukan Permohonan Master Baru', desc: 'Formulir pengajuan master mushaf Al-Qur’an LPMQ', path: '/publisher/master-requests/new', icon: PlusCircle, category: 'Tab · Master', keywords: ['master', 'ajukan', 'baru'], isTab: true },
  { label: 'Tagihan PNBP & Kode Billing', desc: 'Periksa billing SIMPONI dan unggah bukti bayar', path: '/publisher/billing?tab=UNPAID', icon: CreditCard, category: 'Keuangan', keywords: ['tagihan', 'pembayaran', 'billing', 'pnbp', 'simponi', 'ntpn', 'bayar'] },
  { label: 'Tagihan · Semua Tagihan', desc: 'Daftar seluruh tagihan PNBP (UNPAID, PAID, VERIFIED)', path: '/publisher/billing?tab=ALL', icon: CreditCard, category: 'Tab · Keuangan', keywords: ['semua tagihan', 'riwayat bayar', 'billing'], isTab: true },
  { label: 'Tagihan · Menunggu Verifikasi', desc: 'Bukti bayar yang sudah diunggah dan menunggu validasi LPMQ', path: '/publisher/billing?tab=PAID', icon: CreditCard, category: 'Tab · Keuangan', keywords: ['paid', 'menunggu verifikasi', 'bukti bayar'], isTab: true },
  { label: 'Tagihan · Lunas & Sah', desc: 'Daftar pembayaran PNBP yang sudah diverifikasi sah', path: '/publisher/billing?tab=VERIFIED', icon: CreditCard, category: 'Tab · Keuangan', keywords: ['lunas', 'sah', 'verified', 'billing'], isTab: true },
  { label: 'Arsip Dokumen', desc: 'Unduh surat hasil tashih & Surat Tanda Tashih (STT) resmi', path: '/publisher/documents', icon: Award, category: 'Dokumen', keywords: ['stt', 'arsip', 'dokumen', 'unduh', 'sertifikat'] },
  { label: 'Undangan Pembinaan', desc: 'Konfirmasi hadir dan materi pembinaan', path: '/publisher/pembinaan', icon: Users, category: 'Portal Penerbit', keywords: ['pembinaan', 'undangan', 'materi'] },
  { label: 'Temuan Pengawasan', desc: 'Temuan LPMQ yang perlu ditanggapi', path: '/publisher/temuan', icon: AlertTriangle, category: 'Portal Penerbit', keywords: ['temuan', 'pengawasan', 'tanggapan'] },
];

const VERIFIKATOR_ITEMS = [
  { label: 'Pusat Kendali Operasional', desc: 'Dashboard ringkasan tugas verifikasi hari ini', path: '/internal', icon: LayoutDashboard, category: 'Navigasi', keywords: ['dashboard', 'beranda', 'kendali'] },
  { label: 'Tugas Verifikasi Naskah', desc: 'Pemeriksaan kelengkapan naskah, kalkulator PNBP, & draf surat', path: '/internal/verifications', icon: CheckSquare, category: 'Verifikasi Berkas', keywords: ['verifikasi', 'berkas', 'kalkulator', 'disposisi', 'tugas'] },
  { label: 'Verifikasi · Tugas Baru', desc: 'Penugasan baru yang siap dimulai pemeriksaannya', path: '/internal/verifications?tab=ASSIGNED', icon: CheckSquare, category: 'Tab · Verifikasi', keywords: ['tugas baru', 'assigned'], isTab: true },
  { label: 'Verifikasi · Sedang Diperiksa', desc: 'Pemeriksaan naskah yang sedang berlangsung', path: '/internal/verifications?tab=IN_PROGRESS', icon: CheckSquare, category: 'Tab · Verifikasi', keywords: ['sedang diperiksa', 'in progress', 'draf'], isTab: true },
  { label: 'Verifikasi · Menunggu Persetujuan', desc: 'Draf surat verifikasi menunggu persetujuan pimpinan', path: '/internal/verifications?tab=WAITING_APPROVAL', icon: CheckSquare, category: 'Tab · Verifikasi', keywords: ['menunggu persetujuan', 'kepala'], isTab: true },
  { label: 'Verifikasi · Siap Dikirim', desc: 'Surat hasil yang siap dikirimkan ke penerbit', path: '/internal/verifications?tab=READY_TO_SEND', icon: CheckSquare, category: 'Tab · Verifikasi', keywords: ['siap dikirim', 'surat hasil'], isTab: true },
  { label: 'Verifikasi · Siap BAST', desc: 'Pembayaran PNBP sah, terbitkan BAST master fisik ke Distributor', path: '/internal/verifications?tab=BAST_READY', icon: PackageCheck, category: 'Tab · Verifikasi', keywords: ['bast', 'serah terima', 'fisik'], isTab: true },
  { label: 'Verifikasi · Riwayat', desc: 'Riwayat dan pelacakan berkas setelah verifikasi', path: '/internal/verifications?tab=COMPLETED', icon: History, category: 'Tab · Verifikasi', keywords: ['riwayat', 'selesai'], isTab: true },
  { label: 'Tanda Tangan Saya', desc: 'Berita acara & draf hasil menunggu konfirmasi tanda tangan', path: '/internal/signatures', icon: PenTool, category: 'Verifikasi Berkas', keywords: ['tte', 'tanda tangan', 'berita acara'] },
  { label: 'Verifikasi Pembayaran PNBP', desc: 'Validasi setoran PNBP SIMPONI & NTPN dari penerbit', path: '/internal/payments', icon: CreditCard, category: 'Verifikasi Berkas', keywords: ['pembayaran', 'pnbp', 'billing', 'simponi', 'ntpn', 'keuangan'] },
  { label: 'Pembayaran PNBP · Perlu Verifikasi', desc: 'Bukti setor penerbit yang menunggu validasi (PAID)', path: '/internal/payments?tab=PAID', icon: CreditCard, category: 'Tab · Pembayaran', keywords: ['perlu verifikasi', 'paid', 'pnbp'], isTab: true },
  { label: 'Pembayaran PNBP · Lunas & Sah', desc: 'Daftar setoran PNBP yang telah disahkan', path: '/internal/payments?tab=VERIFIED', icon: CreditCard, category: 'Tab · Pembayaran', keywords: ['lunas', 'sah', 'verified', 'pnbp'], isTab: true },
  { label: 'Arsip Dokumen', desc: 'Semua versi dokumen resmi untuk Posdok-Q', path: '/internal/archive', icon: FolderCheck, category: 'Verifikasi Berkas', keywords: ['arsip', 'posdok', 'dokumen', 'stt'] },
  { label: 'Pengaduan', desc: 'Aduan pelayanan yang ditugaskan kepada Anda', path: '/internal/complaints', icon: AlertTriangle, category: 'Verifikasi Berkas', keywords: ['pengaduan', 'aduan', 'komplain'] },
];

const DISTRIBUTOR_ITEMS = [
  { label: 'Pusat Kendali Operasional', desc: 'Dashboard ringkasan tugas distribusi hari ini', path: '/internal', icon: LayoutDashboard, category: 'Navigasi', keywords: ['dashboard', 'beranda', 'kendali'] },
  { label: 'Penerimaan Master Fisik', desc: 'Konfirmasi master fisik & BAST naskah dari Verifikator', path: '/internal/distributions/handover', icon: PackageCheck, category: 'Distribusi & Sidang', keywords: ['bast', 'serah terima', 'master fisik', 'handover'] },
  { label: 'Penugasan Tim Sidang', desc: 'Distribusi naskah ke tim pentashih dan monitoring sidang', path: '/internal/distributions/assignment', icon: Users, category: 'Distribusi & Sidang', keywords: ['distribusi', 'penugasan', 'tim sidang', 'pentashih'] },
  { label: 'Distribusi · Penugasan dan Review Hasil Pentashihan', desc: 'Penetapan tim pentashih dan review hasil sidang', path: '/internal/distributions?stage=MONITORING', icon: ShieldCheck, category: 'Tab · Distribusi', keywords: ['review', 'monitoring', 'sidang', 'pentashihan'], isTab: true },
  { label: 'Distribusi · Pengajuan STT & TU', desc: 'Ajukan naskah selesai tashih ke Tata Usaha untuk penerbitan STT', path: '/internal/distributions?stage=STT_LIFECYCLE', icon: FileText, category: 'Tab · Distribusi', keywords: ['stt', 'tu', 'tata usaha'], isTab: true },
  { label: 'Distribusi · Riwayat Penugasan', desc: 'Daftar riwayat penugasan tim sidang', path: '/internal/distributions?stage=ASSIGNMENT_HISTORY', icon: History, category: 'Tab · Distribusi', keywords: ['riwayat', 'penugasan'], isTab: true },
  { label: 'Pengesahan & Dokumen Tashih', desc: 'Berita acara sidang & penerbitan Surat Tanda Tashih (STT)', path: '/internal/documents', icon: FileText, category: 'Distribusi & Sidang', keywords: ['stt', 'berita acara', 'pengesahan', 'dokumen'] },
  { label: 'Riwayat Naskah Selesai', desc: 'Naskah yang sudah sampai tahap pengarsipan', path: '/internal/distributions/archive', icon: History, category: 'Distribusi & Sidang', keywords: ['riwayat', 'arsip', 'selesai'] },
  { label: 'Arsip Dokumen', desc: 'Semua arsip fisik & digital permohonan', path: '/internal/archive', icon: FolderCheck, category: 'Distribusi & Sidang', keywords: ['arsip', 'posdok', 'berkas'] },
  { label: 'Pengaduan', desc: 'Aduan pelayanan yang ditugaskan kepada Anda', path: '/internal/complaints', icon: AlertTriangle, category: 'Distribusi & Sidang', keywords: ['pengaduan', 'aduan', 'komplain'] },
];

const PENTASHIH_ITEMS = [
  { label: 'Pusat Kendali Operasional', desc: 'Dashboard ringkasan tugas sidang pentashihan', path: '/internal', icon: LayoutDashboard, category: 'Navigasi', keywords: ['dashboard', 'beranda', 'kendali'] },
  { label: 'Ruang Kerja Sidang Pentashihan', desc: 'Koreksi lafazh, harakat & tanda baca untuk naskah ditugaskan', path: '/internal/tashih', icon: BookOpen, category: 'Sidang Pentashihan', keywords: ['sidang pentashihan', 'tashih', 'juz', 'lafazh', 'review'] },
  { label: 'Sidang Pentashihan · Tugas Sidang Awal', desc: 'Daftar tugas pemeriksaan tahap awal per juz', path: '/internal/tashih', icon: BookOpen, category: 'Tab · Pentashihan', keywords: ['awal', 'sidang awal', 'juz'], isTab: true },
  { label: 'Sidang Pentashihan · Tashih Revisi & Dumi', desc: 'Pemeriksaan perbaikan naskah & contoh cetak (dumi)', path: '/internal/tashih?tab=REVISION', icon: RotateCcw, category: 'Tab · Pentashihan', keywords: ['revisi', 'dumi', 'perbaikan'], isTab: true },
  { label: 'Sidang Pentashihan · Riwayat Selesai', desc: 'Daftar penugasan sidang pentashihan yang telah selesai', path: '/internal/tashih?tab=COMPLETED', icon: History, category: 'Tab · Pentashihan', keywords: ['riwayat', 'selesai'], isTab: true },
  { label: 'Pengaduan Kesalahan Cetak', desc: 'Aduan cetak mushaf yang ditugaskan kepada Anda', path: '/internal/complaints', icon: AlertTriangle, category: 'Sidang Pentashihan', keywords: ['pengaduan', 'aduan', 'kesalahan cetak', 'mushaf'] },
  { label: 'Arsip Dokumen', desc: 'Telusuri arsip dokumen dan riwayat berkas pendaftaran', path: '/internal/archive', icon: FolderCheck, category: 'Dokumen', keywords: ['arsip', 'berkas', 'dokumen'] },
  { label: 'Rekap Pelaporan', desc: 'Rekap penugasan sidang dan kegiatan Anda', path: '/internal/rekap-pelaporan', icon: BarChart3, category: 'Sidang Pentashihan', keywords: ['rekap', 'laporan', 'kinerja', 'ekspor'] },
  ...SUPERVISION_ITEMS,
];

const DOKUMENTATOR_ITEMS = [
  { label: 'Pusat Kendali Operasional', desc: 'Dashboard ringkasan tugas dokumentasi & STT', path: '/internal', icon: LayoutDashboard, category: 'Navigasi', keywords: ['dashboard', 'beranda', 'kendali'] },
  { label: 'Pengesahan & Terbit STT', desc: 'Surat Tanda Tashih, Berita Acara, & pencatatan deposit cetak', path: '/internal/documents', icon: Award, category: 'Dokumentasi & Posdok-Q', keywords: ['stt', 'deposit', 'cetak', 'dokumentator', 'berita acara'] },
  { label: 'Pengesahan & Terbit STT · Siap STT', desc: 'Naskah yang siap diterbitkan draf Surat Tanda Tashih', path: '/internal/documents?tab=READY_FOR_STT', icon: Award, category: 'Tab · Dokumentasi', keywords: ['siap stt', 'draf stt'], isTab: true },
  { label: 'Pengesahan & Terbit STT · STT Terbit', desc: 'Daftar naskah yang STT-nya sudah terbit dan menunggu arsip', path: '/internal/documents?tab=STT_ISSUED', icon: Award, category: 'Tab · Dokumentasi', keywords: ['stt terbit', 'deposit'], isTab: true },
  { label: 'Arsip Dokumen Posdok-Q', desc: 'Penyimpanan master fisik & digital', path: '/internal/archive', icon: FolderCheck, category: 'Dokumentasi & Posdok-Q', keywords: ['arsip', 'posdok', 'master', 'berkas'] },
  { label: 'Pengaduan', desc: 'Aduan pelayanan yang ditugaskan kepada Anda', path: '/internal/complaints', icon: AlertTriangle, category: 'Dokumentasi & Posdok-Q', keywords: ['pengaduan', 'aduan', 'komplain'] },
];

const buildHeadOrPemarafItems = (isPemaraf) => [
  ...(isPemaraf ? [] : [{ label: 'Kendali Operasional', desc: 'Dashboard pimpinan dan ringkasan antrean operasional', path: '/internal', icon: LayoutDashboard, category: 'Kepala LPMQ', keywords: ['dashboard', 'beranda', 'kendali'] }]),
  {
    label: 'Antrean Paraf & Pengesahan',
    desc: isPemaraf ? 'Centang & paraf banyak dokumen sekaligus sebelum pengesahan Kepala LPMQ' : 'Centang & sahkan dokumen yang parafnya sudah lengkap',
    path: '/internal/paraf',
    icon: isPemaraf ? Stamp : ShieldCheck,
    category: isPemaraf ? 'Pemaraf' : 'Kepala LPMQ',
    keywords: ['paraf', 'antrean paraf', 'antrean pengesahan', 'tte', 'stt'],
  },
  { label: 'Persetujuan Verifikasi', desc: 'Telaah & persetujuan draf surat hasil verifikasi', path: '/internal/verifications?tab=WAITING_APPROVAL', icon: CheckSquare, category: isPemaraf ? 'Pemaraf' : 'Kepala LPMQ', keywords: ['verifikasi', 'persetujuan', 'draf'] },
  { label: 'Monitoring & Paraf Sidang', desc: 'Keputusan sidang pentashihan yang menunggu paraf atau pengesahan', path: '/internal/distributions/monitoring', icon: ShieldCheck, category: isPemaraf ? 'Pemaraf' : 'Kepala LPMQ', keywords: ['monitoring', 'sidang', 'paraf', 'distribusi'] },
  { label: 'Riwayat Penugasan', desc: 'Rekam jejak penugasan pentashih per iterasi', path: '/internal/distributions/history', icon: History, category: isPemaraf ? 'Pemaraf' : 'Kepala LPMQ', keywords: ['riwayat', 'penugasan', 'pentashih', 'sidang'] },
  { label: 'Pusat Tanda Tangan (TTE)', desc: 'Daftar dokumen menunggu paraf dan tanda tangan resmi pimpinan', path: '/internal/signatures', icon: PenTool, category: isPemaraf ? 'Pemaraf' : 'Kepala LPMQ', keywords: ['tte', 'tanda tangan', 'berita acara', 'stt'] },
  { label: 'Tanda Tangan · Menunggu Tanda Tangan Saya', desc: 'Dokumen yang giliran ditandatangani atau diparaf saat ini', path: '/internal/signatures?tab=NEED_MY_SIGN', icon: PenTool, category: 'Tab · TTE', keywords: ['menunggu', 'tte', 'paraf'], isTab: true },
  { label: 'Tanda Tangan · Sudah Ditandatangani', desc: 'Riwayat dokumen yang telah ditandatangani', path: '/internal/signatures?tab=SIGNED', icon: PenTool, category: 'Tab · TTE', keywords: ['sudah', 'selesai', 'riwayat tte'], isTab: true },
  { label: 'Penetapan STT', desc: 'Pengesahan Surat Tanda Tashih dan dokumentasi', path: '/internal/documents', icon: Award, category: isPemaraf ? 'Pemaraf' : 'Kepala LPMQ', keywords: ['stt', 'penetapan', 'berita acara'] },
  { label: 'Arsip Dokumen', desc: 'Semua versi dokumen resmi untuk Posdok-Q', path: '/internal/archive', icon: FolderCheck, category: 'Dokumen', keywords: ['arsip', 'posdok', 'berkas'] },
  ...(isPemaraf ? [] : [{ label: 'Persetujuan Kegiatan', desc: 'Rencana, laporan, sanksi, dan instrumen', path: '/internal/persetujuan-pengawasan', icon: CheckSquare, category: 'Pembinaan & Pengawasan', keywords: ['persetujuan', 'sanksi', 'pembinaan', 'pengawasan'] }]),
  ...SUPERVISION_ITEMS,
  ...KEPALA_AND_PEMARAF_REPORTS,
];

const ADMIN_INTERNAL_ITEMS = [
  { label: 'Kendali Operasional', desc: 'Dashboard ringkasan operasional seluruh alur LPMQ', path: '/internal', icon: LayoutDashboard, category: 'Kendali Utama', keywords: ['dashboard', 'beranda', 'kendali'] },
  { label: '1. Pendaftaran Penerbit', desc: 'Verifikasi profil, legalitas, & NIP penerbit', path: '/internal/publishers', icon: Users, category: 'Alur Pentashihan', keywords: ['penerbit', 'akun', 'registrasi penerbit', 'legalitas'] },
  { label: 'Pendaftaran Penerbit · Menunggu Verifikasi', desc: 'Permohonan akun penerbit baru berstatus Diajukan', path: '/internal/publishers?tab=DIAJUKAN', icon: Users, category: 'Tab · Penerbit', keywords: ['diajukan', 'menunggu verifikasi'], isTab: true },
  { label: 'Pendaftaran Penerbit · Perlu Perbaikan', desc: 'Permohonan akun penerbit yang dikembalikan untuk perbaikan', path: '/internal/publishers?tab=PERLU_PERBAIKAN', icon: Users, category: 'Tab · Penerbit', keywords: ['perlu perbaikan', 'revisi akun'], isTab: true },
  { label: 'Pendaftaran Penerbit · Disetujui', desc: 'Daftar akun penerbit yang telah disetujui', path: '/internal/publishers?tab=DISETUJUI', icon: Users, category: 'Tab · Penerbit', keywords: ['disetujui', 'aktif'], isTab: true },
  { label: '2. Intake Master Fisik', desc: 'Penerimaan master fisik naskah cetak A4 di loket LPMQ', path: '/internal/master-intake', icon: PackageCheck, category: 'Alur Pentashihan', keywords: ['intake', 'fisik', 'a4', 'loket'] },
  { label: '3. Penugasan Verifikator', desc: 'Disposisi tim verifikator berkas setelah master fisik diterima', path: '/internal/verifications?tab=NEED_ASSIGNMENT', icon: UserCheck, category: 'Alur Pentashihan', keywords: ['disposisi', 'penugasan', 'verifikator'] },
  { label: 'Penugasan Verifikator · Sudah Ditugaskan', desc: 'Daftar naskah yang sudah diterbitkan disposisi verifikasinya', path: '/internal/verifications?tab=NEED_ASSIGNMENT&subview=ASSIGNED', icon: UserCheck, category: 'Tab · Verifikasi', keywords: ['disposisi', 'sudah ditugaskan'], isTab: true },
  { label: '4. Verifikasi Berkas', desc: 'Penugasan & telaah berkas naskah oleh verifikator', path: '/internal/verifications?tab=ASSIGNED', icon: CheckSquare, category: 'Alur Pentashihan', keywords: ['verifikasi', 'berkas', 'pemeriksaan'] },
  { label: '5. Distribusi Sidang Tashih', desc: 'Serah terima master fisik & penugasan tim sidang', path: '/internal/distributions', icon: Users, category: 'Alur Pentashihan', keywords: ['distribusi', 'bast', 'sidang', 'penugasan'] },
  { label: 'Distribusi · 1. Serah-Terima Fisik dari Verifikator', desc: 'Antrean penerimaan master fisik per juz dari Verifikator', path: '/internal/distributions?stage=HANDOVER', icon: PackageCheck, category: 'Tab · Distribusi', keywords: ['bast', 'serah terima', 'handover'], isTab: true },
  { label: 'Distribusi · 2. Penugasan dan Review Hasil Pentashihan', desc: 'Penetapan tim pentashih dan review hasil sidang', path: '/internal/distributions?stage=MONITORING', icon: ShieldCheck, category: 'Tab · Distribusi', keywords: ['review', 'monitoring', 'sidang'], isTab: true },
  { label: 'Distribusi · 3. Pengajuan STT & TU', desc: 'Pengajuan naskah selesai tashih ke Tata Usaha', path: '/internal/distributions?stage=STT_LIFECYCLE', icon: FileText, category: 'Tab · Distribusi', keywords: ['stt', 'tu', 'tata usaha'], isTab: true },
  { label: 'Distribusi · 4. Riwayat Penugasan', desc: 'Arsip riwayat penugasan tim sidang', path: '/internal/distributions?stage=ASSIGNMENT_HISTORY', icon: History, category: 'Tab · Distribusi', keywords: ['riwayat', 'penugasan'], isTab: true },
  { label: '6. Sidang Pentashihan', desc: 'Koreksi lafazh, harakat & naskah dumi', path: '/internal/tashih', icon: BookOpen, category: 'Alur Pentashihan', keywords: ['tashih', 'sidang', 'dumi'] },
  { label: '7. Proses Perbaikan', desc: 'Naskah di penerbit & status kirim perbaikan', path: '/internal/revision-process', icon: RotateCcw, category: 'Alur Pentashihan', keywords: ['revisi', 'perbaikan', 'pengingat'] },
  { label: '8. Pengesahan & STT', desc: 'Berita acara & Surat Tanda Tashih', path: '/internal/documents', icon: Award, category: 'Alur Pentashihan', keywords: ['stt', 'berita acara', 'pengesahan'] },
  { label: '9. Pengarsipan Naskah', desc: 'Arsip fisik Posdok-Q & digital', path: '/internal/archive', icon: FolderCheck, category: 'Alur Pentashihan', keywords: ['arsip', 'posdok', 'berkas'] },
  { label: 'Kelola Landing Page', desc: 'Konten, berita, FAQ, pengaduan & regulasi publik', path: '/internal/landing-page', icon: PanelsTopLeft, category: 'Tata Kelola Informasi', keywords: ['landing page', 'regulasi', 'faq', 'pengaduan'] },
  ...ADMIN_AND_SUPERADMIN_LANDING_TABS,
  { label: 'Permohonan Master', desc: 'Permohonan master mushaf dari penerbit', path: '/internal/master-requests', icon: FileSignature, category: 'Tata Kelola Informasi', keywords: ['master', 'mushaf'] },
  { label: 'Permohonan Master · Kelola Master', desc: 'Atur nama master di formulir permohonan dan tautan unduhnya', path: '/internal/master-requests?tab=kelola', icon: Library, category: 'Tab · Master', keywords: ['katalog', 'tautan', 'unduh', 'link', 'master'], isTab: true },
  { label: 'Dashboard Laporan', desc: 'Rekap aktivitas pelayanan LPMQ', path: '/internal/reports', icon: BarChart3, category: 'Laporan', keywords: ['laporan', 'statistik', 'ekspor', 'kinerja'] },
  { label: 'Dashboard Laporan SLA', desc: 'Capaian dan persentase kepatuhan SLA tiap proses', path: '/internal/reports/sla', icon: BarChart3, category: 'Laporan', keywords: ['sla', 'kepatuhan', 'memenuhi', 'melebihi'] },
  ...SUPERVISION_ITEMS,
];

const SUPERADMIN_ITEMS = [
  { label: 'Kendali Operasional', desc: 'Dashboard ringkasan operasional seluruh sistem', path: '/internal', icon: LayoutDashboard, category: 'Kendali Utama', keywords: ['dashboard', 'beranda', 'kendali'] },
  { label: '1. Pendaftaran Penerbit', desc: 'Verifikasi profil & NIP penerbit', path: '/internal/publishers', icon: Users, category: 'Alur Pentashihan', keywords: ['penerbit', 'akun', 'registrasi penerbit'] },
  { label: 'Pendaftaran Penerbit · Menunggu Verifikasi', desc: 'Permohonan akun penerbit baru berstatus Diajukan', path: '/internal/publishers?tab=DIAJUKAN', icon: Users, category: 'Tab · Penerbit', keywords: ['diajukan', 'menunggu verifikasi'], isTab: true },
  { label: 'Pendaftaran Penerbit · Perlu Perbaikan', desc: 'Permohonan akun penerbit yang perlu diperbaiki', path: '/internal/publishers?tab=PERLU_PERBAIKAN', icon: Users, category: 'Tab · Penerbit', keywords: ['perlu perbaikan', 'revisi akun'], isTab: true },
  { label: 'Pendaftaran Penerbit · Disetujui', desc: 'Daftar akun penerbit yang disetujui', path: '/internal/publishers?tab=DISETUJUI', icon: Users, category: 'Tab · Penerbit', keywords: ['disetujui', 'aktif'], isTab: true },
  { label: '2. Intake Master Fisik', desc: 'Penerimaan master fisik naskah cetak A4', path: '/internal/master-intake', icon: PackageCheck, category: 'Alur Pentashihan', keywords: ['intake', 'fisik', 'a4', 'loket'] },
  { label: '3. Verifikasi Berkas', desc: 'Penugasan & pemeriksaan naskah', path: '/internal/verifications', icon: CheckSquare, category: 'Alur Pentashihan', keywords: ['verifikasi', 'disposisi', 'berkas', 'kalkulator'] },
  { label: 'Verifikasi · Perlu Penugasan (Disposisi)', desc: 'Daftar naskah siap ditugaskan ke verifikator', path: '/internal/verifications?tab=NEED_ASSIGNMENT', icon: UserCheck, category: 'Tab · Verifikasi', keywords: ['disposisi', 'perlu penugasan'], isTab: true },
  { label: 'Verifikasi · Pemeriksaan Berkas', desc: 'Naskah yang sedang diperiksa verifikator', path: '/internal/verifications?tab=ASSIGNED', icon: CheckSquare, category: 'Tab · Verifikasi', keywords: ['pemeriksaan berkas', 'assigned'], isTab: true },
  { label: 'Verifikasi · Menunggu Persetujuan', desc: 'Draf surat hasil menunggu persetujuan Kepala LPMQ', path: '/internal/verifications?tab=WAITING_APPROVAL', icon: CheckSquare, category: 'Tab · Verifikasi', keywords: ['menunggu persetujuan', 'kepala'], isTab: true },
  { label: 'Verifikasi · Konfirmasi Internal', desc: 'Berita Acara & Surat Pemberitahuan menunggu tanda tangan', path: '/internal/verifications?tab=WAITING_SIGNATURE', icon: PenTool, category: 'Tab · Verifikasi', keywords: ['konfirmasi internal', 'tte'], isTab: true },
  { label: 'Verifikasi · Siap Dikirim', desc: 'Surat hasil yang siap dikirim ke penerbit', path: '/internal/verifications?tab=READY_TO_SEND', icon: CheckSquare, category: 'Tab · Verifikasi', keywords: ['siap dikirim'], isTab: true },
  { label: 'Verifikasi · Siap BAST', desc: 'Pembayaran sah, terbitkan BAST master fisik ke Distributor', path: '/internal/verifications?tab=BAST_READY', icon: PackageCheck, category: 'Tab · Verifikasi', keywords: ['bast', 'serah terima'], isTab: true },
  { label: 'Verifikasi · Riwayat', desc: 'Riwayat dan pelacakan berkas pasca verifikasi', path: '/internal/verifications?tab=COMPLETED', icon: History, category: 'Tab · Verifikasi', keywords: ['riwayat'], isTab: true },
  { label: '4. Pembayaran PNBP', desc: 'Setoran PNBP SIMPONI & validasi bayar', path: '/internal/payments', icon: CreditCard, category: 'Alur Pentashihan', keywords: ['pembayaran', 'pnbp', 'billing', 'simponi', 'ntpn', 'keuangan'] },
  { label: 'Pembayaran PNBP · Perlu Verifikasi', desc: 'Bukti setor penerbit yang menunggu validasi (PAID)', path: '/internal/payments?tab=PAID', icon: CreditCard, category: 'Tab · Pembayaran', keywords: ['perlu verifikasi', 'paid', 'pnbp'], isTab: true },
  { label: 'Pembayaran PNBP · Menunggu', desc: 'Tagihan kode billing yang belum dibayar (UNPAID)', path: '/internal/payments?tab=UNPAID', icon: CreditCard, category: 'Tab · Pembayaran', keywords: ['unpaid', 'menunggu bayar', 'billing'], isTab: true },
  { label: 'Pembayaran PNBP · Lunas & Sah', desc: 'Riwayat pembayaran PNBP yang sudah terverifikasi', path: '/internal/payments?tab=VERIFIED', icon: CreditCard, category: 'Tab · Pembayaran', keywords: ['lunas', 'sah', 'verified'], isTab: true },
  { label: '5. Distribusi Sidang Tashih', desc: 'Serah-terima fisik & tim sidang', path: '/internal/distributions', icon: Users, category: 'Alur Pentashihan', keywords: ['distribusi', 'bast', 'sidang', 'penugasan'] },
  { label: 'Distribusi · 1. Serah-Terima Fisik dari Verifikator', desc: 'Antrean penerimaan master fisik per juz dari Verifikator', path: '/internal/distributions?stage=HANDOVER', icon: PackageCheck, category: 'Tab · Distribusi', keywords: ['bast', 'serah terima', 'handover'], isTab: true },
  { label: 'Distribusi · 2. Penugasan dan Review Hasil Pentashihan', desc: 'Penetapan tim pentashih, monitoring & review sidang', path: '/internal/distributions?stage=MONITORING', icon: ShieldCheck, category: 'Tab · Distribusi', keywords: ['review', 'monitoring', 'sidang', 'pentashihan'], isTab: true },
  { label: 'Distribusi · 3. Pengajuan STT & TU', desc: 'Pengajuan naskah selesai tashih ke Tata Usaha', path: '/internal/distributions?stage=STT_LIFECYCLE', icon: FileText, category: 'Tab · Distribusi', keywords: ['stt', 'tu', 'tata usaha'], isTab: true },
  { label: 'Distribusi · 4. Riwayat Penugasan', desc: 'Daftar riwayat penugasan tim sidang', path: '/internal/distributions?stage=ASSIGNMENT_HISTORY', icon: History, category: 'Tab · Distribusi', keywords: ['riwayat', 'penugasan'], isTab: true },
  { label: '6. Sidang Pentashihan', desc: 'Koreksi lafazh, harakat & naskah dumi', path: '/internal/tashih', icon: BookOpen, category: 'Alur Pentashihan', keywords: ['tashih', 'sidang', 'juz', 'dumi'] },
  { label: 'Sidang Pentashihan · Tashih Revisi & Dumi', desc: 'Pemeriksaan perbaikan naskah & contoh cetak (dumi)', path: '/internal/tashih?tab=REVISION', icon: RotateCcw, category: 'Tab · Pentashihan', keywords: ['revisi', 'dumi'], isTab: true },
  { label: '7. Proses Perbaikan', desc: 'Naskah di penerbit & status kirim perbaikan', path: '/internal/revision-process', icon: RotateCcw, category: 'Alur Pentashihan', keywords: ['revisi', 'perbaikan', 'pengingat'] },
  { label: '8. Pengesahan & Terbit STT', desc: 'Berita acara final & Surat Tanda Tashih', path: '/internal/documents', icon: Award, category: 'Alur Pentashihan', keywords: ['stt', 'berita acara', 'deposit', 'cetak'] },
  { label: 'Pengesahan & Terbit STT · Siap STT', desc: 'Naskah yang siap diterbitkan draf Surat Tanda Tashih', path: '/internal/documents?tab=READY_FOR_STT', icon: Award, category: 'Tab · Dokumentasi', keywords: ['siap stt'], isTab: true },
  { label: '9. Pengarsipan Naskah', desc: 'Semua versi fisik & digital Posdok-Q', path: '/internal/archive', icon: FolderCheck, category: 'Alur Pentashihan', keywords: ['arsip', 'posdok', 'berkas'] },
  { label: 'Identitas dan Akses', desc: 'Kelola akun, peran, dan wewenang pengguna', path: '/internal/users', icon: Users, category: 'Tata Kelola Sistem', keywords: ['user', 'pengguna', 'akun', 'role', 'nip'] },
  { label: 'Rotasi Tim Inti', desc: 'Roster sembilan tim inti dan giliran berikutnya', path: '/internal/core-teams', icon: Users, category: 'Tata Kelola Sistem', keywords: ['tim inti', 'rotasi', 'cuti'] },
  { label: 'Kelompok Tim Pentashih', desc: 'Kelompok pentashih untuk penugasan sidang', path: '/internal/pentashih-teams', icon: Users, category: 'Tata Kelola Sistem', keywords: ['pentashih', 'kelompok', 'tim'] },
  { label: 'Data Induk dan Parameter', desc: 'Tarif PNBP, SLA, kategori mushaf, dan layanan tambahan', path: '/internal/settings', icon: Settings, category: 'Tata Kelola Sistem', keywords: ['tarif', 'pnbp', 'sla', 'parameter', 'master data'] },
  { label: 'Direktori Penerbit', desc: 'Direktori penerbit mushaf Al-Qur’an terverifikasi', path: '/internal/publisher-directory', icon: BookOpen, category: 'Tata Kelola Sistem', keywords: ['direktori', 'provinsi', 'penerbit'] },
  { label: 'Kelola Landing Page', desc: 'Konten, regulasi, FAQ & pengaduan landing page', path: '/internal/landing-page', icon: PanelsTopLeft, category: 'Tata Kelola Sistem', keywords: ['landing page', 'regulasi', 'faq', 'pengaduan'] },
  ...ADMIN_AND_SUPERADMIN_LANDING_TABS,
  { label: 'Permohonan Master', desc: 'Permohonan master mushaf dari penerbit', path: '/internal/master-requests', icon: FileSignature, category: 'Tata Kelola Sistem', keywords: ['master', 'mushaf'] },
  { label: 'Permohonan Master · Kelola Master', desc: 'Nama master di formulir permohonan dan tautan unduhnya', path: '/internal/master-requests?tab=kelola', icon: Library, category: 'Tab · Master', keywords: ['master', 'katalog', 'tautan', 'unduh', 'link'], isTab: true },
  { label: 'Survei · Nama Survei', desc: 'Kelola daftar survei kepuasan masyarakat', path: '/internal/surveys?tab=survei', icon: ClipboardList, category: 'Tata Kelola Sistem', keywords: ['survei', 'ikm', 'ipak'] },
  { label: 'Survei · Nama Unsur', desc: 'Kelola unsur penilaian survei kepuasan', path: '/internal/surveys?tab=unsur', icon: ClipboardList, category: 'Tab · Survei', keywords: ['unsur', 'survei'], isTab: true },
  { label: 'Survei · Pertanyaan Survei', desc: 'Kelola bank pertanyaan survei', path: '/internal/surveys?tab=pertanyaan', icon: ClipboardList, category: 'Tab · Survei', keywords: ['pertanyaan', 'survei'], isTab: true },
  { label: 'Survei · Pemilihan Survei', desc: 'Atur survei aktif yang ditampilkan', path: '/internal/surveys?tab=pemilihan', icon: ClipboardList, category: 'Tab · Survei', keywords: ['pemilihan', 'survei'], isTab: true },
  { label: 'Survei · Jawaban Survei', desc: 'Lihat rincian jawaban responden survei', path: '/internal/surveys?tab=jawaban', icon: ClipboardList, category: 'Tab · Survei', keywords: ['jawaban', 'survei'], isTab: true },
  { label: 'Survei · Responden Survei', desc: 'Daftar responden pengisi survei', path: '/internal/surveys?tab=responden', icon: ClipboardList, category: 'Tab · Survei', keywords: ['responden', 'survei'], isTab: true },
  { label: 'Survei · Laporan Survei', desc: 'Rekapitulasi nilai dan laporan IKM/IPAK', path: '/internal/surveys?tab=laporan', icon: ClipboardList, category: 'Tab · Survei', keywords: ['laporan survei', 'ikm', 'ipak'], isTab: true },
  ...KEPALA_AND_PEMARAF_REPORTS,
  ...SUPERVISION_ITEMS,
];

const COMMANDS_BY_ROLE = {
  PENERBIT: PUBLISHER_ITEMS,
  VERIFIKATOR: VERIFIKATOR_ITEMS,
  DISTRIBUTOR: DISTRIBUTOR_ITEMS,
  PENTASHIH: PENTASHIH_ITEMS,
  DOKUMENTATOR: DOKUMENTATOR_ITEMS,
  PEMARAF: buildHeadOrPemarafItems(true),
  KEPALA_LPMQ: buildHeadOrPemarafItems(false),
  ADMIN_INTERNAL: ADMIN_INTERNAL_ITEMS,
  SUPERADMIN: SUPERADMIN_ITEMS,
};

export function getCommandsForActiveRole(activeRole) {
  const list = COMMANDS_BY_ROLE[activeRole] || [];
  return Array.from(new Map(list.map((item) => [`${item.path}::${item.label}`, item])).values());
}

export function filterCommandsByQuery(commands, rawQuery) {
  const q = String(rawQuery || '').trim().replace(/\s+/g, ' ').toLowerCase();
  if (!q) {
    return commands.filter((cmd) => !cmd.isTab);
  }

  return commands
    .map((cmd) => {
      const label = cmd.label.toLowerCase();
      const desc = (cmd.desc || '').toLowerCase();
      const category = (cmd.category || '').toLowerCase();
      const keywords = (cmd.keywords || []).map((kw) => kw.toLowerCase());

      let score = 0;
      if (label === q) score = 5;
      else if (label.startsWith(q)) score = 4;
      else if (label.includes(q)) score = 3;
      else if (keywords.some((kw) => kw.includes(q))) score = 2;
      else if (category.includes(q) || desc.includes(q)) score = 1;

      return score > 0 ? { cmd, score } : null;
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score || (a.cmd.isTab ? 1 : 0) - (b.cmd.isTab ? 1 : 0))
    .map((entry) => entry.cmd);
}
