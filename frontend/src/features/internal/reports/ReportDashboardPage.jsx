import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Award,
  BookOpenCheck,
  Building2,
  CheckCircle2,
  ClipboardList,
  CreditCard,
  ArrowLeft,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  FilterX,
  RefreshCw,
  Search,
  Users,
  Wallet,
} from 'lucide-react';
import { reportApi } from '@/api/report.api';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { PageHeader } from '@/components/ui/PageHeader';
import { showToast } from '@/components/ui/toast';
import { QueuePagination } from '@/components/common/QueueOverview';
import { useSearchParams } from 'react-router-dom';
import { REPORTS, REPORT_BY_ID, STATUS_LABELS } from './report-dashboard.config.js';
import { ReportDataTable } from './ReportDataTable.jsx';
import { formatReportValue, periodForPreset, reportQueryForPeriod } from './report-dashboard.utils.js';
import { UserActivityReportSection } from './UserActivityReportSection.jsx';

const SUMMARY_CARDS = [
  { key: 'publisher_profiles', label: 'Total Penerbit Terdaftar', icon: Building2, detail: 'Profil Publisher dibuat pada periode terpilih.' },
  { key: 'registrations', label: 'Total Pengajuan STT', icon: ClipboardList, detail: 'Jumlah Registration unik berdasarkan tanggal pengajuan.' },
  { key: 'registrations_in_progress', label: 'Pengajuan dalam Proses', icon: Activity, detail: 'Status terkini aktif; Draf, Selesai, dan Dibatalkan tidak dihitung.' },
  { key: 'verification_results', label: 'Naskah Terverifikasi', icon: CheckCircle2, detail: 'Penugasan pada periode yang memiliki keputusan tersimpan.' },
  { key: 'verified_payments', label: 'Pembayaran PNBP Terverifikasi', icon: CreditCard, detail: 'Status terkini VERIFIED berdasarkan verified_at.' },
  { key: 'pentashih_assignments', label: 'Total Penugasan Pentashih', icon: Users, detail: 'Jumlah baris Assignment, termasuk yang dicabut.' },
  { key: 'issued_stt', label: 'Total Pendaftaran Mushaf yang Diterbitkan STT', icon: Award, detail: 'Pendaftaran mushaf yang STT-nya berstatus ISSUED berdasarkan issued_at.' },
  { key: 'exemplar_receipts', label: 'Penerimaan Lima Eksemplar', icon: BookOpenCheck, detail: 'Catatan konfirmasi RECEIVED dengan jumlah aktual minimal lima.' },
  { key: 'issued_stt_volumes', label: 'Total STT Diterbitkan', icon: FileCheck2, detail: 'Jumlah ukuran/volume pada STT terbit; satu ukuran = satu STT.' },
  { key: 'pnbp_received', label: 'Total PNBP Diterima', icon: Wallet, type: 'currency', detail: 'Nominal pembayaran yang dikonfirmasi verifikator berdasarkan verified_at.' },
];

const EMPTY_PAGINATION = { total: 0, page: 1, limit: 20, totalPages: 0 };
const PERIOD_OPTIONS = [
  ['all', 'All Time'],
  ['today', 'Hari ini'],
  ['last7', '7 hari terakhir'],
  ['last30', '30 hari terakhir'],
  ['month', 'Bulan ini'],
  ['year', 'Tahun ini'],
  ['custom', 'Rentang khusus'],
];

const summaryParamsFor = (period) => reportQueryForPeriod(period);

