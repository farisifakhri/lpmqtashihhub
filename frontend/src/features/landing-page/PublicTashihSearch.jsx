import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { QrCode, Search, X } from 'lucide-react';
import { publicApi } from '@/api/public.api';

const categories = [
  { value: 'publisher', label: 'Nama Penerbit' },
  { value: 'mushaf', label: 'Nama Mushaf' },
  { value: 'number', label: 'Nomor Tanda Tashih' },
];

// Dirender sebagai gambar: PDF di dalam iframe disambar aplikasi pengunduh (mis. IDM) dan kosong di banyak ponsel.
// shortcut: hanya 10 halaman pertama; naikkan bila penerbit mengunggah contoh lebih panjang.
function SamplePages({ url, title }) {
  const [pages, setPages] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const blob = await publicApi.getSamplePage(url);
      const { renderPdfPreview } = await import('@/lib/pdf-qr');
      return renderPdfPreview(new Uint8Array(await blob.arrayBuffer()), { maxPages: 10 });
    })()
      .then((images) => { if (!cancelled) setPages(images); })
      .catch((reason) => { if (!cancelled) setError(reason.status !== undefined ? reason.message : 'Contoh halaman naskah tidak dapat ditampilkan.'); });
    return () => { cancelled = true; };
  }, [url]);

  if (error) return <p role="alert" className="m-4 rounded-lg border border-civic-dangerLine bg-civic-dangerSoft p-4 text-sm text-civic-danger">{error}</p>;
  if (!pages) return <p role="status" className="m-4 rounded-lg bg-lpmq-soft p-4 text-sm text-lpmq-green">Memuat contoh halaman naskah…</p>;
  return <div tabIndex={0} role="region" aria-label={title} className="min-h-0 flex-1 space-y-3 overflow-auto bg-canvas p-3">
    {pages.map((page, index) => <img key={index} src={page} alt={`${title}, halaman ${index + 1}`} className="w-full rounded-md bg-white shadow-sm" />)}
  </div>;
}

