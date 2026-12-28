import React from 'react';
import { ArrowLeft, Mail, MapPin, Phone, ShieldCheck } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { PublicAppPromotion } from '@/components/public/PublicAppPromotion';
import { PublicFooter } from '@/components/public/PublicFooter';
import { PublicHeader, PUBLIC_INFORMATION_NAV_ITEMS } from '@/components/public/PublicHeader';
import { CONTACT } from '@/lib/contact';
import { POLICY_VERSION } from '@/lib/policy-version';

/** Kontak resmi, dipakai di bagian akhir Kebijakan Privasi serta Syarat dan Ketentuan. */
export const LEGAL_CONTACT_SECTION = {
  id: 'kontak-resmi',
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
};

export function LegalPage({ path, breadcrumb, title, sections }) {
  const navigate = useNavigate();

  const handleNavigate = (target, event) => {
    event?.preventDefault();
    if (target?.startsWith('/')) navigate(target);
  };

  return (
    <div className="min-h-screen bg-canvas font-sans text-ink">
      <PublicHeader
        activePage="Informasi"
        activeHref={path}
        navItems={PUBLIC_INFORMATION_NAV_ITEMS}
        handleNavigate={handleNavigate}
      />

      <section className="border-b border-line bg-surface">
        <div className="mx-auto max-w-[1400px] px-5 py-6 sm:px-8 lg:px-12">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
              <Link to="/" className="transition-colors hover:text-brand-700">Beranda</Link>
              <span className="text-line-strong">/</span>
              <span className="font-semibold text-brand-fg">{breadcrumb}</span>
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
              {title}
            </h1>
            <p className="text-xs font-medium text-ink-muted sm:text-sm">
              Terakhir diperbarui: {new Date(POLICY_VERSION).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}
            </p>
          </div>
        </div>
      </section>

      <main className="mx-auto min-h-[55vh] max-w-[1400px] px-5 py-8 sm:px-8 lg:px-12">
        <article className="mx-auto max-w-4xl space-y-6 rounded-2xl border border-line bg-surface p-5 shadow-xs sm:p-8">
          {sections.map((section, index) => {
            const Icon = section.icon;
            return (
              <section
                key={section.id}
                aria-labelledby={`legal-${section.id}`}
                className="space-y-3 border-b border-line pb-6 last:border-b-0 last:pb-0"
              >
                <div className="flex items-center gap-2.5">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-brand-200 bg-brand-50 text-brand-fg">
                    <Icon aria-hidden="true" className="h-4 w-4" />
                  </div>
                  <h2 id={`legal-${section.id}`} className="text-base font-bold text-ink sm:text-lg">
                    {index + 1}. {section.title}
                  </h2>
                </div>
                <div className="space-y-3 text-sm leading-7 text-ink-muted">{section.content}</div>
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