export function ReportDashboardPage() {
  const [selectedReportId, setSelectedReportId] = useState(REPORTS[0].id);
  const [searchParams, setSearchParams] = useSearchParams();
  const showUserActivity = searchParams.get('view') === 'user-activity';
  const [performanceView, setPerformanceView] = useState('summary');
  const [period, setPeriod] = useState(() => periodForPreset('all'));
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [summary, setSummary] = useState(null);
  const [summaryReload, setSummaryReload] = useState(0);
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [summaryError, setSummaryError] = useState('');
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState(EMPTY_PAGINATION);
  const [tableLoading, setTableLoading] = useState(true);
  const [tableError, setTableError] = useState('');
  const [tableReload, setTableReload] = useState(0);
  const [exportingFormat, setExportingFormat] = useState('');
  const summaryRequest = useRef(0);
  const tableRequest = useRef(0);
  const exportLock = useRef(false);

  const selectedReport = REPORT_BY_ID[selectedReportId];
  const reportId = selectedReportId === 'pentashih-performance' && performanceView === 'detail'
    ? 'pentashih-assignments'
    : selectedReportId;
  const dateQuery = summaryParamsFor(period);
  const canLoadPeriod = dateQuery !== null;

  useEffect(() => {
    const timer = setTimeout(() => {
      const next = search.trim();
      setDebouncedSearch((prev) => {
        if (prev === next) return prev;
        setPage(1);
        return next;
      });
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    const request = ++summaryRequest.current;
    if (!canLoadPeriod) {
      setSummary(null);
      setSummaryLoading(false);
      setSummaryError('');
      return () => { summaryRequest.current += 1; };
    }

    setSummaryLoading(true);
    setSummaryError('');
    reportApi.getDashboardSummary(dateQuery)
      .then((response) => {
        if (request !== summaryRequest.current) return;
        if (!response?.data?.summary) throw new Error('Format ringkasan laporan dari server tidak valid.');
        setSummary(response.data);
      })
      .catch((error) => {
        if (request === summaryRequest.current) {
          setSummary(null);
          setSummaryError(error.message || 'Ringkasan laporan gagal dimuat.');
        }
      })
      .finally(() => {
        if (request === summaryRequest.current) setSummaryLoading(false);
      });

    return () => { summaryRequest.current += 1; };
  }, [canLoadPeriod, dateQuery?.from, dateQuery?.to, summaryReload]);

  useEffect(() => {
    const request = ++tableRequest.current;
    if (!canLoadPeriod) {
      setItems([]);
      setPagination(EMPTY_PAGINATION);
      setTableLoading(false);
      setTableError('');
      return () => { tableRequest.current += 1; };
    }

    setTableLoading(true);
    setTableError('');
    const params = {
      ...dateQuery,
      page,
      limit,
      ...(debouncedSearch ? { search: debouncedSearch } : {}),
      ...(status ? { status } : {}),
    };
    reportApi.getDashboardReport(reportId, params)
      .then((response) => {
        if (request !== tableRequest.current) return;
        const result = response?.data;
        if (!Array.isArray(result?.items) || !result?.pagination) {
          throw new Error('Format tabel laporan dari server tidak valid.');
        }
        setItems(result.items);
        setPagination(result.pagination);
      })
      .catch((error) => {
        if (request === tableRequest.current) {
          setItems([]);
          setPagination(EMPTY_PAGINATION);
          setTableError(error.message || 'Data laporan gagal dimuat.');
        }
      })
      .finally(() => {
        if (request === tableRequest.current) setTableLoading(false);
      });

    return () => { tableRequest.current += 1; };
  }, [canLoadPeriod, dateQuery?.from, dateQuery?.to, reportId, page, limit, debouncedSearch, status, tableReload]);

  const columns = useMemo(() => (
    selectedReportId === 'pentashih-performance' && performanceView === 'summary'
      ? selectedReport.summaryColumns
      : selectedReportId === 'pentashih-performance'
        ? selectedReport.detailColumns
        : selectedReport.columns
  ), [selectedReport, selectedReportId, performanceView]);

  const changePeriodPreset = (preset) => {
    setPeriod(periodForPreset(preset));
    setPage(1);
  };

  const updateCustomDate = (key, value) => {
    setPeriod((current) => ({ ...current, preset: 'custom', [key]: value }));
    setPage(1);
  };

  const resetFilters = () => {
    setPeriod(periodForPreset('all'));
    setSearch('');
    setDebouncedSearch('');
    setStatus('');
    setLimit(20);
    setPage(1);
  };

  const showUserActivityReport = () => {
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      next.set('view', 'user-activity');
      return next;
    });
  };

  const returnToReportDashboard = () => {
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      next.delete('view');
      return next;
    }, { replace: true });
  };

  const selectReport = (id) => {
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      next.delete('view');
      return next;
    });
    setSelectedReportId(id);
    setPerformanceView('summary');
    setStatus('');
    setSearch('');
    setDebouncedSearch('');
    setPage(1);
  };

  const exportReport = async (format) => {
    if (exportLock.current || !canLoadPeriod) return;
    exportLock.current = true;
    setExportingFormat(format);
    try {
      const filters = {
        ...(dateQuery || {}),
        ...(search.trim() ? { search: search.trim() } : {}),
        ...(status ? { status } : {}),
      };
      const blob = await reportApi.downloadDashboardReport(selectedReportId, format, filters);
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      const periodSuffix = filters.from && filters.to ? `-${filters.from}-sampai-${filters.to}` : '';
      anchor.href = objectUrl;
      anchor.download = `${selectedReport.exportFileSlug}${periodSuffix}.${format}`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      showToast(`Laporan ${selectedReport.label} berhasil diunduh.`, 'success');
    } catch (error) {
      showToast(error.message || 'Laporan gagal diekspor.', 'error');
    } finally {
      exportLock.current = false;
      setExportingFormat('');
    }
  };

  const periodLabel = period.preset === 'all'
    ? 'All Time — seluruh data yang tersimpan'
    : period.from && period.to
      ? `${formatReportValue(period.from, 'date')} – ${formatReportValue(period.to, 'date')} WIB`
      : 'Pilih tanggal awal dan akhir';

  const currentDefinition = selectedReport.limitation;
  const periodDescription = `Filter periode untuk tabel ini menggunakan ${selectedReport.dateBasis.toLowerCase()}.`;

  return (
    <div className="space-y-5">
      {showUserActivity && (
        <Button
          type="button"
          variant="outline"
          icon={ArrowLeft}
          onClick={returnToReportDashboard}
          className="w-full justify-start border-lpmq-green text-lpmq-dark hover:border-lpmq-dark hover:bg-lpmq-soft focus:ring-lpmq-green sm:w-auto"
        >
          Kembali ke Dashboard Laporan
        </Button>
      )}
      <PageHeader
        title={showUserActivity ? 'Dashboard Laporan Aktivitas Pengguna' : 'Dashboard Laporan'}
        subtitle={showUserActivity
          ? 'Monitoring dan riwayat aktivitas pengguna berdasarkan role dan penugasan.'
          : 'Monitoring dan rekapitulasi seluruh aktivitas pelayanan LPMQ Tashih Hub.'}
        breadcrumbs={[
          { label: 'Beranda', path: '/internal' },
          ...(showUserActivity
            ? [{ label: 'Dashboard Laporan', path: '/internal/reports' }, { label: 'Laporan Aktivitas Pengguna' }]
            : [{ label: 'Dashboard Laporan' }]),
        ]}
        actions={
          <Button type="button" variant="outline" icon={RefreshCw} onClick={resetFilters}>
            Reset filter
          </Button>
        }
      />

      <Card className="space-y-4">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(12rem,0.8fr)_minmax(15rem,1.2fr)]">
          <div>
            <label htmlFor="report-period" className="mb-1 block text-xs font-semibold text-ink">Periode laporan</label>
            <select
              id="report-period"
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
              <label htmlFor="report-from" className="mb-1 block text-xs font-semibold text-ink">Tanggal awal</label>
              <input
                id="report-from"
                type="date"
                value={period.from}
                max={period.to || undefined}
                onChange={(event) => updateCustomDate('from', event.target.value)}
                className="min-h-11 w-full rounded-lg border border-line-strong bg-white px-3 text-sm focus:border-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-700/20"
              />
            </div>
            <div>
              <label htmlFor="report-to" className="mb-1 block text-xs font-semibold text-ink">Tanggal akhir</label>
              <input
                id="report-to"
                type="date"
                value={period.to}
                min={period.from || undefined}
                onChange={(event) => updateCustomDate('to', event.target.value)}
                className="min-h-11 w-full rounded-lg border border-line-strong bg-white px-3 text-sm focus:border-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-700/20"
              />
            </div>
            {!canLoadPeriod && <p className="text-xs text-civic-warning sm:col-span-2">Pilih tanggal awal dan akhir untuk memuat laporan.</p>}
          </div>
        )}
        <p className="text-xs text-ink-muted">Tanggal dihitung dan ditampilkan dalam zona waktu Asia/Jakarta.</p>
      </Card>

      {showUserActivity ? (
        <UserActivityReportSection dateQuery={dateQuery} />
      ) : (
        <>
      <section aria-labelledby="report-summary-heading" className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 id="report-summary-heading" className="text-base font-bold text-ink">Ringkasan Statistik</h2>
          {summary?.generated_at && <span className="text-xs text-ink-muted">Diperbarui {formatReportValue(summary.generated_at, 'date')}</span>}
        </div>
        {summaryError ? (
          <ErrorState title="Ringkasan belum tersedia" message={summaryError} savedStatus={null} onRetry={() => setSummaryReload((current) => current + 1)} />
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-busy={summaryLoading}>
            {SUMMARY_CARDS.map(({ key, label, icon: Icon, detail, type = 'number' }) => (
              <Card key={key} className="p-4 sm:p-5" data-testid={`summary-${key}`}>
                <div className="flex items-start gap-3">
                  <span className="rounded-lg bg-brand-50 p-2 text-brand-700"><Icon className="h-5 w-5" aria-hidden="true" /></span>
                  <div className="min-w-0">
                    <p className="text-xs font-medium leading-5 text-ink-muted">{label}</p>
                    <p className="mt-1 text-2xl font-bold tabular-nums text-ink" aria-live="polite">
                      {summaryLoading ? '…' : formatReportValue(summary?.summary?.[key], type)}
                    </p>
                    <p className="mt-1 text-[11px] leading-4 text-ink-muted">{detail}</p>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </section>

      <section aria-labelledby="report-table-heading" className="space-y-4">
        <div>
          <h2 id="report-table-heading" className="text-base font-bold text-ink">Detail Laporan</h2>
          <p className="mt-1 text-xs text-ink-muted">{periodDescription}</p>
        </div>

        <div role="group" aria-label="Jenis laporan" className="flex gap-2 overflow-x-auto pb-2">
          <button
            type="button"
            aria-pressed={showUserActivity}
            onClick={showUserActivityReport}
            className={`min-h-10 shrink-0 rounded-lg border px-3 py-2 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 ${
              showUserActivity
                ? 'border-brand-700 bg-brand-700 text-white'
                : 'border-line-strong bg-white text-ink hover:bg-surface-subtle'
            }`}
          >
            Laporan Aktivitas Pengguna
          </button>
          {REPORTS.map((report) => (
            <button
              key={report.id}
              type="button"
              aria-pressed={selectedReportId === report.id}
              onClick={() => selectReport(report.id)}
              className={`min-h-10 shrink-0 rounded-lg border px-3 py-2 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 ${
                selectedReportId === report.id
                  ? 'border-brand-700 bg-brand-700 text-white'
                  : 'border-line-strong bg-white text-ink hover:bg-surface-subtle'
              }`}
            >
              {report.label}
            </button>
          ))}
        </div>

        <Card className="space-y-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
            <div className="min-w-0">
              <h3 className="text-lg font-bold text-ink">{selectedReport.label}</h3>
              <p className="mt-1 text-xs text-ink-muted">{currentDefinition}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {selectedReportId === 'pentashih-performance' && (
                <div className="flex gap-2" role="group" aria-label="Tampilan kinerja pentashih">
                  <Button type="button" size="sm" variant={performanceView === 'summary' ? 'primary' : 'outline'} onClick={() => { setPerformanceView('summary'); setPage(1); }}>
                    Rekap kinerja
                  </Button>
                  <Button type="button" size="sm" variant={performanceView === 'detail' ? 'primary' : 'outline'} onClick={() => { setPerformanceView('detail'); setPage(1); }}>
                    Detail penugasan
                  </Button>
                </div>
              )}
              <div className="flex gap-2" role="group" aria-label="Ekspor laporan">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  icon={FileSpreadsheet}
                  disabled={!canLoadPeriod || Boolean(exportingFormat)}
                  aria-live="polite"
                  onClick={() => exportReport('xlsx')}
                >
                  {exportingFormat === 'xlsx' ? 'Menyiapkan Excel…' : 'Ekspor Excel'}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  icon={FileText}
                  disabled={!canLoadPeriod || Boolean(exportingFormat) || selectedReport.excelOnly}
                  title={selectedReport.excelOnly ? 'Teks Pegon hanya dapat diekspor ke Excel.' : undefined}
                  aria-live="polite"
                  onClick={() => exportReport('pdf')}
                >
                  {exportingFormat === 'pdf' ? 'Menyiapkan PDF…' : 'Ekspor PDF'}
                </Button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-[minmax(14rem,1fr)_minmax(10rem,0.5fr)_auto]">
            <div className="relative">
              <label htmlFor="report-search" className="mb-1 block text-xs font-semibold text-ink">Pencarian</label>
              <Search className="absolute left-3 top-10 h-4 w-4 text-ink-muted" aria-hidden="true" />
              <input
                id="report-search"
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Cari kode, penerbit, atau petugas"
                className="min-h-11 w-full rounded-lg border border-line-strong bg-white py-2 pl-9 pr-3 text-sm focus:border-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-700/20"
              />
            </div>
            <div>
              <label htmlFor="report-status" className="mb-1 block text-xs font-semibold text-ink">Status</label>
              <select
                id="report-status"
                value={status}
                disabled={!selectedReport.statuses.length}
                onChange={(event) => { setStatus(event.target.value); setPage(1); }}
                className="min-h-11 w-full rounded-lg border border-line-strong bg-white px-3 text-sm focus:border-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-700/20"
              >
                <option value="">Semua status</option>
                {selectedReport.statuses.map((value) => (
                  <option key={value} value={value}>{STATUS_LABELS[value] || value}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="report-limit" className="mb-1 block text-xs font-semibold text-ink">Baris per halaman</label>
              <select
                id="report-limit"
                value={limit}
                onChange={(event) => { setLimit(Number(event.target.value)); setPage(1); }}
                className="min-h-11 w-full rounded-lg border border-line-strong bg-white px-3 text-sm focus:border-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-700/20"
              >
                {[10, 20, 50, 100].map((value) => <option key={value} value={value}>{value}</option>)}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
            <p>{pagination.total} data sesuai filter · {periodDescription}</p>
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-md px-2 font-semibold text-brand-800 hover:bg-brand-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
            >
              <FilterX className="h-4 w-4" aria-hidden="true" /> Reset pencarian dan filter
            </button>
          </div>

          {!canLoadPeriod ? (
            <EmptyState title="Lengkapi rentang tanggal" description="Pilih tanggal awal dan akhir untuk menampilkan hasil laporan." />
          ) : tableError ? (
            <ErrorState title="Data laporan belum tersedia" message={tableError} savedStatus={null} onRetry={() => setTableReload((current) => current + 1)} />
          ) : (
            <>
              <ReportDataTable
                columns={columns}
                items={items}
                loading={tableLoading}
                rowOffset={(page - 1) * limit}
              />
              <QueuePagination
                pagination={pagination}
                loading={tableLoading}
                onPageChange={setPage}
                label={`Navigasi halaman ${selectedReport.label}`}
              />
            </>
          )}
        </Card>
      </section>
        </>
      )}
    </div>
  );
}

export default ReportDashboardPage;
