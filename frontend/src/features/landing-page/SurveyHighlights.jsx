import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { publicApi } from '@/api/public.api';
import { DistributionCard } from '@/features/internal/survey/SurveyViews';
import { SURVEY_RESULTS_PATH, UnsurChart, indexTitle, indexCode } from '@/features/information/SurveyResultsInfoPage';

const fmt = (value) => (value == null ? '-' : Number(value).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

/**
 * Menghitung rentang awal sampai akhir bulan berjalan (WIB) beserta label bulan-tahun Bahasa Indonesia.
 */
export function getCurrentMonthRange(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(now);
  const year = Number(parts.find((p) => p.type === 'year')?.value);
  const month = Number(parts.find((p) => p.type === 'month')?.value);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const mm = String(month).padStart(2, '0');
  const dd = String(lastDay).padStart(2, '0');
  const from = `${year}-${mm}-01`;
  const to = `${year}-${mm}-${dd}`;
  const label = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    month: 'long',
    year: 'numeric',
  }).format(new Date(Date.UTC(year, month - 1, 15)));
  return { from, to, label };
}

function SurveyCard({ report, from, to }) {
  return (
    <article className="space-y-4 rounded-2xl border border-line bg-white p-5" aria-label={report.survey.name}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-lpmq-green">{indexTitle(report.survey)}</p>
          <h3 className="mt-1 text-lg font-black text-ink">{report.survey.name}</h3>
        </div>
        <Link
          to={`${SURVEY_RESULTS_PATH}?survey=${report.survey.id}&from=${from}&to=${to}`}
          className="inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-xs font-bold text-lpmq-green hover:bg-lpmq-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lpmq-green"
        >
          Rincian <ArrowUpRight aria-hidden="true" className="h-3.5 w-3.5" />
        </Link>
      </div>
      <div className="grid grid-cols-3 gap-2 rounded-xl bg-lpmq-green p-4 text-center text-white">
        <div><p className="text-[11px] text-white/80">Mutu</p><p className="text-lg font-extrabold">{report.mutu?.label || '-'}</p></div>
        <div><p className="text-[11px] text-white/80">{indexCode(report.survey)} Terkonversi</p><p className="text-lg font-extrabold">{fmt(report.index)}</p></div>
        <div><p className="text-[11px] text-white/80">Responden</p><p className="text-lg font-extrabold">{report.respondents}</p></div>
      </div>
      <UnsurChart report={report} />
      <div className="grid gap-3 sm:grid-cols-2">
        <DistributionCard title="Jenis Kelamin" rows={report.demographics.gender} />
        <DistributionCard title="Pendidikan" rows={report.demographics.education} />
      </div>
    </article>
  );
}

// Ringkasan survei IKM & IPAK bulan berjalan di landing page; tidak tampil bila belum ada responden.
export default function SurveyHighlights() {
  const [reports, setReports] = useState([]);
  const { from, to, label: monthLabel } = useMemo(() => getCurrentMonthRange(), []);

  useEffect(() => {
    let active = true;
    publicApi.surveys()
      .then((res) => {
        const list = res?.data || [];
        // Jenis yang ditandai "tampil di landing page" oleh Super Admin; satu survei terbaru per jenis.
        const perKind = new Map();
        for (const s of list.filter((x) => x.show_landing)) if (!perKind.has(s.kind)) perKind.set(s.kind, s);
        const picks = [...perKind.values()].sort((a, b) => (a.kind_order ?? 999) - (b.kind_order ?? 999));
        return Promise.all(picks.map((s) => publicApi.surveyReport(s.id, { from, to }).then((r) => r?.data).catch(() => null)));
      })
      .then((items) => active && setReports(items.filter((r) => r?.respondents > 0)))
      .catch(() => active && setReports([]));
    return () => { active = false; };
  }, [from, to]);

  if (!reports.length) return null;
  return (
    <section id="survei-ikm-ipak" aria-labelledby="survei-ikm-ipak-title" className="space-y-6 rounded-2xl border border-line bg-surface p-6 sm:p-8">
      <div className="border-b border-line pb-4">
        <h2 id="survei-ikm-ipak-title" className="mt-1 text-2xl font-black text-ink">
          Survei IKM dan IPAK — {monthLabel}
        </h2>
        <p className="mt-1 text-xs text-ink-muted sm:text-sm">
          Hasil survei kepuasan masyarakat dan persepsi anti korupsi pengguna layanan Surat Tanda Tashih periode {monthLabel}.
        </p>
      </div>
      <div className={`grid gap-6 ${reports.length > 1 ? 'xl:grid-cols-2' : ''}`}>
        {reports.map((r) => <SurveyCard key={r.survey.id} report={r} from={from} to={to} />)}
      </div>
    </section>
  );
}
