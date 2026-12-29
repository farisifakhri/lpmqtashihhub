import React from 'react';
import { BarChart3, Clock, Database, FileCheck2, Globe, HardDrive, Lock, RefreshCw, ShieldCheck, UserCheck } from 'lucide-react';
import { isAnalyticsConfigured, resetConsent } from '@/lib/analytics';
import { LegalPage, LEGAL_CONTACT_SECTION } from './LegalPage';

const PRIVACY_SECTIONS = [
  {
    id: 'pendahuluan',
    title: 'Pendahuluan & Pengelola Layanan',
    icon: ShieldCheck,
    content: (
      <>
        <p>
          Layanan daring <span className="font-semibold text-ink">https://tashihv2.lpmqkemenag.id</span> dikelola secara resmi oleh{' '}
          <strong className="text-ink">Lajnah Pentashihan Mushaf Al-Qur&apos;an (LPMQ) Kementerian Agama Republik Indonesia</strong>{' '}
          yang berkedudukan di Gedung Bayt Al-Qur&apos;an &amp; Museum Istiqlal, Jl. Raya TMII Pintu I, Jakarta Timur 13560.
        </p>
        <p>
          Kebijakan Privasi ini menjelaskan bagaimana LPMQ mengumpulkan, menggunakan, melindungi, dan mengelola informasi pribadi pengguna dalam rangka pelayanan permohonan Surat Tanda Tashih (STT), Surat Izin Edar, pemantauan status pendaftaran penerbit, pengaduan masyarakat terkait mushaf Al-Qur&apos;an, serta survei kepuasan layanan publik.
        </p>
      </>
    ),
  },
  {
    id: 'jenis-data',
    title: 'Jenis Data yang Dikumpulkan',
    icon: Database,
    content: (
      <>
        <p>Kami hanya mengumpulkan data yang relevan dan dibutuhkan untuk penyelenggaraan layanan pentashihan resmi:</p>
        <ul className="list-disc space-y-2.5 pl-5">
          <li>
            <strong className="text-ink">Data Akun Pengguna:</strong> Alamat email dan kata sandi yang didaftarkan sendiri oleh pengguna untuk masuk ke sistem, beserta nama penanggung jawab akun.
          </li>
          <li>
            <strong className="text-ink">Data Identitas &amp; Legalitas Penerbit:</strong> Untuk pengajuan pendaftaran akun penerbit resmi (Perusahaan PT/CV, Yayasan, atau Lembaga Pemerintah), sistem mengumpulkan nama lembaga, alamat kantor, titik koordinat lokasi kantor (bila diisi), NPWP, NIB, nama pimpinan/penanggung jawab, nomor WhatsApp/telepon aktif, serta dokumen persyaratan legalitas berformat PDF yang diunggah.
          </li>
          <li>
            <strong className="text-ink">Data Pengaduan &amp; Survei Layanan:</strong> Informasi yang disampaikan secara sukarela oleh masyarakat saat mengirimkan laporan pengaduan mushaf Al-Qur&apos;an atau mengisi survei kepuasan pengguna layanan.
          </li>
          <li>
            <strong className="text-ink">Data Permohonan &amp; Pembayaran:</strong> Data naskah mushaf, berkas yang diunggah, kode billing, bukti bayar, dan Nomor Transaksi Penerimaan Negara (NTPN).
          </li>
          <li>
            <strong className="text-ink">Catatan Teknis:</strong> Waktu akses, alamat IP, jenis peramban, dan riwayat tindakan di dalam sistem untuk keamanan dan penelusuran.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: 'tujuan-penggunaan',
    title: 'Tujuan Penggunaan Data',
    icon: FileCheck2,
    content: (
      <>
        <p>Data yang dikumpulkan digunakan secara terbatas untuk kepentingan pelayanan publik LPMQ, meliputi:</p>
        <ul className="list-disc space-y-2 pl-5">
          <li>Autentikasi akun, verifikasi identitas pengguna, dan pengamanan akses portal penerbit maupun portal petugas internal.</li>
          <li>Verifikasi kelayakan badan hukum dan keabsahan dokumen legalitas penerbit oleh Admin LPMQ sebelum menerbitkan akses pengajuan pentashihan.</li>
          <li>Pelaksanaan administrasi proses pentashihan mushaf Al-Qur&apos;an, penerbitan Surat Tanda Tashih (STT), serta pengelolaan tindak lanjut aduan masyarakat.</li>
          <li>Penyampaian notifikasi resmi mengenai status pendaftaran, perbaikan berkas, dan perkembangan layanan melalui email atau WhatsApp terdaftar.</li>
        </ul>
      </>
    ),
  },
  {
    id: 'perlindungan-data',
    title: 'Perlindungan, Penyimpanan & Kerahasiaan Data',
    icon: Lock,
    content: (
      <>
        <p>
          Sesuai komitmen keterbukaan layanan publik dan pelindungan data pribadi, LPMQ menegaskan bahwa:
        </p>
        <ul className="list-disc space-y-2 pl-5">
          <li>
            LPMQ <strong className="text-ink">tidak menjual, menyewakan, memperdagangkan, atau membagikan</strong> data pribadi pengguna kepada pihak ketiga mana pun untuk tujuan komersial, periklanan, atau kepentingan di luar mandat layanan LPMQ.
          </li>
          <li>
            Seluruh dokumen legalitas dan informasi akun disimpan dengan pengamanan akses terautentikasi, dan hak aksesnya dibatasi secara ketat hanya kepada petugas LPMQ yang berwenang sesuai tugas verifikasi dan pentashihan.
          </li>
          <li>Kata sandi disimpan dalam bentuk acak satu arah, sehingga petugas tidak dapat membacanya. Identitas pengadu disimpan dalam bentuk terenkripsi.</li>
          <li>
            Nama, alamat, lokasi, nama penanggung jawab, dan email penerbit terverifikasi ditampilkan pada Direktori Penerbit agar masyarakat dapat memeriksa penerbit yang terdaftar. Nomor telepon, NPWP, dan NIB tidak ditampilkan.
          </li>
          <li>Data dapat diberikan kepada instansi yang berwenang bila diwajibkan oleh peraturan perundang-undangan.</li>
        </ul>
      </>
    ),
  },
  {
    id: 'masa-penyimpanan',
    title: 'Masa Penyimpanan Data',
    icon: Clock,
    content: (
      <ul className="list-disc space-y-2 pl-5">
        <li>
          Data akun, legalitas penerbit, permohonan, pembayaran, surat, dan pengaduan disimpan selama diperlukan untuk pelayanan, pengawasan, dan kearsipan sesuai peraturan perundang-undangan.
        </li>
        <li>Sesi masuk berakhir otomatis setelah 60 menit tanpa aktivitas.</li>
        <li>Kode atur ulang kata sandi berlaku 10 menit. Tautan perbaikan berkas pendaftaran berlaku 14 hari dan hanya dapat dipakai satu kali.</li>
      </ul>
    ),
  },
  {
    id: 'penyimpanan-peramban',
    title: 'Penyimpanan di Peramban & Cookie',
    icon: HardDrive,
    content: (
      <>
        <p>
          Situs ini menyimpan data teknis di peramban Anda agar layanan berfungsi: tanda masuk akun, peran aktif, pilihan tema dan avatar, riwayat pencarian alamat, serta draf formulir yang belum dikirim. Anda dapat menghapusnya melalui pengaturan peramban.
        </p>
        {isAnalyticsConfigured && (
          <>
            <p>
              Bila Anda setuju, kami memakai cookie Google Analytics untuk menghitung kunjungan pada halaman publik. Halaman akun penerbit, halaman petugas, dan tautan surat pribadi tidak dicatat.
            </p>
            <button
              type="button"
              onClick={resetConsent}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-line-strong px-4 font-semibold text-brand-fg hover:bg-surface-subtle"
            >
              <BarChart3 aria-hidden="true" className="h-4 w-4" />
              Ubah pilihan cookie statistik
            </button>
          </>
        )}
      </>
    ),
  },
  {
    id: 'pihak-ketiga',
    title: 'Layanan Pihak Ketiga',
    icon: Globe,
    content: (
      <>
        <p>Beberapa fungsi memakai layanan pihak lain. Penyedia tersebut dapat menerima alamat IP dan data yang diperlukan untuk fungsinya:</p>
        <ul className="list-disc space-y-2 pl-5">
          <li><strong className="text-ink">SIMPONI Kementerian Keuangan:</strong> pembuatan kode billing dan penerimaan pembayaran PNBP.</li>
          <li><strong className="text-ink">Penyedia pengiriman WhatsApp dan email:</strong> nomor atau alamat email tujuan beserta isi pemberitahuan.</li>
          <li><strong className="text-ink">OpenStreetMap dan Photon:</strong> peta serta pencarian alamat kantor yang Anda ketik saat mendaftar.</li>
          <li><strong className="text-ink">Google:</strong> huruf tampilan, peta lokasi kantor, dan video YouTube yang disematkan{isAnalyticsConfigured ? ', serta statistik kunjungan bila Anda menyetujuinya' : ''}.</li>
        </ul>
        <p>Pengolahan data oleh penyedia tersebut mengikuti kebijakan privasi masing-masing.</p>
      </>
    ),
  },
  {
    id: 'hak-pengguna',
    title: 'Hak Pengguna atas Data Pribadi',
    icon: UserCheck,
    content: (
      <>
        <ul className="list-disc space-y-2.5 pl-5">
          <li>
            Pengguna berhak mengakses informasi akunnya, memperbarui data profil sesuai prosedur yang berlaku, atau mengajukan permohonan penonaktifan maupun penghapusan akun melalui Sekretariat LPMQ. Data yang wajib disimpan sebagai arsip negara tetap disimpan sesuai ketentuan.
          </li>
          <li>
            Pengguna dapat mengubah kata sandi akunnya kapan saja melalui menu profil, atau memakai fitur <em>Lupa Kata Sandi</em> pada halaman masuk bila kata sandi terlupa.
          </li>
          <li>
            Pengguna memiliki hak lain sebagai subjek data pribadi menurut Undang-Undang Nomor 27 Tahun 2022 tentang Pelindungan Data Pribadi.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: 'perubahan-kebijakan',
    title: 'Perubahan Kebijakan',
    icon: RefreshCw,
    content: (
      <p>LPMQ dapat memperbarui kebijakan ini. Versi terbaru beserta tanggal pembaruannya selalu dimuat pada halaman ini.</p>
    ),
  },
  LEGAL_CONTACT_SECTION,
];

export function PrivacyPolicyPage() {
  return (
    <LegalPage
      path="/kebijakan-privasi"
      breadcrumb="Kebijakan Privasi"
      title="Kebijakan Privasi Layanan Pentashihan Mushaf Al-Qur'an"
      sections={PRIVACY_SECTIONS}
    />
  );
}

export default PrivacyPolicyPage;
