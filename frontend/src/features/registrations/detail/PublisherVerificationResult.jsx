import React, { useState } from 'react';
import { ClipboardCheck } from 'lucide-react';
import { InspectionChecklist } from '@/features/verification/components/InspectionChecklist';
import { MushafContentReviewTable } from '@/features/verification/components/MushafContentReviewTable';
import { CHECKLIST_DEFINITIONS } from '@/features/verification/checklist-definitions';

// Butir checklist hasil verifikasi, diurutkan mengikuti definisi verifikator. Butir yang tidak tersimpan tidak dikarang.
export const resultChecklist = (checklist = []) => CHECKLIST_DEFINITIONS
  .map((def) => checklist.find((item) => item.code === def.code))
  .filter(Boolean);

/** Ada hasil verifikasi yang mengembalikan permohonan (tab "Hasil Verifikasi" ditampilkan). */
export const hasVerificationResult = (data) => data?.status === 'REVISION_REQUIRED'
  && Boolean(data?.verification_result) && data.verification_result.decision !== 'PASSED';

/** Jumlah butir checklist yang tidak sesuai, untuk lencana tab. */
export const tidakSesuaiCount = (data) => (data?.verification_result?.checklist || [])
  .filter((item) => item.result === 'TIDAK_SESUAI').length;

/**
 * Hasil verifikasi untuk penerbit saat permohonan dikembalikan: checklist 8 butir & konten mushaf,
 * memakai komponen dan definisi yang sama dengan meja kerja verifikator (mode baca saja).
 */
export function PublisherVerificationResult({ data }) {
  const result = data?.verification_result;
  const [tab, setTab] = useState('checklist');
  if (!hasVerificationResult(data)) return null;

  const checklist = resultChecklist(result.checklist);
  const definitions = CHECKLIST_DEFINITIONS.filter((def) => checklist.some((item) => item.code === def.code));
  const contentItems = result.mushaf_content_review?.items;
  const hasContent = Array.isArray(contentItems) && contentItems.length > 0;
  const count = (value) => checklist.filter((item) => item.result === value).length;
  const tidakSesuai = count('TIDAK_SESUAI');
  const tabs = [
    ['checklist', `Checklist (${definitions.length} Butir)`, checklist.length > 0],
    ['konten', 'Konten Mushaf', hasContent],
  ].filter(([, , show]) => show);
  if (!tabs.length) return null;
  const active = tabs.some(([key]) => key === tab) ? tab : tabs[0][0];

  return (
    <section aria-labelledby="hasil-verifikasi-title" className="rounded-xl border border-line bg-white p-4 sm:p-5 space-y-4 shadow-2xs">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 id="hasil-verifikasi-title" className="flex items-center gap-2 text-sm font-bold text-ink">
            <ClipboardCheck className="h-4 w-4 text-brand-800" aria-hidden="true" />
            Hasil Verifikasi Berkas
          </h2>
          <p className="mt-0.5 text-xs text-ink-muted">
            Rincian pemeriksaan verifikator{result.document_no ? ` (${result.document_no})` : ''}. Perbaiki butir yang tidak sesuai, lalu ajukan ulang.
          </p>
        </div>
        {tidakSesuai > 0 && (
          <span className="rounded-md border border-civic-dangerLine bg-civic-dangerSoft px-2.5 py-1 text-xs font-bold text-civic-danger">
            {tidakSesuai} butir tidak sesuai
          </span>
        )}
      </div>

      <div role="tablist" aria-label="Rincian hasil verifikasi" className="flex flex-wrap gap-2">
        {tabs.map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={active === key}
            onClick={() => setTab(key)}
            className={`rounded-lg border px-3.5 py-2 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 ${
              active === key ? 'border-brand-700 bg-white text-brand-900 shadow-2xs' : 'border-line bg-transparent text-ink-muted hover:bg-white'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div role="tabpanel">
        {active === 'checklist' ? (
          <InspectionChecklist
            className="space-y-4"
            checklist={checklist}
            definitions={definitions}
            sesuaiCount={count('SESUAI')}
            tidakSesuaiCount={tidakSesuai}
            tidakBerlakuCount={count('TIDAK_BERLAKU')}
            isReadOnly
            handleChecklistChange={() => {}}
          />
        ) : (
          <MushafContentReviewTable registration={data} contentReview={result.mushaf_content_review} isReadOnly />
        )}
      </div>
    </section>
  );
}
