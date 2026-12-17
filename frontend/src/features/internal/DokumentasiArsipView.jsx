import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { clsx } from 'clsx';
import { AlertCircle, ArrowLeft, Building2, CheckCircle2, Eye, FolderArchive, Info, RefreshCw, Search } from 'lucide-react';
import { useAuth } from '@/features/auth/AuthContext';
import { registrationApi } from '@/api/registration.api';
import { documentationApi } from '@/api/documentation.api';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Button } from '@/components/ui/Button';
import { TashihLoader } from '@/components/ui/TashihLoader';
import { DokumentatorDocumentsPanel } from './components/DokumentatorDocumentsPanel';
import { DokumentatorArchiveForm } from './components/DokumentatorArchiveForm';
import { layananLabel } from '@/lib/glossary';

// Sama dengan authorize POST /registrations/:id/documentation di backend
const ARCHIVE_RECORDER_ROLES = ['DOKUMENTATOR', 'ADMIN_INTERNAL', 'SUPERADMIN'];

export const JENIS_OPTIONS = [
  { value: 'NEW', label: 'Pengajuan STT Mushaf Baru' },
  { value: 'EXTENSION', label: 'Perpanjangan STT' },
  { value: 'FOREIGN_MANUSCRIPT', label: 'Mushaf Luar Negeri' },
];

export const getJenis = (reg) => {
  const kind = reg?.registration_category || reg?.registration_type;
  return JENIS_OPTIONS.some((o) => o.value === kind) ? kind : 'NEW';
};
const jenisLabel = (reg) => JENIS_OPTIONS.find((o) => o.value === getJenis(reg)).label;

// Arsip dianggap terisi begitu Dokumentator menyimpan formulir verifikasi
export const isArchiveFilled = (reg) => Boolean(reg?.foreign_metadata?.documentation_archive);

const STATUS_CARDS = [
  { key: 'ALL', label: 'Semua', hint: 'Seluruh arsip pendaftaran' },
  { key: 'UNSEEN', label: 'Belum Dilihat', hint: 'Belum diisi Dokumentator' },
  { key: 'DONE', label: 'Selesai', hint: 'Arsip sudah diisi' },
];

const matchesCard = (reg, key) => (key === 'UNSEEN' ? !isArchiveFilled(reg) : key === 'DONE' ? isArchiveFilled(reg) : true);

const FIELD = 'h-9 px-2.5 border border-line-strong rounded-lg text-xs text-ink bg-surface focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700 outline-none';

