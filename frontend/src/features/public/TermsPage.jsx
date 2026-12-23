import React from 'react';
import { Ban, BookOpen, ClipboardCheck, Clock, Copyright, CreditCard, FileCheck2, Gavel, LayoutList, QrCode, RefreshCw, Scale, ShieldCheck, UserCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { LegalPage, LEGAL_CONTACT_SECTION } from './LegalPage';

const TERMS_SECTIONS = [
  {
    id: 'penerimaan',
    title: 'Penerimaan Ketentuan',
    icon: FileCheck2,
    content: (
      <>
        <p>Syarat dan Ketentuan ini mengatur penggunaan Layanan Tashih Online yang dikelola Lajnah Pentashihan Mushaf Al-Qur&apos;an (LPMQ) Kementerian Agama Republik Indonesia.</p>
        <p>Dengan mendaftar, masuk, atau memakai layanan ini, Anda menyatakan telah membaca dan menyetujui ketentuan ini. Bila tidak setuju, mohon tidak melanjutkan penggunaan layanan.</p>
      </>
    ),
  },
  {
    id: 'ruang-lingkup',
    title: 'Ruang Lingkup Layanan',
    icon: LayoutList,
    content: (
      <>
        <p>Layanan ini digunakan untuk:</p>
        <ul className="list-disc space-y-2 pl-5">
          <li>pendaftaran akun penerbit;</li>
          <li>permohonan Surat Tanda Tashih (STT) dan Surat Izin Edar mushaf Al-Qur&apos;an;</li>
          <li>pemantauan proses pentashihan, perbaikan naskah, pembayaran, dan pelaporan pencetakan;</li>
          <li>pengecekan keaslian surat dan pencarian mushaf yang sudah ditashih;</li>
          <li>pengaduan masyarakat, survei layanan, serta informasi dan regulasi.</li>
        </ul>
      </>
    ),
  },
  {
    id: 'akun',
    title: 'Akun dan Hak Akses',
    icon: UserCheck,
    content: (
      <>
        <ul className="list-disc space-y-2 pl-5">
          <li>Permohonan hanya dapat diajukan oleh perusahaan (PT/CV), yayasan, atau lembaga pemerintah. Perorangan tidak dapat mengajukan permohonan.</li>
          <li>Akun penerbit aktif setelah dokumen legalitas diverifikasi oleh LPMQ.</li>
          <li>Anda bertanggung jawab menjaga kerahasiaan kata sandi dan seluruh kegiatan yang dilakukan melalui akun Anda.</li>
          <li>Segera ganti kata sandi dan hubungi LPMQ bila akun diduga dipakai pihak lain.</li>
        </ul>
      </>
    ),
  },
  {
    id: 'kewajiban',
    title: 'Kewajiban Pengguna',
    icon: ClipboardCheck,
    content: (
      <>
        <ul className="list-disc space-y-2 pl-5">
          <li>Mengisi data dan mengunggah dokumen yang benar, lengkap, sah, dan terbaru.</li>
          <li>Menindaklanjuti koreksi pentashih dan permintaan perbaikan berkas.</li>
          <li>Mencantumkan STT pada mushaf sesuai peruntukannya serta melaporkan pencetakan dan cetak ulang.</li>
          <li>Mengisi survei layanan yang sedang aktif sebelum STT diterbitkan.</li>
          <li>Mematuhi peraturan tentang penerbitan, pentashihan, dan peredaran mushaf Al-Qur&apos;an.</li>
        </ul>
      </>
    ),
  },
  {
    id: 'larangan',
    title: 'Larangan',
    icon: Ban,
    content: (
      <>
        <p>Pengguna dilarang:</p>
        <ul className="list-disc space-y-2 pl-5">
          <li>memakai identitas, dokumen, atau akun milik pihak lain tanpa hak;</li>
          <li>memalsukan, mengubah, atau menyalahgunakan STT, Surat Izin Edar, sertifikat, maupun kode QR;</li>
          <li>memakai STT untuk mushaf yang berbeda dari naskah yang ditashih;</li>
          <li>mengirim pengaduan palsu, berkas berbahaya, atau isi yang melanggar hukum;</li>
          <li>mencoba masuk tanpa izin, mengganggu sistem, atau mengambil data secara otomatis tanpa persetujuan LPMQ.</li>
        </ul>
      </>
    ),
  },
  {
    id: 'kebenaran-data',
    title: 'Kebenaran Data',
    icon: ShieldCheck,
    content: (
      <>
        <p>Pengguna bertanggung jawab atas kebenaran data dan dokumen yang dikirim. LPMQ dapat meminta klarifikasi, mengembalikan berkas, atau menolak permohonan yang tidak memenuhi syarat.</p>
        <p>Data mushaf dapat diubah sebelum STT diterbitkan melalui surat permohonan kepada Kepala LPMQ. Perubahan data penerbit selain foto profil dan kata sandi juga diajukan melalui surat.</p>
      </>
    ),
  },
  {
    id: 'pembayaran',
    title: 'Biaya dan Pembayaran',
    icon: CreditCard,
    content: (
      <>
        <ul className="list-disc space-y-2 pl-5">
          <li>Biaya layanan merupakan Penerimaan Negara Bukan Pajak (PNBP) dengan tarif sesuai peraturan perundang-undangan.</li>
          <li>Pembayaran hanya dilakukan dengan kode billing SIMPONI yang tampil pada akun penerbit, sebelum masa berlakunya habis.</li>
          <li>LPMQ tidak meminta pembayaran ke rekening pribadi. Laporkan bila Anda menerima permintaan seperti itu.</li>
        </ul>
      </>
    ),
  },
  {
    id: 'surat',
    title: 'Surat Tanda Tashih dan Kode QR',
    icon: QrCode,
    content: (
      <>
        <ul className="list-disc space-y-2 pl-5">
          <li>STT berlaku dua tahun sejak tanggal ditetapkan dan dapat diperpanjang sesuai ketentuan.</li>
          <li>Perubahan materi atau desain mushaf mengharuskan pengajuan dari awal.</li>
          <li>Kepala LPMQ dapat mencabut STT dengan disertai alasan. STT yang dicabut tidak berlaku dan tidak dapat diperpanjang.</li>
          <li>Keaslian dan status surat mengikuti data pada sistem LPMQ, yang dapat diperiksa melalui kode QR atau halaman cek dokumen.</li>
        </ul>
      </>
    ),
  },
  {
    id: 'ketersediaan',
    title: 'Ketersediaan Layanan',
    icon: Clock,
    content: (
      <>
        <p>LPMQ berupaya menjaga layanan tetap tersedia. Layanan dapat terhenti sementara karena pemeliharaan, gangguan jaringan, atau keadaan di luar kendali LPMQ.</p>
        <p>Lama proses permohonan bergantung pada jenis naskah, kelengkapan berkas, dan tindak lanjut perbaikan oleh penerbit.</p>
      </>
    ),
  },
  {
    id: 'sanksi',
    title: 'Pelanggaran dan Sanksi',
    icon: Gavel,
    content: (
      <>
        <p>Pelanggaran atas ketentuan ini dapat berakibat pada pengembalian atau penolakan permohonan, pembatasan atau penonaktifan akun, pencabutan STT, dan tindakan lain sesuai peraturan perundang-undangan.</p>
      </>
    ),
  },
  {
    id: 'hak-aplikasi',
    title: 'Hak atas Aplikasi dan Naskah',
    icon: Copyright,
    content: (
      <>
        <p>Aplikasi, tampilan, logo, dan isi resmi pada layanan ini dikelola oleh LPMQ. Penggunaan di luar kepentingan layanan memerlukan izin.</p>
        <p>Hak atas naskah yang diunggah tetap pada pemiliknya. LPMQ memakainya untuk pentashihan, pengawasan, dan kearsipan.</p>
      </>
    ),
  },
  {
    id: 'tanggung-jawab',
    title: 'Batas Tanggung Jawab',
    icon: Scale,
    content: (
      <>
        <p>Sejauh diizinkan peraturan perundang-undangan, LPMQ tidak bertanggung jawab atas kerugian akibat data yang tidak benar dari pengguna, kelalaian menjaga akun, atau gangguan layanan pihak lain.</p>
      </>
    ),
  },
  {
    id: 'perubahan',
    title: 'Perubahan Ketentuan',
    icon: RefreshCw,
    content: (
      <>
        <p>LPMQ dapat memperbarui ketentuan ini. Versi terbaru beserta tanggal pembaruannya dimuat pada halaman ini dan berlaku sejak dimuat.</p>
      </>
    ),
  },
  {
    id: 'hukum',
    title: 'Dasar Hukum',
    icon: BookOpen,
    content: (
      <>
        <p>Ketentuan ini tunduk pada hukum Republik Indonesia, antara lain:</p>
        <ul className="list-disc space-y-2 pl-5">
          <li>Peraturan Menteri Agama Nomor 44 Tahun 2016 tentang Penerbitan, Pentashihan, dan Peredaran Mushaf Al-Qur&apos;an;</li>
          <li>Peraturan Pemerintah tentang jenis dan tarif PNBP yang berlaku pada Kementerian Agama;</li>
          <li>Undang-Undang Nomor 27 Tahun 2022 tentang Pelindungan Data Pribadi.</li>
        </ul>
        <p>
          Pengolahan data pribadi dijelaskan dalam{' '}
          <Link to="/kebijakan-privasi" className="font-semibold text-brand-fg underline">Kebijakan Privasi</Link>.
        </p>
      </>
    ),
  },
  LEGAL_CONTACT_SECTION,
];

export function TermsPage() {
  return (
    <LegalPage
      path="/syarat-ketentuan"
      breadcrumb="Syarat dan Ketentuan"
      title="Syarat dan Ketentuan Layanan Tashih Online"
      sections={TERMS_SECTIONS}
    />
  );
}

export default TermsPage;
