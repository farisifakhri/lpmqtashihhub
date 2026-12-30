import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  FileText,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { informationGuideApi } from '@/api/information-guide.api';
import { useGoToPage } from '@/hooks/useGoToPage';
import { PublicAppPromotion } from '@/components/public/PublicAppPromotion';
import { PublicFooter } from '@/components/public/PublicFooter';
import { PublicHeader, PUBLIC_INFORMATION_NAV_ITEMS } from '@/components/public/PublicHeader';
import { InformationGuideContent } from './InformationGuideContent';

const GUIDE_BASE_PATH = '/informasi/panduan-permohonan-surat-tanda-tashih';
const GUIDE_TITLE = 'Panduan Permohonan Surat Tanda Tashih/Izin Edar';

function getFileExtension(mimeType) {
  if (mimeType === 'application/pdf') return '.pdf';
  if (mimeType === 'application/msword') return '.doc';
  if (mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') return '.docx';
  return '';
}

export function InformationGuidePage({
  section = 'GUIDE',
  basePath = GUIDE_BASE_PATH,
  title = GUIDE_TITLE,
  description = 'Temukan panduan layanan permohonan Surat Tanda Tashih dan Izin Edar yang diterbitkan oleh LPMQ.',
  tableLayout = false,
}) {
  const isSop = section === 'SOP';
  const isSiaranPers = section === 'SIARAN_PERS';
  const hasSection = section !== 'GUIDE';
  const itemName = isSiaranPers ? 'Siaran Pers' : isSop ? 'SOP' : 'Panduan';
  const pageBadge = isSiaranPers ? 'Siaran Pers' : isSop ? 'SOP Pelayanan' : 'Panduan Permohonan';
  const navigate = useNavigate();
  const { id } = useParams();
  const [guides, setGuides] = useState([]);
  const [guide, setGuide] = useState(null);
  const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0, totalPages: 1 });
  const [page, setPage] = useState(1);
  const [listTopRef, goToPage] = useGoToPage(setPage);
  const [searchValue, setSearchValue] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [previewUrl, setPreviewUrl] = useState('');
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewError, setPreviewError] = useState('');
  const requestId = React.useRef(0);

  const fetchGuides = useCallback(async () => {
    const req = ++requestId.current;
    setLoading(true);
    setError('');
    try {
      const response = await informationGuideApi.listPublic({
        page,
        limit: pagination.limit,
        search,
        ...(hasSection ? { section } : {}),
      });
      if (req !== requestId.current) return;
      setGuides(response.data || []);
      setPagination(response.pagination || { page: 1, limit: 10, total: 0, totalPages: 1 });
    } catch (requestError) {
      if (req !== requestId.current) return;
      setError(requestError.message || `Daftar ${itemName} tidak dapat dimuat.`);
      setGuides([]);
    } finally {
      if (req === requestId.current) setLoading(false);
    }
  }, [page, pagination.limit, search, section, hasSection]);

  useEffect(() => {
    if (id) return undefined;
    setGuide(null);
    fetchGuides();
    return () => { requestId.current += 1; };
  }, [fetchGuides, id]);

  useEffect(() => {
    if (!id) return undefined;
    let active = true;
    setLoading(true);
    setError('');
    (hasSection ? informationGuideApi.getPublic(id, { section }) : informationGuideApi.getPublic(id))
      .then((response) => { if (active) setGuide(response.data); })
      .catch((requestError) => { if (active) setError(requestError.message || 'Panduan tidak dapat ditemukan.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [id, section, hasSection]);

  useEffect(() => {
    const timer = setTimeout(() => {
      const next = searchValue.trim();
      setSearch((prev) => {
        if (prev === next) return prev;
        setPage(1);
        return next;
      });
    }, 350);
    return () => clearTimeout(timer);
  }, [searchValue]);

  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const openFilePreview = async () => {
    if (!guide) return;
    setPreviewError('');
    setPreviewOpen(true);
    if (guide.mime_type !== 'application/pdf') return;
    try {
      const url = await informationGuideApi.fetchFileBlobUrl(guide.id, hasSection ? { section } : undefined);
      setPreviewUrl(url);
    } catch (requestError) {
      setPreviewError(requestError.message || 'Pratinjau berkas tidak dapat dimuat.');
    }
  };

  const downloadGuide = async () => {
    if (!guide) return;
    try {
      const fileName = `${guide.title}${getFileExtension(guide.mime_type)}`;
      await informationGuideApi.download(guide.id, fileName, hasSection ? { section } : undefined);
    } catch (requestError) {
      setError(requestError.message || 'Berkas tidak dapat diunduh.');
    }
  };

  const handleNavigate = (path, event) => {
    event?.preventDefault();
    if (path?.startsWith('/')) navigate(path);
  };

  // Pindah halaman: baris lama tetap tampil sampai halaman baru datang.
  const moving = loading && guides.length > 0 && page !== pagination.page;
  const showLoading = loading && !moving;

  return (
    <div className="min-h-screen bg-canvas font-sans text-ink">
      <PublicHeader
        activePage="Informasi"
        activeHref={basePath}
        navItems={PUBLIC_INFORMATION_NAV_ITEMS}
        handleNavigate={handleNavigate}
      />
      {tableLayout && (
        <section className="border-b border-line bg-surface">
          <div className="mx-auto max-w-[1400px] px-5 py-6 sm:px-8 lg:px-12">
            <nav aria-label="Breadcrumb" className="mb-4 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
              <Link to="/" className="transition-colors hover:text-brand-700">Beranda</Link>
              <span className="text-line-strong">/</span>
              <span>Informasi</span>
              <span className="text-line-strong">/</span>
              <span className="font-semibold text-brand-fg">{title}</span>
            </nav>
            {!id && (
              <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
                <div className="max-w-3xl space-y-2">
                  <div className="inline-flex items-center gap-2 rounded-full border border-brand-200 bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-800">
                    <FileText className="h-3.5 w-3.5" />
                    <span>{pageBadge}</span>
                  </div>
                  <h1 id="guide-list-title" className="text-2xl font-extrabold tracking-tight text-brand-900 sm:text-3xl lg:text-4xl">
                    {title}
                  </h1>
                  <p className="text-xs leading-relaxed text-ink-muted sm:text-sm">
                    {description}
                  </p>
                </div>
                {tableLayout && (
                  <div className="flex shrink-0 items-center gap-2 md:pb-1">
                    <button
                      type="button"
                      onClick={fetchGuides}
                      disabled={loading}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 py-2 text-xs font-medium text-ink transition-colors hover:bg-surface-subtle disabled:opacity-50"
                      title="Muat ulang data"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                      <span>Segarkan</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      )}
      <main className="mx-auto min-h-[55vh] max-w-[1400px] px-5 py-8 sm:px-8 lg:px-12">
        {!tableLayout && (
          <nav aria-label="Breadcrumb" className="mb-5 text-xs text-ink-muted">
            <Link to="/" className="hover:text-brand-700">Beranda</Link>
            <span className="mx-2">/</span>
            <Link to={basePath} className="hover:text-brand-700">Informasi</Link>
            <span className="mx-2">/</span>
            <span className="text-ink">{title}</span>
          </nav>
        )}

        {id ? (
          <section aria-labelledby="guide-detail-title" className="mx-auto max-w-4xl">
            <button type="button" onClick={() => navigate(basePath)} className="mb-5 inline-flex items-center gap-2 text-xs font-semibold text-brand-700 hover:text-brand-800">
              <ArrowLeft className="h-4 w-4" /> Kembali ke daftar {itemName}
            </button>
            {loading && <div className="h-40 animate-pulse rounded-2xl bg-surface-subtle" aria-busy="true" aria-label="Memuat panduan" />}
            {!loading && error && (
              <div className="rounded-2xl border border-civic-dangerLine bg-civic-dangerSoft p-6 text-center">
                <AlertCircle className="mx-auto h-6 w-6 text-civic-danger" />
                <p className="mt-2 text-sm text-civic-danger" role="alert">{error}</p>
              </div>
            )}
            {!loading && guide && (
              <article className="rounded-2xl border border-line bg-surface p-5 shadow-sm sm:p-8">
                <header className="border-b border-line pb-5">
                  <span className="inline-flex rounded-lg border border-brand-200 bg-brand-50 px-2.5 py-1 text-2xs font-semibold text-brand-800">{itemName}</span>
                  <h1 id="guide-detail-title" className="mt-3 text-xl font-extrabold leading-tight text-ink sm:text-2xl">{guide.title}</h1>
                  <p className="mt-2 text-xs text-ink-muted">
                    Diperbarui {new Date(guide.updated_at).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}
                  </p>
                  {guide.content_type === 'DOCUMENT' && (
                    <div className="mt-4 flex flex-wrap gap-2">
                      <button type="button" onClick={openFilePreview} className="inline-flex items-center gap-2 rounded-xl border border-brand-200 bg-brand-50 px-4 py-2 text-xs font-semibold text-brand-800 hover:bg-brand-100">
                        <Eye className="h-4 w-4" /> Lihat {itemName}
                      </button>
                      <button type="button" onClick={downloadGuide} className="inline-flex items-center gap-2 rounded-xl bg-brand-700 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-800">
                        <Download className="h-4 w-4" /> Unduh {itemName}
                      </button>
                    </div>
                  )}
                </header>
                {guide.content_type === 'EDITOR' ? (
                  <div className="pt-4">
                    <InformationGuideContent html={guide.content_html || ''} section={section} />
                  </div>
                ) : (
                  <div className="mt-5 flex items-start gap-3 rounded-xl border border-line bg-surface-subtle p-4">
                    <FileText className="mt-0.5 h-5 w-5 shrink-0 text-brand-700" />
                    <p className="text-sm leading-6 text-ink-muted">
                      {guide.mime_type === 'application/pdf'
                        ? 'Berkas PDF dapat dibaca pada pratinjau atau diunduh.'
                        : 'Berkas Word dapat diunduh dan dibuka menggunakan aplikasi pengolah dokumen.'}
                    </p>
                  </div>
                )}
              </article>
            )}
          </section>
        ) : (
          <section aria-labelledby="guide-list-title">
            {!tableLayout && (
              <div className="mb-6">
                <span className="inline-flex rounded-lg border border-brand-200 bg-brand-50 px-2.5 py-1 text-2xs font-bold text-brand-800">Informasi</span>
                <h1 id="guide-list-title" className="mt-3 text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">{title}</h1>
                <p className="mt-2 max-w-3xl text-sm leading-6 text-ink-muted">{description}</p>
              </div>
            )}
            <div className="mb-5 rounded-2xl border border-line bg-surface p-4 shadow-sm">
              <label className="relative block max-w-xl">
                <span className="sr-only">Cari {itemName}</span>
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
                <input type="search" value={searchValue} onChange={(event) => setSearchValue(event.target.value)} placeholder={`Cari judul ${itemName}...`} className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 pl-9 text-sm text-ink focus:border-brand-600 focus:outline-none focus:ring-1 focus:ring-brand-600" />
              </label>
            </div>

            {showLoading && <div className="space-y-3 rounded-2xl border border-line bg-surface p-5" aria-busy="true" aria-label={`Memuat daftar ${itemName}`}>{[1, 2, 3].map((row) => <div key={row} className="h-16 animate-pulse rounded-xl bg-surface-subtle" />)}</div>}
            {!loading && error && (
              <div className="rounded-2xl border border-civic-dangerLine bg-civic-dangerSoft p-8 text-center">
                <AlertCircle className="mx-auto h-6 w-6 text-civic-danger" />
                <p className="mt-2 text-sm text-civic-danger" role="alert">{error}</p>
                <button type="button" onClick={fetchGuides} className="mt-4 inline-flex items-center gap-2 rounded-xl bg-brand-700 px-4 py-2 text-xs font-semibold text-white"><RefreshCw className="h-4 w-4" /> Muat ulang</button>
              </div>
            )}
            {!showLoading && !error && guides.length === 0 && !tableLayout && (
              <div className="rounded-2xl border border-line bg-surface px-5 py-14 text-center">
                <FileText className="mx-auto h-8 w-8 text-ink-muted" />
                <h2 className="mt-3 text-base font-bold text-ink">{itemName} belum tersedia</h2>
                <p className="mt-1 text-sm text-ink-muted">Silakan kembali lagi nanti untuk melihat {itemName.toLowerCase()}.</p>
              </div>
            )}
            {!showLoading && !error && tableLayout && (
              <div ref={listTopRef} aria-busy={loading} className={`scroll-mt-24 overflow-x-auto rounded-2xl border border-line bg-surface shadow-sm transition-opacity ${moving ? 'opacity-60 delay-200' : ''}`}>
                <table className="w-full min-w-[560px] text-left text-sm">
                  <thead className="border-b border-line bg-surface-subtle text-xs font-bold uppercase tracking-wide text-ink-muted">
                    <tr>
                      <th scope="col" className="w-20 px-4 py-3 sm:px-5">No</th>
                      <th scope="col" className="px-4 py-3 sm:px-5">{isSiaranPers ? 'Judul Pers' : 'Judul Informasi'}</th>
                      <th scope="col" className="w-36 px-4 py-3 text-center sm:px-5">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {guides.length > 0 ? guides.map((item, index) => (
                      <tr key={item.id} className="hover:bg-surface-subtle/60">
                        <td className="px-4 py-4 text-ink-muted sm:px-5">{(pagination.page - 1) * pagination.limit + index + 1}</td>
                        <td className="px-4 py-4 font-semibold leading-6 text-ink sm:px-5">{item.title}</td>
                        <td className="px-4 py-4 text-center sm:px-5">
                          <Link to={`${basePath}/${item.id}`} className="inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-xl border border-brand-200 bg-brand-50 px-2 py-2 text-xs font-semibold text-brand-800 hover:bg-brand-100">
                            {isSiaranPers ? 'Lihat' : `Lihat ${isSop ? 'SOP' : 'panduan'}`} <Eye className="h-3.5 w-3.5 shrink-0" />
                          </Link>
                        </td>
                      </tr>
                    )) : (
                      <tr>
                        <td colSpan={3} className="px-4 py-12 text-center text-sm text-ink-muted sm:px-5">
                          {itemName} belum tersedia. Silakan kembali lagi nanti.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
                {guides.length > 0 && <div className="flex flex-col items-center justify-between gap-3 border-t border-line bg-surface-subtle/50 p-4 sm:flex-row">
                  <p className="text-xs text-ink-muted">
                    Menampilkan {(pagination.page - 1) * pagination.limit + 1}–{Math.min(pagination.page * pagination.limit, pagination.total)} dari {pagination.total} {itemName.toLowerCase()}
                  </p>
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={() => goToPage((value) => Math.max(1, value - 1))} disabled={page <= 1} className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-3 py-2 text-xs text-ink disabled:opacity-40"><ChevronLeft className="h-3.5 w-3.5" /> Sebelumnya</button>
                    <span className="text-xs text-ink-muted">{pagination.page} / {pagination.totalPages || 1}</span>
                    <button type="button" onClick={() => goToPage((value) => Math.min(pagination.totalPages, value + 1))} disabled={page >= pagination.totalPages} className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-3 py-2 text-xs text-ink disabled:opacity-40">Berikutnya <ChevronRight className="h-3.5 w-3.5" /></button>
                  </div>
                </div>}
              </div>
            )}
            {!showLoading && !error && guides.length > 0 && !tableLayout && (
              <div ref={listTopRef} aria-busy={loading} className={`scroll-mt-24 overflow-hidden rounded-2xl border border-line bg-surface shadow-sm transition-opacity ${moving ? 'opacity-60 delay-200' : ''}`}>
                <div className="divide-y divide-line">
                  {guides.map((item) => (
                    <article key={item.id} className="flex flex-col justify-between gap-4 p-4 sm:flex-row sm:items-center sm:px-5 sm:py-4">
                      <div className="flex min-w-0 items-start gap-3">
                        <span className="mt-0.5 rounded-xl border border-brand-200 bg-brand-50 p-2 text-brand-700"><FileText className="h-4 w-4" /></span>
                        <div className="min-w-0">
                          <h2 className="font-semibold leading-6 text-ink">{item.title}</h2>
                          <p className="mt-1 text-xs text-ink-muted">
                            {item.content_type === 'EDITOR' ? 'Panduan informasi' : 'Berkas unduhan'}
                            <span className="mx-2" aria-hidden="true">·</span>
                            {new Date(item.updated_at).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}
                          </p>
                        </div>
                      </div>
                      <Link to={`${basePath}/${item.id}`} className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-brand-200 bg-brand-50 px-4 py-2 text-xs font-semibold text-brand-800 hover:bg-brand-100">
                        Lihat panduan <Eye className="h-4 w-4" />
                      </Link>
                    </article>
                  ))}
                </div>
                <div className="flex flex-col items-center justify-between gap-3 border-t border-line bg-surface-subtle/50 p-4 sm:flex-row">
                  <p className="text-xs text-ink-muted">Menampilkan {(pagination.page - 1) * pagination.limit + 1}–{Math.min(pagination.page * pagination.limit, pagination.total)} dari {pagination.total} panduan</p>
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={() => goToPage((value) => Math.max(1, value - 1))} disabled={page <= 1} className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-3 py-2 text-xs text-ink disabled:opacity-40"><ChevronLeft className="h-3.5 w-3.5" /> Sebelumnya</button>
                    <span className="text-xs text-ink-muted">{pagination.page} / {pagination.totalPages || 1}</span>
                    <button type="button" onClick={() => goToPage((value) => Math.min(pagination.totalPages, value + 1))} disabled={page >= pagination.totalPages} className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-3 py-2 text-xs text-ink disabled:opacity-40">Berikutnya <ChevronRight className="h-3.5 w-3.5" /></button>
                  </div>
                </div>
              </div>
            )}
          </section>
        )}
      </main>
      <PublicAppPromotion />
      <PublicFooter />

      {previewOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-3 sm:p-6" role="dialog" aria-modal="true" aria-labelledby="guide-file-preview-title">
          <div className="flex max-h-[95vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl">
            <div className="flex items-center justify-between gap-4 border-b border-line p-4">
              <h2 id="guide-file-preview-title" className="truncate font-bold text-ink">{guide?.title}</h2>
              <button type="button" aria-label="Tutup pratinjau" onClick={() => { setPreviewOpen(false); setPreviewUrl(''); setPreviewError(''); }} className="rounded-lg p-1 text-ink-muted hover:bg-surface-subtle"><X className="h-5 w-5" /></button>
            </div>
            <div className="min-h-[50vh] overflow-auto p-4">
              {previewError && <p className="text-sm text-civic-danger" role="alert">{previewError}</p>}
              {guide?.mime_type === 'application/pdf' && previewUrl && <iframe title={`Pratinjau ${guide.title}`} src={previewUrl} className="h-[75vh] w-full rounded-lg border border-line" />}
              {guide?.mime_type === 'application/pdf' && !previewUrl && !previewError && <div className="py-12 text-center text-sm text-ink-muted">Memuat pratinjau PDF...</div>}
              {guide?.mime_type !== 'application/pdf' && <div className="py-12 text-center text-sm text-ink-muted">Pratinjau langsung tersedia untuk PDF. Unduh berkas Word untuk membukanya.</div>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