const fmtDate = (value) => (value ? new Date(value).toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' }) : '—');
const localDay = (value) => {
  const d = new Date(value);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const MetaItem = ({ label, children }) => (
  <div className="min-w-0">
    <dt className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">{label}</dt>
    <dd className="mt-0.5 text-sm text-ink break-words">{children || '—'}</dd>
  </div>
);

const ArchiveDetail = ({ id, canRecordArchive, onBack, onSaved }) => {
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await documentationApi.getDocumentationDetail(id);
      setDetail(res.data);
    } catch (err) {
      setDetail(null);
      setError(err.message || 'Gagal memuat detail arsip.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [id]);

  const reg = detail?.registration;
  const archive = detail?.documentation_archive;
  const loc = archive?.storage_location;
  const intake = detail?.physical_intake;
  // Dokumentator wajib mengisi formulir verifikasi sebelum melihat isi arsip
  const mustFillFirst = canRecordArchive && !archive;

  return (
    <div className="space-y-5">
      <Button variant="ghost" size="sm" onClick={onBack} className="text-ink-muted">
        <ArrowLeft className="w-4 h-4" />
        Kembali ke daftar arsip
      </Button>

      {/* Muat ulang setelah simpan tidak menutup formulir agar status tersimpan tetap terlihat */}
      {loading && !detail ? (
        <div className="bg-surface rounded-2xl border border-line p-12 flex justify-center">
          <TashihLoader label="Memuat arsip metadata pendaftaran..." />
        </div>
      ) : error ? (
        <div role="alert" className="bg-surface rounded-2xl border border-line px-6 py-12 text-center">
          <AlertCircle className="w-8 h-8 text-civic-warning mx-auto mb-3" />
          <p className="text-sm font-semibold text-ink">{error}</p>
          <Button variant="outline" size="sm" className="mt-4" onClick={load}>
            <RefreshCw className="w-4 h-4" />
            Coba Lagi
          </Button>
        </div>
      ) : (
        <>
          <section className="bg-surface rounded-xl shadow-sm border border-line p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 border-b border-line pb-4">
              <div className="min-w-0">
                <span className="font-mono text-xs font-bold text-brand-fg bg-brand-50 px-2 py-0.5 rounded">{reg.registration_no}</span>
                <h2 className="text-xl font-bold text-ink mt-1">{reg.title}</h2>
                <p className="text-xs text-ink-muted mt-1">{detail.publisher?.legal_name || 'Penerbit'} · {jenisLabel(reg)}</p>
              </div>
              <StatusBadge status={reg.status} size="md" />
            </div>

            {mustFillFirst ? (
              <div role="status" className="p-3.5 bg-civic-warningSoft border border-civic-warningLine rounded-lg flex items-start gap-3 text-sm">
                <AlertCircle className="w-5 h-5 text-civic-warning shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold text-civic-warning">Isi formulir verifikasi terlebih dahulu</div>
                  <p className="text-xs text-civic-warning mt-0.5">
                    Arsip naskah ini belum diisi. Lengkapi dan simpan formulir di bawah untuk membuka metadata pendaftaran dan kumpulan dokumen.
                  </p>
                </div>
              </div>
            ) : (
            <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <MetaItem label="Nomor Registrasi"><span className="font-mono">{reg.registration_no}</span></MetaItem>
              <MetaItem label="Nama Mushaf">{reg.title}</MetaItem>
              <MetaItem label="Jenis Pendaftaran">{jenisLabel(reg)}</MetaItem>
              <MetaItem label="Penerbit">{detail.publisher?.legal_name}</MetaItem>
              <MetaItem label="Email Penerbit">{detail.publisher?.user?.email}</MetaItem>
              <MetaItem label="Layanan">{layananLabel(detail)}</MetaItem>
              <MetaItem label="Tanggal Pendaftaran">{fmtDate(reg.created_at)}</MetaItem>
              <MetaItem label="Masuk Tahap Saat Ini">{fmtDate(reg.stage_entered_at)}</MetaItem>
              <MetaItem label="Master Fisik">
                {intake ? `${intake.status || '—'}${intake.volume_count ? ` · ${intake.volume_count} jilid` : ''}${intake.received_at ? ` · diterima ${fmtDate(intake.received_at)}` : ''}` : null}
              </MetaItem>
              <MetaItem label="Status Arsip">
                {archive
                  ? <span className="inline-flex items-center gap-1 text-civic-success font-semibold"><CheckCircle2 className="w-4 h-4" />Selesai diisi</span>
                  : <span className="text-civic-warning font-semibold">Belum diisi Dokumentator</span>}
              </MetaItem>
              <MetaItem label="Lokasi Arsip">{loc ? `${loc.cabinet || '—'} / ${loc.shelf || loc.rack || '—'}` : null}</MetaItem>
              <MetaItem label="Kode Berkas">{loc ? <span className="font-mono">{loc.archive_code || loc.archive_box}</span> : null}</MetaItem>
              {archive?.recorded_by && <MetaItem label="Dicatat Oleh">{archive.recorded_by.name}</MetaItem>}
            </dl>
            )}
          </section>

          {!mustFillFirst && <DokumentatorDocumentsPanel detail={detail} />}

          {canRecordArchive ? (
            <DokumentatorArchiveForm
              key={`${id}-${archive?.recorded_at || 'baru'}`}
              registrationId={id}
              archive={archive}
              exemplarReceived={Boolean(detail?.printing_summary?.exemplar_received_by_lpmq)}
              onSaved={async () => { await load(); onSaved(); }}
            />
          ) : (
            <div className="bg-surface rounded-xl shadow-sm border border-line p-5 flex items-start gap-3">
              <Info className="w-5 h-5 text-civic-info shrink-0 mt-0.5" />
              <p className="text-sm text-ink-muted">
                Formulir verifikasi deposit 5 eksemplar, lokasi arsip, dan survei mutu hanya dapat diisi akun Dokumentator atau Admin.
              </p>
            </div>
          )}
        </>
      )}
    </div>
  );
};

export const DokumentasiArsipView = () => {
  const { currentUser } = useAuth();
  const userRoles = currentUser?.roles || (currentUser?.role ? [currentUser.role] : []);
  const canRecordArchive = userRoles.some((role) => ARCHIVE_RECORDER_ROLES.includes(role));
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedId = searchParams.get('id');
  const urlSearch = searchParams.get('search') || '';

  const [registrations, setRegistrations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState(urlSearch);
  const [debouncedSearch, setDebouncedSearch] = useState(urlSearch);
  const [card, setCard] = useState('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [jenis, setJenis] = useState('ALL');
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ total: 0, page: 1, limit: 20, totalPages: 1 });
  const [serverArchiveCounts, setServerArchiveCounts] = useState(null);
  const listRequestId = React.useRef(0);
  const prevSearchRef = React.useRef(urlSearch);

  useEffect(() => {
    const nextSearch = searchParams.get('search');
    if (nextSearch !== null && nextSearch !== search) {
      setSearch(nextSearch);
      setDebouncedSearch(nextSearch.trim());
      setPage(1);
    }
  }, [searchParams]);

  useEffect(() => {
    const timer = setTimeout(() => {
      const next = search.trim();
      setDebouncedSearch(next);
      if (prevSearchRef.current !== next) {
        prevSearchRef.current = next;
        setPage(1);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  const fetchList = async ({ targetPage = page } = {}) => {
    const req = ++listRequestId.current;
    setLoading(true);
    try {
      const res = await registrationApi.listRegistrations({
        page: targetPage,
        limit: 20,
        sort: 'latest',
        archive_stage: card,
        include_stage_counts: 'true',
        search: debouncedSearch || undefined,
        jenis: jenis !== 'ALL' ? jenis : undefined,
        date_from: dateFrom || undefined,
        date_to: dateTo || undefined,
      });
      if (req !== listRequestId.current) return;
      const items = Array.isArray(res?.data) ? res.data : (res?.data?.items || []);
      const respPagination = res?.pagination || res?.data?.pagination || null;
      const nextArchiveCounts = res?.archive_counts || res?.data?.archive_counts || null;
      setRegistrations(items);
      setServerArchiveCounts(nextArchiveCounts);
      if (respPagination) {
        const limitVal = Number(respPagination.limit) || 20;
        const totalVal = Number(respPagination.total ?? items.length);
        setPagination({
          total: totalVal,
          page: Number(respPagination.page) || targetPage,
          limit: limitVal,
          totalPages: Math.max(1, Number(respPagination.totalPages) || Math.ceil(totalVal / limitVal) || 1),
        });
      } else {
        setPagination({ total: items.length, page: targetPage, limit: 20, totalPages: 1 });
      }
      setError('');
    } catch (err) {
      if (req === listRequestId.current) setError(err.message || 'Gagal memuat daftar arsip.');
    } finally {
      if (req === listRequestId.current) setLoading(false);
    }
  };

  useEffect(() => {
    fetchList({ targetPage: page });
    return () => { listRequestId.current += 1; };
  }, [page, card, debouncedSearch, jenis, dateFrom, dateTo]);

  const baseFiltered = useMemo(() => {
    if (serverArchiveCounts) return registrations;
    return registrations.filter((reg) => {
      if (jenis !== 'ALL' && getJenis(reg) !== jenis) return false;
      const day = reg.created_at ? localDay(reg.created_at) : '';
      if (dateFrom && day < dateFrom) return false;
      if (dateTo && day > dateTo) return false;
      return true;
    });
  }, [serverArchiveCounts, registrations, jenis, dateFrom, dateTo]);

  const counts = useMemo(() => {
    if (serverArchiveCounts) {
      return Object.fromEntries(STATUS_CARDS.map((c) => [c.key, Number(serverArchiveCounts[c.key] ?? 0)]));
    }
    return Object.fromEntries(STATUS_CARDS.map((c) => [c.key, baseFiltered.filter((reg) => matchesCard(reg, c.key)).length]));
  }, [serverArchiveCounts, baseFiltered]);
  const visible = useMemo(() => (serverArchiveCounts ? registrations : baseFiltered.filter((reg) => matchesCard(reg, card))), [serverArchiveCounts, registrations, baseFiltered, card]);

  const hasFilter = jenis !== 'ALL' || dateFrom || dateTo;
  const openDetail = (id) => setSearchParams({ id });
  const closeDetail = () => setSearchParams({});

  return (
    <main className="mx-auto max-w-7xl space-y-5 pb-12">
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="hidden sm:flex w-11 h-11 shrink-0 items-center justify-center rounded-2xl bg-brand-50 border border-brand-100 text-brand-700">
            <FolderArchive className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-ink">Arsip Dokumen</h1>
            <p className="text-sm text-ink-muted">Kumpulan dokumen dan formulir verifikasi dokumentasi per pendaftaran mushaf.</p>
          </div>
        </div>
        {!selectedId && (
          <Button variant="outline" size="sm" onClick={fetchList} disabled={loading} className="self-start sm:self-center">
            <RefreshCw className={clsx('w-4 h-4', loading && 'animate-spin')} />
            Segarkan
          </Button>
        )}
      </header>

      {selectedId ? (
        <ArchiveDetail id={selectedId} canRecordArchive={canRecordArchive} onBack={closeDetail} onSaved={fetchList} />
      ) : (
        <>
          <div role="tablist" aria-label="Status arsip" className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {STATUS_CARDS.map((c) => {
              const active = card === c.key;
              return (
                <button
                  key={c.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => { setCard(c.key); setPage(1); }}
                  className={clsx(
                    'text-left rounded-xl border p-4 transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700',
                    active ? 'border-brand-700 ring-1 ring-brand-700 bg-brand-50/40 shadow-sm' : 'border-line bg-surface hover:border-line-strong hover:shadow-sm'
                  )}
                >
                  <div className="text-xs font-semibold uppercase tracking-wider text-ink-muted">{c.label}</div>
                  <div className="mt-1 text-2xl font-bold text-ink tabular-nums">{loading ? '—' : counts[c.key]}</div>
                  <div className="text-xs text-ink-muted mt-0.5">{c.hint}</div>
                </button>
              );
            })}
          </div>

          <div className="bg-surface rounded-xl border border-line p-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-4 relative">
              <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                aria-label="Cari arsip"
                placeholder="Cari nama mushaf, penerbit, atau nomor..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className={clsx(FIELD, 'w-full pl-9')}
              />
            </div>
            <label className="md:col-span-2 text-[11px] font-semibold text-ink-muted">
              Dari tanggal
              <input type="date" value={dateFrom} onChange={(e) => { setDateFrom(e.target.value); setPage(1); }} className={clsx(FIELD, 'w-full mt-1')} />
            </label>
            <label className="md:col-span-2 text-[11px] font-semibold text-ink-muted">
              Sampai tanggal
              <input type="date" value={dateTo} onChange={(e) => { setDateTo(e.target.value); setPage(1); }} className={clsx(FIELD, 'w-full mt-1')} />
            </label>
            <label className="md:col-span-3 text-[11px] font-semibold text-ink-muted">
              Jenis pendaftaran
              <select value={jenis} onChange={(e) => { setJenis(e.target.value); setPage(1); }} className={clsx(FIELD, 'w-full mt-1')}>
                <option value="ALL">Semua Jenis Pendaftaran</option>
                {JENIS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </label>
            <div className="md:col-span-1">
              {hasFilter && (
                <button
                  type="button"
                  onClick={() => { setJenis('ALL'); setDateFrom(''); setDateTo(''); setPage(1); }}
                  className="h-9 text-xs font-semibold text-brand-fg hover:underline rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
                >
                  Reset
                </button>
              )}
            </div>
          </div>

          {error && <p role="alert" className="text-sm text-civic-danger p-3 bg-civic-dangerSoft rounded-lg border border-civic-dangerLine">{error}</p>}

          {loading && registrations.length === 0 ? (
            <div className="py-12 flex justify-center"><TashihLoader label="Memuat arsip..." /></div>
          ) : !visible.length ? (
            <div className="text-center py-12 rounded-xl border border-dashed border-line-strong bg-surface">
              <FolderArchive className="w-8 h-8 text-ink-muted/50 mx-auto" />
              <p className="text-sm text-ink-muted mt-2">Tidak ada arsip yang cocok dengan filter.</p>
            </div>
          ) : (
            <ul className={clsx('bg-surface rounded-xl border border-line divide-y divide-line transition-opacity', loading && 'opacity-60')}>
              {visible.map((reg) => (
                <li key={reg.id} className="flex flex-col sm:flex-row sm:items-center gap-3 p-4">
                  <div className="min-w-0 flex-1">
                    <h2 className="font-semibold text-sm text-ink line-clamp-1">{reg.title}</h2>
                    <p className="mt-0.5 flex items-center gap-1.5 text-xs text-ink-muted min-w-0">
                      <Building2 className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{reg.publisher?.legal_name || 'Penerbit'}</span>
                    </p>
                  </div>
                  <span className="shrink-0 self-start sm:self-center rounded-full border border-line bg-surface-subtle px-2.5 py-1 text-[11px] font-semibold text-ink">
                    {jenisLabel(reg)}
                  </span>
                  {!isArchiveFilled(reg) && (
                    <span className="shrink-0 self-start sm:self-center rounded-full bg-civic-warningSoft border border-civic-warningLine px-2 py-0.5 text-[10px] font-semibold text-civic-warning">
                      Belum dilihat
                    </span>
                  )}
                  <Button size="sm" variant="outline" onClick={() => openDetail(reg.id)} className="shrink-0 self-start sm:self-center">
                    <Eye className="w-4 h-4" />
                    Lihat Detail
                  </Button>
                </li>
              ))}
            </ul>
          )}
          {!loading && pagination.totalPages > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface px-4 py-3 text-xs">
              <span className="text-ink-muted tabular-nums">
                Halaman {pagination.page} dari {pagination.totalPages} ({pagination.total} arsip)
              </span>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={pagination.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Sebelumnya
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={pagination.page >= pagination.totalPages}
                  onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
                >
                  Berikutnya
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </main>
  );
};
