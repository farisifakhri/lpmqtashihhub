import React, { useState } from 'react';
import { getConsent, isAnalyticsConfigured, setConsent, trackPage } from '@/lib/analytics';

export function AnalyticsConsent({ pathname }) {
  const [answered, setAnswered] = useState(() => Boolean(getConsent()));
  if (!isAnalyticsConfigured || answered) return null;

  const answer = (value) => {
    setConsent(value);
    setAnswered(true);
    trackPage(pathname, true);
  };
  const buttonClass = 'min-h-[44px] flex-1 rounded-lg border border-brand-fill px-4 text-sm font-bold sm:flex-none';

  return (
    <section aria-label="Persetujuan cookie statistik" className="fixed inset-x-3 bottom-3 z-[90] mx-auto max-w-3xl rounded-2xl border border-line bg-surface p-4 text-ink shadow-2xl sm:flex sm:items-center sm:gap-5 sm:p-5">
      <p className="text-sm leading-relaxed">
        Bolehkah kami memakai cookie Google Analytics untuk menghitung kunjungan? Layanan tetap berfungsi penuh bila Anda menolak.{' '}
        <a href="/kebijakan-privasi" className="font-semibold text-brand-fg underline">Kebijakan Privasi</a>
      </p>
      <div className="mt-3 flex shrink-0 gap-2 sm:mt-0">
        <button type="button" onClick={() => answer('denied')} className={`${buttonClass} bg-surface text-brand-fg hover:bg-surface-subtle`}>Tolak</button>
        <button type="button" onClick={() => answer('granted')} className={`${buttonClass} bg-brand-fill text-white hover:bg-brand-fill-hover`}>Setuju</button>
      </div>
    </section>
  );
}
