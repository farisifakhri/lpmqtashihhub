import React, { useLayoutEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { FileCheck2 } from 'lucide-react';
import { PublicHeader, PUBLIC_INFORMATION_NAV_ITEMS } from '@/components/public/PublicHeader';
import { PublicFooter } from '@/components/public/PublicFooter';
import { PublicAppPromotion } from '@/components/public/PublicAppPromotion';
import PublicTashihSearch from './PublicTashihSearch';

export default function PublicTashihSearchPage() {
  const navigate = useNavigate();
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  const handleNavigate = (path, event) => {
    event?.preventDefault();
    if (path?.startsWith('/')) navigate(path);
  };

  return (
    <div className="min-h-screen bg-canvas font-sans text-ink">
      <PublicHeader
        activePage="Beranda"
        handleNavigate={handleNavigate}
        navItems={PUBLIC_INFORMATION_NAV_ITEMS}
        logoHref="/"
      />
      <section className="border-b border-line bg-surface">
        <div className="mx-auto max-w-[1400px] px-5 py-6 sm:px-8 lg:px-12">
          <nav aria-label="Breadcrumb" className="mb-4 flex items-center gap-2 text-xs text-ink-muted">
            <Link to="/" className="transition-colors hover:text-brand-700">Beranda</Link>
            <span className="text-line-strong">/</span>
            <span className="font-semibold text-brand-fg">Cek Tanda Tashih</span>
          </nav>
          <div className="max-w-3xl space-y-2">
            <div className="inline-flex items-center gap-2 rounded-full border border-brand-200 bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-800">
              <FileCheck2 className="h-3.5 w-3.5" />
              <span>Layanan Pentashihan</span>
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight text-brand-900 sm:text-3xl lg:text-4xl">
              Cek Tanda Tashih
            </h1>
            <p className="text-xs leading-relaxed text-ink-muted sm:text-sm">
              Cari data Surat Tanda Tashih berdasarkan nama penerbit, nama mushaf, atau nomor tanda tashih.
            </p>
          </div>
        </div>
      </section>
      <main className="mx-auto min-h-[55vh] max-w-[1400px] px-5 py-8 sm:px-8 lg:px-12">
        <PublicTashihSearch />
      </main>
      <PublicAppPromotion />
      <PublicFooter handleNavigate={handleNavigate} />
    </div>
  );
}
