import React from 'react';
import { ArrowLeft, Database, ExternalLink, FileCheck2, Lock, Mail, MapPin, Phone, ShieldCheck, UserCheck } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { PublicAppPromotion } from '@/components/public/PublicAppPromotion';
import { PublicFooter } from '@/components/public/PublicFooter';
import { PublicHeader, PUBLIC_INFORMATION_NAV_ITEMS } from '@/components/public/PublicHeader';
import { CONTACT } from '@/lib/contact';

const PRIVACY_SECTIONS = [
  {
    id: 'pendahuluan',
    number: '1',
    title: 'Pendahuluan & Pengelola Layanan',
    icon: ShieldCheck,
    content: (
      <div className="space-y-3 text-sm leading-7 text-ink-muted">
        <p>
          Layanan daring <span className="font-semibold text-ink">https://tashihv2.lpmqkemenag.id</span> dikelola secara resmi oleh{' '}
          <strong className="text-ink">Lajnah Pentashihan Mushaf Al-Qur&apos;an (LPMQ) Kementerian Agama Republik Indonesia</strong>{' '}
          yang berkedudukan di Gedung Bayt Al-Qur&apos;an &amp; Museum Istiqlal, Jl. Raya TMII Pintu I, Jakarta Timur 13560.
        </p>
        <p>
          Kebijakan Privasi ini menjelaskan bagaimana LPMQ mengumpulkan, menggunakan, melindungi, dan mengelola informasi pribadi pengguna dalam rangka pelayanan permohonan Surat Tanda Tashih (STT), Surat Izin Edar, pemantauan status pendaftaran penerbit, pengaduan masyarakat terkait mushaf Al-Qur&apos;an, serta survei kepuasan layanan publik.
        </p>
      </div>
    ),
  },
  {
    id: 'jenis-data',
    number: '2',
    title: 'Jenis Data yang Dikumpulkan',
    icon: Database,
    content: (
      <div className="space-y-3 text-sm leading-7 text-ink-muted">
        <p>Kami hanya mengumpulkan data yang relevan dan dibutuhkan untuk penyelenggaraan layanan pentashihan resmi:</p>
        <ul className="list-disc space-y-2.5 pl-5">
          <li>
            <strong className="text-ink">Data Akun Google (Google OAuth 2.0):</strong> Saat pengguna memilih fitur <em>Masuk dengan Google</em>, sistem hanya meminta cakupan akses dasar yang terverifikasi (<code className="rounded bg-surface-subtle px-1.5 py-0.5 text-xs text-ink">openid</code>, <code className="rounded bg-surface-subtle px-1.5 py-0.5 text-xs text-ink">email</code>, <code className="rounded bg-surface-subtle px-1.5 py-0.5 text-xs text-ink">profile</code>), yaitu <strong className="text-ink">alamat email</strong>, <strong className="text-ink">nama lengkap</strong>, dan <strong className="text-ink">foto profil</strong>.
          </li>
          <li>
            <strong className="text-ink">Data Identitas &amp; Legalitas Penerbit:</strong> Untuk pengajuan pendaftaran akun penerbit resmi (Perusahaan PT/CV, Yayasan, atau Lembaga Pemerintah), sistem mengumpulkan nama lembaga, alamat kantor, titik koordinat lokasi kantor (bila diisi), NPWP, NIB, nama pimpinan/penanggung jawab, nomor WhatsApp/telepon aktif, serta dokumen persyaratan legalitas berformat PDF yang diunggah.
          </li>
          <li>
            <strong className="text-ink">Data Pengaduan &amp; Survei Layanan:</strong> Informasi yang disampaikan secara sukarela oleh masyarakat saat mengirimkan laporan pengaduan mushaf Al-Qur&apos;an atau mengisi survei kepuasan masyarakat (IKM/IPAK).
          </li>
        </ul>
      </div>
    ),
  },
  {
    id: 'tujuan-penggunaan',
    number: '3',
    title: 'Tujuan Penggunaan Data',
    icon: FileCheck2,
    content: (
      <div className="space-y-3 text-sm leading-7 text-ink-muted">
        <p>Data yang dikumpulkan digunakan secara terbatas untuk kepentingan pelayanan publik LPMQ, meliputi:</p>
        <ul className="list-disc space-y-2 pl-5">
          <li>Autentikasi akun, verifikasi identitas pengguna, dan pengamanan akses portal penerbit maupun portal petugas internal.</li>
          <li>Verifikasi kelayakan badan hukum dan keabsahan dokumen legalitas penerbit oleh Admin LPMQ sebelum menerbitkan akses pengajuan pentashihan.</li>
          <li>Pelaksanaan administrasi proses pentashihan mushaf Al-Qur&apos;an, penerbitan Surat Tanda Tashih (STT), serta pengelolaan tindak lanjut aduan masyarakat.</li>
          <li>Penyampaian notifikasi resmi mengenai status pendaftaran, perbaikan berkas, dan perkembangan layanan melalui email atau WhatsApp terdaftar.</li>
        </ul>
      </div>
    ),
  },
  {
    id: 'perlindungan-data',
    number: '4',
    title: 'Perlindungan, Penyimpanan & Kerahasiaan Data',
    icon: Lock,
    content: (
      <div className="space-y-3 text-sm leading-7 text-ink-muted">
        <p>
          Sesuai komitmen keterbukaan layanan publik dan kepatuhan terhadap <strong className="text-ink">Google API Services User Data Policy</strong>, LPMQ menegaskan bahwa:
        </p>
        <ul className="list-disc space-y-2 pl-5">
          <li>
            LPMQ <strong className="text-ink">tidak menjual, menyewakan, memperdagangkan, atau membagikan</strong> data akun Google maupun data pribadi pengguna kepada pihak ketiga mana pun untuk tujuan komersial, periklanan, atau kepentingan di luar mandat layanan LPMQ.
          </li>
          <li>
            Seluruh dokumen legalitas dan informasi akun disimpan dengan pengamanan akses terautentikasi, dan hak aksesnya dibatasi secara ketat hanya kepada petugas LPMQ yang berwenang sesuai tugas verifikasi dan pentashihan.
          </li>
        </ul>
      </div>
    ),
  },
  {
    id: 'hak-pengguna',
    number: '5',
    title: 'Hak Pengguna & Pencabutan Izin Akses Google',
    icon: UserCheck,
    content: (
      <div className="space-y-3 text-sm leading-7 text-ink-muted">
        <ul className="list-disc space-y-2.5 pl-5">
          <li>
            Pengguna berhak mengakses informasi akunnya, memperbarui data profil sesuai prosedur yang berlaku, atau mengajukan permohonan penonaktifan maupun penghapusan akun melalui Sekretariat LPMQ.
          </li>
          <li>
            Pengguna yang menggunakan <em>Masuk dengan Google</em> dapat mencabut izin akses aplikasi ini kapan saja melalui pengaturan akun Google pada menu{' '}
            <strong className="text-ink">Keamanan &gt; Akses Pihak Ketiga</strong> di{' '}
            <a
              href="https://myaccount.google.com/permissions"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-brand-fg hover:underline"
            >
              https://myaccount.google.com/permissions
              <ExternalLink aria-hidden="true" className="h-3.5 w-3.5" />
            </a>.
          </li>
        </ul>
      </div>
    ),
  },
  {
    id: 'kontak-resmi',
    number: '6',
    title: 'Kontak Resmi Layanan',
    icon: Phone,
    content: (
      <div className="grid gap-3 rounded-xl border border-line bg-surface-subtle p-4 text-sm text-ink-muted sm:grid-cols-2">
        <div className="flex items-start gap-2.5">
          <MapPin aria-hidden="true" className="mt-1 h-4 w-4 shrink-0 text-brand-fg" />
          <div>
            <p className="font-bold text-ink">Alamat Kantor</p>
            <p>Gedung Bayt Al-Qur&apos;an &amp; Museum Istiqlal</p>
            <p>Jl. Raya TMII Pintu I, Jakarta Timur 13560</p>
          </div>
        </div>
        <div className="space-y-2">
          <div className="flex items-start gap-2.5">
            <Phone aria-hidden="true" className="mt-1 h-4 w-4 shrink-0 text-brand-fg" />
            <div>
              <p className="font-bold text-ink">Telepon &amp; Faks</p>
              <p>Telp: (021) 8416468 - 8416466</p>
              <p>Faks: (021) 8416468</p>
            </div>
          </div>
          <div className="flex items-start gap-2.5">
            <Mail aria-hidden="true" className="mt-1 h-4 w-4 shrink-0 text-brand-fg" />
            <div>
              <p className="font-bold text-ink">Narahubung Layanan Pentashihan</p>
              <a
                href={CONTACT.WHATSAPP_LINK}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-brand-fg hover:underline"
              >
                {CONTACT.WHATSAPP_DISPLAY}
              </a>
            </div>
          </div>
        </div>
      </div>
    ),
  },
];

