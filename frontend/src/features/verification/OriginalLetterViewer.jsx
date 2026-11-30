import { useEffect, useRef, useState } from 'react';
import { Download, ExternalLink } from 'lucide-react';

/**
 * Menampilkan PDF surat asli dari endpoint publik (dipakai oleh semua tautan QR surat).
 * Halaman dirender menjadi gambar karena peramban ponsel (Chrome Android, sebagian Safari) tidak dapat
 * menampilkan PDF di dalam iframe/tab blob dan hanya menampilkan halaman putih. Iframe hanya cadangan.
 */
export function OriginalLetterViewer({ src, title = 'Surat asli dari sistem LPMQ', onLoad }) {
  const [file, setFile] = useState(null);
  const [error, setError] = useState('');
  // Ref agar callback baru dari induk tidak memicu unduh ulang surat.
  const onLoadRef = useRef(onLoad);
  onLoadRef.current = onLoad;

  useEffect(() => {
    let url;
    let cancelled = false;
    setFile(null);
    setError('');
    fetch(src)
      .then(async (response) => {
        if (!response.ok) {
          const body = await response.json().catch(() => null);
          throw new Error(body?.message || 'Surat tidak ditemukan atau kode QR tidak sah.');
        }
        const name = /filename="([^"]+)"/.exec(response.headers.get('Content-Disposition') || '')?.[1] || 'surat.pdf';
        const blob = await response.blob();
        // Gagal merender gambar tidak menggagalkan tampilan: jatuh ke iframe.
        const pages = await import('@/lib/pdf-qr')
          .then(async (lib) => lib.renderPdfPreview(new Uint8Array(await blob.arrayBuffer()), { maxPages: 10 }))
          .catch(() => []);
        url = URL.createObjectURL(blob);
        if (!cancelled) {
          setFile({ url, name, pages });
          onLoadRef.current?.(blob);
        }
      })
      .catch((reason) => { if (!cancelled) setError(reason.message); });
    return () => { cancelled = true; if (url) URL.revokeObjectURL(url); };
  }, [src]);

  if (error) return <p role="alert" className="rounded-lg border border-civic-dangerLine bg-civic-dangerSoft p-3 text-sm text-civic-danger">{error}</p>;
  if (!file) return <div role="status" aria-busy="true" className="h-[70vh] animate-pulse rounded-xl bg-surface-subtle"><span className="sr-only">Memuat surat asli…</span></div>;

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">{title}</h2>
        <div className="flex gap-2">
          <a href={file.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-sm font-medium hover:bg-surface-subtle focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-600">
            <ExternalLink className="h-4 w-4" aria-hidden="true" /> Buka
          </a>
          <a href={file.url} download={file.name} className="inline-flex items-center gap-1.5 rounded-lg bg-brand-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600">
            <Download className="h-4 w-4" aria-hidden="true" /> Unduh
          </a>
        </div>
      </div>
      {file.pages.length ? (
        <div className="space-y-3 rounded-xl border border-line bg-canvas p-2 sm:p-3">
          {file.pages.map((page, index) => (
            <img key={index} src={page} alt={`${title}, halaman ${index + 1}`} className="w-full rounded-md bg-white shadow-sm" />
          ))}
        </div>
      ) : (
        <iframe title={title} src={file.url} className="h-[70vh] w-full rounded-xl border border-line bg-white" />
      )}
    </section>
  );
}