export default function PublicTashihSearch() {
  const [params] = useSearchParams();
  const [category, setCategory] = useState(() => categories.find((item) => item.value === params.get('category'))?.value || 'publisher');
  const [keyword, setKeyword] = useState('');
  const [result, setResult] = useState(null);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(5);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState(null);
  const requestId = useRef(0);
  const navigate = useNavigate();

  const search = async (nextPage = 1, nextLimit = limit) => {
    const trimmed = keyword.trim();
    if (!trimmed) return;
    const req = ++requestId.current;
    setLoading(true); setError(''); setPage(nextPage); setLimit(nextLimit);
    try {
      const response = await publicApi.tashihSearch({ category, keyword: trimmed, page: nextPage, limit: nextLimit });
      if (req !== requestId.current) return;
      // Nomor tashih persis cocok: langsung buka halaman yang sama dengan hasil scan QR surat.
      const exact = category === 'number' && response.data?.length === 1 && response.data[0].document_no?.toLowerCase() === trimmed.toLowerCase();
      if (exact && response.data[0].verify_path) { navigate(response.data[0].verify_path); return; }
      setResult(response);
    } catch (e) {
      if (req !== requestId.current) return;
      setError(e.message || 'Pencarian belum dapat dilakukan. Silakan coba lagi.');
      setResult(null);
    } finally {
      if (req === requestId.current) setLoading(false);
    }
  };

  const totalPages = result?.pagination?.total_pages || 0;
  return <section id="cek-tanda-tashih" className="scroll-mt-24 space-y-5 rounded-2xl border border-line bg-surface p-5 sm:p-8" aria-labelledby="tashih-search-title">
    <div className="flex items-center gap-3">
      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-lpmq-soft text-sm font-black leading-none text-lpmq-green" aria-label="Logo Tashih">T<br/>H</div>
      <div><p className="text-xs font-bold uppercase tracking-wider text-lpmq-green">LPMQ Tashih Hub</p><h2 id="tashih-search-title" className="text-xl font-black text-ink sm:text-2xl">Pencarian Data Cek Tanda Tashih</h2></div>
    </div>
    <form className="grid gap-3 sm:grid-cols-[minmax(180px,0.8fr)_minmax(220px,1.4fr)_auto] sm:items-end" onSubmit={(e) => { e.preventDefault(); search(1); }}>
      <div className="space-y-1.5"><label className="text-sm font-semibold text-ink" htmlFor="tashih-category">Kategori Pencarian</label><select id="tashih-category" value={category} onChange={(e) => setCategory(e.target.value)} className="h-11 w-full rounded-lg border border-line bg-white px-3 text-sm text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lpmq-green">{categories.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></div>
      <div className="space-y-1.5"><label className="text-sm font-semibold text-ink" htmlFor="tashih-keyword">Kata kunci</label><input id="tashih-keyword" value={keyword} onChange={(e) => setKeyword(e.target.value)} maxLength={120} placeholder="Masukkan kata kunci" className="h-11 w-full rounded-lg border border-line bg-white px-3 text-sm text-ink placeholder:text-ink-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lpmq-green" /></div>
      <button disabled={loading || !keyword.trim()} className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-lpmq-green px-6 text-sm font-bold text-white hover:bg-lpmq-dark disabled:cursor-not-allowed disabled:opacity-60"><Search size={17}/>{loading ? 'Mencari…' : 'Cari'}</button>
    </form>
    {loading && <div role="status" className="rounded-lg bg-lpmq-soft p-4 text-sm text-lpmq-green">Memuat data tanda tashih…</div>}
    {error && <p role="alert" className="rounded-lg border border-civic-dangerLine bg-civic-dangerSoft p-4 text-sm text-civic-danger">{error}</p>}
    {result && !loading && <div className="space-y-3">
      {!result.data?.length ? <p role="status" className="rounded-lg bg-surface-subtle p-5 text-center text-sm text-ink-muted">Data tanda tashih tidak ditemukan.</p> : <>
        <div className="overflow-x-auto rounded-lg border border-line"><table className="w-full min-w-[880px] border-collapse text-left text-sm"><thead className="bg-lpmq-soft text-ink"><tr>{['No','Nama Penerbit','Nama Mushaf','Deskripsi Mushaf','Status','Contoh Halaman Naskah'].map((head) => <th key={head} scope="col" className="px-4 py-3 font-bold">{head}</th>)}</tr></thead><tbody className="divide-y divide-line">{result.data.map((row, index) => <tr key={`${row.document_no}-${index}`} className="align-top"><td className="px-4 py-4">{(page - 1) * limit + index + 1}</td><td className="max-w-52 px-4 py-4 font-medium">{row.publisher_name}</td><td className="max-w-56 px-4 py-4">{row.mushaf_name}</td><td className="max-w-64 whitespace-normal px-4 py-4 text-ink-muted">{row.description || '—'}</td><td className="px-4 py-4"><span className="rounded-full bg-lpmq-soft px-2.5 py-1 text-xs font-semibold text-lpmq-green">{row.status === 'ISSUED' ? 'Diterbitkan' : row.status === 'REVOKED' ? 'Dicabut' : 'Kedaluwarsa'}</span><dl className="mt-2 space-y-1 text-xs text-ink-muted"><div><dt className="inline font-semibold">Kode Tashih: </dt><dd className="inline">{row.tashih_code || '—'}</dd></div><div><dt className="inline font-semibold">Nomor Tashih: </dt><dd className="inline">{row.document_no}</dd></div><div><dt className="inline font-semibold">Ukuran: </dt><dd className="inline">{row.ukuran || '—'}</dd></div></dl>{row.verify_path && <Link to={row.verify_path} className="mt-3 inline-flex items-center gap-1.5 rounded border border-lpmq-green px-3 py-1.5 text-xs font-semibold text-lpmq-green hover:bg-lpmq-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lpmq-green"><QrCode size={14} aria-hidden="true" />Cek Tanda Tashih</Link>}</td><td className="px-4 py-4">{row.preview_url ? <button type="button" onClick={() => setPreview(row)} className="rounded border border-line px-3 py-2 text-xs font-semibold text-lpmq-green hover:bg-lpmq-soft">Lihat contoh halaman</button> : <span className="text-xs text-ink-muted">Tidak tersedia</span>}</td></tr>)}</tbody></table></div>
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm"><label className="flex items-center gap-2 text-ink-muted">Baris per halaman<select aria-label="Baris per halaman" value={limit} onChange={(e) => search(1, Number(e.target.value))} className="rounded border border-line bg-white px-2 py-1 text-ink">{[5,10,20].map((n) => <option key={n}>{n}</option>)}</select></label><div className="flex items-center gap-3"><span className="text-ink-muted">Halaman {page} dari {totalPages}</span><button type="button" disabled={page <= 1 || loading} onClick={() => search(page - 1)} className="rounded border border-line px-3 py-1.5 disabled:opacity-50">Sebelumnya</button><button type="button" disabled={page >= totalPages || loading} onClick={() => search(page + 1)} className="rounded border border-line px-3 py-1.5 disabled:opacity-50">Berikutnya</button></div></div>
      </>}
    </div>}
    {preview && <div role="dialog" aria-modal="true" aria-label={`Contoh halaman naskah ${preview.document_no}`} className="fixed inset-0 z-[120] flex items-center justify-center bg-black/70 p-3 sm:p-8" onMouseDown={(e) => { if (e.target === e.currentTarget) setPreview(null); }}><div className="flex h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl bg-white"><div className="flex items-center justify-between border-b border-line px-4 py-3"><h3 className="font-bold">Contoh Halaman Naskah · {preview.document_no}</h3><button type="button" aria-label="Tutup pratinjau" onClick={() => setPreview(null)} className="rounded p-2 hover:bg-surface-subtle"><X size={18}/></button></div><SamplePages url={preview.preview_url} title={`Contoh halaman naskah ${preview.document_no}`} /></div></div>}
  </section>;
}