export function PrivacyPolicyPage() {
  const navigate = useNavigate();

  const handleNavigate = (path, event) => {
    event?.preventDefault();
    if (path?.startsWith('/')) navigate(path);
  };

  return (
    <div className="min-h-screen bg-canvas font-sans text-ink">
      <PublicHeader
        activePage="Informasi"
        activeHref="/kebijakan-privasi"
        navItems={PUBLIC_INFORMATION_NAV_ITEMS}
        handleNavigate={handleNavigate}
      />

      <section className="border-b border-line bg-surface">
        <div className="mx-auto max-w-[1400px] px-5 py-6 sm:px-8 lg:px-12">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
              <Link to="/" className="transition-colors hover:text-brand-700">Beranda</Link>
              <span className="text-line-strong">/</span>
              <span className="font-semibold text-brand-fg">Kebijakan Privasi</span>
            </nav>
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink-muted shadow-2xs transition-colors hover:border-brand-600/30 hover:bg-surface-subtle hover:text-ink"
            >
              <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5 text-brand-fg" />
              <span>Kembali ke Beranda</span>
            </Link>
          </div>

          <div className="max-w-3xl space-y-2.5">
            <span className="inline-flex items-center gap-2 rounded-full border border-brand-200 bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-800">
              <ShieldCheck aria-hidden="true" className="h-3.5 w-3.5" />
              Lajnah Pentashihan Mushaf Al-Qur&apos;an (LPMQ) — Kementerian Agama Republik Indonesia
            </span>
            <h1 className="text-2xl font-extrabold tracking-tight text-brand-900 sm:text-3xl lg:text-4xl">
              Kebijakan Privasi Layanan Pentashihan Mushaf Al-Qur&apos;an
            </h1>
            <p className="text-xs font-medium text-ink-muted sm:text-sm">
              Terakhir diperbarui: Desember 2026
            </p>
          </div>
        </div>
      </section>

      <main className="mx-auto min-h-[55vh] max-w-[1400px] px-5 py-8 sm:px-8 lg:px-12">
        <article className="mx-auto max-w-4xl space-y-6 rounded-2xl border border-line bg-surface p-5 shadow-xs sm:p-8">
          {PRIVACY_SECTIONS.map((section) => {
            const Icon = section.icon;
            return (
              <section
                key={section.id}
                aria-labelledby={`privacy-${section.id}`}
                className="space-y-3 border-b border-line pb-6 last:border-b-0 last:pb-0"
              >
                <div className="flex items-center gap-2.5">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-brand-200 bg-brand-50 text-brand-fg">
                    <Icon aria-hidden="true" className="h-4 w-4" />
                  </div>
                  <h2 id={`privacy-${section.id}`} className="text-base font-bold text-ink sm:text-lg">
                    {section.number}. {section.title}
                  </h2>
                </div>
                {section.content}
              </section>
            );
          })}
        </article>
      </main>

      <PublicAppPromotion />
      <PublicFooter handleNavigate={handleNavigate} />
    </div>
  );
}

export default PrivacyPolicyPage;
