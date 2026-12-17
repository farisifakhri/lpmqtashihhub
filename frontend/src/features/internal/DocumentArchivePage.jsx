import React, { useContext, useEffect, useRef, useState } from 'react';
import { UNSAFE_LocationContext } from 'react-router-dom';
import { FileText, ChevronRight, Search } from 'lucide-react';
import { registrationApi } from '@/api/registration.api';
import { DocumentArchive } from '@/components/common/DocumentArchive';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useAuth } from '@/features/auth/AuthContext';
import { accessRoles } from '@/lib/roles';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { DokumentasiArsipView } from './DokumentasiArsipView';

// Sama dengan authorize GET /registrations/:id/documentation di backend
const DOCUMENTATION_READER_ROLES = ['DOKUMENTATOR', 'ADMIN_INTERNAL', 'DISTRIBUTOR', 'KEPALA_LPMQ', 'SUPERADMIN'];

export function DocumentArchivePage() {
  const { currentUser } = useAuth();
  const rawRoles = currentUser?.roles || (currentUser?.role ? [currentUser.role] : []);
  const roles = accessRoles(rawRoles, currentUser?.activeRole || currentUser?.role);
  return roles.some((r) => DOCUMENTATION_READER_ROLES.includes(r)) ? <DokumentasiArsipView /> : <RegistrationArchiveList />;
}

function RegistrationArchiveList() {
  const locationCtx = useContext(UNSAFE_LocationContext);
  const urlParams = new URLSearchParams(locationCtx?.location?.search || '');
  const urlSearch = urlParams.get('search') || '';
  const urlId = urlParams.get('id') || null;
  const [search, setSearch] = useState(urlSearch);
  const debouncedSearch = useDebouncedValue(search, 300);
  const [page, setPage] = useState(1);
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState(urlId);
  const prevSearchRef = useRef(debouncedSearch);

  useEffect(() => {
    const nextParams = new URLSearchParams(locationCtx?.location?.search || '');
    const nextSearch = nextParams.get('search');
    const nextId = nextParams.get('id');
    if (nextSearch !== null && nextSearch !== search) {
      setSearch(nextSearch);
      setPage(1);
    }
    if (nextId && nextId !== selectedId) {
      setSelectedId(nextId);
    }
  }, [locationCtx?.location?.search]);

  useEffect(() => {
    if (prevSearchRef.current !== debouncedSearch) {
      prevSearchRef.current = debouncedSearch;
      setSelectedId(null);
      if (page !== 1) {
        setPage(1);
        return undefined;
      }
    }
    let active = true;
    setLoading(true);
    registrationApi.listRegistrations({ page, limit: 20, search: debouncedSearch || undefined })
      .then(response => {
        if (!active) return;
        setItems(response.data || []);
        setPagination(response.pagination || null);
        setError('');
      })
      .catch(err => { if (active) setError(err.message || 'Arsip tidak dapat dimuat.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [page, debouncedSearch]);

  const selectedItem = items.find(item => item.id === selectedId);

  return <main className="mx-auto max-w-7xl space-y-5 pb-12">
    <header>
      <h1 className="text-2xl font-bold text-ink">Arsip Dokumen</h1>
      <p className="text-sm text-ink-muted">Semua versi surat, disposisi, dan hasil tashih untuk laporan Posdok-Q.</p>
    </header>

    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Panel Kiri: Daftar Naskah */}
      <div className="lg:col-span-5 space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            className="w-full h-10 pl-9 pr-3 text-sm rounded-lg border border-line-strong bg-surface focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700 outline-none"
            placeholder="Cari no. registrasi, BAST, STT, judul naskah, atau penerbit..."
            value={search}
            onChange={event => { setSearch(event.target.value); setPage(1); }}
          />
        </div>

        {error && <p role="alert" className="text-sm text-civic-danger p-3 bg-civic-dangerSoft rounded-lg border border-civic-dangerLine">{error}</p>}

        {loading && <p className="text-sm text-ink-muted text-center py-8">Memuat daftar naskah…</p>}

        {!loading && !error && !items.length && (
          <div className="text-center py-12 space-y-2">
            <FileText className="w-8 h-8 text-ink-muted/50 mx-auto" />
            <p className="text-sm text-ink-muted">Belum ada permohonan yang cocok.</p>
          </div>
        )}

        <div className="space-y-1.5 max-h-[calc(100vh-280px)] overflow-y-auto">
          {items.map(item => {
            const isSelected = item.id === selectedId;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSelectedId(item.id)}
                className={`w-full text-left rounded-xl border p-4 transition-all cursor-pointer ${
                  isSelected
                    ? 'border-brand-700 ring-1 ring-brand-700 bg-brand-50/30 shadow-sm'
                    : 'border-line bg-white hover:border-line-strong hover:shadow-sm'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-mono text-brand-800 font-semibold">{item.registration_no}</p>
                    <h2 className="font-semibold text-sm text-ink mt-0.5 line-clamp-1">{item.title}</h2>
                    <p className="text-xs text-ink-muted mt-0.5 truncate">{item.publisher?.legal_name}</p>
                  </div>
                  <div className="shrink-0 flex items-center gap-1.5">
                    <StatusBadge status={item.status} size="xs" />
                    <ChevronRight className={`w-4 h-4 transition-colors ${isSelected ? 'text-brand-700' : 'text-ink-muted'}`} />
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {pagination && pagination.totalPages > 1 && (
          <nav className="flex items-center justify-between gap-3 pt-2 text-sm" aria-label="Halaman arsip">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage(value => value - 1)}
              className="px-3 py-1.5 rounded-lg border border-line text-xs font-semibold disabled:opacity-40 hover:bg-surface-subtle transition-colors"
            >
              Sebelumnya
            </button>
            <span className="text-xs text-ink-muted">Halaman {page} dari {pagination.totalPages || 1}</span>
            <button
              type="button"
              disabled={page >= pagination.totalPages}
              onClick={() => setPage(value => value + 1)}
              className="px-3 py-1.5 rounded-lg border border-line text-xs font-semibold disabled:opacity-40 hover:bg-surface-subtle transition-colors"
            >
              Selanjutnya
            </button>
          </nav>
        )}
      </div>

      {/* Panel Kanan: Detail Arsip Dokumen */}
      <div className="lg:col-span-7">
        {selectedItem ? (
          <article className="rounded-xl border border-line bg-white p-5 space-y-4">
            <div className="border-b border-line pb-3">
              <h2 className="font-bold text-ink">{selectedItem.title}</h2>
              <p className="text-xs text-ink-muted mt-0.5">{selectedItem.registration_no} · {selectedItem.publisher?.legal_name}</p>
            </div>
            <DocumentArchive registrationId={selectedItem.id} />
          </article>
        ) : (
          <div className="rounded-xl border border-dashed border-line-strong bg-canvas/50 p-12 text-center space-y-2">
            <FileText className="w-10 h-10 text-ink-muted/40 mx-auto" />
            <p className="text-sm font-semibold text-ink">Pilih naskah dari daftar</p>
            <p className="text-xs text-ink-muted max-w-sm mx-auto">
              Klik salah satu permohonan di panel kiri untuk melihat arsip dokumen resmi, disposisi, dan riwayat versi.
            </p>
          </div>
        )}
      </div>
    </div>
  </main>;
}
