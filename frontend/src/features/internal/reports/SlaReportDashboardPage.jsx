import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, FileSpreadsheet, FileText, RefreshCw } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { reportApi } from '@/api/report.api';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { PageHeader } from '@/components/ui/PageHeader';
import { showToast } from '@/components/ui/toast';
import { ReportDataTable } from './ReportDataTable.jsx';
import { formatReportValue, periodForPreset, reportQueryForPeriod } from './report-dashboard.utils.js';

const PERIOD_OPTIONS = [
  ['all', 'All Time'],
  ['today', 'Hari ini'],
  ['last7', '7 hari terakhir'],
  ['last30', '30 hari terakhir'],
  ['month', 'Bulan ini'],
  ['year', 'Tahun ini'],
  ['custom', 'Rentang khusus'],
];

const SLA_SUMMARY_CARDS = [
  {
    key: 'publisher_verification',
    label: 'SLA Verifikasi Penerbit',
    detail: 'Target 2 hari kerja per putaran. Waktu perbaikan di pihak penerbit dijeda.',
  },
  {
    key: 'master_physical',
    label: 'SLA Master Fisik',
    detail: 'Akumulasi target dan menit kerja tahap yang tercatat per naskah.',
  },
  { key: 'initial', label: 'SLA Naskah Awal', detail: 'Rata-rata capaian per putaran awal.' },
  { key: 'revision', label: 'SLA Naskah Perbaikan', detail: 'Rata-rata capaian per putaran perbaikan.' },
  { key: 'dummy', label: 'SLA Naskah Dumi', detail: 'Rata-rata capaian per putaran dumi.' },
];

const SLA_DETAIL_CATEGORIES = SLA_SUMMARY_CARDS.map(({ key, label }) => ({ key, label }));
const SLA_DETAIL_COLUMNS = [
  { key: 'registration_no', label: 'Nomor registrasi' },
  { key: 'publisher_name', label: 'Nama penerbit' },
  { key: 'manuscript_title', label: 'Nama naskah' },
  { key: 'iteration_label', label: 'Putaran / rincian' },
  { key: 'started_at', label: 'Waktu mulai', type: 'date' },
  { key: 'completed_at', label: 'Waktu selesai', type: 'date' },
  { key: 'target_minutes', label: 'Target (menit)', type: 'number' },
  { key: 'used_minutes', label: 'Aktual (menit kerja)', type: 'number' },
  { key: 'sla_percent', label: 'Capaian SLA', type: 'percent' },
  { key: 'status', label: 'Status SLA' },
];
const SLA_DETAIL_LIMIT = 20;

