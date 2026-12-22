export const ACTIVITY_STATUS = {
  DRAF: ['Draf', 'default'], DIAJUKAN: ['Diajukan', 'warning'], DIKEMBALIKAN: ['Dikembalikan', 'danger'], DISETUJUI: ['Disetujui', 'info'],
  BERLANGSUNG: ['Berlangsung', 'info'], MENUNGGU_LAPORAN: ['Menunggu laporan', 'warning'], SELESAI: ['Selesai', 'success'], DIBATALKAN: ['Dibatalkan', 'default'],
};
export const FINDING_STATUS = {
  BARU: ['Baru', 'warning'], TERVERIFIKASI: ['Terverifikasi', 'info'], MENUNGGU_PENERBIT: ['Menunggu penerbit', 'warning'],
  DIPERIKSA_ULANG: ['Diperiksa ulang', 'info'], DITUTUP: ['Ditutup', 'success'],
};
export const SEVERITY = { KRITIS: ['Kritis', 'danger'], MAYOR: ['Mayor', 'warning'], MINOR: ['Minor', 'default'] };
export const SEVERITY_HELP = {
  KRITIS: 'Ayat hilang atau salah, harakat mengubah bacaan, halaman tertukar. Langsung diteruskan ke pimpinan.',
  MAYOR: 'Tanpa STT, STT kedaluwarsa, atau desain berubah tanpa tashih baru.',
  MINOR: 'Alamat penerbit atau tahun terbit tidak lengkap.',
};
export const REFERENCE_STATUS = { USULAN: ['Usulan', 'warning'], BERLAKU: ['Berlaku', 'success'], DITARIK: ['Ditarik', 'default'] };
export const DECISION = { MENUNGGU: ['Menunggu keputusan', 'warning'], DISETUJUI: ['Disetujui', 'success'], DITOLAK: ['Ditolak', 'danger'] };
export const ATTENDANCE = {
  DIUNDANG: ['Belum konfirmasi', 'default'], KONFIRMASI: ['Konfirmasi hadir', 'info'], BERHALANGAN: ['Berhalangan', 'warning'], HADIR: ['Hadir', 'success'], TIDAK_HADIR: ['Tidak hadir', 'danger'],
};

export const SCALES = { WILAYAH: 'Wilayah', REGIONAL: 'Regional', NASIONAL: 'Nasional' };
export const COACHING_TYPES = {
  PEMBINAAN_PENTASHIHAN: 'Pembinaan pentashihan', PELAKU_USAHA: 'Pembinaan pelaku usaha', PENGGUNA: 'Pembinaan pengguna', BIMBINGAN: 'Bimbingan prosedur dan materi',
};
export const METHODS = { LURING: 'Luring', DARING: 'Daring', HIBRIDA: 'Hibrida' };
export const OBJECT_TYPES = { PENTASHIHAN: 'Pentashihan', PENERBITAN_PENCETAKAN: 'Penerbitan dan pencetakan', PEREDARAN: 'Peredaran' };
export const ORIGINS = { DALAM_NEGERI: 'Dalam negeri', LUAR_NEGERI: 'Luar negeri', DIGITAL: 'Digital' };
export const SANCTIONS = {
  TEGURAN: 'Teguran', PERINGATAN: 'Peringatan', PENARIKAN_LARANGAN_EDAR: 'Penarikan dan pelarangan edar', PENCABUTAN_IZIN: 'Pencabutan STT atau Surat Izin Edar',
};
export const FINDING_TYPES = [
  'Ayat hilang atau salah', 'Kesalahan huruf', 'Kesalahan harakat', 'Kesalahan tanda baca atau waqaf', 'Halaman tertukar atau hilang', 'Tanpa STT', 'STT kedaluwarsa',
  'Desain berubah tanpa tashih baru', 'Tidak sesuai master', 'Identitas penerbit tidak lengkap', 'Limbah cetak tidak dikelola', 'Lainnya',
];

export const KINDS = {
  PEMBINAAN: { title: 'Pembinaan Pentashihan', path: '/internal/pembinaan', types: COACHING_TYPES, typeKey: 'coaching_type', typeLabel: 'Jenis pembinaan' },
  PENGAWASAN: { title: 'Pengawasan Mushaf', path: '/internal/pengawasan', types: OBJECT_TYPES, typeKey: 'object_type', typeLabel: 'Objek pengawasan' },
};

export const inputClass = 'w-full min-h-[44px] rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-brand-700 focus:ring-2 focus:ring-brand-700/20 disabled:opacity-60';

// Kolom tanggal dari server adalah tengah malam UTC.
export const formatDay = value => (value ? new Date(value).toLocaleDateString('id-ID', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' }) : '-');
export const formatPeriod = item => (item.starts_on === item.ends_on ? formatDay(item.starts_on) : `${formatDay(item.starts_on)} – ${formatDay(item.ends_on)}`);
export const formatTime = value => (value ? new Date(value).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'medium', timeStyle: 'short' }) : '-');
export const todayWib = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
