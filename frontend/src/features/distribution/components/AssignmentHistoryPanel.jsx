import React, { useEffect, useState } from 'react';
import { History, RefreshCw, Search, FileText, BookOpen, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { registrationApi } from '@/api/registration.api';
import { getAssignmentHistory } from '../distribution-view-model';
import { AssignmentHistoryAccordion } from './AssignmentHistoryAccordion';
import { layananLabel } from '@/lib/glossary';

const EMPTY_PAGINATION = { total: 0, page: 1, limit: 10, totalPages: 1 };

// Riwayat penugasan sidang: naskah yang sudah pernah ditugaskan, terbaru di atas.
// Cakupan disaring backend per peran — distributor hanya melihat naskah yang ia tangani.
export const AssignmentHistoryPanel = ({
  externalRefreshToken = 0,
  onLoadingChange,
  segment = 'TASHIH_HISTORY',
  title = 'Riwayat Penugasan Sidang',
  description = 'Rekam jejak setiap naskah yang pernah ditugaskan: iterasi sidang, anggota pentashih, dan hasilnya.',
  emptyText = 'Riwayat muncul di sini setelah penugasan pentashih dilakukan.',
} = {}) => {
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState(EMPTY_PAGINATION);
  const [page, setPage] = useState(1);
  const [refreshToken, setRefreshToken] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [submittedSearch, setSubmittedSearch] = useState('');
  const [expanded, setExpanded] = useState({});

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      onLoadingChange?.(true);
      setError(null);
      try {
        const res = await registrationApi.listRegistrations({
          segment,
          page,
          limit: 10,
          ...(submittedSearch ? { search: submittedSearch } : {}),
        });
        if (!active) return;
        setItems(Array.isArray(res?.data) ? res.data : res?.data?.items || []);
        setPagination(res?.pagination || EMPTY_PAGINATION);
      } catch {
        if (active) setError('Gagal memuat riwayat penugasan. Coba segarkan kembali.');
      } finally {
        if (active) {
          setLoading(false);
          onLoadingChange?.(false);
        }
      }
    };
    load();
    return () => { active = false; };
  }, [page, submittedSearch, refreshToken, externalRefreshToken, segment]);

  const handleSearchSubmit = (event) => {
    event.preventDefault();
    setPage(1);
    setSubmittedSearch(searchQuery.trim().replace(/\s+/g, ' '));
  };

  const toggle = (regId) => setExpanded((prev) => ({ ...prev, [regId]: !prev[regId] }));

  return (
    <div className="bg-white rounded-2xl border border-line/90 shadow-xs overflow-hidden">
      <div className="p-5 sm:p-6 border-b border-line flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-ink flex items-center gap-2">
            <History className="w-5 h-5 text-brand-700" />
            {title}
          </h3>
          <p className="text-xs text-ink-muted mt-0.5">{description}</p>
        </div>
        <div className="flex w-full sm:w-auto items-center gap-2">
          <form onSubmit={handleSearchSubmit} className="relative min-w-0 flex-1 sm:w-72 sm:flex-none">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-muted pointer-events-none" aria-hidden="true" />
            <input
              type="search"
              aria-label="Cari riwayat penugasan sidang"
              placeholder="Cari nomor registrasi, BAST, STT, judul, atau penerbit..."
              value={searchQuery}
              onChange={(event) => {
                const next = event.target.value;
                setSearchQuery(next);
                if (!next.trim() && submittedSearch) { setPage(1); setSubmittedSearch(''); }
              }}
              className="w-full rounded-xl border border-line bg-white py-2 pl-9 pr-8 text-sm text-ink placeholder:text-ink-muted focus:border-brand-600 focus:outline-none focus:ring-1 focus:ring-brand-600"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Hapus pencarian riwayat"
                onClick={() => {
                  setSearchQuery('');
                  setPage(1);
                  setSubmittedSearch('');
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink p-0.5 cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </form>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setRefreshToken((value) => value + 1)}
            disabled={loading}
            icon={<RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />}
          >
            Segarkan
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="py-16 text-center text-ink-muted">
          <RefreshCw className="w-7 h-7 animate-spin mx-auto mb-2 text-brand-700" />
          <p className="text-xs font-semibold">Memuat riwayat penugasan...</p>
        </div>
      ) : error ? (
        <div className="py-16 text-center text-ink-muted max-w-sm mx-auto">
          <p className="text-sm font-bold text-ink">{error}</p>
        </div>
      ) : items.length === 0 ? (
        <div className="py-16 text-center text-ink-muted max-w-sm mx-auto">
          <div className="w-12 h-12 rounded-full bg-surface-subtle text-ink-muted flex items-center justify-center mx-auto mb-2.5">
            <BookOpen className="w-6 h-6" />
          </div>
          <p className="text-sm font-bold text-ink">
            {submittedSearch ? 'Tidak ada riwayat yang cocok dengan pencarian' : 'Belum ada penugasan sidang yang tercatat'}
          </p>
          <p className="text-xs text-ink-muted mt-1">
            {submittedSearch
              ? 'Coba kata kunci nomor registrasi, judul, atau penerbit lainnya.'
              : emptyText}
          </p>
        </div>
      ) : (
        <div className="p-4 sm:p-6 space-y-4 bg-canvas">
          {items.map((reg) => {
            const history = getAssignmentHistory(reg);
            const publisherName = reg.publisher?.legal_name || reg.publisher?.brand_name || 'Penerbit';
            const serviceTypeName = layananLabel(reg, "Mushaf Al-Qur'an");

            return (
              <div
                key={reg.id}
                className="bg-white rounded-2xl border border-line p-5 sm:p-6 shadow-xs hover:border-line-strong transition-all space-y-4"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-mono font-bold bg-brand-50 text-brand-900 border border-brand-200">
                    <FileText className="w-3.5 h-3.5 text-brand-700" />
                    {reg.registration_no}
                  </span>
                  <StatusBadge status={reg.status} />
                  <span className="text-xs text-ink-muted">{history.length} iterasi sidang</span>
                </div>

                <div>
                  <h4 className="text-xl font-bold text-ink tracking-tight leading-snug">{reg.title}</h4>
                  <p className="text-sm text-ink-muted mt-1 font-normal">
                    <span className="font-semibold text-ink">{publisherName}</span>
                    {' • '}
                    <span>{serviceTypeName}</span>
                  </p>
                </div>

                <AssignmentHistoryAccordion
                  history={history}
                  isExpanded={Boolean(expanded[reg.id])}
                  onToggle={() => toggle(reg.id)}
                />
              </div>
            );
          })}

          {pagination.totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-line pt-4 text-xs text-ink-muted">
              <span>
                Halaman {pagination.page} dari {pagination.totalPages} ({pagination.total} data)
              </span>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={pagination.page <= 1 || loading}
                  onClick={() => setPage((prev) => Math.max(1, prev - 1))}
                  className="text-xs"
                >
                  Sebelumnya
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={pagination.page >= pagination.totalPages || loading}
                  onClick={() => setPage((prev) => prev + 1)}
                  className="text-xs"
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