const formatPercent = (value) => value === null || value === undefined
  ? 'Belum ada data'
  : `${Number(value).toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;

export function SlaReportDashboardPage() {
  const navigate = useNavigate();
  const [period, setPeriod] = useState(() => periodForPreset('all'));
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [detailCategory, setDetailCategory] = useState('publisher_verification');
  const [detailPage, setDetailPage] = useState(1);
  const [exportingFormat, setExportingFormat] = useState('');
  const requestRef = useRef(0);
  const exportLock = useRef(false);

  const dateQuery = reportQueryForPeriod(period);
  const canLoadPeriod = dateQuery !== null;
  const periodLabel = period.preset === 'all'
    ? 'All Time — seluruh data yang tersimpan'
    : period.from && period.to
      ? `${formatReportValue(period.from, 'date')} – ${formatReportValue(period.to, 'date')} WIB`
      : 'Pilih tanggal awal dan akhir';

  useEffect(() => {
    const request = ++requestRef.current;
    if (!canLoadPeriod) {
      setSummary(null);
      setLoading(false);
      setError('');
      return () => { requestRef.current += 1; };
    }

    setLoading(true);
    setError('');
    reportApi.getSlaDashboardSummary({
      ...dateQuery,
      detail_category: detailCategory,
      page: detailPage,
      limit: SLA_DETAIL_LIMIT,
    })
      .then((response) => {
        if (request !== requestRef.current) return;
        if (!response?.data?.summary) throw new Error('Format ringkasan SLA dari server tidak valid.');
        setSummary(response.data);
      })
      .catch((requestError) => {
        if (request === requestRef.current) {
          setSummary(null);
          setError(requestError.message || 'Ringkasan SLA gagal dimuat.');
        }
      })
      .finally(() => {
        if (request === requestRef.current) setLoading(false);
      });

    return () => { requestRef.current += 1; };
  }, [canLoadPeriod, dateQuery?.from, dateQuery?.to, detailCategory, detailPage, reload]);

  const changePeriodPreset = (preset) => {
    setPeriod(periodForPreset(preset));
    setDetailPage(1);
  };
  const updateCustomDate = (key, value) => {
    setPeriod((current) => ({ ...current, preset: 'custom', [key]: value }));
    setDetailPage(1);
  };
  const resetFilters = () => {
    setPeriod(periodForPreset('all'));
    setDetailCategory('publisher_verification');
    setDetailPage(1);
    setReload((current) => current + 1);
  };

  const exportReport = async (format) => {
    if (exportLock.current || !canLoadPeriod) return;
    exportLock.current = true;
    setExportingFormat(format);
    try {
      const blob = await reportApi.downloadSlaDashboardReport(format, dateQuery || {});
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      const periodSuffix = dateQuery?.from && dateQuery?.to ? `-${dateQuery.from}-sampai-${dateQuery.to}` : '';
      anchor.href = objectUrl;
      anchor.download = `laporan-sla-layanan-lpmq${periodSuffix}.${format}`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      showToast(`Rincian SLA berhasil diunduh dalam format ${format.toUpperCase()}.`, 'success');
    } catch (exportError) {
      showToast(exportError.message || 'Rincian SLA gagal diekspor.', 'error');
    } finally {
      exportLock.current = false;
      setExportingFormat('');
    }
  };

  const detailItems = summary?.details?.items || [];
  const detailPagination = summary?.details?.pagination || { total: 0, page: 1, limit: SLA_DETAIL_LIMIT, totalPages: 0 };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Dashboard Laporan SLA"
        subtitle="Ringkasan capaian dan kepatuhan SLA verifikasi penerbit serta proses pentashihan."
        breadcrumbs={[
          { label: 'Beranda', path: '/internal' },
          { label: 'Dashboard Laporan SLA' },
        ]}
        actions={(
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" icon={ArrowLeft} onClick={() => navigate('/internal/reports')}>
              Dashboard Laporan
            </Button>
            <Button
              type="button"
              variant="outline"
              icon={FileSpreadsheet}
              disabled={!canLoadPeriod || Boolean(exportingFormat)}
              onClick={() => exportReport('xlsx')}
            >
              {exportingFormat === 'xlsx' ? 'Menyiapkan Excel…' : 'Ekspor Excel'}
            </Button>
            <Button
              type="button"
              variant="outline"
              icon={FileText}
              disabled={!canLoadPeriod || Boolean(exportingFormat)}
              onClick={() => exportReport('pdf')}
            >
              {exportingFormat === 'pdf' ? 'Menyiapkan PDF…' : 'Ekspor PDF'}
            </Button>
            <Button type="button" variant="outline" icon={RefreshCw} onClick={resetFilters}>
              Reset filter
            </Button>
          </div>
        )}
      />

      <Card className="space-y-4">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(12rem,0.8fr)_minmax(15rem,1.2fr)]">
          <div>
            <label htmlFor="sla-report-period" className="mb-1 block text-xs font-semibold text-ink">Periode laporan SLA</label>
            <select
              id="sla-report-period"
              value={period.preset}
              onChange={(event) => changePeriodPreset(event.target.value)}
              className="min-h-11 w-full rounded-lg border border-line-strong bg-white px-3 text-sm text-ink focus:border-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-700/20"
            >
              {PERIOD_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>
          <div className="flex items-end">
            <p className="rounded-lg bg-surface-subtle px-3 py-2.5 text-sm text-ink" aria-live="polite">
              <span className="font-semibold">Periode ditampilkan: </span>{periodLabel}
            </p>
          </div>
        </div>

        {period.preset === 'custom' && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="sla-report-from" className="mb-1 block text-xs font-semibold text-ink">Tanggal awal</label>
              <input
                id="sla-report-from"
                type="date"
                value={period.from}
                max={period.to || undefined}
                onChange={(event) => updateCustomDate('from', event.target.value)}
                className="min-h-11 w-full rounded-lg border border-line-strong bg-white px-3 text-sm focus:border-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-700/20"
              />
            </div>
            <div>
              <label htmlFor="sla-report-to" className="mb-1 block text-xs font-semibold text-ink">Tanggal akhir</label>
              <input
                id="sla-report-to"
                type="date"
                value={period.to}
                min={period.from || undefined}
                onChange={(event) => updateCustomDate('to', event.target.value)}
                className="min-h-11 w-full rounded-lg border border-line-strong bg-white px-3 text-sm focus:border-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-700/20"
              />
            </div>
            {!canLoadPeriod && <p className="text-xs text-civic-warning sm:col-span-2">Pilih tanggal awal dan akhir untuk memuat laporan SLA.</p>}
          </div>
        )}
        <p className="text-xs text-ink-muted">Tanggal dihitung dalam zona waktu Asia/Jakarta.</p>
      </Card>

      <section aria-labelledby="sla-summary-heading" className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 id="sla-summary-heading" className="text-base font-bold text-ink">Ringkasan Kepatuhan SLA</h2>
            <p className="mt-1 max-w-5xl text-xs leading-relaxed text-ink-muted">
              1 hari kerja = 450 menit. Capaian SLA adalah rata-rata MIN(100%, target menit ÷ menit kerja aktual). Persentase memenuhi/melebihi dihitung per pendaftaran untuk penerbit dan master fisik, serta per putaran untuk tiap tahap. Periode penerbit mengikuti tanggal pengajuan, sedangkan master fisik mengikuti tanggal mulai pentashihan pertama.
            </p>
          </div>
          {summary?.generated_at && !loading && (
            <span className="text-xs text-ink-muted">Diperbarui {formatReportValue(summary.generated_at, 'date')}</span>
          )}
        </div>
        {error ? (
          <ErrorState
            title="Ringkasan SLA belum tersedia"
            message={error}
            savedStatus={null}
            onRetry={() => setReload((current) => current + 1)}
          />
        ) : !canLoadPeriod ? (
          <EmptyState title="Lengkapi rentang tanggal" description="Pilih tanggal awal dan akhir untuk menghitung ringkasan SLA." />
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-5" aria-busy={loading}>
            {SLA_SUMMARY_CARDS.map((card) => {
              const metric = ['initial', 'revision', 'dummy'].includes(card.key)
                ? summary?.summary?.stages?.[card.key]
                : summary?.summary?.[card.key];
              return (
                <Card key={card.key} className="flex min-w-0 flex-col p-4 sm:p-5" data-testid={`sla-summary-${card.key}`}>
                  <p className="text-sm font-semibold leading-5 text-ink">{card.label}</p>
                  <p className="mt-3 text-2xl font-bold tabular-nums text-ink" aria-live="polite">
                    {loading ? '…' : formatPercent(metric?.average_sla_percent)}
                  </p>
                  <p className="mt-0.5 text-xs text-ink-muted">Rata-rata capaian SLA</p>
                  <div className="mt-3 border-t border-line pt-3">
                    <div className="grid grid-cols-2 gap-2">
                      <div className="rounded-lg bg-surface-subtle px-2.5 py-2">
                        <p className="text-[11px] text-ink-muted">Memenuhi SLA</p>
                        <p className="mt-0.5 text-sm font-bold tabular-nums text-ink">
                          {loading ? '…' : formatPercent(metric?.meets_sla_percent ?? metric?.compliance_percent)}
                        </p>
                      </div>
                      <div className="rounded-lg bg-surface-subtle px-2.5 py-2">
                        <p className="text-[11px] text-ink-muted">Melebihi SLA</p>
                        <p className="mt-0.5 text-sm font-bold tabular-nums text-ink">
                          {loading ? '…' : formatPercent(metric?.exceeds_sla_percent)}
                        </p>
                      </div>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                      {loading
                        ? 'Menghitung data…'
                        : metric?.count
                          ? `${formatReportValue(metric.meets_sla, 'number')} memenuhi · ${formatReportValue(metric.exceeds_sla, 'number')} melebihi · ${formatReportValue(metric.count, 'number')} proses`
                          : 'Belum ada proses dengan data SLA yang dapat dihitung.'}
                    </p>
                  </div>
                  <p className="mt-3 text-xs leading-relaxed text-ink-muted">{card.detail}</p>
                </Card>
              );
            })}
          </div>
        )}
        {summary?.data_quality && !loading && (
          <p className="text-xs leading-relaxed text-ink-muted" role="note">
            {summary.data_quality.publisher_without_sla_data > 0
              && `${formatReportValue(summary.data_quality.publisher_without_sla_data, 'number')} pendaftaran penerbit belum memiliki putaran SLA tercatat. `}
            {summary.data_quality.stage_rounds_without_sla_target > 0
              && `${formatReportValue(summary.data_quality.stage_rounds_without_sla_target, 'number')} putaran tahap tidak memiliki target SLA dan tidak dihitung. `}
            {summary.data_quality.stage_rounds_without_start_time > 0
              && `${formatReportValue(summary.data_quality.stage_rounds_without_start_time, 'number')} putaran tahap tidak memiliki waktu mulai dan tidak dihitung. `}
            {summary.data_quality.master_processes_excluded_for_incomplete_sla_data > 0
              && `${formatReportValue(summary.data_quality.master_processes_excluded_for_incomplete_sla_data, 'number')} rekap master fisik dikeluarkan karena data SLA salah satu tahap belum lengkap.`}
          </p>
        )}
      </section>

      {!error && canLoadPeriod && (
        <section aria-labelledby="sla-detail-heading" className="space-y-3">
          <div>
            <h2 id="sla-detail-heading" className="text-base font-bold text-ink">Rincian Masing-Masing SLA</h2>
            <p className="mt-1 text-xs leading-relaxed text-ink-muted">
              Rincian menampilkan setiap putaran verifikasi penerbit, rekap per naskah master fisik, dan setiap putaran per tahap pentashihan. Ekspor memuat ringkasan serta seluruh rincian pada periode terpilih.
            </p>
          </div>
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Kategori rincian SLA">
            {SLA_DETAIL_CATEGORIES.map((category) => (
              <button
                key={category.key}
                type="button"
                role="tab"
                aria-selected={detailCategory === category.key}
                onClick={() => {
                  setDetailCategory(category.key);
                  setDetailPage(1);
                }}
                className={`min-h-10 rounded-lg border px-3 py-2 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 ${
                  detailCategory === category.key
                    ? 'border-brand-700 bg-brand-700 text-white'
                    : 'border-line-strong bg-white text-ink hover:bg-surface-subtle'
                }`}
              >
                {category.label}
              </button>
            ))}
          </div>
          <div role="tabpanel" aria-busy={loading}>
            <ReportDataTable
              columns={SLA_DETAIL_COLUMNS}
              items={detailItems}
              loading={loading}
              rowOffset={(detailPagination.page - 1) * detailPagination.limit}
            />
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-b-xl border-x border-b border-line bg-surface px-4 py-3 text-xs text-ink-muted">
              <span>
                {detailPagination.total
                  ? `Menampilkan ${formatReportValue((detailPagination.page - 1) * detailPagination.limit + 1, 'number')}-${formatReportValue(Math.min(detailPagination.page * detailPagination.limit, detailPagination.total), 'number')} dari ${formatReportValue(detailPagination.total, 'number')} rincian`
                  : 'Belum ada rincian SLA pada periode ini.'}
              </span>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={loading || detailPagination.page <= 1}
                  onClick={() => setDetailPage((current) => Math.max(1, current - 1))}
                >
                  Sebelumnya
                </Button>
                <span aria-live="polite">
                  {detailPagination.totalPages ? `${detailPagination.page} / ${detailPagination.totalPages}` : '0 / 0'}
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={loading || detailPagination.page >= detailPagination.totalPages}
                  onClick={() => setDetailPage((current) => current + 1)}
                >
                  Berikutnya
                </Button>
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

export default SlaReportDashboardPage;
