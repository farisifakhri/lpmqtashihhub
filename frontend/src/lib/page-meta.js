export const SITE_URL = 'https://tashihv2.lpmqkemenag.id';
const DEFAULT_TITLE = 'LPMQ - Layanan Surat Tanda Tashih (Kemenag RI)';

// Halaman publik yang boleh tampil di mesin pencari. Rute lain (portal, tautan bertoken) otomatis noindex.
// Alamat baru di sini wajib ditambahkan juga ke public/sitemap.xml (dijaga page-meta.test.js).
export const PUBLIC_PAGES = {
  '/': { title: DEFAULT_TITLE, description: "Layanan resmi Lajnah Pentashihan Mushaf Al-Qur'an Kementerian Agama RI: ajukan Surat Tanda Tashih secara daring, pantau proses pentashihan, dan cek keaslian surat." },
  '/informasi/regulasi-penerbit-mushaf': { title: "Regulasi Penerbit Mushaf Al-Qur'an", description: "Peraturan dan ketentuan penerbitan, pentashihan, dan peredaran mushaf Al-Qur'an di Indonesia." },
  '/informasi/panduan-permohonan-surat-tanda-tashih': { title: 'Panduan Permohonan Surat Tanda Tashih', description: "Panduan bagi penerbit untuk mengajukan Surat Tanda Tashih atau Surat Izin Edar mushaf Al-Qur'an.", hasDetail: true },
  '/informasi/sop-pelayanan-surat-tanda-tashih': { title: 'SOP Pelayanan Surat Tanda Tashih', description: "Standar operasional prosedur pelayanan Surat Tanda Tashih di Lajnah Pentashihan Mushaf Al-Qur'an.", hasDetail: true },
  '/informasi/direktori-penerbit-mushaf': { title: "Direktori Penerbit Mushaf Al-Qur'an", description: "Daftar penerbit mushaf Al-Qur'an yang terdaftar di Lajnah Pentashihan Mushaf Al-Qur'an." },
  '/informasi/survei-ikm-ipak-pelayanan-surat-tanda-tashih': { title: 'Hasil Survei Pelayanan Surat Tanda Tashih', description: 'Hasil survei kepuasan masyarakat dan persepsi anti korupsi pengguna layanan Surat Tanda Tashih.' },
  '/informasi/siaran-pers': { title: 'Siaran Pers', description: "Siaran pers Lajnah Pentashihan Mushaf Al-Qur'an Kementerian Agama RI.", hasDetail: true },
  '/informasi/unduh-dokumen-pelayanan-surat-tanda-tashih': { title: 'Unduh Dokumen Pelayanan Surat Tanda Tashih', description: 'Unduh formulir dan dokumen pendukung permohonan Surat Tanda Tashih atau Surat Izin Edar.' },
  '/pengaduan/kesalahan-cetak-mushaf': { title: "Pengaduan Kesalahan Cetak Mushaf Al-Qur'an", description: "Laporkan kesalahan cetak pada mushaf Al-Qur'an yang beredar di Indonesia." },
  '/pengaduan/pelayanan-surat-tanda-tashih': { title: 'Pengaduan Pelayanan Surat Tanda Tashih', description: 'Sampaikan pengaduan tentang pelayanan Surat Tanda Tashih atau Surat Izin Edar.' },
  '/pengaduan/lacak': { title: 'Lacak Pengaduan', description: 'Pantau perkembangan pengaduan Anda dengan kode pengaduan.' },
  '/faq': { title: 'Pertanyaan yang Sering Diajukan (FAQ)', description: "Jawaban atas pertanyaan seputar layanan tashih, mushaf standar Indonesia, dan regulasi mushaf Al-Qur'an." },
  '/kebijakan-privasi': { title: 'Kebijakan Privasi', description: "Cara LPMQ mengumpulkan, menggunakan, menyimpan, dan melindungi data pribadi pengguna Layanan Tashih Online." },
  '/syarat-ketentuan': { title: 'Syarat dan Ketentuan', description: 'Ketentuan penggunaan Layanan Tashih Online bagi penerbit, pengadu, dan masyarakat.' },
  '/pencarian-tanda-tashih': { title: 'Cek Tanda Tashih', description: "Cari mushaf Al-Qur'an yang sudah memiliki Surat Tanda Tashih." },
  '/cek-dokumen': { title: 'Cek Keaslian Surat Tanda Tashih', description: 'Periksa keaslian Surat Tanda Tashih dengan mengunggah berkas PDF atau memakai kode QR.' },
  '/verifikasi/sertifikat': { title: 'Verifikasi Sertifikat Penerbit', description: "Periksa keabsahan sertifikat penerbit mushaf Al-Qur'an dengan nomor induk penerbit." },
  '/login': { title: 'Masuk', description: 'Masuk ke Layanan Tashih Online LPMQ.' },
  '/register': { title: 'Pendaftaran Akun Penerbit', description: "Daftarkan perusahaan, yayasan, atau lembaga pemerintah sebagai penerbit mushaf Al-Qur'an." },
  '/cek-status': { title: 'Cek Status Pendaftaran Penerbit', description: 'Periksa status pendaftaran akun penerbit Anda.' },
};

const ALIASES = { '/landing': '/', '/cek-tanda-tashih': '/pencarian-tanda-tashih', '/pendaftaran-penerbit/cek-status': '/cek-status' };

/** Metadata halaman publik beserta alamat kanoniknya; null bila halaman tidak untuk mesin pencari. */
export function findPageMeta(pathname) {
  const clean = pathname.replace(/\/+$/, '').toLowerCase() || '/';
  const path = ALIASES[clean] || clean;
  if (Object.hasOwn(PUBLIC_PAGES, path)) return { ...PUBLIC_PAGES[path], path };
  const parent = path.slice(0, path.lastIndexOf('/'));
  return PUBLIC_PAGES[parent]?.hasDetail ? { ...PUBLIC_PAGES[parent], path } : null;
}

function setHeadTag(tag, key, value, attributes) {
  const selector = `${tag}[${key}="${value}"]`;
  const element = document.head.querySelector(selector) || document.head.appendChild(document.createElement(tag));
  Object.entries({ [key]: value, ...attributes }).forEach(([name, content]) => element.setAttribute(name, content));
}

export function applyPageMeta(pathname) {
  const meta = findPageMeta(pathname);
  document.title = !meta || meta.path === '/' ? DEFAULT_TITLE : `${meta.title} | LPMQ Kemenag RI`;
  setHeadTag('meta', 'name', 'robots', { content: meta ? 'index, follow' : 'noindex, nofollow' });
  if (meta) {
    setHeadTag('meta', 'name', 'description', { content: meta.description });
    setHeadTag('link', 'rel', 'canonical', { href: SITE_URL + meta.path });
  } else {
    document.head.querySelector('link[rel="canonical"]')?.remove();
  }
}
