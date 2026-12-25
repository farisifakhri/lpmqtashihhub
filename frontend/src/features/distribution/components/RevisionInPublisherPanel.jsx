import React, { useEffect, useState } from 'react';
import { RotateCcw, RefreshCw, Search, FileText, Clock, Truck, PackageCheck, BellRing, CheckCircle2, AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { registrationApi } from '@/api/registration.api';
import { reminderState, cooldownLabel } from '../reminder-cooldown';
import { layananLabel } from '@/lib/glossary';
import { courierLabel } from '@/lib/couriers';

const EMPTY_PAGINATION = { total: 0, page: 1, limit: 10, totalPages: 1 };

const formatDate = (value) => {
  if (!value) return '-';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
};

const startOfDay = (value) => {
  const d = new Date(value);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};

// Selisih tanggal kalender, bukan selisih jam: naskah yang dikembalikan kemarin sore
// sudah terhitung 1 hari, bukan 0 hari seperti pembulatan ke bawah atas selisih jam.
export const waitingDays = (reg, now = Date.now()) => {
  const entered = reg.stage_entered_at || reg.updated_at || reg.created_at;
  if (!entered) return 0;
  return Math.max(0, Math.round((startOfDay(now) - startOfDay(entered)) / 86400000));
};

const formatDateTime = (value) => {
  if (!value) return '-';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
};

const lastRevisionLetter = (reg) =>
  (reg.official_documents || [])
    .filter((d) => d.document_type === 'REVISION_RETURN_LETTER')
    .sort((a, b) => (b.version || 0) - (a.version || 0))[0] || null;

/**
 * Status kiriman naskah perbaikan dari penerbit, memakai tanda yang sama dengan
 * syarat penugasan iterasi baru: diterima loket, atau resi kurir sudah diisi.
 */
export const resolveDispatchState = (reg) => {
  if (reg.physical_master_intake?.status === 'RECEIVED') {
    return {
      key: 'RECEIVED',
      label: 'Sudah diterima loket',
      detail: `Diterima ${formatDate(reg.physical_master_intake.received_at)}`,
      tone: 'success',
    };
  }
  const trackingNo = reg.dispatch_tracking_no?.trim();
  if (trackingNo) {
    return {
      key: 'SENT',
      label: 'Sudah dikirim penerbit',
      detail: `${courierLabel(reg.dispatch_courier || 'Kurir')} · Resi ${trackingNo}${reg.dispatch_date ? ` · ${formatDate(reg.dispatch_date)}` : ''}`,
      tone: 'info',
    };
  }
  return {
    key: 'WAITING',
    label: 'Masih di penerbit',
    detail: 'Belum ada nomor resi dan belum diterima loket',
    tone: 'warning',
  };
};

const TONE_CLASS = {
  success: 'bg-civic-successSoft text-civic-success border-civic-successLine',
  info: 'bg-civic-infoSoft text-civic-info border-civic-infoLine',
  warning: 'bg-civic-warningSoft text-civic-warning border-civic-warningLine',
};

const TONE_ICON = {
  success: PackageCheck,
  info: Truck,
  warning: Clock,
};

/**
 * Naskah yang sudah dikembalikan ke penerbit (REVISION_REQUIRED): apakah naskah
 * perbaikannya masih di penerbit atau sudah dikirim, agar distributor dan admin
 * tahu kapan sidang iterasi berikutnya bisa dijadwalkan.
 */
export const RevisionInPublisherPanel = () => {
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState(EMPTY_PAGINATION);
  const [page, setPage] = useState(1);
  const [refreshToken, setRefreshToken] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [submittedSearch, setSubmittedSearch] = useState('');
  const [remindingId, setRemindingId] = useState(null);
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await registrationApi.listRegistrations({
          status: 'REVISION_REQUIRED',
          page,
          limit: 10,
          ...(submittedSearch ? { search: submittedSearch } : {}),
        });
        if (!active) return;
        setItems(Array.isArray(res?.data) ? res.data : res?.data?.items || []);
        setPagination(res?.pagination || EMPTY_PAGINATION);
      } catch {
        if (active) setError('Daftar naskah perbaikan belum dapat dimuat. Coba segarkan kembali.');
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => { active = false; };
  }, [page, submittedSearch, refreshToken]);

  const handleSearchSubmit = (event) => {
    event.preventDefault();
    setPage(1);
    setSubmittedSearch(searchQuery.trim());
  };

  const handleRemind = async (reg) => {
    setRemindingId(reg.id);
    setNotice(null);
    try {
      await registrationApi.remindPublisher(reg.id);
      setNotice({ type: 'success', text: `Pengingat terkirim ke penerbit untuk ${reg.registration_no}.` });
      // Muat ulang agar jejak pengingat dan masa jeda tombol ikut terbarui.
      setRefreshToken((t) => t + 1);
    } catch (err) {
      setNotice({ type: 'error', text: err?.message || 'Pengingat belum dapat dikirim.' });
    } finally {
      setRemindingId(null);
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-line/90 shadow-xs overflow-hidden">
      <div className="p-5 sm:p-6 border-b border-line flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-ink flex items-center gap-2">
            <RotateCcw className="w-5 h-5 text-brand-700" aria-hidden="true" />
            Proses Perbaikan di Penerbit
          </h3>
          <p className="text-xs text-ink-muted mt-0.5">
            Naskah yang sudah dikembalikan ke penerbit. Pantau apakah naskah perbaikannya masih di penerbit atau sudah dikirim, lalu kirim pengingat bila terlalu lama.
          </p>
        </div>
        <div className="flex w-full sm:w-auto items-center gap-2">
          <form onSubmit={handleSearchSubmit} className="relative min-w-0 flex-1 sm:w-72 sm:flex-none">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-muted" aria-hidden="true" />
            <input
              type="search"
              aria-label="Cari naskah perbaikan di penerbit"
              placeholder="Cari nomor, judul, atau penerbit..."
              value={searchQuery}
              onChange={(event) => {
                const next = event.target.value;
                setSearchQuery(next);
                if (!next.trim() && submittedSearch) { setPage(1); setSubmittedSearch(''); }
              }}
              className="w-full rounded-xl border border-line bg-white py-2 pl-9 pr-3 text-sm text-ink placeholder:text-ink-muted focus:border-brand-600 focus:outline-none focus:ring-1 focus:ring-brand-600"
            />
          </form>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setRefreshToken((t) => t + 1)}
            disabled={loading}
            icon={<RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />}
          >
            Segarkan
          </Button>
        </div>
      </div>

      {notice && (
        <div
          role="status"
          className={`mx-5 sm:mx-6 mt-4 p-3 rounded-lg flex items-center gap-2 text-sm border ${
            notice.type === 'success'
              ? 'bg-brand-50 border-brand-100 text-brand-800'
              : 'bg-civic-dangerSoft border-civic-dangerLine text-civic-danger'
          }`}
        >
          {notice.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
          <span>{notice.text}</span>
        </div>
      )}

      {loading ? (
        <div className="py-16 text-center text-ink-muted">
          <RefreshCw className="w-7 h-7 animate-spin mx-auto mb-2 text-brand-700" aria-hidden="true" />
          <p className="text-xs font-semibold">Memuat naskah perbaikan di penerbit...</p>
        </div>
      ) : error ? (
        <div className="py-16 text-center text-civic-danger max-w-sm mx-auto">
          <AlertTriangle className="w-8 h-8 mx-auto mb-2" aria-hidden="true" />
          <p className="text-sm font-bold">{error}</p>
        </div>
      ) : items.length === 0 ? (
        <div className="py-16 text-center text-ink-muted max-w-sm mx-auto">
          <div className="w-12 h-12 rounded-full bg-surface-subtle text-ink-muted flex items-center justify-center mx-auto mb-2.5">
            <RotateCcw className="w-6 h-6" aria-hidden="true" />
          </div>
          <p className="text-sm font-bold text-ink">Tidak ada naskah yang sedang diperbaiki penerbit</p>
          <p className="text-xs text-ink-muted mt-1">
            Naskah yang dikembalikan untuk perbaikan atau dumi akan tampil di sini sampai naskahnya diterima kembali.
          </p>
        </div>
      ) : (
        <div className="p-4 sm:p-6 space-y-4 bg-canvas">
          {items.map((reg) => {
            const dispatch = resolveDispatchState(reg);
            const ToneIcon = TONE_ICON[dispatch.tone];
            const letter = lastRevisionLetter(reg);
            const round = letter?.content_snapshot?.revision_round || letter?.version || 1;
            const isDummy = letter?.content_snapshot?.revision_kind === 'NASKAH_DUMI';
            const days = waitingDays(reg);
            const remind = reminderState(reg);

            return (
              <div
                key={reg.id}
                className="bg-white rounded-2xl border border-line p-5 sm:p-6 shadow-xs hover:border-line-strong transition-all space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-mono font-bold bg-brand-50 text-brand-900 border border-brand-200">
                      <FileText className="w-3.5 h-3.5 text-brand-700" aria-hidden="true" />
                      {reg.registration_no}
                    </span>
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-civic-infoSoft text-civic-info border border-civic-infoLine">
                      <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                      {isDummy ? 'Naskah Dumi' : 'Naskah Perbaikan'} · Iterasi #{round}
                    </span>
                    <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${TONE_CLASS[dispatch.tone]}`}>
                      <ToneIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      {dispatch.label}
                    </span>
                  </div>

                  {dispatch.key === 'WAITING' && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleRemind(reg)}
                      disabled={remindingId === reg.id || remind.msLeft > 0}
                      title={remind.msLeft > 0 ? `Pengingat baru saja dikirim. Bisa dikirim lagi ${cooldownLabel(remind.msLeft)}.` : undefined}
                      icon={<BellRing className={`w-3.5 h-3.5 ${remindingId === reg.id ? 'animate-pulse' : ''}`} />}
                    >
                      {remindingId === reg.id
                        ? 'Mengirim...'
                        : remind.msLeft > 0
                        ? `Bisa diingatkan ${cooldownLabel(remind.msLeft)}`
                        : 'Kirim Pengingat'}
                    </Button>
                  )}
                </div>

                <div>
                  <h4 className="text-xl font-bold text-ink tracking-tight leading-snug">{reg.title}</h4>
                  <p className="text-sm text-ink-muted mt-1">
                    <span className="font-semibold text-ink">
                      {reg.publisher?.legal_name || reg.publisher?.brand_name || 'Penerbit'}
                    </span>
                    {' • '}
                    <span>{layananLabel(reg, "Mushaf Al-Qur'an")}</span>
                  </p>
                </div>

                <div className="border-t border-line pt-4 grid gap-4 sm:grid-cols-3 sm:gap-6">
                  <div>
                    <div className="text-xs font-medium text-ink-muted">Status kiriman</div>
                    <div className="text-sm text-ink mt-0.5">{dispatch.detail}</div>
                  </div>
                  <div className="sm:border-l sm:border-line sm:pl-6">
                    <div className="text-xs font-medium text-ink-muted">Dikembalikan</div>
                    <div className="text-sm text-ink mt-0.5">
                      {formatDate(reg.stage_entered_at)}
                      <span className={days >= 14 ? 'text-civic-danger font-semibold' : 'text-ink-muted'}>
                        {' '}· menunggu {days} hari
                      </span>
                    </div>
                  </div>
                  <div className="sm:border-l sm:border-line sm:pl-6">
                    <div className="text-xs font-medium text-ink-muted">Pengingat terkirim</div>
                    <div className="text-sm text-ink mt-0.5">
                      {remind.lastAt ? (
                        <>
                          {remind.count}&times; · terakhir {formatDateTime(remind.lastAt)}
                        </>
                      ) : (
                        <span className="text-ink-muted">Belum pernah diingatkan</span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}

          {pagination.totalPages > 1 && (
            <div className="flex items-center justify-between pt-2">
              <span className="text-xs text-ink-muted">
                Halaman {pagination.page} dari {pagination.totalPages} · {pagination.total} naskah
              </span>
              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                  Sebelumnya
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= pagination.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Berikutnya
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default RevisionInPublisherPanel;
